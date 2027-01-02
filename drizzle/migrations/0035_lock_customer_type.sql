-- One email, one account type: once a profile is residential or business it stays that way.
-- Runs as the role executing the statement; applies to every role, so no app path can switch an account.
CREATE FUNCTION public.profiles_customer_type_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF OLD.customer_type IS NOT NULL AND NEW.customer_type IS DISTINCT FROM OLD.customer_type THEN
    RAISE EXCEPTION 'CUSTOMER_TYPE_LOCKED' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.profiles_customer_type_lock() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER profiles_customer_type_lock
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.profiles_customer_type_lock();