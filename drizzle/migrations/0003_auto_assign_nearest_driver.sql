create or replace function public.distance_km(_lat1 double precision, _lng1 double precision, _lat2 double precision, _lng2 double precision)
returns double precision language sql immutable set search_path = public as $$
  select 6371 * 2 * asin(sqrt(
    power(sin(radians(_lat2 - _lat1) / 2), 2)
    + cos(radians(_lat1)) * cos(radians(_lat2)) * power(sin(radians(_lng2 - _lng1) / 2), 2)
  ))
$$;

-- Gives a waiting order to the driver nearest to it. A driver's position is their closest open
-- stop, else their last delivery, else the city centre (Lal Chowk).
create or replace function public.auto_assign_order(_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  _lat double precision;
  _lng double precision;
  _driver uuid;
begin
  select lat, lng into _lat, _lng from public.orders where id = _id and status = 'placed' for update;
  if not found then return null; end if;
  select d.user_id into _driver from (
    select r.user_id,
      coalesce(
        (select min(public.distance_km(o.lat, o.lng, _lat, _lng)) from public.orders o
          where o.driver_id = r.user_id and o.status = 'out_for_delivery'),
        (select public.distance_km(o.lat, o.lng, _lat, _lng) from public.orders o
          where o.driver_id = r.user_id and o.status = 'delivered'
          order by o.delivered_at desc nulls last limit 1),
        public.distance_km(34.0722, 74.8096, _lat, _lng)
      ) as dist,
      (select count(*) from public.orders o
        where o.driver_id = r.user_id and o.status = 'out_for_delivery') as open_stops
    from public.user_roles r where r.role = 'driver'
  ) d
  order by d.dist, d.open_stops, d.user_id limit 1;
  if _driver is null then return null; end if;
  update public.orders set driver_id = _driver, status = 'out_for_delivery' where id = _id;
  return _driver;
end $$;
revoke execute on function public.auto_assign_order(uuid) from public, anon, authenticated;

create or replace function public.assign_waiting_orders()
returns void language plpgsql security definer set search_path = public as $$
declare _o record;
begin
  for _o in select id from public.orders where status = 'placed' order by created_at loop
    perform public.auto_assign_order(_o.id);
  end loop;
end $$;
revoke execute on function public.assign_waiting_orders() from public, anon, authenticated;

create or replace function public.orders_auto_assign()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.auto_assign_order(new.id);
  return null;
end $$;
revoke execute on function public.orders_auto_assign() from public, anon, authenticated;
create trigger orders_auto_assign after insert on public.orders
  for each row when (new.status = 'placed' and new.driver_id is null)
  execute function public.orders_auto_assign();

create or replace function public.claim_roles()
returns void language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _email text;
  _n integer;
begin
  if _uid is null then return; end if;
  select lower(email) into _email from auth.users where id = _uid and email_confirmed_at is not null;
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (_uid, 'admin') on conflict do nothing;
  end if;
  if _email is not null and exists (select 1 from public.driver_emails where email = _email) then
    insert into public.user_roles (user_id, role) values (_uid, 'driver') on conflict do nothing;
    get diagnostics _n = row_count;
    if _n > 0 then perform public.assign_waiting_orders(); end if;
  end if;
end $$;

create or replace function public.add_driver(_email text)
returns void language plpgsql security definer set search_path = public as $$
declare _e text := lower(trim(_email));
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can add drivers'; end if;
  if _e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(_e) > 254 then raise exception 'Enter a valid email address'; end if;
  insert into public.driver_emails (email) values (_e) on conflict do nothing;
  insert into public.user_roles (user_id, role)
    select id, 'driver' from auth.users where lower(email) = _e and email_confirmed_at is not null
    on conflict do nothing;
  perform public.assign_waiting_orders();
end $$;

create or replace function public.remove_driver(_email text)
returns void language plpgsql security definer set search_path = public as $$
declare _e text := lower(trim(_email));
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can remove drivers'; end if;
  delete from public.driver_emails where email = _e;
  delete from public.user_roles where role = 'driver'
    and user_id in (select id from auth.users where lower(email) = _e);
  update public.orders set driver_id = null, status = 'placed'
    where status = 'out_for_delivery'
      and driver_id in (select id from auth.users where lower(email) = _e);
  perform public.assign_waiting_orders();
end $$;

-- Returning an order to the waiting list hands it to the nearest driver again.
create or replace function public.assign_order(_id uuid, _driver uuid default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can assign orders'; end if;
  if _driver is null then
    update public.orders set driver_id = null, status = 'placed'
      where id = _id and status = 'out_for_delivery';
    get diagnostics _n = row_count;
    perform public.auto_assign_order(_id);
  else
    if not public.has_role(_driver, 'driver') then raise exception 'That person is not an approved driver'; end if;
    update public.orders set driver_id = _driver, status = 'out_for_delivery'
      where id = _id and status in ('placed', 'out_for_delivery');
    get diagnostics _n = row_count;
  end if;
  return _n > 0;
end $$;