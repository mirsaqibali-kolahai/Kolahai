ALTER TABLE public.orders
  ADD COLUMN payment_method text NOT NULL DEFAULT 'cod',
  ADD COLUMN payment_status text NOT NULL DEFAULT 'unpaid',
  ADD COLUMN razorpay_order_id text,
  ADD COLUMN razorpay_payment_id text,
  ADD COLUMN refunded_at timestamptz,
  ADD CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('cod', 'online')),
  ADD CONSTRAINT orders_payment_status_check CHECK (payment_status IN ('unpaid', 'paid', 'refund_due', 'refunded')),
  ADD CONSTRAINT orders_paid_has_payment CHECK (payment_status = 'unpaid' OR razorpay_payment_id IS NOT NULL);

COMMENT ON COLUMN public.orders.paid_at IS 'When the online payment was confirmed with Razorpay; null for orders paid to the driver';

CREATE UNIQUE INDEX orders_razorpay_order_id_key ON public.orders (razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;

-- A paid order that is cancelled (in either order of events) is owed a refund.
CREATE FUNCTION public.orders_payment_on_cancel()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
BEGIN
  IF NEW.status = 'cancelled' AND NEW.payment_status = 'paid' THEN
    NEW.payment_status := 'refund_due';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.orders_payment_on_cancel() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER orders_payment_on_cancel
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_payment_on_cancel();

DROP FUNCTION public.delivery_cycle_summaries();
CREATE FUNCTION public.delivery_cycle_summaries()
RETURNS TABLE(delivery_date date, total_orders integer, confirmed_orders integer, scheduled_orders integer, on_the_way_orders integer, delivered_orders integer, cancelled_orders integer, jars integer, new_jars integer, empties_expected integer, online_paid_paise bigint, online_paid_orders integer, door_due_paise bigint, refund_due_orders integer)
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
         coalesce(sum(o.quantity - o.new_jar_quantity) filter (where o.status <> 'cancelled'), 0)::integer,
         coalesce(sum(o.total_paise) filter (where o.payment_status = 'paid'), 0)::bigint,
         (count(*) filter (where o.payment_status = 'paid'))::integer,
         coalesce(sum(o.total_paise) filter (where o.status <> 'cancelled' and o.payment_status = 'unpaid'), 0)::bigint,
         (count(*) filter (where o.payment_status = 'refund_due'))::integer
  from public.orders o
  group by o.delivery_date
  order by o.delivery_date desc nulls last
$function$;
REVOKE ALL ON FUNCTION public.delivery_cycle_summaries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_cycle_summaries() TO authenticated;