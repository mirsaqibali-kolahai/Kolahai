REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (customer_type, customer_name, business_name, contact_name, phone, address, landmark) ON public.profiles TO authenticated;
REVOKE ALL ON public.water_quality_reports FROM anon, authenticated;
GRANT SELECT ON public.water_quality_reports TO anon, authenticated;