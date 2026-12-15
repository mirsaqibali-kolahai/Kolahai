ALTER TABLE public.orders ALTER COLUMN order_number SET DEFAULT ('KB-' || CASE WHEN length(nextval('public.order_number_seq')::text) > 6 THEN currval('public.order_number_seq')::text ELSE lpad(currval('public.order_number_seq')::text, 6, '0') END);
CREATE OR REPLACE FUNCTION public.publish_water_quality_report(_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN
IF NOT public.has_role((select auth.uid()), 'admin') THEN RAISE EXCEPTION 'Only the admin can publish water quality reports' USING errcode = '42501'; END IF;
PERFORM pg_advisory_xact_lock(170032);
IF NOT EXISTS (SELECT 1 FROM public.water_quality_reports WHERE id = _id) THEN RETURN false; END IF;
UPDATE public.water_quality_reports SET published = false WHERE published AND id <> _id;
UPDATE public.water_quality_reports SET published = true WHERE id = _id;
RETURN FOUND;
END; $$;
REVOKE SELECT ON public.delivery_settings FROM anon;
GRANT SELECT (id, fssai_license_number, customer_support_phone) ON public.delivery_settings TO anon;
CREATE POLICY "Admin reads private laboratory PDFs" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'water-quality-reports' AND (select public.has_role((select auth.uid()), 'admin')));