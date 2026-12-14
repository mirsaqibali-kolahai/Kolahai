CREATE SEQUENCE public.order_number_seq START 1;
ALTER TABLE public.orders ADD COLUMN order_number text;
WITH numbered AS (
  SELECT id, row_number() OVER (ORDER BY created_at, id) AS position
  FROM public.orders
)
UPDATE public.orders AS o
SET order_number = 'KB-' || lpad(n.position::text, 6, '0')
FROM numbered AS n
WHERE o.id = n.id;
SELECT pg_catalog.setval(
  'public.order_number_seq',
  (SELECT greatest(count(*), 1) FROM public.orders),
  (SELECT count(*) > 0 FROM public.orders)
);
ALTER TABLE public.orders ALTER COLUMN order_number SET DEFAULT ('KB-' || lpad(nextval('public.order_number_seq')::text, 6, '0'));
ALTER TABLE public.orders ALTER COLUMN order_number SET NOT NULL;
ALTER TABLE public.orders ADD CONSTRAINT orders_order_number_key UNIQUE (order_number);
ALTER TABLE public.orders ADD CONSTRAINT orders_order_number_format CHECK (order_number ~ '^KB-[0-9]{6,}$');
GRANT USAGE, SELECT ON SEQUENCE public.order_number_seq TO service_role;

CREATE FUNCTION public.protect_order_number() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.order_number IS DISTINCT FROM OLD.order_number THEN
    RAISE EXCEPTION 'Order numbers are permanent';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER orders_order_number_immutable
BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.protect_order_number();

CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL DEFAULT '',
  customer_type text,
  customer_name text NOT NULL DEFAULT '',
  business_name text NOT NULL DEFAULT '',
  contact_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  landmark text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_customer_type_check CHECK (customer_type IS NULL OR customer_type IN ('residential', 'business')),
  CONSTRAINT profiles_complete_check CHECK (
    customer_type IS NULL OR (
      phone ~ '^[0-9]{10}$' AND char_length(trim(address)) >= 5 AND (
        (customer_type = 'residential' AND char_length(trim(customer_name)) >= 2) OR
        (customer_type = 'business' AND char_length(trim(business_name)) >= 2 AND char_length(trim(contact_name)) >= 2)
      )
    )
  )
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (customer_type, customer_name, business_name, contact_name, phone, address, landmark) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Customers and admin read profiles" ON public.profiles FOR SELECT TO authenticated
USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Customers update own profile" ON public.profiles FOR UPDATE TO authenticated
USING (
  user_id = (select auth.uid())
  AND NOT (select public.has_role((select auth.uid()), 'driver'))
  AND NOT (select public.has_role((select auth.uid()), 'admin'))
)
WITH CHECK (
  user_id = (select auth.uid())
  AND NOT (select public.has_role((select auth.uid()), 'driver'))
  AND NOT (select public.has_role((select auth.uid()), 'admin'))
);

CREATE FUNCTION public.handle_new_user_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email)
  VALUES (NEW.id, coalesce(NEW.email, ''))
  ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user_profile() FROM public, anon, authenticated;
CREATE TRIGGER auth_users_create_customer_profile
AFTER INSERT OR UPDATE OF email ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_profile();
INSERT INTO public.profiles (user_id, email)
SELECT id, coalesce(email, '') FROM auth.users
ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email;

CREATE TABLE public.water_quality_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_date date NOT NULL,
  laboratory_name text NOT NULL,
  file_path text NOT NULL UNIQUE,
  original_filename text NOT NULL,
  published boolean NOT NULL DEFAULT false,
  uploaded_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX water_quality_reports_created_idx ON public.water_quality_reports (created_at DESC);
CREATE UNIQUE INDEX water_quality_one_published_idx ON public.water_quality_reports (published) WHERE published;
GRANT SELECT ON public.water_quality_reports TO anon, authenticated;
GRANT ALL ON public.water_quality_reports TO service_role;
ALTER TABLE public.water_quality_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Visitors read published water reports" ON public.water_quality_reports FOR SELECT TO anon
USING (published);
CREATE POLICY "Users read reports and admin reads archive" ON public.water_quality_reports FOR SELECT TO authenticated
USING (published OR (select public.has_role((select auth.uid()), 'admin')));

CREATE FUNCTION public.publish_water_quality_report(_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role((select auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Only the admin can publish water quality reports' USING errcode = '42501';
  END IF;
  UPDATE public.water_quality_reports SET published = false WHERE published;
  UPDATE public.water_quality_reports SET published = true WHERE id = _id;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_water_quality_report(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.publish_water_quality_report(uuid) TO authenticated;

ALTER TABLE public.delivery_settings
  ADD COLUMN fssai_license_number text NOT NULL DEFAULT '',
  ADD COLUMN customer_support_phone text NOT NULL DEFAULT '';
UPDATE public.delivery_settings SET fssai_license_number = '11024430000176' WHERE id = true;
GRANT SELECT ON public.delivery_settings TO anon;
CREATE POLICY "Visitors read public business settings" ON public.delivery_settings FOR SELECT TO anon USING (true);

CREATE FUNCTION public.save_business_settings(_fssai text, _phone text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role((select auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Only the admin can save business settings' USING errcode = '42501';
  END IF;
  IF char_length(_fssai) > 50 OR char_length(_phone) > 30 THEN
    RAISE EXCEPTION 'Business settings are too long';
  END IF;
  UPDATE public.delivery_settings
  SET fssai_license_number = trim(_fssai), customer_support_phone = trim(_phone), updated_at = now()
  WHERE id = true;
END;
$$;
REVOKE ALL ON FUNCTION public.save_business_settings(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_business_settings(text, text) TO authenticated;