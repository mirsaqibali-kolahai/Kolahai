-- Run against a dedicated test account; all fixtures and setting changes roll back.
-- Replace :test_user_id with the UUID returned by lovable auth-session --create-test-user.
begin;
select 1 / case when (select cutoff_time = '23:45'::time from public.delivery_settings where id) then 1 else 0 end as default_1145pm_cutoff;
select 1 / case when not has_function_privilege('authenticated','public.finish_delivery_batch(date,uuid,jsonb)','EXECUTE') and not has_function_privilege('anon','public.begin_delivery_batch(date)','EXECUTE') then 1 else 0 end as internal_generation_is_protected;
select 1 / case when not has_table_privilege('authenticated','public.delivery_settings','UPDATE') and not has_table_privilege('authenticated','public.delivery_routes','INSERT') then 1 else 0 end as no_client_settings_or_route_writes;
update public.delivery_settings set factory_lat=34.0722,factory_lng=74.8096 where id;
insert into public.user_roles(user_id,role) values (':test_user_id'::uuid,'driver') on conflict do nothing;
insert into public.driver_emails(email,capacity_jars,available) select lower(email),4,true from auth.users where id=':test_user_id'::uuid on conflict(email) do update set capacity_jars=4,available=true;
insert into public.orders(id,customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise)
 values('10000000-0000-4000-8000-000000000001',':test_user_id','Route fixture','9876543210','Fixture address in Srinagar',34.08,74.81,2,10000,20000),
 ('10000000-0000-4000-8000-000000000002',':test_user_id','Route fixture two','9876543210','Second fixture address in Srinagar',34.09,74.82,2,10000,20000);
select 1 / case when count(*)=2 and bool_and(delivery_date > (now() at time zone 'Asia/Kolkata')::date and driver_id is null and status='placed') then 1 else 0 end as new_orders_never_same_day_or_immediately_assigned from public.orders where id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
-- Move ONLY fixtures into today's eligible cycle to exercise persistence, not the road provider.
update public.orders set delivery_date=(now() at time zone 'Asia/Kolkata')::date where id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
select public.begin_delivery_batch((now() at time zone 'Asia/Kolkata')::date);
select public.finish_delivery_batch((now() at time zone 'Asia/Kolkata')::date,
 (select generation_token from public.delivery_batches where delivery_date=(now() at time zone 'Asia/Kolkata')::date),
 jsonb_build_array(jsonb_build_object('driverId',':test_user_id','orderIds',jsonb_build_array('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'),'distanceMeters',1200,'durationSeconds',180)));
select 1 / case when count(*)=2 and min(stop_sequence)=1 and max(stop_sequence)=2 and count(distinct route_id)=1 and bool_and(driver_id=':test_user_id'::uuid) then 1 else 0 end as saved_stop_order from public.orders where id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
select 1 / case when total_jars=4 and capacity_jars=4 and factory_lat=34.0722 and factory_lng=74.8096 then 1 else 0 end as factory_start_and_capacity_persisted from public.delivery_routes where id=(select route_id from public.orders where id='10000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub',':test_user_id',true);
select 1 / case when not public.mark_delivered('10000000-0000-4000-8000-000000000002') then 1 else 0 end as driver_cannot_skip_saved_sequence;
select 1 / case when public.mark_delivered('10000000-0000-4000-8000-000000000001') then 1 else 0 end as driver_can_complete_next_stop;
reset role;
rollback;