create or replace function public.claim_roles()
returns void language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); _email text; _n integer;
begin
  if _uid is null then return; end if;
  select lower(email) into _email from auth.users where id = _uid and email_confirmed_at is not null;
  if _email is not null and exists (select 1 from public.driver_emails where email = _email)
    and not public.has_role(_uid, 'admin') then
    insert into public.user_roles (user_id, role) values (_uid, 'driver') on conflict do nothing;
    get diagnostics _n = row_count;
    if _n > 0 then perform public.assign_waiting_orders(); end if;
  end if;
end $$;
alter policy "Read orders by role" on public.orders using (
  (select public.has_role((select auth.uid()), 'admin'))
  or ((select public.has_role((select auth.uid()), 'driver')) and driver_id = (select auth.uid()))
  or (customer_id = (select auth.uid()) and not (select public.has_role((select auth.uid()), 'driver')))
);
alter policy "Customers manage own addresses" on public.addresses
  using (user_id = (select auth.uid()) and not (select public.has_role((select auth.uid()), 'driver')) and not (select public.has_role((select auth.uid()), 'admin')))
  with check (user_id = (select auth.uid()) and not (select public.has_role((select auth.uid()), 'driver')) and not (select public.has_role((select auth.uid()), 'admin')));
create or replace function public.cancel_order(_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  if public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'driver') then return false; end if;
  update public.orders set status = 'cancelled' where id = _id and customer_id = auth.uid() and status = 'placed';
  get diagnostics _n = row_count;
  return _n > 0;
end $$;