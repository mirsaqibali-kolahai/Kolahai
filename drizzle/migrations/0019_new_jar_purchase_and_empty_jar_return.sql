ALTER TABLE public.delivery_settings
  ADD COLUMN new_jar_price_paise integer
  CONSTRAINT delivery_settings_new_jar_price_check CHECK (new_jar_price_paise IS NULL OR (new_jar_price_paise > 0 AND new_jar_price_paise <= 1000000));
COMMENT ON COLUMN public.delivery_settings.new_jar_price_paise IS 'Selling price of one new empty 20 L jar, set by the admin. NULL means new jars are not offered.';
GRANT SELECT (new_jar_price_paise) ON public.delivery_settings TO authenticated;

ALTER TABLE public.orders
  ADD COLUMN new_jar_quantity integer NOT NULL DEFAULT 0,
  ADD COLUMN new_jar_unit_price_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN empties_collected integer;
COMMENT ON COLUMN public.orders.quantity IS 'Filled 20 L jars delivered on this order: refills plus new jars.';
COMMENT ON COLUMN public.orders.new_jar_quantity IS 'How many of the delivered jars are newly purchased jars; the rest are refills that each need an empty jar back.';
COMMENT ON COLUMN public.orders.new_jar_unit_price_paise IS 'New jar price copied from settings when the order was placed; 0 on refill-only orders.';
COMMENT ON COLUMN public.orders.empties_collected IS 'Empty jars the driver actually collected at delivery; NULL when not recorded.';
ALTER TABLE public.orders
  ADD CONSTRAINT orders_new_jar_quantity_check CHECK (new_jar_quantity >= 0 AND new_jar_quantity <= quantity),
  ADD CONSTRAINT orders_new_jar_price_check CHECK (new_jar_unit_price_paise >= 0 AND ((new_jar_quantity = 0) = (new_jar_unit_price_paise = 0))),
  ADD CONSTRAINT orders_total_matches_breakdown CHECK (total_paise = quantity * unit_price_paise + new_jar_quantity * new_jar_unit_price_paise),
  ADD CONSTRAINT orders_empties_collected_check CHECK (empties_collected IS NULL OR (empties_collected >= 0 AND empties_collected <= 100));
GRANT SELECT (new_jar_quantity, new_jar_unit_price_paise, empties_collected) ON public.orders TO authenticated;

CREATE FUNCTION public.save_new_jar_price(_price_paise integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NOT public.has_role((select auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Only the admin can set the new jar price' USING errcode = '42501';
  END IF;
  IF _price_paise IS NOT NULL AND (_price_paise <= 0 OR _price_paise > 1000000) THEN
    RAISE EXCEPTION 'NEW_JAR_PRICE_INVALID';
  END IF;
  UPDATE public.delivery_settings SET new_jar_price_paise = _price_paise, updated_at = now() WHERE id = true;
END;
$function$;
REVOKE ALL ON FUNCTION public.save_new_jar_price(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_new_jar_price(integer) TO authenticated;

-- Same rules as before; the optional second value records the empty jars collected.
DROP FUNCTION public.mark_delivered(uuid);
CREATE FUNCTION public.mark_delivered(_id uuid, _empties integer DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare _o public.orders; _n integer;
begin
 if _empties is not null and (_empties < 0 or _empties > 100) then raise exception 'EMPTIES_INVALID'; end if;
 select * into _o from public.orders where id=_id for update;
 if not found or _o.status<>'out_for_delivery' then return false; end if;
 if not (public.has_role(auth.uid(),'admin') or (_o.driver_id=auth.uid() and public.has_role(auth.uid(),'driver'))) then return false; end if;
 if _o.delivery_date > (now() at time zone 'Asia/Kolkata')::date then return false; end if;
 if _o.route_id is not null and not public.has_role(auth.uid(),'admin') and exists(select 1 from public.orders where route_id=_o.route_id and stop_sequence<_o.stop_sequence and status='out_for_delivery') then return false; end if;
 update public.orders set status='delivered',delivered_at=now(),empties_collected=_empties where id=_id;
 get diagnostics _n=row_count;
 update public.delivery_routes set status='completed' where id=_o.route_id and not exists(select 1 from public.orders where route_id=_o.route_id and status='out_for_delivery');
 return _n>0;
end $function$;
REVOKE ALL ON FUNCTION public.mark_delivered(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_delivered(uuid, integer) TO authenticated;

DROP FUNCTION public.delivery_cycle_summaries();
CREATE FUNCTION public.delivery_cycle_summaries()
RETURNS TABLE(delivery_date date, total_orders integer, confirmed_orders integer, scheduled_orders integer, on_the_way_orders integer, delivered_orders integer, cancelled_orders integer, jars integer, new_jars integer, empties_expected integer)
LANGUAGE sql STABLE SET search_path TO '' AS $function$
  select o.delivery_date,
         count(*)::integer,
         (count(*) filter (where o.status <> 'cancelled'))::integer,
         (count(*) filter (where o.status = 'placed'))::integer,
         (count(*) filter (where o.status = 'out_for_delivery'))::integer,
         (count(*) filter (where o.status = 'delivered'))::integer,
         (count(*) filter (where o.status = 'cancelled'))::integer,
         coalesce(sum(o.quantity) filter (where o.status <> 'cancelled'), 0)::integer,
         coalesce(sum(o.new_jar_quantity) filter (where o.status <> 'cancelled'), 0)::integer,
         coalesce(sum(o.quantity - o.new_jar_quantity) filter (where o.status <> 'cancelled'), 0)::integer
  from public.orders o
  group by o.delivery_date
  order by o.delivery_date desc nulls last
$function$;
REVOKE ALL ON FUNCTION public.delivery_cycle_summaries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_cycle_summaries() TO authenticated;