-- Holiday rules against the real booking trigger; the fixture subtransaction always rolls back.
-- Run only on the isolated staging database. Needs one admin in user_roles.
-- The test acts as that admin through request.jwt.claim.sub.
do $$ begin
 if has_function_privilege('anon','public.add_delivery_holiday(date,text)','execute')
   or has_function_privilege('anon','public.remove_delivery_holiday(date)','execute')
   or has_table_privilege('authenticated','public.delivery_holidays','insert')
   or has_table_privilege('authenticated','public.delivery_holidays','update')
   or has_table_privilege('authenticated','public.delivery_holidays','delete') then
  raise exception 'Holiday changes are not restricted to admin-checked functions';
 end if;
 if not has_function_privilege('anon','public.delivery_closed_days()','execute') then
  raise exception 'Visitors cannot read closed dates';
 end if;
end $$;
do $$
declare _admin uuid; _base date:=public.first_open_delivery_date(); _customer uuid:=gen_random_uuid(); _error text; _date date; _booked integer; _lat float8:=34.08; _lng float8:=74.81;
begin
 select user_id into _admin from public.user_roles where role='admin' limit 1;
 if _admin is null then raise exception 'An admin is required for integration testing'; end if;
 begin
  delete from public.delivery_holidays;
  _base:=public.first_open_delivery_date();
  if exists(select 1 from public.delivery_zones) then
   select (z.boundary->0->>'lat')::float8,(z.boundary->0->>'lng')::float8 into _lat,_lng from public.delivery_active_zone_rows() z limit 1;
   -- A point just inside the first corner is not guaranteed; use the zone centroid instead.
   select avg((p->>'lat')::float8),avg((p->>'lng')::float8) into _lat,_lng from public.delivery_active_zone_rows() z, jsonb_array_elements(z.boundary) p where z.id=(select id from public.delivery_active_zone_rows() order by created_at limit 1);
  end if;
  -- Only the admin may mark a holiday.
  perform set_config('request.jwt.claim.sub',_customer::text,true);
  _error:=null; begin perform public.add_delivery_holiday(_base,'Not allowed'); exception when others then _error:=sqlerrm; end;
  if _error is distinct from 'Only the owner can change holidays' then raise exception 'A non-admin marked a holiday: %',_error; end if;
  perform set_config('request.jwt.claim.sub',_admin::text,true);
  -- Today and past days cannot become holidays.
  _error:=null; begin perform public.add_delivery_holiday((now() at time zone 'Asia/Kolkata')::date,'Today'); exception when others then _error:=sqlerrm; end;
  if _error is distinct from 'Choose a day from tomorrow onward' then raise exception 'Today was accepted as a holiday: %',_error; end if;
  -- An order booked before the holiday is kept and reported.
  insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date,order_number) values (_customer,'Holiday fixture','9876543210','Fixture',_lat,_lng,1,9900,9900,_base,'KB-9'||floor(random()*1000000000000000)::bigint);
  _booked:=public.add_delivery_holiday(_base,'  Christmas ');
  if _booked<>1 then raise exception 'Already booked orders not reported: %',_booked; end if;
  if not exists(select 1 from public.orders where customer_id=_customer and delivery_date=_base and status='placed') then raise exception 'Booked order did not survive the holiday'; end if;
  if (select note from public.delivery_holidays where holiday_date=_base)<>'Christmas' then raise exception 'Holiday name not saved'; end if;
  -- The day before a holiday, the first open day is the day after it.
  if public.first_open_delivery_date()<>_base+1 then raise exception 'First open day did not skip the holiday'; end if;
  if exists(select 1 from public.delivery_availability_at(_lat,_lng) a where a.delivery_date=_base) then raise exception 'Holiday is still offered at checkout'; end if;
  if not exists(select 1 from public.delivery_availability_at(_lat,_lng) a where a.delivery_date=_base+1) then raise exception 'Next working day is not offered'; end if;
  if exists(select 1 from public.delivery_availability_at(null,null) a where a.delivery_date=_base) then raise exception 'Holiday is offered before a pin is chosen'; end if;
  if exists(select 1 from public.delivery_availability() a where a.delivery_date=_base) then raise exception 'Holiday is offered on the fleet calendar'; end if;
  if not exists(select 1 from public.delivery_closed_days() d where d=_base) then raise exception 'Closed date is not shown to visitors'; end if;
  -- Choosing the holiday is refused; an order without a chosen day lands on the next working day.
  _error:=null; begin
   insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date,order_number) values (_customer,'Holiday fixture','9876543210','Fixture',_lat,_lng,1,9900,9900,_base,'KB-9'||floor(random()*1000000000000000)::bigint);
  exception when others then _error:=sqlerrm; end;
  if _error is distinct from 'DELIVERY_DATE_CLOSED' then raise exception 'Order on a holiday not blocked: %',_error; end if;
  insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,order_number) values (_customer,'Holiday fixture','9876543210','Fixture',_lat,_lng,1,9900,9900,'KB-9'||floor(random()*1000000000000000)::bigint) returning delivery_date into _date;
  if _date<>_base+1 then raise exception 'Order without a day landed on %',_date; end if;
  -- A holiday in the middle of the week is skipped while the days around it stay open.
  perform public.add_delivery_holiday(_base+3,'Mid-week');
  if exists(select 1 from public.delivery_availability_at(_lat,_lng) a where a.delivery_date=_base+3) or not exists(select 1 from public.delivery_availability_at(_lat,_lng) a where a.delivery_date=_base+2) or not exists(select 1 from public.delivery_availability_at(_lat,_lng) a where a.delivery_date=_base+4) then raise exception 'Mid-week holiday handled wrongly'; end if;
  _error:=null; begin
   insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date,order_number) values (_customer,'Holiday fixture','9876543210','Fixture',_lat,_lng,1,9900,9900,_base+3,'KB-9'||floor(random()*1000000000000000)::bigint);
  exception when others then _error:=sqlerrm; end;
  if _error is distinct from 'DELIVERY_DATE_CLOSED' then raise exception 'Order on a mid-week holiday not blocked: %',_error; end if;
  -- Two holidays in a row are both skipped.
  perform public.add_delivery_holiday(_base+1,'Second day');
  if public.first_open_delivery_date()<>_base+2 then raise exception 'Back-to-back holidays not skipped'; end if;
  -- Reopening a day brings it back.
  perform set_config('request.jwt.claim.sub',_customer::text,true);
  _error:=null; begin perform public.remove_delivery_holiday(_base); exception when others then _error:=sqlerrm; end;
  if _error is distinct from 'Only the owner can change holidays' then raise exception 'A non-admin reopened a holiday: %',_error; end if;
  perform set_config('request.jwt.claim.sub',_admin::text,true);
  if not public.remove_delivery_holiday(_base) or not public.remove_delivery_holiday(_base+1) then raise exception 'Holiday not removed'; end if;
  if public.first_open_delivery_date()<>_base then raise exception 'Reopened day is not the first open day again'; end if;
  if exists(select 1 from public.delivery_closed_days() d where d=_base) then raise exception 'Reopened date still shown as closed'; end if;
  -- There is no arbitrary limit on consecutive holidays: skip a long closure too.
  insert into public.delivery_holidays(holiday_date,note) select _base+i,'Long closure' from generate_series(0,70) i on conflict(holiday_date) do nothing;
  if public.first_open_delivery_date()<>_base+71 then raise exception 'Long closure returned a holiday as open'; end if;
  delete from public.delivery_holidays where holiday_date between _base and _base+70;
  insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date,order_number) values (_customer,'Holiday fixture','9876543210','Fixture',_lat,_lng,1,9900,9900,_base,'KB-9'||floor(random()*1000000000000000)::bigint);
  raise exception 'ROLLBACK_FIXTURE';
 exception when others then
  if sqlerrm<>'ROLLBACK_FIXTURE' then raise; end if;
 end;
 raise notice 'holiday rules passed';
end $$;
