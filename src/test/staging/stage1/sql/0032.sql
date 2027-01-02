-- Stage 1 (business ordering): the only functions that move wallet money, and the cancellation rules.

-- Single writer of wallet balances and ledger entries. Database-internal: no role may call it directly.
CREATE FUNCTION public.wallet_post_entry(_user_id uuid, _direction text, _tx_type text, _amount_paise integer, _idempotency_key text,
  _order_id uuid, _topup_id uuid, _razorpay_payment_id text, _note text, _created_by uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _balance bigint; _new bigint; _e public.wallet_transactions; _n text := btrim(coalesce(_note, ''));
BEGIN
  IF _user_id IS NULL OR _amount_paise IS NULL OR _amount_paise <= 0 OR coalesce(btrim(_idempotency_key), '') = ''
     OR _direction IS NULL OR _direction NOT IN ('credit', 'debit') THEN
    RAISE EXCEPTION 'WALLET_INVALID_ENTRY';
  END IF;
  INSERT INTO public.business_wallets (user_id) VALUES (_user_id) ON CONFLICT (user_id) DO NOTHING;
  -- Every change to one wallet waits here for the one before it.
  SELECT w.balance_paise INTO _balance FROM public.business_wallets w WHERE w.user_id = _user_id FOR UPDATE;

  SELECT * INTO _e FROM public.wallet_transactions t
   WHERE t.idempotency_key = _idempotency_key
      OR (_razorpay_payment_id IS NOT NULL AND t.razorpay_payment_id = _razorpay_payment_id)
      OR (_topup_id IS NOT NULL AND t.topup_id = _topup_id)
      OR (_order_id IS NOT NULL AND t.order_id = _order_id AND t.tx_type = _tx_type)
   ORDER BY t.entry_no LIMIT 1;
  IF FOUND THEN
    -- A repeat is accepted only when it is the very same entry; anything else is a consistency error.
    IF _e.user_id = _user_id AND _e.amount_paise = _amount_paise AND _e.tx_type = _tx_type AND _e.direction = _direction
       AND _e.idempotency_key = _idempotency_key
       AND _e.razorpay_payment_id IS NOT DISTINCT FROM _razorpay_payment_id
       AND _e.order_id IS NOT DISTINCT FROM _order_id
       AND _e.topup_id IS NOT DISTINCT FROM _topup_id THEN
      RETURN jsonb_build_object('applied', false, 'alreadyProcessed', true, 'balancePaise', _balance);
    END IF;
    RAISE EXCEPTION 'WALLET_PAYMENT_IDENTITY_MISMATCH';
  END IF;

  IF _direction = 'debit' AND _balance < _amount_paise THEN RAISE EXCEPTION 'INSUFFICIENT_WALLET_BALANCE'; END IF;
  _new := CASE WHEN _direction = 'credit' THEN _balance + _amount_paise ELSE _balance - _amount_paise END;
  BEGIN
    INSERT INTO public.wallet_transactions (user_id, tx_type, direction, amount_paise, opening_balance_paise, closing_balance_paise,
      order_id, topup_id, razorpay_payment_id, idempotency_key, note, created_by)
    VALUES (_user_id, _tx_type, _direction, _amount_paise, _balance, _new, _order_id, _topup_id, _razorpay_payment_id, _idempotency_key, _n, _created_by);
  EXCEPTION WHEN unique_violation THEN
    -- The same key, payment, recharge or order was just used on another wallet.
    RAISE EXCEPTION 'WALLET_PAYMENT_IDENTITY_MISMATCH';
  END;
  UPDATE public.business_wallets SET balance_paise = _new, updated_at = now() WHERE user_id = _user_id;
  RETURN jsonb_build_object('applied', true, 'alreadyProcessed', false, 'balancePaise', _new);
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_post_entry(uuid, text, text, integer, text, uuid, uuid, text, text, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.credit_wallet_atomic(_user_id uuid, _tx_type text, _amount_paise integer, _idempotency_key text,
  _order_id uuid DEFAULT NULL, _topup_id uuid DEFAULT NULL, _razorpay_payment_id text DEFAULT NULL, _note text DEFAULT '', _created_by uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _tx_type IS NULL OR _tx_type NOT IN ('recharge', 'cancellation_refund', 'admin_credit') THEN RAISE EXCEPTION 'WALLET_INVALID_ENTRY'; END IF;
  RETURN public.wallet_post_entry(_user_id, 'credit', _tx_type, _amount_paise, _idempotency_key, _order_id, _topup_id, _razorpay_payment_id, _note, _created_by);
END;
$$;
REVOKE ALL ON FUNCTION public.credit_wallet_atomic(uuid, text, integer, text, uuid, uuid, text, text, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.debit_wallet_atomic(_user_id uuid, _tx_type text, _amount_paise integer, _idempotency_key text,
  _order_id uuid DEFAULT NULL, _note text DEFAULT '', _created_by uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _tx_type IS NULL OR _tx_type NOT IN ('order_debit', 'admin_debit') THEN RAISE EXCEPTION 'WALLET_INVALID_ENTRY'; END IF;
  RETURN public.wallet_post_entry(_user_id, 'debit', _tx_type, _amount_paise, _idempotency_key, _order_id, NULL, NULL, _note, _created_by);
END;
$$;
REVOKE ALL ON FUNCTION public.debit_wallet_atomic(uuid, text, integer, text, uuid, text, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Records a recharge the server has just opened at Razorpay. Server only; approved business accounts only.
CREATE FUNCTION public.register_wallet_topup(_user_id uuid, _amount_paise integer, _razorpay_order_id text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _id uuid := gen_random_uuid();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = _user_id AND p.customer_type = 'business' AND p.business_approval_status = 'approved') THEN
    RAISE EXCEPTION 'BUSINESS_NOT_APPROVED';
  END IF;
  IF _amount_paise IS NULL OR _amount_paise < 10000 OR _amount_paise > 5000000 THEN RAISE EXCEPTION 'TOPUP_AMOUNT_INVALID'; END IF;
  INSERT INTO public.wallet_topups (id, user_id, amount_paise, razorpay_order_id) VALUES (_id, _user_id, _amount_paise, _razorpay_order_id);
  RETURN _id;
END;
$$;
REVOKE ALL ON FUNCTION public.register_wallet_topup(uuid, integer, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_wallet_topup(uuid, integer, text) TO service_role;

-- Credits a recharge once the server has re-read the payment at Razorpay. Two calls for one payment wait on the
-- recharge row: the first credits, the second finds the very same credit and reports it as already done.
CREATE FUNCTION public.confirm_wallet_topup_atomic(_topup_id uuid, _razorpay_payment_id text, _razorpay_order_id text, _amount_paise integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _t public.wallet_topups; _e public.wallet_transactions; _result jsonb; _balance bigint;
BEGIN
  IF coalesce(_razorpay_payment_id, '') !~ '^pay_[A-Za-z0-9]+$' THEN RAISE EXCEPTION 'TOPUP_MISMATCH'; END IF;
  SELECT * INTO _t FROM public.wallet_topups t WHERE t.id = _topup_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TOPUP_NOT_FOUND'; END IF;
  IF _t.razorpay_order_id IS DISTINCT FROM _razorpay_order_id OR _t.amount_paise IS DISTINCT FROM _amount_paise OR _t.currency <> 'INR' THEN
    RAISE EXCEPTION 'TOPUP_MISMATCH';
  END IF;
  IF _t.status = 'paid' THEN
    IF _t.razorpay_payment_id IS DISTINCT FROM _razorpay_payment_id THEN RAISE EXCEPTION 'PAYMENT_ID_MISMATCH'; END IF;
    SELECT * INTO _e FROM public.wallet_transactions x WHERE x.topup_id = _topup_id;
    IF NOT FOUND OR _e.user_id <> _t.user_id OR _e.amount_paise <> _t.amount_paise OR _e.tx_type <> 'recharge' OR _e.direction <> 'credit'
       OR _e.razorpay_payment_id IS DISTINCT FROM _razorpay_payment_id OR _e.idempotency_key <> 'topup:' || _razorpay_payment_id THEN
      RAISE EXCEPTION 'FINANCIAL_CONSISTENCY_ERROR';
    END IF;
    SELECT w.balance_paise INTO _balance FROM public.business_wallets w WHERE w.user_id = _t.user_id;
    RETURN jsonb_build_object('credited', false, 'alreadyProcessed', true, 'balancePaise', _balance);
  END IF;
  BEGIN
    UPDATE public.wallet_topups SET status = 'paid', razorpay_payment_id = _razorpay_payment_id, paid_at = now() WHERE id = _topup_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'PAYMENT_ID_MISMATCH';
  END;
  _result := public.wallet_post_entry(_t.user_id, 'credit', 'recharge', _t.amount_paise, 'topup:' || _razorpay_payment_id, NULL, _topup_id,
    _razorpay_payment_id, 'Wallet recharge', _t.user_id);
  IF NOT (_result->>'applied')::boolean THEN RAISE EXCEPTION 'FINANCIAL_CONSISTENCY_ERROR'; END IF;
  RETURN jsonb_build_object('credited', true, 'alreadyProcessed', false, 'balancePaise', (_result->>'balancePaise')::bigint);
END;
$$;
REVOKE ALL ON FUNCTION public.confirm_wallet_topup_atomic(uuid, text, text, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_wallet_topup_atomic(uuid, text, text, integer) TO service_role;

-- Books a wallet order: the order row (zone, date, holiday, quantity and 128-jar checks run in its trigger), the wallet
-- debit and the ledger entry are one transaction, so they all happen or none does. Prices are worked out here.
CREATE FUNCTION public.place_wallet_order(_order jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _uid uuid := (_order->>'customer_id')::uuid;
  _qty integer := (_order->>'quantity')::integer;
  _new integer := coalesce((_order->>'new_jar_quantity')::integer, 0);
  _unit integer; _jar integer := 0; _total integer; _o public.orders;
BEGIN
  IF _uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = _uid AND p.customer_type = 'business' AND p.business_approval_status = 'approved') THEN
    RAISE EXCEPTION 'BUSINESS_NOT_APPROVED';
  END IF;
  IF _qty IS NULL OR _qty < 1 OR _qty > 128 OR _new < 0 OR _new > _qty THEN RAISE EXCEPTION 'ORDER_QUANTITY_INVALID'; END IF;
  _unit := public.business_unit_price_paise(_qty);
  IF _new > 0 THEN
    SELECT s.new_jar_price_paise INTO _jar FROM public.delivery_settings s WHERE s.id IS TRUE;
    IF _jar IS NULL THEN RAISE EXCEPTION 'NEW_JAR_PRICE_UNAVAILABLE'; END IF;
  END IF;
  -- The customer confirmed these prices; a price that changed since must be confirmed again.
  IF (_order->>'unit_price_paise')::integer IS DISTINCT FROM _unit
     OR coalesce((_order->>'new_jar_unit_price_paise')::integer, 0) IS DISTINCT FROM _jar THEN
    RAISE EXCEPTION 'PRICE_CHANGED';
  END IF;
  _total := _qty * _unit + _new * _jar;
  INSERT INTO public.orders (customer_id, customer_name, phone, address, locality, pin_code, city, formatted_address, place_id, address_components,
    landmark, lat, lng, quantity, unit_price_paise, new_jar_quantity, new_jar_unit_price_paise, total_paise, status,
    payment_method, payment_status, paid_at, delivery_date)
  VALUES (_uid, _order->>'customer_name', _order->>'phone', _order->>'address', coalesce(_order->>'locality', ''), coalesce(_order->>'pin_code', ''),
    coalesce(_order->>'city', ''), coalesce(_order->>'formatted_address', ''), _order->>'place_id', _order->'address_components',
    coalesce(_order->>'landmark', ''), (_order->>'lat')::double precision, (_order->>'lng')::double precision, _qty, _unit, _new, _jar, _total, 'placed',
    'wallet', 'paid', now(), (_order->>'delivery_date')::date)
  RETURNING * INTO _o;
  PERFORM public.wallet_post_entry(_uid, 'debit', 'order_debit', _total, 'order_debit:' || _o.id, _o.id, NULL, NULL, 'Order ' || _o.order_number, _uid);
  RETURN jsonb_build_object('id', _o.id, 'order_number', _o.order_number, 'delivery_date', _o.delivery_date, 'quantity', _o.quantity, 'total_paise', _o.total_paise);
END;
$$;
REVOKE ALL ON FUNCTION public.place_wallet_order(jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.place_wallet_order(jsonb) TO service_role;

-- Admin credit or debit on an approved business wallet, always with a written reason.
CREATE FUNCTION public.admin_adjust_wallet(_user_id uuid, _direction text, _amount_paise integer, _note text, _idempotency_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _admin uuid := (SELECT auth.uid()); _n text := btrim(coalesce(_note, ''));
BEGIN
  IF _admin IS NULL OR NOT public.has_role(_admin, 'admin'::public.app_role) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = '42501'; END IF;
  IF _direction IS NULL OR _direction NOT IN ('credit', 'debit') THEN RAISE EXCEPTION 'WALLET_INVALID_ENTRY'; END IF;
  IF char_length(_n) < 3 OR char_length(_n) > 300 THEN RAISE EXCEPTION 'WALLET_NOTE_REQUIRED'; END IF;
  IF _amount_paise IS NULL OR _amount_paise <= 0 OR _amount_paise > 5000000 THEN RAISE EXCEPTION 'WALLET_AMOUNT_INVALID'; END IF;
  IF coalesce(btrim(_idempotency_key), '') = '' OR char_length(_idempotency_key) > 100 THEN RAISE EXCEPTION 'WALLET_INVALID_ENTRY'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = _user_id AND p.customer_type = 'business' AND p.business_approval_status = 'approved') THEN
    RAISE EXCEPTION 'BUSINESS_NOT_APPROVED';
  END IF;
  RETURN public.wallet_post_entry(_user_id, _direction, CASE _direction WHEN 'credit' THEN 'admin_credit' ELSE 'admin_debit' END, _amount_paise,
    'admin:' || _idempotency_key, NULL, NULL, NULL, _n, _admin);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_adjust_wallet(uuid, text, integer, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, text, integer, text, text) TO authenticated;

-- Every wallet whose balance does not equal its ledger. Expected result: no rows. Admin only.
CREATE FUNCTION public.wallet_reconciliation_check()
RETURNS TABLE(user_id uuid, balance_paise bigint, ledger_net_paise bigint, last_closing_paise bigint, entries bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.has_role((SELECT auth.uid()), 'admin'::public.app_role) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT w.user_id, w.balance_paise, l.net, l.last_closing, l.entries
  FROM public.business_wallets w
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(CASE t.direction WHEN 'credit' THEN t.amount_paise ELSE -t.amount_paise END), 0)::bigint AS net,
           coalesce((array_agg(t.closing_balance_paise ORDER BY t.entry_no DESC))[1], 0)::bigint AS last_closing,
           count(*)::bigint AS entries
    FROM public.wallet_transactions t WHERE t.user_id = w.user_id) l
  WHERE w.balance_paise <> l.net OR w.balance_paise <> l.last_closing
  UNION ALL
  SELECT t.user_id, NULL::bigint, sum(CASE t.direction WHEN 'credit' THEN t.amount_paise ELSE -t.amount_paise END)::bigint, NULL::bigint, count(*)::bigint
  FROM public.wallet_transactions t
  WHERE NOT EXISTS (SELECT 1 FROM public.business_wallets w WHERE w.user_id = t.user_id)
  GROUP BY t.user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_reconciliation_check() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.wallet_reconciliation_check() TO authenticated;

-- Cancellation. Before every update of an order:
--  * a wallet order's customer, amounts, payment method and delivery date can never be changed;
--  * cancelling a wallet order is refused once the cutoff on the night before delivery has passed, whoever asks;
--  * before the cutoff it becomes refunded, and the wallet is credited in the same transaction (trigger below);
--  * door and online orders keep the existing rule: paid and cancelled means a refund is due.
CREATE OR REPLACE FUNCTION public.orders_payment_on_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.payment_method = 'wallet' THEN
    IF NEW.payment_method IS DISTINCT FROM 'wallet' OR NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.total_paise IS DISTINCT FROM OLD.total_paise
       OR NEW.quantity IS DISTINCT FROM OLD.quantity OR NEW.unit_price_paise IS DISTINCT FROM OLD.unit_price_paise
       OR NEW.new_jar_quantity IS DISTINCT FROM OLD.new_jar_quantity OR NEW.new_jar_unit_price_paise IS DISTINCT FROM OLD.new_jar_unit_price_paise
       OR NEW.delivery_date IS DISTINCT FROM OLD.delivery_date THEN
      RAISE EXCEPTION 'WALLET_ORDER_LOCKED';
    END IF;
    IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
      IF OLD.payment_status <> 'paid' OR NOT public.order_cancellation_open(OLD.delivery_date) THEN
        RAISE EXCEPTION 'WALLET_REFUND_CUTOFF_PASSED';
      END IF;
      NEW.payment_status := 'refunded';
      NEW.refunded_at := now();
    ELSIF NEW.payment_status IS DISTINCT FROM OLD.payment_status OR (OLD.status = 'cancelled' AND NEW.status <> 'cancelled') THEN
      RAISE EXCEPTION 'WALLET_ORDER_LOCKED';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.payment_method = 'wallet' THEN RAISE EXCEPTION 'WALLET_ORDER_LOCKED'; END IF;
  IF NEW.status = 'cancelled' AND NEW.payment_status = 'paid' THEN
    NEW.payment_status := 'refund_due';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.orders_payment_on_cancel() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.orders_wallet_refund_on_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Checked again here, so a refund can never be written after the cutoff even if the rule above were changed.
  IF NOT public.order_cancellation_open(OLD.delivery_date) THEN RAISE EXCEPTION 'WALLET_REFUND_CUTOFF_PASSED'; END IF;
  PERFORM public.wallet_post_entry(NEW.customer_id, 'credit', 'cancellation_refund', NEW.total_paise, 'refund:' || NEW.id, NEW.id, NULL, NULL,
    'Order cancelled: ' || NEW.order_number, (SELECT auth.uid()));
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.orders_wallet_refund_on_cancel() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER orders_wallet_refund_on_cancel AFTER UPDATE ON public.orders FOR EACH ROW
  WHEN (NEW.payment_method = 'wallet' AND NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION public.orders_wallet_refund_on_cancel();

-- Customer cancellation: unchanged cutoff rule for home and business customers; now also records who cancelled.
CREATE OR REPLACE FUNCTION public.cancel_order(_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare _o public.orders; _n integer;
begin
  if public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'driver') then return false; end if;
  select * into _o from public.orders where id = _id and customer_id = auth.uid() for update;
  if not found or _o.status <> 'placed' then return false; end if;
  if not public.order_cancellation_open(_o.delivery_date) then
    raise exception 'Order cancellation is no longer available because the daily order cutoff time has passed. Please contact Kolahai Blu support for assistance.';
  end if;
  update public.orders set status = 'cancelled', cancelled_by = auth.uid() where id = _id and status = 'placed';
  get diagnostics _n = row_count;
  return _n > 0;
end $function$;

-- Admin cancellation. After the cutoff: never for wallet orders; door and online orders only with a written reason.
CREATE OR REPLACE FUNCTION public.admin_cancel_order(_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare _o public.orders; _n integer;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can cancel this order'; end if;
  select * into _o from public.orders where id = _id for update;
  if not found or _o.status not in ('placed', 'out_for_delivery') then return false; end if;
  if not public.order_cancellation_open(_o.delivery_date) then
    if _o.payment_method = 'wallet' then raise exception 'WALLET_REFUND_CUTOFF_PASSED'; end if;
    raise exception 'ADMIN_CANCEL_REASON_REQUIRED';
  end if;
  update public.orders set status = 'cancelled', cancelled_by = auth.uid() where id = _id and status in ('placed', 'out_for_delivery');
  get diagnostics _n = row_count;
  return _n > 0;
end $function$;

CREATE FUNCTION public.admin_cancel_order_with_reason(_id uuid, _reason text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _o public.orders; _n integer; _r text := btrim(coalesce(_reason, ''));
BEGIN
  IF NOT public.has_role((SELECT auth.uid()), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Only the owner can cancel this order'; END IF;
  IF char_length(_r) < 3 OR char_length(_r) > 300 THEN RAISE EXCEPTION 'ADMIN_CANCEL_REASON_REQUIRED'; END IF;
  SELECT * INTO _o FROM public.orders o WHERE o.id = _id FOR UPDATE;
  IF NOT FOUND OR _o.status NOT IN ('placed', 'out_for_delivery') THEN RETURN false; END IF;
  IF _o.payment_method = 'wallet' AND NOT public.order_cancellation_open(_o.delivery_date) THEN RAISE EXCEPTION 'WALLET_REFUND_CUTOFF_PASSED'; END IF;
  UPDATE public.orders SET status = 'cancelled', cancellation_reason = _r, cancelled_by = (SELECT auth.uid())
   WHERE id = _id AND status IN ('placed', 'out_for_delivery');
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_cancel_order_with_reason(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_cancel_order_with_reason(uuid, text) TO authenticated;
