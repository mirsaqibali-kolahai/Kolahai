-- Delivery zone rules in the database. Everything rolls back: the block ends by raising its own result.
-- Expected result line:
--   ZONE_TEST zone_set=true overflow=DELIVERY_DATE_FULL rolled=true outside=DELIVERY_ZONE_UNAVAILABLE disabled=DELIVERY_ZONE_UNAVAILABLE nodriver=DELIVERY_ZONE_UNAVAILABLE reactivated=true
-- Replace :driver_email with an approved, signed-in driver who serves no zone.
do $$
declare _z uuid; _first date := public.first_open_delivery_date(); _r text := ''; _zone uuid; _date date; _c uuid := gen_random_uuid();
begin
  -- A small zone around Pulwama town whose driver's vehicle holds 5 jars.
  insert into public.delivery_zones(name, boundary, enabled, driver_email)
    values ('Zone rules fixture', '[{"lat":33.84,"lng":74.86},{"lat":33.90,"lng":74.86},{"lat":33.90,"lng":74.94},{"lat":33.84,"lng":74.94}]', true, ':driver_email') returning id into _z;
  update public.driver_emails set capacity_jars = 5, available = true where email = ':driver_email';
  insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date)
    values (_c,'Zone fixture','9876543210','Fixture address',33.87,74.90,3,9900,29700,_first) returning zone_id into _zone;
  _r := _r || ' zone_set=' || (_zone = _z)::text;
  -- The zone holds 5 jars a day: 3 more on the same day must be refused, never overbooked.
  begin
    insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,delivery_date) values (_c,'Zone fixture','9876543210','Fixture address',33.87,74.90,3,9900,29700,_first);
    _r := _r || ' overflow=ACCEPTED';
  exception when others then _r := _r || ' overflow=' || sqlerrm; end;
  -- Without a chosen day the order moves to the next day with room.
  insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise)
    values (_c,'Zone fixture','9876543210','Fixture address',33.87,74.90,3,9900,29700) returning delivery_date into _date;
  _r := _r || ' rolled=' || (_date = _first + 1)::text;
  -- Lal Chowk is outside this zone.
  begin
    insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise) values (_c,'Zone fixture','9876543210','Fixture address',34.0722,74.8096,1,9900,9900);
    _r := _r || ' outside=ACCEPTED';
  exception when others then _r := _r || ' outside=' || sqlerrm; end;
  -- A disabled zone takes no orders.
  update public.delivery_zones set enabled = false where id = _z;
  begin
    insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise) values (_c,'Zone fixture','9876543210','Fixture address',33.87,74.90,1,9900,9900);
    _r := _r || ' disabled=ACCEPTED';
  exception when others then _r := _r || ' disabled=' || sqlerrm; end;
  -- A zone without a driver is inactive even when switched on.
  update public.delivery_zones set enabled = true, driver_email = null where id = _z;
  begin
    insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise) values (_c,'Zone fixture','9876543210','Fixture address',33.87,74.90,1,9900,9900);
    _r := _r || ' nodriver=ACCEPTED';
  exception when others then _r := _r || ' nodriver=' || sqlerrm; end;
  -- With its driver back the zone takes orders again.
  update public.delivery_zones set driver_email = ':driver_email' where id = _z;
  insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise) values (_c,'Zone fixture','9876543210','Fixture address',33.87,74.90,1,9900,9900) returning zone_id into _zone;
  _r := _r || ' reactivated=' || (_zone = _z)::text;
  raise exception 'ZONE_TEST%', _r;
end $$;
