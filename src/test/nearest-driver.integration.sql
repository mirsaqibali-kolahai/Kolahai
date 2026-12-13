-- Integration assertion after creating two temporary approved drivers and delivery fixtures.
-- Parameters: test_order_id = new order near driver A's stop; nearest_driver_id = driver A.
-- Run with psql variables, or replace the two parameters before using the database query tool.
SELECT 1 / CASE WHEN COALESCE((
  SELECT driver_id = :'nearest_driver_id'::uuid AND status = 'out_for_delivery'
  FROM public.orders WHERE id = :'test_order_id'::uuid
), false) THEN 1 ELSE 0 END AS new_order_assigned_to_nearest_driver;
