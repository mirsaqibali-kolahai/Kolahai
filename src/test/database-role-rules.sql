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
