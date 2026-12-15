-- Read-only integration assertions. A zero denominator makes any broken rule fail.
-- Run against the app database with the database query tool after migrations.
SELECT 1 / CASE WHEN NOT has_table_privilege('authenticated', 'public.user_roles', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.user_roles', 'UPDATE')
  THEN 1 ELSE 0 END AS customers_cannot_promote_themselves;
SELECT 1 / CASE WHEN NOT has_table_privilege('authenticated', 'public.orders', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.orders', 'UPDATE')
  THEN 1 ELSE 0 END AS clients_cannot_override_order_prices_or_status;
SELECT 1 / CASE WHEN NOT has_function_privilege('authenticated', 'public.take_orders(uuid[])', 'EXECUTE')
  THEN 1 ELSE 0 END AS drivers_cannot_take_unassigned_orders;
SELECT 1 / CASE WHEN EXISTS (SELECT 1 FROM pg_class WHERE oid='public.addresses'::regclass AND relrowsecurity)
  AND EXISTS (SELECT 1 FROM pg_class WHERE oid='public.orders'::regclass AND relrowsecurity)
  THEN 1 ELSE 0 END AS private_data_has_row_security;
SELECT 1 / CASE WHEN (SELECT count(*) = count(DISTINCT order_number) AND bool_and(order_number ~ '^KB-[0-9]{6,}$') FROM public.orders)
  THEN 1 ELSE 0 END AS every_order_has_a_unique_kb_number;
SELECT 1 / CASE WHEN NOT has_table_privilege('authenticated', 'public.profiles', 'INSERT')
  AND NOT has_column_privilege('authenticated', 'public.profiles', 'user_id', 'UPDATE')
  AND NOT has_table_privilege('anon', 'public.profiles', 'SELECT')
  THEN 1 ELSE 0 END AS profiles_stay_private_and_linked;
SELECT 1 / CASE WHEN NOT has_table_privilege('authenticated', 'public.water_quality_reports', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.water_quality_reports', 'UPDATE')
  AND NOT has_column_privilege('anon', 'public.delivery_settings', 'factory_lat', 'SELECT')
  THEN 1 ELSE 0 END AS only_admin_actions_change_reports_and_settings;
SELECT 1 / CASE WHEN (SELECT count(*) = 2 AND bool_and(qual = '(id IS TRUE)')
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'delivery_settings' AND cmd = 'SELECT')
  THEN 1 ELSE 0 END AS delivery_settings_reads_are_limited_to_the_singleton_row;
