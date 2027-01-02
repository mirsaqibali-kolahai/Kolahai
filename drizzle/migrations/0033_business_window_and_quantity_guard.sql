-- Stage 1 (business ordering): who may book, how many jars and how far ahead, decided when the order is saved.
-- The 128-jar daily limit per vehicle is unchanged and shared by home and business orders.

CREATE OR REPLACE FUNCTION public.schedule_new_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare _first date; _cap integer; _d date; _zone uuid; _zoned boolean; _type text; _approval text; _business boolean; _last integer;
begin
 perform pg_advisory_xact_lock(hashtext('kolahai-order-capacity'));
 -- The customer type comes from the account, never from the request.
 select p.customer_type, p.business_approval_status into _type, _approval from public.profiles p where p.user_id = new.customer_id;
 _business := coalesce(_type = 'business', false);
 if _business and _approval is distinct from 'approved' then raise exception 'BUSINESS_NOT_APPROVED'; end if;
 if not _business and new.quantity > 20 then raise exception 'QUANTITY_EXCEEDS_RESIDENTIAL_LIMIT'; end if;
 if new.payment_method = 'wallet' and not _business then raise exception 'WALLET_BUSINESS_ONLY'; end if;
 new.customer_type := _type;
 -- Home customers book 7 days ahead, approved businesses 30.
 _last := case when _business then 29 else 6 end;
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
  if new.delivery_date<_first or new.delivery_date>_first+_last or public.delivery_is_holiday(new.delivery_date) then raise exception 'DELIVERY_DATE_CLOSED'; end if;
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
end $function$;

-- Delivery days for the signed-in customer: 7 for home customers, 30 for approved businesses; none for a business
-- still waiting for approval or rejected. The public 7-day calendar (delivery_availability_at) is unchanged.
CREATE FUNCTION public.delivery_availability_window(_lat double precision, _lng double precision)
RETURNS TABLE(delivery_date date, remaining_jars integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _uid uuid := (SELECT auth.uid()); _type text; _approval text; _last integer := 6;
  _first date := public.first_open_delivery_date(); _zone uuid; _cap integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'NOT_SIGNED_IN' USING ERRCODE = '42501'; END IF;
  SELECT p.customer_type, p.business_approval_status INTO _type, _approval FROM public.profiles p WHERE p.user_id = _uid;
  IF _type IS NOT DISTINCT FROM 'business' THEN
    IF _approval IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'BUSINESS_NOT_APPROVED' USING ERRCODE = '42501'; END IF;
    _last := 29;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.delivery_zones) THEN
    _cap := public.delivery_capacity_jars();
    RETURN QUERY SELECT d::date, CASE WHEN _cap IS NULL THEN NULL ELSE greatest(_cap - public.delivery_booked_jars(d::date), 0) END
      FROM generate_series(_first::timestamp, _first::timestamp + make_interval(days => _last), interval '1 day') d
      WHERE NOT public.delivery_is_holiday(d::date) ORDER BY 1;
    RETURN;
  END IF;
  IF _lat IS NULL OR _lng IS NULL THEN
    RETURN QUERY SELECT d::date, NULL::integer
      FROM generate_series(_first::timestamp, _first::timestamp + make_interval(days => _last), interval '1 day') d
      WHERE NOT public.delivery_is_holiday(d::date) ORDER BY 1;
    RETURN;
  END IF;
  SELECT z.id, z.capacity INTO _zone, _cap FROM public.delivery_zone_at(_lat, _lng) z;
  IF _zone IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT d::date, public.delivery_zone_remaining(_zone, d::date, _cap)
    FROM generate_series(_first::timestamp, _first::timestamp + make_interval(days => _last), interval '1 day') d
    WHERE NOT public.delivery_is_holiday(d::date) ORDER BY 1;
END;
$$;
REVOKE ALL ON FUNCTION public.delivery_availability_window(double precision, double precision) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delivery_availability_window(double precision, double precision) TO authenticated;
