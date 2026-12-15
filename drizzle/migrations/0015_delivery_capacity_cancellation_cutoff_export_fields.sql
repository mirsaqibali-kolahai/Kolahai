alter table public.orders
  add column locality text not null default '' check (char_length(locality) <= 120),
  add column pin_code text not null default '' check (pin_code ~ '^([0-9]{6})?$'),
  add column delivery_instructions text not null default '' check (char_length(delivery_instructions) <= 300);

create index orders_delivery_date_active_idx on public.orders(delivery_date) where status <> 'cancelled';

-- Total jars the available, signed-up drivers can carry in one day. NULL means no vehicle is configured, so no limit applies.
create or replace function public.delivery_capacity_jars() returns integer language sql stable security definer set search_path = public as $$
  select nullif(sum(d.capacity_jars), 0)::integer
  from public.driver_emails d
  join auth.users u on lower(u.email) = d.email and u.email_confirmed_at is not null
  join public.user_roles r on r.user_id = u.id and r.role = 'driver'
  where d.available and d.capacity_jars is not null
$$;
revoke execute on function public.delivery_capacity_jars() from public, anon, authenticated;
grant execute on function public.delivery_capacity_jars() to service_role;

create or replace function public.delivery_booked_jars(_date date) returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(quantity), 0)::integer from public.orders where delivery_date = _date and status <> 'cancelled'
$$;
revoke execute on function public.delivery_booked_jars(date) from public, anon, authenticated;
grant execute on function public.delivery_booked_jars(date) to service_role;

-- Earliest delivery day still accepting orders: tomorrow before the cutoff, the day after once it has passed (Asia/Kolkata).
create or replace function public.first_open_delivery_date() returns date language sql stable security definer set search_path = public as $$
  select (now() at time zone 'Asia/Kolkata')::date
    + case when (now() at time zone 'Asia/Kolkata')::time < (select cutoff_time from public.delivery_settings where id) then 1 else 2 end
$$;
revoke execute on function public.first_open_delivery_date() from public, anon, authenticated;
grant execute on function public.first_open_delivery_date() to service_role;

create or replace function public.delivery_availability() returns table(delivery_date date, remaining_jars integer) language sql stable security definer set search_path = public as $$
  select d::date, case when c.cap is null then null else greatest(c.cap - public.delivery_booked_jars(d::date), 0) end
  from (select public.delivery_capacity_jars() as cap) c,
       generate_series(public.first_open_delivery_date()::timestamp, public.first_open_delivery_date()::timestamp + interval '6 days', interval '1 day') d
  order by 1
$$;
revoke execute on function public.delivery_availability() from public, anon;
grant execute on function public.delivery_availability() to authenticated, service_role;

create or replace function public.schedule_new_order() returns trigger language plpgsql security definer set search_path = public as $$
declare _first date; _cap integer; _d date;
begin
 -- One order is scheduled at a time so two customers can never take the same remaining capacity.
 perform pg_advisory_xact_lock(hashtext('kolahai-order-capacity'));
 _first := public.first_open_delivery_date();
 _cap := public.delivery_capacity_jars();
 if new.delivery_date is not null then
  if new.delivery_date < _first or new.delivery_date > _first + 6 then raise exception 'DELIVERY_DATE_CLOSED'; end if;
  if _cap is not null and public.delivery_booked_jars(new.delivery_date) + new.quantity > _cap then raise exception 'DELIVERY_DATE_FULL'; end if;
 else
  _d := _first;
  while _cap is not null and _d < _first + 30 and public.delivery_booked_jars(_d) + new.quantity > _cap loop _d := _d + 1; end loop;
  new.delivery_date := _d;
 end if;
 new.driver_id := null; new.route_id := null; new.stop_sequence := null; new.status := 'placed';
 return new;
end $$;
revoke execute on function public.schedule_new_order() from public, anon, authenticated;

-- A scheduled order can be cancelled by its customer until the cutoff time on the day before delivery.
create or replace function public.order_cancellation_open(_delivery_date date) returns boolean language sql stable security definer set search_path = public as $$
  select _delivery_date is null
    or (now() at time zone 'Asia/Kolkata') < ((_delivery_date - 1) + (select cutoff_time from public.delivery_settings where id))
$$;
revoke execute on function public.order_cancellation_open(date) from public, anon, authenticated;
grant execute on function public.order_cancellation_open(date) to service_role;

create or replace function public.cancel_order(_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare _o public.orders; _n integer;
begin
  if public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'driver') then return false; end if;
  select * into _o from public.orders where id = _id and customer_id = auth.uid() for update;
  if not found or _o.status <> 'placed' then return false; end if;
  if not public.order_cancellation_open(_o.delivery_date) then
    raise exception 'Order cancellation is no longer available because the daily order cutoff time has passed. Please contact Kolahai Blu support for assistance.';
  end if;
  update public.orders set status = 'cancelled' where id = _id and status = 'placed';
  get diagnostics _n = row_count;
  return _n > 0;
end $$;
revoke execute on function public.cancel_order(uuid) from public, anon;
grant execute on function public.cancel_order(uuid) to authenticated;

create or replace function public.my_cancellable_order_ids() returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.orders
  where customer_id = auth.uid() and status = 'placed' and public.order_cancellation_open(delivery_date)
$$;
revoke execute on function public.my_cancellable_order_ids() from public, anon;
grant execute on function public.my_cancellable_order_ids() to authenticated, service_role;