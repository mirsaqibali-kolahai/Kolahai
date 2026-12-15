alter table public.addresses
  add column locality text not null default '' check (char_length(locality) <= 120),
  add column pin_code text not null default '' check (pin_code ~ '^([0-9]{6})?$'),
  add column is_default boolean not null default false;

insert into public.addresses (user_id, label, address, landmark, lat, lng, locality, pin_code)
select distinct on (o.customer_id) o.customer_id, 'Home', o.address, o.landmark, o.lat, o.lng, o.locality, o.pin_code
from public.orders o
where exists (select 1 from auth.users u where u.id = o.customer_id)
  and not exists (select 1 from public.addresses a where a.user_id = o.customer_id)
  and not exists (select 1 from public.user_roles r where r.user_id = o.customer_id)
  and char_length(o.address) between 5 and 300
  and char_length(o.landmark) <= 120
order by o.customer_id, o.created_at desc;

update public.addresses a set is_default = true
where a.id = (select b.id from public.addresses b where b.user_id = a.user_id order by b.created_at desc, b.id limit 1);

create unique index addresses_one_default_per_user on public.addresses (user_id) where is_default;

create function public.save_default_address(_id uuid, _label text, _address text, _locality text, _pin_code text, _landmark text, _lat double precision, _lng double precision)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _target uuid;
begin
  if _uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  perform pg_advisory_xact_lock(hashtext('kolahai-default-address'), hashtext(_uid::text));
  select a.id into _target from public.addresses a
   where a.user_id = _uid and (a.id = _id or a.is_default)
   order by (a.id = _id) desc nulls last limit 1;
  update public.addresses set is_default = false
   where user_id = _uid and is_default and id is distinct from _target;
  if _target is null then
    insert into public.addresses (user_id, label, address, locality, pin_code, landmark, lat, lng, is_default)
    values (_uid, _label, _address, _locality, _pin_code, _landmark, _lat, _lng, true)
    returning id into _target;
  else
    update public.addresses
       set address = _address, locality = _locality, pin_code = _pin_code, landmark = _landmark, lat = _lat, lng = _lng, is_default = true
     where id = _target and user_id = _uid;
  end if;
  return _target;
end;
$$;

revoke execute on function public.save_default_address(uuid, text, text, text, text, text, double precision, double precision) from public, anon;
grant execute on function public.save_default_address(uuid, text, text, text, text, text, double precision, double precision) to authenticated, service_role;

comment on column public.orders.locality is 'Locality / area of the delivery address as it was when the order was placed.';
comment on column public.orders.pin_code is 'PIN code of the delivery address as it was when the order was placed.';