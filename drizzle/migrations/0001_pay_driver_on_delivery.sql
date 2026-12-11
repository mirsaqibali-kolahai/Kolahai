alter table public.orders drop constraint orders_status_check;
alter table public.orders alter column status set default 'placed';
alter table public.orders add constraint orders_status_check
  check (status in ('placed', 'out_for_delivery', 'delivered', 'cancelled'));
comment on column public.orders.rzp_order_id is 'DEPRECATED: unused, payment is collected by the driver';
comment on column public.orders.paid_at is 'DEPRECATED: unused, payment is collected by the driver';

drop policy "Read orders by role" on public.orders;
create policy "Read orders by role" on public.orders for select to authenticated using (
  customer_id = (select auth.uid())
  or (select public.has_role((select auth.uid()), 'admin'))
  or (
    (select public.has_role((select auth.uid()), 'driver'))
    and (status = 'placed' or driver_id = (select auth.uid()))
  )
);

create or replace function public.take_orders(_ids uuid[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  if not (public.has_role(auth.uid(), 'driver') or public.has_role(auth.uid(), 'admin')) then
    raise exception 'Only drivers can take orders';
  end if;
  update public.orders set driver_id = auth.uid(), status = 'out_for_delivery'
    where status = 'placed' and (_ids is null or id = any(_ids));
  get diagnostics _n = row_count;
  return _n;
end $$;

create or replace function public.cancel_order(_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  update public.orders set status = 'cancelled'
    where id = _id and customer_id = auth.uid() and status = 'placed';
  get diagnostics _n = row_count;
  return _n > 0;
end $$;
revoke execute on function public.cancel_order(uuid) from public, anon;
grant execute on function public.cancel_order(uuid) to authenticated;