CREATE INDEX IF NOT EXISTS orders_delivery_date_number_idx ON public.orders (delivery_date, order_number);

CREATE OR REPLACE FUNCTION public.delivery_cycle_clock()
RETURNS TABLE(active_date date, today date, closes_at timestamptz, server_now timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  select d.active_date,
         (now() at time zone 'Asia/Kolkata')::date,
         ((d.active_date - 1) + s.cutoff_time) at time zone 'Asia/Kolkata',
         now()
  from (select public.first_open_delivery_date() as active_date) d
  cross join public.delivery_settings s
  where s.id is true
    and public.has_role((select auth.uid()), 'admin'::public.app_role)
$$;
REVOKE ALL ON FUNCTION public.delivery_cycle_clock() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_cycle_clock() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delivery_cycle_summaries()
RETURNS TABLE(delivery_date date, total_orders integer, confirmed_orders integer, scheduled_orders integer, on_the_way_orders integer, delivered_orders integer, cancelled_orders integer, jars integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  select o.delivery_date,
         count(*)::integer,
         (count(*) filter (where o.status <> 'cancelled'))::integer,
         (count(*) filter (where o.status = 'placed'))::integer,
         (count(*) filter (where o.status = 'out_for_delivery'))::integer,
         (count(*) filter (where o.status = 'delivered'))::integer,
         (count(*) filter (where o.status = 'cancelled'))::integer,
         coalesce(sum(o.quantity) filter (where o.status <> 'cancelled'), 0)::integer
  from public.orders o
  group by o.delivery_date
  order by o.delivery_date desc nulls last
$$;
REVOKE ALL ON FUNCTION public.delivery_cycle_summaries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_cycle_summaries() TO authenticated, service_role;

ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;