-- Runs real booking and route-saving rules; the fixture subtransaction always rolls back.
do $$
declare _email text; _driver uuid; _zone uuid; _customer uuid:=gen_random_uuid(); _first date:=public.first_open_delivery_date(); _today date:=(now() at time zone 'Asia/Kolkata')::date; _token uuid:=gen_random_uuid(); _ids uuid[]:='{}'; _id uuid; _date date; _error text; _route uuid;
begin
 select d.email,u.id into _email,_driver from public.driver_emails d join auth.users u on lower(u.email)=d.email join public.user_roles r on r.user_id=u.id and r.role='driver' where u.email_confirmed_at is not null order by d.email limit 1;
 if _driver is null then raise exception 'An approved driver is required for integration testing'; end if;
 begin
  update public.delivery_zones set enabled=false,driver_email=null;
  update public.driver_emails set capacity_jars=128,available=true where email=_email;
  insert into public.delivery_zones(name,boundary,enabled,driver_email) values ('GPS capacity rollback fixture','[{"lat":33.80,"lng":74.80},{"lat":33.82,"lng":74.80},{"lat":33.82,"lng":74.82},{"lat":33.80,"lng":74.82}]',true,_email) returning id into _zone;
  for i in 1..128 loop
   insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date,order_number) values (_customer,'GPS rollback fixture','9876543210','Fixture',33.81,74.81,1,9900,9900,_first,'KB-9'||floor(random()*1000000000000000)::bigint) returning id into _id;
   _ids:=array_append(_ids,_id);
  end loop;
  if public.delivery_zone_remaining(_zone,_first,128)<>0 then raise exception 'Full zone still advertises availability'; end if;
  if not exists(select 1 from public.delivery_availability_at(33.81,74.81) a where a.delivery_date=_first and a.remaining_jars=0) then raise exception 'Calendar did not close the date'; end if;
  _error:=null;
  begin
   insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date,order_number) values (_customer,'GPS rollback fixture','9876543210','Fixture',33.81,74.81,1,9900,9900,_first,'KB-9'||floor(random()*1000000000000000)::bigint);
  exception when others then _error:=sqlerrm; end;
  if _error is distinct from 'DELIVERY_DATE_FULL' then raise exception '129th order not blocked: %',_error; end if;
  insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,order_number) values (_customer,'GPS rollback fixture','9876543210','Fixture',33.81,74.81,1,9900,9900,'KB-9'||floor(random()*1000000000000000)::bigint) returning delivery_date into _date;
  if _date<>_first+1 then raise exception 'Overflow did not move to the next day'; end if;
  update public.orders set delivery_date=_today where id=any(_ids);
  update public.delivery_routes set status='cancelled' where driver_id=_driver and delivery_date=_today;
  insert into public.delivery_batches(delivery_date,status,generation_token) values (_today,'generating',_token) on conflict(delivery_date) do update set status='generating',generation_token=excluded.generation_token;
  _error:=null;
  begin
   perform public.finish_delivery_batch(_today,_token,jsonb_build_array(jsonb_build_object('driverId',_driver,'orderIds',to_jsonb(_ids||gen_random_uuid()),'distanceMeters',1000,'durationSeconds',0,'distanceSource','gps_estimate')));
  exception when others then _error:=sqlerrm; end;
  if _error is distinct from 'Invalid or duplicate stops' then raise exception '129-stop route not blocked: %',_error; end if;
  perform public.finish_delivery_batch(_today,_token,jsonb_build_array(jsonb_build_object('driverId',_driver,'orderIds',to_jsonb(_ids),'distanceMeters',1000,'durationSeconds',0,'distanceSource','gps_estimate')));
  select route_id into _route from public.orders where id=_ids[1];
  if (select count(*) from public.orders where route_id=_route and status='out_for_delivery')<>128 or (select max(stop_sequence) from public.orders where route_id=_route)<>128 then raise exception '128-stop sequence was not saved'; end if;
  if not exists(select 1 from public.delivery_routes where id=_route and distance_source='gps_estimate' and total_jars=128) then raise exception 'GPS route not labelled correctly'; end if;
  -- Multi-jar orders hit the jar ceiling before the order ceiling.
  for i in 1..64 loop
   insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date,order_number) values (_customer,'GPS rollback fixture','9876543210','Fixture',33.81,74.81,2,9900,19800,_first+2,'KB-9'||floor(random()*1000000000000000)::bigint) returning id into _id;
  end loop;
  _error:=null;
  begin
   insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date,order_number) values (_customer,'GPS rollback fixture','9876543210','Fixture',33.81,74.81,1,9900,9900,_first+2,'KB-9'||floor(random()*1000000000000000)::bigint);
  exception when others then _error:=sqlerrm; end;
  if _error is distinct from 'DELIVERY_DATE_FULL' then raise exception 'Jar-first ceiling failed'; end if;
  update public.orders set status='cancelled' where id=_id;
  if public.delivery_zone_remaining(_zone,_first+2,128)<>2 then raise exception 'Cancellation failed to release capacity'; end if;
  raise exception using errcode='ZX001',message='Fixtures rollback';
 exception when sqlstate 'ZX001' then null;
 end;
 if exists(select 1 from public.orders where customer_id=_customer) or exists(select 1 from public.delivery_zones where id=_zone) then raise exception 'Test fixtures were not rolled back'; end if;
 raise notice 'PASS: 128 bookings, 129th refused, next-day rollover, 128 saved stops, 129-stop refusal, jar-first ceiling, cancellation release; all fixtures rolled back';
end $$;
