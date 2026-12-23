-- Holidays: days the business does not deliver. A holiday takes no new orders; orders already booked for it stay.
create table public.delivery_holidays (
  holiday_date date primary key,
  note text not null default '' check (char_length(note) <= 80),
  created_at timestamptz not null default now()
);
grant select on public.delivery_holidays to authenticated;
grant all on public.delivery_holidays to service_role;
alter table public.delivery_holidays enable row level security;
create policy "Admin reads delivery holidays" on public.delivery_holidays for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.delivery_is_holiday(_date date) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.delivery_holidays where holiday_date = _date)
$$;
revoke execute on function public.delivery_is_holiday(date) from public, anon, authenticated;
grant execute on function public.delivery_is_holiday(date) to service_role;

-- Earliest delivery day still accepting orders: tomorrow before the cutoff, the day after once it has passed (Asia/Kolkata), moved past any holidays.
create or replace function public.first_open_delivery_date() returns date language sql stable security definer set search_path = public as $$
  select coalesce(min(d::date), b.base)
  from (select (now() at time zone 'Asia/Kolkata')::date
    + case when (now() at time zone 'Asia/Kolkata')::time < (select cutoff_time from public.delivery_settings where id) then 1 else 2 end as base) b
  left join lateral generate_series(b.base::timestamp, b.base::timestamp + ((select count(*) + 1 from public.delivery_holidays) * interval '1 day'), interval '1 day') d
    on not public.delivery_is_holiday(d::date)
  group by b.base
$$;

create or replace function public.delivery_availability() returns table(delivery_date date, remaining_jars integer) language sql stable security definer set search_path = public as $$
  select d::date, case when c.cap is null then null else greatest(c.cap - public.delivery_booked_jars(d::date), 0) end
  from (select public.delivery_capacity_jars() as cap) c,
       generate_series(public.first_open_delivery_date()::timestamp, public.first_open_delivery_date()::timestamp + interval '6 days', interval '1 day') d
  where not public.delivery_is_holiday(d::date)
  order by 1
$$;

create or replace function public.delivery_availability_at(_lat double precision,_lng double precision) returns table(delivery_date date,remaining_jars integer) language plpgsql stable security definer set search_path=public as $$
declare _first date:=public.first_open_delivery_date(); _zone uuid; _cap integer;
begin
 if not exists(select 1 from public.delivery_zones) then return query select a.delivery_date,a.remaining_jars from public.delivery_availability() a order by 1; return; end if;
 if _lat is null or _lng is null then return query select d::date,null::integer from generate_series(_first::timestamp,_first::timestamp+interval '6 days',interval '1 day') d where not public.delivery_is_holiday(d::date) order by 1; return; end if;
 select z.id,z.capacity into _zone,_cap from public.delivery_zone_at(_lat,_lng) z;
 if _zone is null then return; end if;
 return query select d::date,public.delivery_zone_remaining(_zone,d::date,_cap) from generate_series(_first::timestamp,_first::timestamp+interval '6 days',interval '1 day') d where not public.delivery_is_holiday(d::date) order by 1;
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
  if new.delivery_date<_first or new.delivery_date>_first+6 or public.delivery_is_holiday(new.delivery_date) then raise exception 'DELIVERY_DATE_CLOSED'; end if;
  if _cap is not null and (case when _zoned then public.delivery_zone_remaining(_zone,new.delivery_date,_cap) else greatest(_cap-public.delivery_booked_jars(new.delivery_date),0) end)<new.quantity then raise exception 'DELIVERY_DATE_FULL'; end if;
 else
  _d:=_first;
  -- Skip holidays and full days.
  while _d<_first+30 and (public.delivery_is_holiday(_d) or (_cap is not null and (case when _zoned then public.delivery_zone_remaining(_zone,_d,_cap) else greatest(_cap-public.delivery_booked_jars(_d),0) end)<new.quantity)) loop _d:=_d+1; end loop;
  if public.delivery_is_holiday(_d) then raise exception 'DELIVERY_DATE_CLOSED'; end if;
  if _cap is not null and (case when _zoned then public.delivery_zone_remaining(_zone,_d,_cap) else greatest(_cap-public.delivery_booked_jars(_d),0) end)<new.quantity then raise exception 'DELIVERY_DATE_FULL'; end if;
  new.delivery_date:=_d;
 end if;
 new.driver_id:=null; new.route_id:=null; new.stop_sequence:=null; new.status:='placed'; return new;
end $$;

-- The admin marks a holiday. Returns how many orders are already booked for that day (they stay booked).
create or replace function public.add_delivery_holiday(_date date, _note text default '') returns integer language plpgsql security definer set search_path = public as $$
declare _today date := (now() at time zone 'Asia/Kolkata')::date; _n text := btrim(coalesce(_note, '')); _booked integer;
begin
  if not public.has_role((select auth.uid()), 'admin') then raise exception 'Only the owner can change holidays' using errcode = '42501'; end if;
  if _date is null or _date <= _today then raise exception 'Choose a day from tomorrow onward'; end if;
  if _date > _today + 730 then raise exception 'Choose a day within the next two years'; end if;
  if char_length(_n) > 80 then raise exception 'Keep the holiday name to 80 characters'; end if;
  -- Same lock as booking, so no order slips in while the day is being closed.
  perform pg_advisory_xact_lock(hashtext('kolahai-order-capacity'));
  insert into public.delivery_holidays (holiday_date, note) values (_date, _n)
    on conflict (holiday_date) do update set note = excluded.note;
  select count(*)::integer into _booked from public.orders where delivery_date = _date and status in ('placed', 'out_for_delivery');
  return _booked;
end $$;
revoke execute on function public.add_delivery_holiday(date, text) from public, anon;
grant execute on function public.add_delivery_holiday(date, text) to authenticated, service_role;

create or replace function public.remove_delivery_holiday(_date date) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role((select auth.uid()), 'admin') then raise exception 'Only the owner can change holidays' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('kolahai-order-capacity'));
  delete from public.delivery_holidays where holiday_date = _date;
  return found;
end $$;
revoke execute on function public.remove_delivery_holiday(date) from public, anon;
grant execute on function public.remove_delivery_holiday(date) to authenticated, service_role;

-- Upcoming closed days, dates only, so checkout can tell customers why a day is missing.
create or replace function public.delivery_closed_days() returns setof date language sql stable security definer set search_path = public as $$
  select h.holiday_date from public.delivery_holidays h
  where h.holiday_date > (now() at time zone 'Asia/Kolkata')::date
    and h.holiday_date <= public.first_open_delivery_date() + 6
  order by 1
$$;
revoke execute on function public.delivery_closed_days() from public;
grant execute on function public.delivery_closed_days() to anon, authenticated, service_role;
