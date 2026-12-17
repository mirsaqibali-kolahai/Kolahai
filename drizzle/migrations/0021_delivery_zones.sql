-- A boundary is a JSON array of 3 to 200 {lat,lng} points inside the Kashmir valley envelope (mirrors src/lib/srinagar.ts).
create or replace function public.valid_zone_boundary(_b jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare _p jsonb;
begin
  if _b is null or jsonb_typeof(_b) <> 'array' then return false; end if;
  if jsonb_array_length(_b) < 3 or jsonb_array_length(_b) > 200 then return false; end if;
  for _p in select value from jsonb_array_elements(_b) loop
    if jsonb_typeof(_p) <> 'object' or jsonb_typeof(_p->'lat') is distinct from 'number' or jsonb_typeof(_p->'lng') is distinct from 'number' then return false; end if;
    if (_p->>'lat')::double precision not between 33.3 and 34.8 or (_p->>'lng')::double precision not between 73.9 and 75.7 then return false; end if;
  end loop;
  return true;
end $$;

create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  boundary jsonb not null check (public.valid_zone_boundary(boundary)),
  enabled boolean not null default false,
  driver_email text unique references public.driver_emails(email) on delete set null on update cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index delivery_zones_name_key on public.delivery_zones (lower(name));
grant select on public.delivery_zones to authenticated;
grant all on public.delivery_zones to service_role;
alter table public.delivery_zones enable row level security;
create policy "Admin reads delivery zones" on public.delivery_zones for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

alter table public.orders add column zone_id uuid references public.delivery_zones(id) on delete set null;
create index orders_zone_date_idx on public.orders (zone_id, delivery_date) where zone_id is not null;

-- Zones decide where delivery is offered; these checks are only a sanity envelope (Kashmir valley).
alter table public.orders drop constraint orders_lat_check, drop constraint orders_lng_check;
alter table public.orders add constraint orders_lat_check check (lat >= 33.3 and lat <= 34.8), add constraint orders_lng_check check (lng >= 73.9 and lng <= 75.7);
alter table public.addresses drop constraint addresses_lat_check, drop constraint addresses_lng_check;
alter table public.addresses add constraint addresses_lat_check check (lat >= 33.3 and lat <= 34.8), add constraint addresses_lng_check check (lng >= 73.9 and lng <= 75.7);

-- Ray casting; the same rule as pointInBoundary in src/lib/zones.ts.
create or replace function public.point_in_boundary(_lat double precision, _lng double precision, _boundary jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare _n integer; _i integer; _j integer; _inside boolean := false; _yi double precision; _xi double precision; _yj double precision; _xj double precision;
begin
  if _lat is null or _lng is null or _boundary is null or jsonb_typeof(_boundary) <> 'array' then return false; end if;
  _n := jsonb_array_length(_boundary);
  if _n < 3 then return false; end if;
  _j := _n - 1;
  for _i in 0.._n - 1 loop
    _yi := (_boundary->_i->>'lat')::double precision; _xi := (_boundary->_i->>'lng')::double precision;
    _yj := (_boundary->_j->>'lat')::double precision; _xj := (_boundary->_j->>'lng')::double precision;
    if ((_yi > _lat) <> (_yj > _lat)) and (_lng < (_xj - _xi) * (_lat - _yi) / (_yj - _yi) + _xi) then _inside := not _inside; end if;
    _j := _i;
  end loop;
  return _inside;
end $$;

-- A zone takes orders only when switched on and its driver is approved, signed in, available and has a vehicle capacity.
create or replace function public.delivery_active_zone_rows()
returns table(id uuid, name text, boundary jsonb, capacity integer, driver_id uuid, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select z.id, z.name, z.boundary, d.capacity_jars, u.id, z.created_at
  from public.delivery_zones z
  join public.driver_emails d on d.email = z.driver_email and d.available and d.capacity_jars is not null
  join auth.users u on lower(u.email) = d.email and u.email_confirmed_at is not null
  join public.user_roles r on r.user_id = u.id and r.role = 'driver'
  where z.enabled
$$;
revoke execute on function public.delivery_active_zone_rows() from public, anon, authenticated;
grant execute on function public.delivery_active_zone_rows() to service_role;

create or replace function public.delivery_zone_at(_lat double precision, _lng double precision)
returns table(id uuid, capacity integer)
language sql stable security definer set search_path = public as $$
  select z.id, z.capacity from public.delivery_active_zone_rows() z
  where public.point_in_boundary(_lat, _lng, z.boundary)
  order by z.created_at, z.id limit 1
$$;
revoke execute on function public.delivery_zone_at(double precision, double precision) from public, anon, authenticated;
grant execute on function public.delivery_zone_at(double precision, double precision) to service_role;

-- Orders booked before the zone existed count towards it by their pin.
create or replace function public.delivery_zone_booked_jars(_zone uuid, _date date) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(sum(o.quantity), 0)::integer
  from public.orders o, public.delivery_zones z
  where z.id = _zone and o.delivery_date = _date and o.status <> 'cancelled'
    and (o.zone_id = _zone or (o.zone_id is null and public.point_in_boundary(o.lat, o.lng, z.boundary)))
$$;
revoke execute on function public.delivery_zone_booked_jars(uuid, date) from public, anon, authenticated;
grant execute on function public.delivery_zone_booked_jars(uuid, date) to service_role;

-- Whether an order may be placed for this pin right now. Without any zone the original Srinagar box applies.
create or replace function public.delivery_point_open(_lat double precision, _lng double precision) returns boolean
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.delivery_zones)
    then exists (select 1 from public.delivery_zone_at(_lat, _lng))
    else coalesce(_lat between 33.95 and 34.25 and _lng between 74.65 and 75.00, false) end
$$;
revoke execute on function public.delivery_point_open(double precision, double precision) from public, anon;
grant execute on function public.delivery_point_open(double precision, double precision) to authenticated, service_role;

-- What customers may know: whether zones are in use and the outlines of the active ones.
create or replace function public.delivery_zone_map() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'zoned', exists (select 1 from public.delivery_zones),
    'zones', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'boundary', z.boundary) order by z.created_at, z.id) from public.delivery_active_zone_rows() z), '[]'::jsonb))
$$;
revoke execute on function public.delivery_zone_map() from public, anon;
grant execute on function public.delivery_zone_map() to authenticated, service_role;

-- Remaining jars per delivery day for one pin. No pin: the days without a limit. Outside every active zone: no days.
create or replace function public.delivery_availability_at(_lat double precision, _lng double precision)
returns table(delivery_date date, remaining_jars integer)
language plpgsql stable security definer set search_path = public as $$
declare _first date := public.first_open_delivery_date(); _zone uuid; _cap integer;
begin
  if not exists (select 1 from public.delivery_zones) then
    return query select a.delivery_date, a.remaining_jars from public.delivery_availability() a order by 1;
    return;
  end if;
  if _lat is null or _lng is null then
    return query select d::date, null::integer from generate_series(_first::timestamp, _first::timestamp + interval '6 days', interval '1 day') d order by 1;
    return;
  end if;
  select z.id, z.capacity into _zone, _cap from public.delivery_zone_at(_lat, _lng) z;
  if _zone is null then return; end if;
  return query select d::date, greatest(_cap - public.delivery_zone_booked_jars(_zone, d::date), 0)
    from generate_series(_first::timestamp, _first::timestamp + interval '6 days', interval '1 day') d order by 1;
end $$;
revoke execute on function public.delivery_availability_at(double precision, double precision) from public, anon;
grant execute on function public.delivery_availability_at(double precision, double precision) to authenticated, service_role;

-- Scheduling: the zone (or, without zones, the whole fleet) sets the daily jar limit; nothing is ever overbooked.
create or replace function public.schedule_new_order() returns trigger
language plpgsql security definer set search_path = public as $$
declare _first date; _cap integer; _d date; _zone uuid; _zoned boolean;
begin
 -- One order is scheduled at a time so two customers can never take the same remaining capacity.
 perform pg_advisory_xact_lock(hashtext('kolahai-order-capacity'));
 _first := public.first_open_delivery_date();
 _zoned := exists (select 1 from public.delivery_zones);
 if _zoned then
  select z.id, z.capacity into _zone, _cap from public.delivery_zone_at(new.lat, new.lng) z;
  if _zone is null then raise exception 'DELIVERY_ZONE_UNAVAILABLE'; end if;
  if new.quantity > _cap then raise exception 'DELIVERY_DATE_FULL'; end if;
 else
  if not (new.lat between 33.95 and 34.25 and new.lng between 74.65 and 75.00) then raise exception 'DELIVERY_ZONE_UNAVAILABLE'; end if;
  _cap := public.delivery_capacity_jars();
 end if;
 new.zone_id := _zone;
 if new.delivery_date is not null then
  if new.delivery_date < _first or new.delivery_date > _first + 6 then raise exception 'DELIVERY_DATE_CLOSED'; end if;
  if _cap is not null and (case when _zoned then public.delivery_zone_booked_jars(_zone, new.delivery_date) else public.delivery_booked_jars(new.delivery_date) end) + new.quantity > _cap then raise exception 'DELIVERY_DATE_FULL'; end if;
 else
  _d := _first;
  while _cap is not null and _d < _first + 30 and (case when _zoned then public.delivery_zone_booked_jars(_zone, _d) else public.delivery_booked_jars(_d) end) + new.quantity > _cap loop _d := _d + 1; end loop;
  new.delivery_date := _d;
 end if;
 new.driver_id := null; new.route_id := null; new.stop_sequence := null; new.status := 'placed';
 return new;
end $$;

-- Admin actions
create or replace function public.save_delivery_zone(_id uuid, _name text, _boundary jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare _n text := btrim(coalesce(_name, '')); _target uuid;
begin
  if not public.has_role((select auth.uid()), 'admin') then raise exception 'Only the owner can change delivery zones' using errcode = '42501'; end if;
  if char_length(_n) < 1 or char_length(_n) > 60 then raise exception 'Enter a zone name of up to 60 characters'; end if;
  if _boundary is not null and not public.valid_zone_boundary(_boundary) then raise exception 'Draw a boundary with at least 3 points inside Kashmir'; end if;
  if exists (select 1 from public.delivery_zones where lower(name) = lower(_n) and id is distinct from _id) then raise exception 'A delivery zone with this name already exists'; end if;
  if _id is null then
    if _boundary is null then raise exception 'Draw the zone boundary first'; end if;
    insert into public.delivery_zones (name, boundary) values (_n, _boundary) returning id into _target;
  else
    update public.delivery_zones set name = _n, boundary = coalesce(_boundary, boundary), updated_at = now() where id = _id returning id into _target;
    if _target is null then raise exception 'Delivery zone not found'; end if;
  end if;
  return _target;
end $$;
revoke execute on function public.save_delivery_zone(uuid, text, jsonb) from public, anon;
grant execute on function public.save_delivery_zone(uuid, text, jsonb) to authenticated, service_role;

create or replace function public.set_delivery_zone_enabled(_id uuid, _enabled boolean) returns void
language plpgsql security definer set search_path = public as $$
declare _driver text;
begin
  if not public.has_role((select auth.uid()), 'admin') then raise exception 'Only the owner can change delivery zones' using errcode = '42501'; end if;
  if _enabled is null then raise exception 'Choose active or disabled'; end if;
  select driver_email into _driver from public.delivery_zones where id = _id for update;
  if not found then raise exception 'Delivery zone not found'; end if;
  if _enabled and _driver is null then raise exception 'Assign a driver to this zone before activating it'; end if;
  update public.delivery_zones set enabled = _enabled, updated_at = now() where id = _id;
end $$;
revoke execute on function public.set_delivery_zone_enabled(uuid, boolean) from public, anon;
grant execute on function public.set_delivery_zone_enabled(uuid, boolean) to authenticated, service_role;

-- One driver serves one zone. Assigning a driver activates the zone; a zone that loses its driver goes inactive.
create or replace function public.assign_zone_driver(_email text, _zone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare _e text := lower(btrim(coalesce(_email, '')));
begin
  if not public.has_role((select auth.uid()), 'admin') then raise exception 'Only the owner can assign delivery zones' using errcode = '42501'; end if;
  if not exists (select 1 from public.driver_emails where email = _e) then raise exception 'Driver is not approved'; end if;
  if _zone is not null and not exists (select 1 from public.delivery_zones where id = _zone) then raise exception 'Delivery zone not found'; end if;
  update public.delivery_zones set driver_email = null, enabled = false, updated_at = now() where driver_email = _e and id is distinct from _zone;
  if _zone is not null then
    update public.delivery_zones set driver_email = _e, enabled = true, updated_at = now() where id = _zone;
  end if;
end $$;
revoke execute on function public.assign_zone_driver(text, uuid) from public, anon;
grant execute on function public.assign_zone_driver(text, uuid) to authenticated, service_role;

create or replace function public.delete_delivery_zone(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role((select auth.uid()), 'admin') then raise exception 'Only the owner can change delivery zones' using errcode = '42501'; end if;
  if exists (select 1 from public.orders where zone_id = _id and status in ('placed', 'out_for_delivery')) then
    raise exception 'This zone still has orders waiting for delivery. Disable it instead, or delete it once they are delivered.';
  end if;
  delete from public.delivery_zones where id = _id;
  if not found then raise exception 'Delivery zone not found'; end if;
end $$;
revoke execute on function public.delete_delivery_zone(uuid) from public, anon;
grant execute on function public.delete_delivery_zone(uuid) to authenticated, service_role;

revoke execute on function public.valid_zone_boundary(jsonb) from public, anon;
grant execute on function public.valid_zone_boundary(jsonb) to authenticated, service_role;
revoke execute on function public.point_in_boundary(double precision, double precision, jsonb) from public, anon;
grant execute on function public.point_in_boundary(double precision, double precision, jsonb) to authenticated, service_role;