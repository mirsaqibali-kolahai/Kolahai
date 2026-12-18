-- Admin payment monitoring: totals are added up in the database over every order.
create or replace function public.admin_payment_overview()
returns table(paid_orders integer, paid_paise bigint, pending_orders integer, pending_paise bigint, incomplete_orders integer, refund_due_orders integer, refund_due_paise bigint, refunded_orders integer, refunded_paise bigint)
language sql stable security invoker set search_path = public as $$
  select
    count(*) filter (where o.payment_status = 'paid')::integer,
    coalesce(sum(o.total_paise) filter (where o.payment_status = 'paid'), 0)::bigint,
    count(*) filter (where o.payment_status = 'unpaid' and o.status = 'placed' and (o.payment_method = 'online' or o.razorpay_order_id is not null))::integer,
    coalesce(sum(o.total_paise) filter (where o.payment_status = 'unpaid' and o.status = 'placed' and (o.payment_method = 'online' or o.razorpay_order_id is not null)), 0)::bigint,
    count(*) filter (where o.payment_status = 'unpaid' and o.status <> 'placed' and (o.payment_method = 'online' or o.razorpay_order_id is not null))::integer,
    count(*) filter (where o.payment_status = 'refund_due')::integer,
    coalesce(sum(o.total_paise) filter (where o.payment_status = 'refund_due'), 0)::bigint,
    count(*) filter (where o.payment_status = 'refunded')::integer,
    coalesce(sum(o.total_paise) filter (where o.payment_status = 'refunded'), 0)::bigint
  from public.orders o
  -- Only the admin gets totals; everyone else gets zeros.
  where (select public.has_role((select auth.uid()), 'admin'));
$$;
revoke execute on function public.admin_payment_overview() from public, anon;
grant execute on function public.admin_payment_overview() to authenticated, service_role;
-- Keeps the admin's online-payment list fast as orders grow.
create index if not exists orders_online_payment_idx on public.orders (created_at desc, id) where payment_method = 'online' or razorpay_order_id is not null;