-- Stage 1 (business ordering): the admin's approval list and email delivery tracking.

CREATE FUNCTION public.list_business_approvals(_status text DEFAULT NULL)
RETURNS TABLE(user_id uuid, customer_number text, business_name text, contact_name text, email text, phone text, address text,
  gst_number text, monthly_consumption integer, approval_status text, approval_reason text, decided_at timestamptz, decided_by uuid,
  registered_at timestamptz, notification_id uuid, notification_status text, notification_decision text, notification_attempts integer,
  notification_error text, notification_last_attempt_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.has_role((SELECT auth.uid()), 'admin'::public.app_role) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = '42501'; END IF;
  IF _status IS NOT NULL AND _status NOT IN ('pending_approval', 'approved', 'rejected') THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
  RETURN QUERY
  SELECT p.user_id, p.customer_number, p.business_name, p.contact_name, p.email, p.phone, p.address, p.gst_number, p.monthly_consumption,
         p.business_approval_status, p.business_approval_reason, p.business_approved_at, p.business_approved_by, p.created_at,
         n.id, n.status, n.decision, n.attempt_count, n.last_error, n.last_attempt_at
  FROM public.profiles p
  LEFT JOIN LATERAL (
    SELECT x.id, x.status, x.decision, x.attempt_count, x.last_error, x.last_attempt_at
    FROM public.business_approval_notifications x WHERE x.user_id = p.user_id ORDER BY x.created_at DESC, x.id LIMIT 1) n ON true
  WHERE p.customer_type = 'business' AND (_status IS NULL OR p.business_approval_status = _status)
  ORDER BY (p.business_approval_status = 'pending_approval') DESC, p.created_at DESC, p.user_id
  LIMIT 500;
END;
$$;
REVOKE ALL ON FUNCTION public.list_business_approvals(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_business_approvals(text) TO authenticated;

-- Records one attempt to send a decision email. Server only. A sent email is never reopened.
CREATE FUNCTION public.record_business_approval_email_result(_notification_id uuid, _status text, _error text DEFAULT '')
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _current text;
BEGIN
  IF _status IS NULL OR _status NOT IN ('sent', 'failed') THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
  SELECT n.status INTO _current FROM public.business_approval_notifications n WHERE n.id = _notification_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOTIFICATION_NOT_FOUND'; END IF;
  IF _current = 'sent' THEN RETURN 'sent'; END IF;
  UPDATE public.business_approval_notifications
     SET status = _status,
         attempt_count = attempt_count + 1,
         last_attempt_at = now(),
         last_error = CASE WHEN _status = 'failed' THEN left(coalesce(_error, ''), 500) ELSE '' END,
         sent_at = CASE WHEN _status = 'sent' THEN now() ELSE NULL END
   WHERE id = _notification_id;
  RETURN _status;
END;
$$;
REVOKE ALL ON FUNCTION public.record_business_approval_email_result(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_business_approval_email_result(uuid, text, text) TO service_role;
