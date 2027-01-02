-- Stage 1 (business ordering): business wallet, recharge records and the permanent transaction ledger.

CREATE TABLE public.business_wallets (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  balance_paise bigint NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.wallet_topups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  amount_paise integer NOT NULL CHECK (amount_paise >= 10000 AND amount_paise <= 5000000),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed')),
  razorpay_order_id text NOT NULL UNIQUE CHECK (razorpay_order_id ~ '^order_[A-Za-z0-9]+$'),
  razorpay_payment_id text UNIQUE,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallet_topups_paid_has_payment CHECK ((status = 'paid') = (razorpay_payment_id IS NOT NULL AND paid_at IS NOT NULL))
);
CREATE INDEX wallet_topups_user_idx ON public.wallet_topups (user_id, created_at DESC);

CREATE TABLE public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_no bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  user_id uuid NOT NULL REFERENCES public.business_wallets(user_id) ON DELETE RESTRICT,
  tx_type text NOT NULL CHECK (tx_type IN ('recharge', 'order_debit', 'cancellation_refund', 'admin_credit', 'admin_debit')),
  direction text NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  opening_balance_paise bigint NOT NULL CHECK (opening_balance_paise >= 0),
  closing_balance_paise bigint NOT NULL CHECK (closing_balance_paise >= 0),
  order_id uuid REFERENCES public.orders(id) ON DELETE RESTRICT,
  topup_id uuid REFERENCES public.wallet_topups(id) ON DELETE RESTRICT,
  razorpay_payment_id text UNIQUE,
  idempotency_key text NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 200),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallet_transactions_direction_matches_type CHECK (
    (tx_type IN ('recharge', 'cancellation_refund', 'admin_credit') AND direction = 'credit')
    OR (tx_type IN ('order_debit', 'admin_debit') AND direction = 'debit')),
  CONSTRAINT wallet_transactions_balance_math CHECK (
    (direction = 'credit' AND closing_balance_paise = opening_balance_paise + amount_paise)
    OR (direction = 'debit' AND closing_balance_paise = opening_balance_paise - amount_paise)),
  CONSTRAINT wallet_transactions_links CHECK (
    (tx_type = 'recharge' AND topup_id IS NOT NULL AND razorpay_payment_id IS NOT NULL AND order_id IS NULL)
    OR (tx_type IN ('order_debit', 'cancellation_refund') AND order_id IS NOT NULL AND topup_id IS NULL AND razorpay_payment_id IS NULL)
    OR (tx_type IN ('admin_credit', 'admin_debit') AND order_id IS NULL AND topup_id IS NULL AND razorpay_payment_id IS NULL
        AND created_by IS NOT NULL AND char_length(btrim(note)) >= 3))
);
CREATE INDEX wallet_transactions_user_idx ON public.wallet_transactions (user_id, entry_no DESC);
-- One debit and at most one refund per order; one credit per recharge.
CREATE UNIQUE INDEX wallet_transactions_order_once ON public.wallet_transactions (order_id, tx_type) WHERE order_id IS NOT NULL;
CREATE UNIQUE INDEX wallet_transactions_topup_once ON public.wallet_transactions (topup_id) WHERE topup_id IS NOT NULL;

-- No application role may write these tables, the server's service role included. Only the wallet functions write them.
REVOKE ALL ON public.business_wallets, public.wallet_topups, public.wallet_transactions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.business_wallets, public.wallet_topups, public.wallet_transactions TO authenticated, service_role;
ALTER TABLE public.business_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_topups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Business reads own wallet, admin reads all" ON public.business_wallets FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Business reads own recharges, admin reads all" ON public.wallet_topups FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Business reads own ledger, admin reads all" ON public.wallet_transactions FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));

-- Ledger entries are permanent: no change, no removal, no emptying, for any role.
CREATE FUNCTION public.block_wallet_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'WALLET_LEDGER_IMMUTABLE';
END;
$$;
REVOKE ALL ON FUNCTION public.block_wallet_ledger_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER wallet_transactions_no_update_delete BEFORE UPDATE OR DELETE ON public.wallet_transactions FOR EACH ROW EXECUTE FUNCTION public.block_wallet_ledger_mutation();
CREATE TRIGGER wallet_transactions_no_truncate BEFORE TRUNCATE ON public.wallet_transactions FOR EACH STATEMENT EXECUTE FUNCTION public.block_wallet_ledger_mutation();
CREATE TRIGGER business_wallets_no_truncate BEFORE TRUNCATE ON public.business_wallets FOR EACH STATEMENT EXECUTE FUNCTION public.block_wallet_ledger_mutation();

-- Checked when the transaction commits, so it sees the final balance and the final ledger together:
-- balance = credits - debits, and the newest entry closes on that balance.
CREATE FUNCTION public.enforce_wallet_balance_reconciliation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _balance bigint; _net bigint; _last bigint;
BEGIN
  SELECT w.balance_paise INTO _balance FROM public.business_wallets w WHERE w.user_id = NEW.user_id;
  SELECT coalesce(sum(CASE t.direction WHEN 'credit' THEN t.amount_paise ELSE -t.amount_paise END), 0) INTO _net
    FROM public.wallet_transactions t WHERE t.user_id = NEW.user_id;
  SELECT t.closing_balance_paise INTO _last FROM public.wallet_transactions t WHERE t.user_id = NEW.user_id ORDER BY t.entry_no DESC LIMIT 1;
  IF _balance IS NULL OR _balance <> _net OR coalesce(_last, 0) <> _balance THEN
    RAISE EXCEPTION 'WALLET_RECONCILIATION_MISMATCH';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_wallet_balance_reconciliation() FROM PUBLIC, anon, authenticated, service_role;
CREATE CONSTRAINT TRIGGER business_wallets_reconcile_check AFTER INSERT OR UPDATE ON public.business_wallets
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.enforce_wallet_balance_reconciliation();
CREATE CONSTRAINT TRIGGER wallet_transactions_reconcile_check AFTER INSERT ON public.wallet_transactions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.enforce_wallet_balance_reconciliation();

-- A wallet is never removed while it holds money.
CREATE FUNCTION public.business_wallets_protect_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.balance_paise <> 0 THEN RAISE EXCEPTION 'WALLET_NOT_EMPTY'; END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.business_wallets_protect_delete() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER business_wallets_protect_delete BEFORE DELETE ON public.business_wallets FOR EACH ROW EXECUTE FUNCTION public.business_wallets_protect_delete();

-- Order side, checked at commit: a wallet-paid order always has its own debit entry for the exact total,
-- a refunded one its refund entry, and a wallet order never stops being a wallet order.
CREATE FUNCTION public.enforce_wallet_order_ledger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _o public.orders; _refunds integer;
BEGIN
  SELECT * INTO _o FROM public.orders o WHERE o.id = NEW.id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF _o.payment_method <> 'wallet' THEN
    IF TG_OP = 'UPDATE' AND OLD.payment_method = 'wallet' THEN RAISE EXCEPTION 'WALLET_ORDER_LEDGER_MISSING'; END IF;
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.wallet_transactions t
                  WHERE t.order_id = _o.id AND t.tx_type = 'order_debit' AND t.user_id = _o.customer_id AND t.amount_paise = _o.total_paise) THEN
    RAISE EXCEPTION 'WALLET_ORDER_LEDGER_MISSING';
  END IF;
  SELECT count(*) INTO _refunds FROM public.wallet_transactions t
   WHERE t.order_id = _o.id AND t.tx_type = 'cancellation_refund' AND t.user_id = _o.customer_id AND t.amount_paise = _o.total_paise;
  IF (_o.payment_status = 'paid' AND (_o.status = 'cancelled' OR _refunds <> 0))
     OR (_o.payment_status = 'refunded' AND (_o.status <> 'cancelled' OR _refunds <> 1))
     OR _o.payment_status NOT IN ('paid', 'refunded') THEN
    RAISE EXCEPTION 'WALLET_ORDER_LEDGER_MISMATCH';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_wallet_order_ledger() FROM PUBLIC, anon, authenticated, service_role;
CREATE CONSTRAINT TRIGGER orders_wallet_requires_debit_ledger AFTER INSERT ON public.orders
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.payment_method = 'wallet') EXECUTE FUNCTION public.enforce_wallet_order_ledger();
CREATE CONSTRAINT TRIGGER orders_wallet_ledger_on_update AFTER UPDATE ON public.orders
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.payment_method = 'wallet' OR OLD.payment_method = 'wallet') EXECUTE FUNCTION public.enforce_wallet_order_ledger();

-- Ledger side, checked at commit: an order entry always points at a wallet order of the same customer and amount.
CREATE FUNCTION public.enforce_wallet_entry_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.orders o
                  WHERE o.id = NEW.order_id AND o.payment_method = 'wallet' AND o.customer_id = NEW.user_id AND o.total_paise = NEW.amount_paise
                    AND (NEW.tx_type = 'order_debit' OR (o.status = 'cancelled' AND o.payment_status = 'refunded'))) THEN
    RAISE EXCEPTION 'WALLET_ORDER_LEDGER_MISMATCH';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_wallet_entry_order() FROM PUBLIC, anon, authenticated, service_role;
CREATE CONSTRAINT TRIGGER wallet_transactions_order_check AFTER INSERT ON public.wallet_transactions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.order_id IS NOT NULL) EXECUTE FUNCTION public.enforce_wallet_entry_order();
