-- Stage 1 (business ordering): business price tiers and the order fields they need.

CREATE TABLE public.business_pricing_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  min_jars integer NOT NULL CHECK (min_jars >= 1),
  max_jars integer CHECK (max_jars IS NULL OR max_jars >= min_jars),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise > 0 AND unit_price_paise <= 1000000),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Two active tiers may never cover the same order quantity.
CREATE FUNCTION public.business_pricing_tiers_no_overlap()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.active AND EXISTS (
    SELECT 1 FROM public.business_pricing_tiers t
    WHERE t.active AND t.id <> NEW.id
      AND t.min_jars <= coalesce(NEW.max_jars, 2147483647)
      AND NEW.min_jars <= coalesce(t.max_jars, 2147483647)
  ) THEN
    RAISE EXCEPTION 'PRICING_TIERS_OVERLAP';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.business_pricing_tiers_no_overlap() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER business_pricing_tiers_no_overlap BEFORE INSERT OR UPDATE ON public.business_pricing_tiers
FOR EACH ROW EXECUTE FUNCTION public.business_pricing_tiers_no_overlap();

INSERT INTO public.business_pricing_tiers (min_jars, max_jars, unit_price_paise) VALUES
  (1, 5, 9900),
  (6, 10, 8900),
  (11, NULL, 7900);

REVOKE ALL ON public.business_pricing_tiers FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.business_pricing_tiers TO authenticated, service_role;
ALTER TABLE public.business_pricing_tiers ENABLE ROW LEVEL SECURITY;
-- Only the admin and approved business accounts see business prices.
CREATE POLICY "Approved businesses and admin read business prices" ON public.business_pricing_tiers FOR SELECT TO authenticated USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'))
  OR (active AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.customer_type = 'business' AND p.business_approval_status = 'approved'))
);

-- The business water price per jar for one order's quantity. Database-internal.
CREATE FUNCTION public.business_unit_price_paise(_quantity integer)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _price integer;
BEGIN
  SELECT t.unit_price_paise INTO _price FROM public.business_pricing_tiers t
   WHERE t.active AND t.min_jars <= _quantity AND (t.max_jars IS NULL OR t.max_jars >= _quantity);
  IF _price IS NULL THEN RAISE EXCEPTION 'BUSINESS_PRICE_UNAVAILABLE'; END IF;
  RETURN _price;
END;
$$;
REVOKE ALL ON FUNCTION public.business_unit_price_paise(integer) FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.orders
  ADD COLUMN customer_type text CHECK (customer_type IS NULL OR customer_type IN ('residential', 'business')),
  ADD COLUMN updated_at timestamptz,
  ADD COLUMN cancellation_reason text NOT NULL DEFAULT '' CHECK (char_length(cancellation_reason) <= 300),
  ADD COLUMN cancelled_by uuid,
  ADD COLUMN refund_claimed_at timestamptz;

COMMENT ON COLUMN public.orders.customer_type IS 'Customer type when the order was booked (set by the scheduling trigger).';
COMMENT ON COLUMN public.orders.refund_claimed_at IS 'Set while one refund request is talking to Razorpay, so two requests cannot refund the same order.';

UPDATE public.orders o
   SET updated_at = greatest(o.created_at, coalesce(o.paid_at, o.created_at), coalesce(o.delivered_at, o.created_at), coalesce(o.refunded_at, o.created_at)),
       customer_type = (SELECT p.customer_type FROM public.profiles p WHERE p.user_id = o.customer_id);

ALTER TABLE public.orders ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.orders ALTER COLUMN updated_at SET NOT NULL;

CREATE FUNCTION public.orders_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.orders_set_updated_at() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER orders_set_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.orders_set_updated_at();

-- Up to 128 jars for business orders; the scheduling trigger keeps every other customer at 20.
ALTER TABLE public.orders DROP CONSTRAINT orders_quantity_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_quantity_check CHECK (quantity >= 1 AND quantity <= 128);

ALTER TABLE public.orders DROP CONSTRAINT orders_payment_method_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_method_check CHECK (payment_method = ANY (ARRAY['cod'::text, 'online'::text, 'wallet'::text]));

-- Door and online orders: paid only with a Razorpay payment. Wallet orders: always paid or refunded, never unpaid or refund_due.
ALTER TABLE public.orders DROP CONSTRAINT orders_paid_has_payment;
ALTER TABLE public.orders ADD CONSTRAINT orders_paid_has_payment CHECK (
  (payment_method <> 'wallet' AND (payment_status = 'unpaid' OR (payment_method = 'online' AND razorpay_payment_id IS NOT NULL)))
  OR (payment_method = 'wallet' AND payment_status IN ('paid', 'refunded') AND razorpay_payment_id IS NULL AND razorpay_order_id IS NULL)
);
