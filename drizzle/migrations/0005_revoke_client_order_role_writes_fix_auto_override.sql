revoke insert, update, delete on public.orders, public.user_roles, public.driver_emails from public, anon, authenticated;
grant select on public.orders, public.user_roles, public.driver_emails to authenticated;
grant all on public.orders, public.user_roles, public.driver_emails to service_role;
create or replace function public.assign_order(_id uuid, _driver uuid default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can assign orders'; end if;
  if _driver is null then
    update public.orders set driver_id = null, status = 'placed'
      where id = _id and status in ('placed', 'out_for_delivery');
    get diagnostics _n = row_count;
    perform public.auto_assign_order(_id);
  else
    if not public.has_role(_driver, 'driver') then raise exception 'That person is not an approved driver'; end if;
    update public.orders set driver_id = _driver, status = 'out_for_delivery'
      where id = _id and status in ('placed', 'out_for_delivery');
    get diagnostics _n = row_count;
  end if;
  return _n > 0;
end $$;