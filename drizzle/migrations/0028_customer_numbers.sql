CREATE SEQUENCE public.customer_number_seq AS bigint;

CREATE FUNCTION public.next_customer_number()
RETURNS text
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
declare _n bigint := nextval('public.customer_number_seq');
begin
  -- Six digits while they fit; longer numbers are never cut short.
  return 'KC-' || case when _n < 1000000 then lpad(_n::text, 6, '0') else _n::text end;
end $$;

REVOKE ALL ON FUNCTION public.next_customer_number() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_customer_number() TO service_role;
REVOKE ALL ON SEQUENCE public.customer_number_seq FROM public, anon, authenticated;
GRANT USAGE ON SEQUENCE public.customer_number_seq TO service_role;

ALTER TABLE public.profiles ADD COLUMN customer_number text;

-- Existing accounts: customers first, in the order they joined.
UPDATE public.profiles p
SET customer_number = 'KC-' || lpad(r.n::text, 6, '0')
FROM (
  SELECT p2.user_id,
         row_number() OVER (ORDER BY EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p2.user_id), p2.created_at, p2.user_id) AS n
  FROM public.profiles p2
) r
WHERE r.user_id = p.user_id;

SELECT setval('public.customer_number_seq', greatest((SELECT count(*) FROM public.profiles), 1), (SELECT count(*) > 0 FROM public.profiles));

ALTER TABLE public.profiles ALTER COLUMN customer_number SET DEFAULT public.next_customer_number();
ALTER TABLE public.profiles ALTER COLUMN customer_number SET NOT NULL;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_customer_number_key UNIQUE (customer_number);

CREATE FUNCTION public.protect_customer_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.customer_number IS DISTINCT FROM OLD.customer_number THEN
    RAISE EXCEPTION 'Customer IDs are permanent';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_customer_number_immutable
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_customer_number();

-- Self-check: the migration rolls back unless every account has its own ID and the next one continues the series.
DO $$
declare _count bigint; _next text;
begin
  select count(*) into _count from public.profiles;
  if exists (select 1 from public.profiles where customer_number !~ '^KC-[0-9]{6,}$') then raise exception 'Customer ID backfill failed'; end if;
  _next := public.next_customer_number();
  if _next <> 'KC-' || lpad((_count + 1)::text, 6, '0') then raise exception 'Customer ID series is wrong: %', _next; end if;
  perform setval('public.customer_number_seq', greatest(_count, 1), _count > 0);
end $$;