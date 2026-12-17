alter table public.addresses
  add column formatted_address text not null default '' constraint addresses_formatted_address_check check (char_length(formatted_address) <= 500),
  add column city text not null default '' constraint addresses_city_check check (char_length(city) <= 120),
  add column place_id text constraint addresses_place_id_check check (place_id is null or char_length(place_id) <= 300),
  add column address_components jsonb;

alter table public.orders
  add column formatted_address text not null default '' constraint orders_formatted_address_check check (char_length(formatted_address) <= 500),
  add column city text not null default '' constraint orders_city_check check (char_length(city) <= 120),
  add column place_id text constraint orders_place_id_check check (place_id is null or char_length(place_id) <= 300),
  add column address_components jsonb;

drop function public.save_default_address(uuid, text, text, text, text, text, double precision, double precision);

create function public.save_default_address(
  _id uuid, _label text, _address text, _locality text, _pin_code text, _landmark text,
  _lat double precision, _lng double precision,
  _formatted_address text default '', _city text default '', _place_id text default null, _address_components jsonb default null
) returns uuid
language plpgsql
set search_path to 'public'
as $function$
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
    insert into public.addresses (user_id, label, address, locality, pin_code, landmark, lat, lng, formatted_address, city, place_id, address_components, is_default)
    values (_uid, _label, _address, _locality, _pin_code, _landmark, _lat, _lng, _formatted_address, _city, _place_id, _address_components, true)
    returning id into _target;
  else
    -- The readable address and the pin always change together.
    update public.addresses
       set address = _address, locality = _locality, pin_code = _pin_code, landmark = _landmark, lat = _lat, lng = _lng,
           formatted_address = _formatted_address, city = _city, place_id = _place_id, address_components = _address_components, is_default = true
     where id = _target and user_id = _uid;
  end if;
  return _target;
end;
$function$;

revoke execute on function public.save_default_address(uuid, text, text, text, text, text, double precision, double precision, text, text, text, jsonb) from public, anon;
grant execute on function public.save_default_address(uuid, text, text, text, text, text, double precision, double precision, text, text, text, jsonb) to authenticated, service_role;