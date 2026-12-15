DROP POLICY "Signed in users read delivery settings" ON public.delivery_settings;
CREATE POLICY "Signed in users read delivery settings"
ON public.delivery_settings
FOR SELECT
TO authenticated
USING (id IS TRUE);

DROP POLICY "Visitors read public business settings" ON public.delivery_settings;
CREATE POLICY "Visitors read public business settings"
ON public.delivery_settings
FOR SELECT
TO anon
USING (id IS TRUE);