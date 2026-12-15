-- Run against a dedicated test account; everything rolls back.
-- Replace :test_user_id with the UUID of the shared test user.
begin;
select 1 / case when not has_function_privilege('authenticated','public.delivery_capacity_jars()','EXECUTE') and has_function_privilege('authenticated','public.delivery_availability()','EXECUTE') and not has_table_privilege('authenticated','public.orders','UPDATE') then 1 else 0 end as only_availability_is_exposed;
-- Leave room for exactly two more jars on the first open day.
update public.driver_emails set available = false;
insert into public.user_roles(user_id,role) values (':test_user_id'::uuid,'driver') on conflict do nothing;
insert into public.driver_emails(email,capacity_jars,available) select lower(email), public.delivery_booked_jars(public.first_open_delivery_date()) + 2, true from auth.users where id=':test_user_id'::uuid on conflict(email) do update set capacity_jars=excluded.capacity_jars, available=true;
insert into public.orders(id,customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date)
 values('20000000-0000-4000-8000-000000000001',':test_user_id','Capacity fixture','9876543210','Fixture address in Srinagar',34.08,74.81,2,9900,19800,public.first_open_delivery_date());
select 1 / case when remaining_jars = 0 then 1 else 0 end as day_is_full from public.delivery_availability() order by delivery_date limit 1;
-- An order with no chosen day rolls to the next day with room instead of overbooking.
insert into public.orders(id,customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise)
 values('20000000-0000-4000-8000-000000000002',':test_user_id','Capacity fixture two','9876543210','Fixture address in Srinagar',34.08,74.81,1,9900,9900);
select 1 / case when delivery_date = public.first_open_delivery_date() + 1 then 1 else 0 end as full_day_never_overbooked from public.orders where id='20000000-0000-4000-8000-000000000002';
-- Choosing the full day explicitly must raise DELIVERY_DATE_FULL (run separately; it aborts the transaction).
delete from public.user_roles where user_id=':test_user_id'::uuid and role='driver';
select set_config('request.jwt.claim.sub',':test_user_id',true);
-- Cancelling before the cutoff frees the place again.
select 1 / case when public.cancel_order('20000000-0000-4000-8000-000000000001') then 1 else 0 end as cancel_before_cutoff;
select 1 / case when public.delivery_booked_jars(public.first_open_delivery_date()) = (select capacity_jars - 2 from public.driver_emails where available) then 1 else 0 end as cancelled_order_releases_capacity;
-- After the cutoff (delivery today) cancel_order must raise the cancellation-closed message.
update public.orders set delivery_date=(now() at time zone 'Asia/Kolkata')::date where id='20000000-0000-4000-8000-000000000002';
select 1 / case when not public.order_cancellation_open((now() at time zone 'Asia/Kolkata')::date) and not exists(select 1 from public.my_cancellable_order_ids() i where i='20000000-0000-4000-8000-000000000002') then 1 else 0 end as cancellation_closed_after_cutoff;
rollback;
