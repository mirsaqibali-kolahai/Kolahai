-- Extra staging rows for the restore drill and the access tests (run after seed.sql).
delete from public.addresses; delete from public.water_quality_reports; delete from storage.objects;
insert into auth.users(id,email,email_confirmed_at) values
 ('10000000-0000-0000-0000-00000000000a','cust.a@staging.test',now()),('10000000-0000-0000-0000-00000000000b','cust.b@staging.test',now()),('10000000-0000-0000-0000-00000000000d','admin@staging.test',now());
insert into public.user_roles(user_id,role) values ('10000000-0000-0000-0000-00000000000d','admin');
update public.profiles set customer_type='residential', customer_name='Customer A', phone='9000000001', address='Zone A house' where user_id='10000000-0000-0000-0000-00000000000a';
update public.profiles set customer_type='business', business_name='Shop B', contact_name='Customer B', phone='9000000002', address='Zone B shop' where user_id='10000000-0000-0000-0000-00000000000b';
insert into public.addresses(user_id,label,address,lat,lng,is_default) values
 ('10000000-0000-0000-0000-00000000000a','Home','Zone A house',34.02,74.72,true),('10000000-0000-0000-0000-00000000000b','Shop','Zone B shop',34.12,74.82,true);
insert into public.orders(id,customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,payment_method) values
 ('a0000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a','Customer A','9000000001','Zone A house',34.02,74.72,2,9900,19800,'online'),
 ('a0000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-00000000000a','Customer A','9000000001','Zone A house',34.02,74.72,1,9900,9900,'cod'),
 ('b0000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000b','Customer B','9000000002','Zone B shop',34.12,74.82,3,9900,29700,'online'),
 ('b0000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-00000000000b','Customer B','9000000002','Zone A branch',34.03,74.73,1,9900,9900,'online'),
 ('b0000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-00000000000b','Customer B','9000000002','Zone B shop',34.12,74.82,1,9900,9900,'online'),
 ('b0000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-00000000000b','Customer B','9000000002','Zone B shop',34.12,74.82,1,9900,9900,'online');
update public.orders set delivery_date=(now() at time zone 'Asia/Kolkata')::date where id::text like 'a0%' or id::text like 'b0%';
-- payments: paid, abandoned (started, never paid), refund due (paid then cancelled), refunded
update public.orders set razorpay_order_id='order_STAGpaid1', razorpay_payment_id='pay_STAGpaid1', payment_status='paid', paid_at=now() where id='a0000000-0000-0000-0000-000000000001';
update public.orders set razorpay_order_id='order_STAGabandoned' where id='b0000000-0000-0000-0000-000000000001';
update public.orders set razorpay_order_id='order_STAGrefdue', razorpay_payment_id='pay_STAGrefdue', payment_status='paid', paid_at=now() where id='b0000000-0000-0000-0000-000000000003';
update public.orders set status='cancelled' where id='b0000000-0000-0000-0000-000000000003';
update public.orders set razorpay_order_id='order_STAGrefunded', razorpay_payment_id='pay_STAGrefunded', payment_status='paid', paid_at=now() where id='b0000000-0000-0000-0000-000000000004';
update public.orders set status='cancelled' where id='b0000000-0000-0000-0000-000000000004';
update public.orders set payment_status='refunded', refunded_at=now() where id='b0000000-0000-0000-0000-000000000004';
insert into public.water_quality_reports(report_date,laboratory_name,file_path,original_filename,published,uploaded_by) values (current_date,'Staging lab','reports/staging.pdf','staging.pdf',true,'10000000-0000-0000-0000-00000000000d');
insert into storage.objects(bucket_id,name) values ('water-quality-reports','reports/staging.pdf');
-- routes for today's cycle through the real batch functions: zone A -> driver a1, zone B -> driver b2
do $$
declare _today date:=(now() at time zone 'Asia/Kolkata')::date; _t uuid; _routes jsonb;
begin
 _t:=public.begin_delivery_batch(_today);
 select jsonb_build_array(
  jsonb_build_object('driverId','00000000-0000-0000-0000-0000000000a1','orderIds',(select jsonb_agg(id order by id) from public.orders where zone_id='00000000-0000-0000-0000-00000000000a' and status='placed'),'distanceMeters',1000,'durationSeconds',0,'distanceSource','gps_estimate'),
  jsonb_build_object('driverId','00000000-0000-0000-0000-0000000000b2','orderIds',(select jsonb_agg(id order by id) from public.orders where zone_id='00000000-0000-0000-0000-00000000000b' and status='placed'),'distanceMeters',1000,'durationSeconds',0,'distanceSource','gps_estimate')) into _routes;
 perform public.finish_delivery_batch(_today,_t,_routes);
end $$;
