update public.delivery_settings set cutoff_time='23:45', factory_lat=34.0631527, factory_lng=74.9424412, factory_name='Kolahai factory' where id;
truncate public.orders, public.delivery_routes, public.delivery_batches cascade;
delete from public.delivery_zones; delete from public.user_roles; delete from public.driver_emails; delete from auth.users;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','driver.a@staging.test',now()),('00000000-0000-0000-0000-0000000000b2','driver.b@staging.test',now()),('00000000-0000-0000-0000-0000000000c3','driver.c@staging.test',now());
insert into public.driver_emails(email,capacity_jars,available) values ('driver.a@staging.test',128,true),('driver.b@staging.test',128,true),('driver.c@staging.test',60,true);
insert into public.user_roles(user_id,role) select id,'driver' from auth.users on conflict do nothing;
insert into public.delivery_zones(id,name,boundary,enabled,driver_email) values
 ('00000000-0000-0000-0000-00000000000a','Zone A','[{"lat":34.00,"lng":74.70},{"lat":34.05,"lng":74.70},{"lat":34.05,"lng":74.75},{"lat":34.00,"lng":74.75}]',true,'driver.a@staging.test'),
 ('00000000-0000-0000-0000-00000000000b','Zone B','[{"lat":34.10,"lng":74.80},{"lat":34.15,"lng":74.80},{"lat":34.15,"lng":74.85},{"lat":34.10,"lng":74.85}]',true,'driver.b@staging.test'),
 ('00000000-0000-0000-0000-00000000000c','Zone C small van','[{"lat":34.20,"lng":74.90},{"lat":34.24,"lng":74.90},{"lat":34.24,"lng":74.94},{"lat":34.20,"lng":74.94}]',true,'driver.c@staging.test');
create table if not exists public.lt_results(id bigserial primary key, run text, outcome text, ms double precision, at timestamptz default clock_timestamp());
-- Staging-only helper: one checkout write, exactly the columns placeOrder sends; the order number comes from the real sequence default.
create or replace function public.lt_place(_run text,_zone int,_qty int,_explicit boolean) returns text language plpgsql as $$
declare _t timestamptz:=clock_timestamp(); _out text; _lat float8; _lng float8;
begin
 select case _zone when 0 then 34.02 when 1 then 34.12 else 34.22 end, case _zone when 0 then 74.72 when 1 then 74.82 else 74.92 end into _lat,_lng;
 begin
  insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date,payment_method)
   values (gen_random_uuid(),'Load test','9876543210','Staging',_lat,_lng,_qty,9900,_qty*9900,case when _explicit then public.first_open_delivery_date() end,'cod');
  _out:='accepted';
 exception when others then _out:=sqlerrm; end;
 insert into public.lt_results(run,outcome,ms) values(_run,_out,extract(epoch from clock_timestamp()-_t)*1000);
 return _out;
end $$;
