alter table public.delivery_routes drop constraint delivery_routes_distance_source_check;
alter table public.delivery_routes add constraint delivery_routes_distance_source_check check (distance_source in ('google_roads','gps_estimate'));
create or replace function public.delivery_zone_remaining(_zone uuid, _date date, _capacity integer) returns integer language sql stable security definer set search_path=public as $$
 select case when count(*) >= 128 then 0 else greatest(least(_capacity,128)-coalesce(sum(o.quantity),0)::integer,0) end
 from public.orders o join public.delivery_zones z on z.id=_zone
 where o.delivery_date=_date and o.status<>'cancelled' and (o.zone_id=_zone or (o.zone_id is null and public.point_in_boundary(o.lat,o.lng,z.boundary)))
$$;
revoke execute on function public.delivery_zone_remaining(uuid,date,integer) from public,anon,authenticated;
grant execute on function public.delivery_zone_remaining(uuid,date,integer) to service_role;
create or replace function public.delivery_availability_at(_lat double precision,_lng double precision) returns table(delivery_date date,remaining_jars integer) language plpgsql stable security definer set search_path=public as $$
declare _first date:=public.first_open_delivery_date(); _zone uuid; _cap integer;
begin
 if not exists(select 1 from public.delivery_zones) then return query select a.delivery_date,a.remaining_jars from public.delivery_availability() a order by 1; return; end if;
 if _lat is null or _lng is null then return query select d::date,null::integer from generate_series(_first::timestamp,_first::timestamp+interval '6 days',interval '1 day') d order by 1; return; end if;
 select z.id,z.capacity into _zone,_cap from public.delivery_zone_at(_lat,_lng) z;
 if _zone is null then return; end if;
 return query select d::date,public.delivery_zone_remaining(_zone,d::date,_cap) from generate_series(_first::timestamp,_first::timestamp+interval '6 days',interval '1 day') d order by 1;
end $$;
create or replace function public.schedule_new_order() returns trigger language plpgsql security definer set search_path=public as $$
declare _first date; _cap integer; _d date; _zone uuid; _zoned boolean;
begin
 perform pg_advisory_xact_lock(hashtext('kolahai-order-capacity'));
 _first:=public.first_open_delivery_date(); _zoned:=exists(select 1 from public.delivery_zones);
 if _zoned then
  select z.id,least(z.capacity,128) into _zone,_cap from public.delivery_zone_at(new.lat,new.lng) z;
  if _zone is null then raise exception 'DELIVERY_ZONE_UNAVAILABLE'; end if;
  if new.quantity>_cap then raise exception 'DELIVERY_DATE_FULL'; end if;
 else
  if not(new.lat between 33.95 and 34.25 and new.lng between 74.65 and 75.00) then raise exception 'DELIVERY_ZONE_UNAVAILABLE'; end if;
  _cap:=public.delivery_capacity_jars();
 end if;
 new.zone_id:=_zone;
 if new.delivery_date is not null then
  if new.delivery_date<_first or new.delivery_date>_first+6 then raise exception 'DELIVERY_DATE_CLOSED'; end if;
  if _cap is not null and (case when _zoned then public.delivery_zone_remaining(_zone,new.delivery_date,_cap) else greatest(_cap-public.delivery_booked_jars(new.delivery_date),0) end)<new.quantity then raise exception 'DELIVERY_DATE_FULL'; end if;
 else
  _d:=_first;
  while _cap is not null and _d<_first+30 and (case when _zoned then public.delivery_zone_remaining(_zone,_d,_cap) else greatest(_cap-public.delivery_booked_jars(_d),0) end)<new.quantity loop _d:=_d+1; end loop;
  if _cap is not null and (case when _zoned then public.delivery_zone_remaining(_zone,_d,_cap) else greatest(_cap-public.delivery_booked_jars(_d),0) end)<new.quantity then raise exception 'DELIVERY_DATE_FULL'; end if;
  new.delivery_date:=_d;
 end if;
 new.driver_id:=null; new.route_id:=null; new.stop_sequence:=null; new.status:='placed'; return new;
end $$;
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
  if coalesce(cardinality(_ids),0)=0 or cardinality(_ids)>128 or _ids && _seen then raise exception 'Invalid or duplicate stops'; end if;
  _seen := _seen||_ids;
  select count(*),coalesce(sum(quantity),0) into _count,_total from public.orders where id=any(_ids) and status='placed' and route_id is null and delivery_date<=_date;
  if _count<>cardinality(_ids) or _total>least(_capacity,128) then raise exception 'Orders changed or vehicle capacity exceeded'; end if;
  insert into public.delivery_routes(delivery_date,driver_id,factory_name,factory_lat,factory_lng,capacity_jars,total_jars,distance_meters,duration_seconds,distance_source)
   values(_date,_driver,_settings.factory_name,_settings.factory_lat,_settings.factory_lng,_capacity,_total,(_r->>'distanceMeters')::double precision,(_r->>'durationSeconds')::double precision,coalesce(_r->>'distanceSource','google_roads')) returning id into _route;
  update public.orders o set driver_id=_driver,route_id=_route,stop_sequence=s.seq,status='out_for_delivery' from unnest(_ids) with ordinality s(id,seq) where o.id=s.id;
 end loop;
 select count(*) into _pending from public.orders where status='placed' and route_id is null and delivery_date<=_date;
 update public.delivery_batches set status=case when _pending=0 then 'ready' else 'partial' end,unassigned_count=_pending,completed_at=now(),error=case when _pending>0 then 'Some orders remain waiting: check available drivers, vehicle capacity or unreachable addresses.' else null end where delivery_date=_date;
 return _pending;
end $$;
