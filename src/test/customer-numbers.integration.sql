-- Run only on an isolated test database with migration 0028 applied.
-- Never run this script against the shared production database.
BEGIN;
DO $$
DECLARE
  a uuid := 'd1000000-0000-0000-0000-000000000001';
  b uuid := 'd1000000-0000-0000-0000-000000000002';
  first_id text;
  second_id text;
BEGIN
  INSERT INTO auth.users(id) VALUES (a), (b);
  INSERT INTO public.profiles(user_id) VALUES (a), (b) ON CONFLICT (user_id) DO NOTHING;
  SELECT customer_number INTO first_id FROM public.profiles WHERE user_id = a;
  SELECT customer_number INTO second_id FROM public.profiles WHERE user_id = b;
  IF first_id !~ '^KC-[0-9]{6,}$' OR second_id !~ '^KC-[0-9]{6,}$' OR first_id = second_id THEN
    RAISE EXCEPTION 'New customers must get distinct readable IDs';
  END IF;
  UPDATE public.profiles SET customer_name = 'Updated customer', phone = '9000000001' WHERE user_id = a;
  IF (SELECT customer_number FROM public.profiles WHERE user_id = a) <> first_id THEN
    RAISE EXCEPTION 'Contact changes must preserve Customer ID';
  END IF;
  BEGIN
    UPDATE public.profiles SET customer_number = 'KC-999999' WHERE user_id = a;
    RAISE EXCEPTION 'ID change was allowed';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Customer IDs are permanent' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.profiles(user_id, customer_number) VALUES ('d1000000-0000-0000-0000-000000000003', first_id);
    RAISE EXCEPTION 'Duplicate ID was allowed';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  DELETE FROM public.profiles WHERE user_id = a;
  INSERT INTO public.profiles(user_id) VALUES (a);
  IF (SELECT customer_number FROM public.profiles WHERE user_id = a) = first_id THEN
    RAISE EXCEPTION 'Removed ID must not be reused';
  END IF;
  PERFORM setval('public.customer_number_seq', 999999, true);
  IF public.next_customer_number() <> 'KC-1000000' THEN
    RAISE EXCEPTION 'IDs must not truncate after six digits';
  END IF;
  RAISE NOTICE 'PASS: unique automatic IDs, stable contact edits, immutable IDs, duplicate rejection, no reuse, seven-digit growth';
END $$;
ROLLBACK;