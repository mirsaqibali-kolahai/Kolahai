-- Stage 1 (business ordering): business profile fields and mandatory admin approval.
-- Residential profiles never carry an approval status; every business profile starts as pending_approval.

ALTER TABLE public.profiles
  ADD COLUMN gst_number text NOT NULL DEFAULT '',
  ADD COLUMN monthly_consumption integer,
  ADD COLUMN business_approval_status text,
  ADD COLUMN business_approval_reason text NOT NULL DEFAULT '',
  ADD COLUMN business_approved_at timestamptz,
  ADD COLUMN business_approved_by uuid;

-- Existing business profiles are test records: kept, and sent back for approval.
UPDATE public.profiles SET business_approval_status = 'pending_approval' WHERE customer_type = 'business';

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_gst_number_check CHECK (gst_number = '' OR gst_number ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  ADD CONSTRAINT profiles_monthly_consumption_check CHECK (monthly_consumption IS NULL OR (monthly_consumption >= 1 AND monthly_consumption <= 100000)),
  ADD CONSTRAINT profiles_business_approval_reason_check CHECK (char_length(business_approval_reason) <= 300),
  -- NULL-safe on both columns: a NULL customer type can never carry a status, a business can never lack one.
  ADD CONSTRAINT profiles_business_approval_status_check CHECK (
    (
      customer_type IS NOT NULL
      AND customer_type = 'business'
      AND business_approval_status IS NOT NULL
      AND business_approval_status IN ('pending_approval', 'approved', 'rejected')
    )
    OR
    (
      customer_type IS DISTINCT FROM 'business'
      AND business_approval_status IS NULL
    )
  );

CREATE INDEX profiles_customer_type_approval_idx ON public.profiles (customer_type, business_approval_status, created_at DESC);

-- The only identity allowed to write approval fields. Nobody can sign in as it, become it or inherit from it.
CREATE ROLE kolahai_approval_executor NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

-- Customers edit their own details only; approval fields have no write grant for any application role.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.profiles FROM PUBLIC, anon, authenticated, service_role;
GRANT UPDATE (customer_type, customer_name, business_name, contact_name, phone, address, landmark, gst_number, monthly_consumption) ON public.profiles TO authenticated;

GRANT USAGE ON SCHEMA public TO kolahai_approval_executor;
GRANT SELECT (user_id, email, customer_type, business_approval_status, business_approval_reason, business_approved_at, business_approved_by) ON public.profiles TO kolahai_approval_executor;
GRANT UPDATE (business_approval_status, business_approval_reason, business_approved_at, business_approved_by) ON public.profiles TO kolahai_approval_executor;
CREATE POLICY "Approval executor reads business profiles" ON public.profiles FOR SELECT TO kolahai_approval_executor USING (customer_type = 'business');
CREATE POLICY "Approval executor decides business profiles" ON public.profiles FOR UPDATE TO kolahai_approval_executor USING (customer_type = 'business') WITH CHECK (customer_type = 'business');

-- Runs as the role executing the statement (SECURITY INVOKER), so current_user cannot be forged with a setting.
CREATE FUNCTION public.profiles_business_approval_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  _approval_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.customer_type IS NOT NULL AND NEW.customer_type = 'business' THEN
      NEW.business_approval_status := 'pending_approval';
    ELSE
      NEW.business_approval_status := NULL;
    END IF;
    NEW.business_approval_reason := '';
    NEW.business_approved_at := NULL;
    NEW.business_approved_by := NULL;
    RETURN NEW;
  END IF;

  _approval_changed :=
    NEW.business_approval_status IS DISTINCT FROM OLD.business_approval_status
    OR NEW.business_approval_reason IS DISTINCT FROM OLD.business_approval_reason
    OR NEW.business_approved_at IS DISTINCT FROM OLD.business_approved_at
    OR NEW.business_approved_by IS DISTINCT FROM OLD.business_approved_by;

  -- 1. Approval fields supplied by anyone but the approval executor are refused before any automatic reset.
  IF _approval_changed AND current_user <> 'kolahai_approval_executor' THEN
    RAISE EXCEPTION 'BUSINESS_APPROVAL_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  -- 2. Becoming a business always starts again at pending_approval; an earlier approval is never kept.
  IF NEW.customer_type IS NOT DISTINCT FROM 'business' AND OLD.customer_type IS DISTINCT FROM 'business' THEN
    NEW.business_approval_status := 'pending_approval';
    NEW.business_approval_reason := '';
    NEW.business_approved_at := NULL;
    NEW.business_approved_by := NULL;
    RETURN NEW;
  END IF;

  -- 3. Leaving business clears the status and its details.
  IF OLD.customer_type IS NOT DISTINCT FROM 'business' AND NEW.customer_type IS DISTINCT FROM 'business' THEN
    NEW.business_approval_status := NULL;
    NEW.business_approval_reason := '';
    NEW.business_approved_at := NULL;
    NEW.business_approved_by := NULL;
    RETURN NEW;
  END IF;

  -- 4. Customer type unchanged: any approval change was already limited to the executor above.
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.profiles_business_approval_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER profiles_business_approval_guard
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.profiles_business_approval_guard();

-- Decisions: append-only history.
CREATE TABLE public.business_approval_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  previous_status text,
  new_status text NOT NULL CHECK (new_status IN ('approved', 'rejected')),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 300),
  decided_by uuid NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX business_approval_audit_user_idx ON public.business_approval_audit (user_id, decided_at DESC);
REVOKE ALL ON public.business_approval_audit FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.business_approval_audit TO authenticated, service_role;
GRANT INSERT ON public.business_approval_audit TO kolahai_approval_executor;
ALTER TABLE public.business_approval_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin reads approval history" ON public.business_approval_audit FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Approval executor records decisions" ON public.business_approval_audit FOR INSERT TO kolahai_approval_executor WITH CHECK (true);

CREATE FUNCTION public.block_approval_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_LOG_IMMUTABLE';
END;
$$;
REVOKE ALL ON FUNCTION public.block_approval_audit_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER business_approval_audit_no_update_delete BEFORE UPDATE OR DELETE ON public.business_approval_audit FOR EACH ROW EXECUTE FUNCTION public.block_approval_audit_mutation();
CREATE TRIGGER business_approval_audit_no_truncate BEFORE TRUNCATE ON public.business_approval_audit FOR EACH STATEMENT EXECUTE FUNCTION public.block_approval_audit_mutation();

-- One email per decision; delivery is tracked so a failed email can be retried.
CREATE TABLE public.business_approval_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id uuid NOT NULL UNIQUE REFERENCES public.business_approval_audit(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  recipient_email text NOT NULL CHECK (char_length(recipient_email) <= 254),
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 300),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_error text NOT NULL DEFAULT '' CHECK (char_length(last_error) <= 500),
  last_attempt_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX business_approval_notifications_user_idx ON public.business_approval_notifications (user_id, created_at DESC);
CREATE INDEX business_approval_notifications_status_idx ON public.business_approval_notifications (status, created_at);
REVOKE ALL ON public.business_approval_notifications FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.business_approval_notifications TO authenticated, service_role;
GRANT INSERT ON public.business_approval_notifications TO kolahai_approval_executor;
ALTER TABLE public.business_approval_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin reads approval emails" ON public.business_approval_notifications FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Approval executor queues emails" ON public.business_approval_notifications FOR INSERT TO kolahai_approval_executor WITH CHECK (true);

-- The signed-in admin's id, or NULL. Callable only by the approval executor.
CREATE FUNCTION public.approval_caller_admin_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN public.has_role((SELECT auth.uid()), 'admin'::public.app_role) THEN (SELECT auth.uid()) END
$$;
REVOKE ALL ON FUNCTION public.approval_caller_admin_id() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approval_caller_admin_id() TO kolahai_approval_executor;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO kolahai_approval_executor;

CREATE FUNCTION public.decide_business_approval(_user_id uuid, _decision text, _reason text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _admin uuid := public.approval_caller_admin_id();
  _p record;
  _r text := btrim(coalesce(_reason, ''));
  _audit uuid := gen_random_uuid();
  _notice uuid := gen_random_uuid();
BEGIN
  IF _admin IS NULL OR NOT public.has_role(_admin, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = '42501';
  END IF;
  IF _decision IS NULL OR _decision NOT IN ('approved', 'rejected') THEN RAISE EXCEPTION 'INVALID_DECISION'; END IF;
  IF char_length(_r) > 300 THEN RAISE EXCEPTION 'REASON_TOO_LONG'; END IF;
  SELECT p.user_id, p.email, p.customer_type, p.business_approval_status INTO _p
    FROM public.profiles p WHERE p.user_id = _user_id FOR UPDATE;
  IF NOT FOUND OR _p.customer_type IS DISTINCT FROM 'business' THEN RAISE EXCEPTION 'BUSINESS_PROFILE_NOT_FOUND'; END IF;
  IF _p.business_approval_status = _decision THEN RAISE EXCEPTION 'ALREADY_DECIDED'; END IF;
  UPDATE public.profiles
     SET business_approval_status = _decision,
         business_approval_reason = CASE WHEN _decision = 'rejected' THEN _r ELSE '' END,
         business_approved_at = now(),
         business_approved_by = _admin
   WHERE user_id = _user_id;
  INSERT INTO public.business_approval_audit (id, user_id, previous_status, new_status, reason, decided_by)
    VALUES (_audit, _user_id, _p.business_approval_status, _decision, _r, _admin);
  INSERT INTO public.business_approval_notifications (id, audit_id, user_id, recipient_email, decision, reason)
    VALUES (_notice, _audit, _user_id, _p.email, _decision, CASE WHEN _decision = 'rejected' THEN _r ELSE '' END);
  RETURN jsonb_build_object('auditId', _audit, 'notificationId', _notice, 'decision', _decision);
END;
$$;
REVOKE ALL ON FUNCTION public.decide_business_approval(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decide_business_approval(uuid, text, text) TO authenticated;

-- Hand the function to the executor, then take back everything that was only needed for the hand-over.
GRANT kolahai_approval_executor TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA public TO kolahai_approval_executor;
ALTER FUNCTION public.decide_business_approval(uuid, text, text) OWNER TO kolahai_approval_executor;
REVOKE CREATE ON SCHEMA public FROM kolahai_approval_executor;
REVOKE kolahai_approval_executor FROM CURRENT_USER;

-- Self-check: the whole migration rolls back unless the approval rules hold.
DO $$
DECLARE _owned integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE customer_type = 'business' AND business_approval_status IS DISTINCT FROM 'pending_approval') THEN
    RAISE EXCEPTION 'Existing business profiles were not set to pending_approval';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE customer_type IS DISTINCT FROM 'business' AND business_approval_status IS NOT NULL) THEN
    RAISE EXCEPTION 'A non-business profile carries an approval status';
  END IF;
  SELECT count(*) INTO _owned FROM pg_catalog.pg_proc WHERE proowner = 'kolahai_approval_executor'::regrole;
  IF _owned <> 1 OR (SELECT proowner FROM pg_catalog.pg_proc WHERE oid = 'public.decide_business_approval(uuid,text,text)'::regprocedure) <> 'kolahai_approval_executor'::regrole THEN
    RAISE EXCEPTION 'Approval executor must own exactly decide_business_approval';
  END IF;
  IF has_schema_privilege('kolahai_approval_executor', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'Approval executor must not be able to create objects';
  END IF;
  IF pg_has_role('anon', 'kolahai_approval_executor', 'MEMBER') OR pg_has_role('authenticated', 'kolahai_approval_executor', 'MEMBER')
     OR pg_has_role('service_role', 'kolahai_approval_executor', 'MEMBER') OR pg_has_role('authenticator', 'kolahai_approval_executor', 'MEMBER')
     OR pg_has_role(current_user, 'kolahai_approval_executor', 'SET') THEN
    RAISE EXCEPTION 'No application role may become the approval executor';
  END IF;
  IF has_column_privilege('authenticated', 'public.profiles', 'business_approval_status', 'UPDATE')
     OR has_column_privilege('service_role', 'public.profiles', 'business_approval_status', 'UPDATE')
     OR has_table_privilege('service_role', 'public.profiles', 'INSERT') THEN
    RAISE EXCEPTION 'Approval fields must not be writable by application roles';
  END IF;
END $$;
