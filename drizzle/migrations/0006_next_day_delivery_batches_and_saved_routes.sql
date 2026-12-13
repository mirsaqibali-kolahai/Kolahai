create table public.delivery_settings (
 id boolean primary key default true check (id), cutoff_time time not null default '21:00',
 factory_name text not null default 'Kolahai factory' check (char_length(factory_name) between 1 and 100),
 factory_lat double precision check (factory_lat between 33.95 and 34.25),
 factory_lng double precision check (factory_lng between 74.65 and 75.00),
 updated_at timestamptz not null default now(), check ((factory_lat is null) = (factory_lng is null))
);
grant select on public.delivery_settings to authenticated;
grant all on public.delivery_settings to service_role;
alter table public.delivery_settings enable row level security;
create policy "Signed in users read delivery settings" on public.delivery_settings for select to authenticated using (true);
insert into public.delivery_settings(id) values(true);
alter table public.driver_emails add column capacity_jars integer check (capacity_jars between 1 and 500), add column available boolean not null default true;
create table public.delivery_batches (
 delivery_date date primary key, status text not null default 'pending' check(status in ('pending','generating','ready','partial','failed')),
 generation_token uuid, started_at timestamptz, completed_at timestamptz,
 error text, unassigned_count integer not null default 0, created_at timestamptz not null default now()
);
grant select on public.delivery_batches to authenticated;
grant all on public.delivery_batches to service_role;
alter table public.delivery_batches enable row level security;
create policy "Admin reads delivery batches" on public.delivery_batches for select to authenticated using ((select public.has_role((select auth.uid()),'admin')));
create table public.delivery_routes (
 id uuid primary key default gen_random_uuid(), delivery_date date not null references public.delivery_batches(delivery_date),
 driver_id uuid not null, factory_name text not null, factory_lat double precision not null, factory_lng double precision not null,
 capacity_jars integer not null check(capacity_jars > 0), total_jars integer not null check(total_jars > 0 and total_jars <= capacity_jars),
 distance_meters double precision not null check(distance_meters >= 0), duration_seconds double precision not null check(duration_seconds >= 0),
 distance_source text not null default 'google_roads' check(distance_source = 'google_roads'),
 status text not null default 'ready' check(status in ('ready','completed','cancelled')), created_at timestamptz not null default now()
);
grant select on public.delivery_routes to authenticated;
grant all on public.delivery_routes to service_role;
alter table public.delivery_routes enable row level security;
create policy "Admin and assigned driver read routes" on public.delivery_routes for select to authenticated using ((select public.has_role((select auth.uid()),'admin')) or (driver_id = (select auth.uid()) and (select public.has_role((select auth.uid()),'driver'))));
create index delivery_routes_driver_date_idx on public.delivery_routes(driver_id,delivery_date);
create index delivery_routes_date_idx on public.delivery_routes(delivery_date);
alter table public.orders add column delivery_date date, add column route_id uuid references public.delivery_routes(id), add column stop_sequence integer check(stop_sequence > 0);
create index orders_delivery_waiting_idx on public.orders(delivery_date,created_at) where status = 'placed';
create index orders_route_sequence_idx on public.orders(route_id,stop_sequence);
create unique index orders_unique_route_sequence_idx on public.orders(route_id,stop_sequence) where route_id is not null;
create or replace function public.schedule_new_order() returns trigger language plpgsql security definer set search_path = public as $$
declare _local timestamp := now() at time zone 'Asia/Kolkata'; _cutoff time;
begin
 select cutoff_time into _cutoff from public.delivery_settings where id;
 new.delivery_date := _local::date + case when _local::time < _cutoff then 1 else 2 end;
 new.driver_id := null; new.route_id := null; new.stop_sequence := null; new.status := 'placed';
 return new;
end $$;
revoke execute on function public.schedule_new_order() from public, anon, authenticated;
create trigger orders_schedule_next_day before insert on public.orders for each row execute function public.schedule_new_order();
-- Preserve the existing insert trigger but retire immediate same-day assignment.
create or replace function public.auto_assign_order(_id uuid) returns uuid language sql security definer set search_path=public as $$ select null::uuid $$;
create or replace function public.assign_waiting_orders() returns void language plpgsql security definer set search_path=public as $$ begin return; end $$;
comment on function public.auto_assign_order(uuid) is 'DEPRECATED: new orders are assigned by saved daily delivery batches, never immediately';
comment on function public.assign_waiting_orders() is 'DEPRECATED: daily batch generation replaces per-sign-in assignment';
create or replace function public.save_delivery_settings(_cutoff time, _name text, _lat double precision, _lng double precision) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_role(auth.uid(),'admin') then raise exception 'Only the owner can change delivery settings'; end if;
 if _cutoff is null or _lat is null or _lng is null then raise exception 'Enter cutoff and factory location'; end if;
 update public.delivery_settings set cutoff_time=_cutoff, factory_name=trim(_name),factory_lat=_lat,factory_lng=_lng,updated_at=now() where id;
end $$;
revoke execute on function public.save_delivery_settings(time,text,double precision,double precision) from public,anon;
grant execute on function public.save_delivery_settings(time,text,double precision,double precision) to authenticated;
create or replace function public.save_driver_vehicle(_email text, _capacity integer, _available boolean) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_role(auth.uid(),'admin') then raise exception 'Only the owner can change driver vehicles'; end if;
 if _capacity is null or _available is null then raise exception 'Enter vehicle capacity and availability'; end if;
 update public.driver_emails set capacity_jars=_capacity,available=_available where email=lower(trim(_email));
 if not found then raise exception 'Driver is not approved'; end if;
end $$;
revoke execute on function public.save_driver_vehicle(text,integer,boolean) from public,anon;
grant execute on function public.save_driver_vehicle(text,integer,boolean) to authenticated;
create or replace function public.begin_delivery_batch(_date date) returns uuid language plpgsql security definer set search_path=public as $$
declare _token uuid := gen_random_uuid(); _s public.delivery_batches;
begin
 if _date <> (now() at time zone 'Asia/Kolkata')::date then raise exception 'Only today''s delivery batch can be prepared'; end if;
 perform pg_advisory_xact_lock(hashtext('kolahai-delivery-'||_date::text));
 insert into public.delivery_batches(delivery_date) values(_date) on conflict do nothing;
 select * into _s from public.delivery_batches where delivery_date=_date for update;
 if _s.status='ready' or (_s.status='generating' and _s.started_at > now()-interval '15 minutes') then return null; end if;
 update public.delivery_batches set status='generating',generation_token=_token,started_at=now(),error=null where delivery_date=_date;
 return _token;
end $$;
revoke execute on function public.begin_delivery_batch(date) from public,anon,authenticated;
grant execute on function public.begin_delivery_batch(date) to service_role;
create or replace function public.finish_delivery_batch(_date date,_token uuid,_routes jsonb) returns integer language plpgsql security definer set search_path=public as $$
declare _r jsonb; _ids uuid[]; _driver uuid; _capacity integer; _total integer; _count integer; _route uuid; _pending integer; _seen uuid[] := '{}'; _drivers uuid[] := '{}'; _settings public.delivery_settings;
begin
 perform pg_advisory_xact_lock(hashtext('kolahai-delivery-'||_date::text));
 perform 1 from public.delivery_batches where delivery_date=_date and generation_token=_token and status='generating' for update;
 if not found then raise exception 'Batch generation lease expired'; end if;
 if _date <> (now() at time zone 'Asia/Kolkata')::date or jsonb_typeof(_routes) <> 'array' then raise exception 'Invalid batch'; end if;
 select * into _settings from public.delivery_settings where id;
 if _settings.factory_lat is null then raise exception 'Save the factory location first'; end if;
 -- Lock every currently eligible order before validating the complete atomic plan.
 perform 1 from public.orders where status='placed' and route_id is null and delivery_date <= _date order by id for update;
 for _r in select value from jsonb_array_elements(_routes) loop
  _driver := (_r->>'driverId')::uuid;
  if _driver = any(_drivers) then raise exception 'Duplicate driver'; end if;
  _drivers := array_append(_drivers,_driver);
  select d.capacity_jars into _capacity from public.driver_emails d join auth.users u on lower(u.email)=d.email join public.user_roles ur on ur.user_id=u.id and ur.role='driver' where u.id=_driver and d.available for share of d;
  if _capacity is null or not public.has_role(_driver,'driver') then raise exception 'Driver unavailable or vehicle capacity missing'; end if;
  if exists(select 1 from public.delivery_routes where driver_id=_driver and delivery_date=_date and status<>'cancelled') then raise exception 'Driver already has a route for this cycle'; end if;
  select array_agg(value::uuid) into _ids from jsonb_array_elements_text(_r->'orderIds');
  if coalesce(cardinality(_ids),0)=0 or cardinality(_ids)>100 or _ids && _seen then raise exception 'Invalid or duplicate stops'; end if;
  _seen := _seen||_ids;
  select count(*),coalesce(sum(quantity),0) into _count,_total from public.orders where id=any(_ids) and status='placed' and route_id is null and delivery_date<=_date;
  if _count<>cardinality(_ids) or _total>_capacity then raise exception 'Orders changed or vehicle capacity exceeded'; end if;
  insert into public.delivery_routes(delivery_date,driver_id,factory_name,factory_lat,factory_lng,capacity_jars,total_jars,distance_meters,duration_seconds)
   values(_date,_driver,_settings.factory_name,_settings.factory_lat,_settings.factory_lng,_capacity,_total,(_r->>'distanceMeters')::double precision,(_r->>'durationSeconds')::double precision) returning id into _route;
  update public.orders o set driver_id=_driver,route_id=_route,stop_sequence=s.seq,status='out_for_delivery' from unnest(_ids) with ordinality s(id,seq) where o.id=s.id;
 end loop;
 select count(*) into _pending from public.orders where status='placed' and route_id is null and delivery_date<=_date;
 update public.delivery_batches set status=case when _pending=0 then 'ready' else 'partial' end,unassigned_count=_pending,completed_at=now(),error=case when _pending>0 then 'Some orders remain waiting: check available drivers, vehicle capacity or unreachable addresses.' else null end where delivery_date=_date;
 return _pending;
end $$;
revoke execute on function public.finish_delivery_batch(date,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finish_delivery_batch(date,uuid,jsonb) to service_role;
create or replace function public.assign_order(_id uuid,_driver uuid default null) returns boolean language plpgsql security definer set search_path=public as $$
declare _o public.orders; _n integer;
begin
 if not public.has_role(auth.uid(),'admin') then raise exception 'Only the owner can assign orders'; end if;
 select * into _o from public.orders where id=_id for update;
 if not found or _o.status not in ('placed','out_for_delivery') then return false; end if;
 if _o.delivery_date is not null then raise exception 'Scheduled orders are assigned through daily routes; update driver availability and prepare the batch'; end if;
 if _driver is not null and not public.has_role(_driver,'driver') then raise exception 'That person is not an approved driver'; end if;
 update public.orders set driver_id=_driver,status=case when _driver is null then 'placed' else 'out_for_delivery' end where id=_id;
 get diagnostics _n=row_count; return _n>0;
end $$;
create or replace function public.mark_delivered(_id uuid) returns boolean language plpgsql security definer set search_path=public as $$
declare _o public.orders; _n integer;
begin
 select * into _o from public.orders where id=_id for update;
 if not found or _o.status<>'out_for_delivery' then return false; end if;
 if not (public.has_role(auth.uid(),'admin') or (_o.driver_id=auth.uid() and public.has_role(auth.uid(),'driver'))) then return false; end if;
 if _o.delivery_date > (now() at time zone 'Asia/Kolkata')::date then return false; end if;
 if _o.route_id is not null and not public.has_role(auth.uid(),'admin') and exists(select 1 from public.orders where route_id=_o.route_id and stop_sequence<_o.stop_sequence and status='out_for_delivery') then return false; end if;
 update public.orders set status='delivered',delivered_at=now() where id=_id;
 get diagnostics _n=row_count;
 update public.delivery_routes set status='completed' where id=_o.route_id and not exists(select 1 from public.orders where route_id=_o.route_id and status='out_for_delivery');
 return _n>0;
end $$;
create or replace function public.remove_driver(_email text) returns void language plpgsql security definer set search_path=public as $$
declare _e text:=lower(trim(_email)); _uid uuid;
begin
 if not public.has_role(auth.uid(),'admin') then raise exception 'Only the owner can remove drivers'; end if;
 select id into _uid from auth.users where lower(email)=_e;
 delete from public.driver_emails where email=_e;
 update public.delivery_routes set status='cancelled' where driver_id=_uid and status='ready';
 update public.orders set driver_id=null,status='placed',route_id=null,stop_sequence=null where driver_id=_uid and status='out_for_delivery';
 delete from public.user_roles where user_id=_uid and role='driver';
 update public.delivery_batches b set status='partial',error='Driver removed. Prepare remaining deliveries again.' where exists(select 1 from public.orders o where o.status='placed' and o.delivery_date<=b.delivery_date);
end $$;