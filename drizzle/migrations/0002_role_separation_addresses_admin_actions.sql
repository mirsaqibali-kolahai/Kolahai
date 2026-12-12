create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  label text not null check (char_length(label) between 1 and 40),
  address text not null check (char_length(address) between 5 and 300),
  landmark text not null default '' check (char_length(landmark) <= 120),
  lat double precision not null check (lat between 33.95 and 34.25),
  lng double precision not null check (lng between 74.65 and 75.00),
  created_at timestamptz not null default now()
);
create index addresses_user_created_idx on public.addresses (user_id, created_at desc);
grant select, insert, update, delete on public.addresses to authenticated;
grant all on public.addresses to service_role;
alter table public.addresses enable row level security;
create policy "Customers manage own addresses" on public.addresses for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Drivers see only the orders assigned to them.
alter policy "Read orders by role" on public.orders using (
  customer_id = (select auth.uid())
  or (select public.has_role((select auth.uid()), 'admin'))
  or (
    (select public.has_role((select auth.uid()), 'driver'))
    and driver_id = (select auth.uid())
  )
);

-- Orders are assigned by the admin; drivers no longer take them themselves.
revoke execute on function public.take_orders(uuid[]) from public, anon, authenticated;
comment on function public.take_orders(uuid[]) is 'DEPRECATED: orders are assigned by the admin with assign_order';

create or replace function public.list_drivers()
returns table (email text, user_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can list drivers'; end if;
  return query
    select d.email, u.id
    from public.driver_emails d
    left join auth.users u
      on lower(u.email) = d.email
      and exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = 'driver')
    order by d.email;
end $$;
revoke execute on function public.list_drivers() from public, anon;
grant execute on function public.list_drivers() to authenticated;

-- The admin gives an order to an approved driver, or returns it to the waiting list with a null driver.
create or replace function public.assign_order(_id uuid, _driver uuid default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can assign orders'; end if;
  if _driver is null then
    update public.orders set driver_id = null, status = 'placed'
      where id = _id and status = 'out_for_delivery';
  else
    if not public.has_role(_driver, 'driver') then raise exception 'That person is not an approved driver'; end if;
    update public.orders set driver_id = _driver, status = 'out_for_delivery'
      where id = _id and status in ('placed', 'out_for_delivery');
  end if;
  get diagnostics _n = row_count;
  return _n > 0;
end $$;
revoke execute on function public.assign_order(uuid, uuid) from public, anon;
grant execute on function public.assign_order(uuid, uuid) to authenticated;

create or replace function public.admin_cancel_order(_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can cancel this order'; end if;
  update public.orders set status = 'cancelled'
    where id = _id and status in ('placed', 'out_for_delivery');
  get diagnostics _n = row_count;
  return _n > 0;
end $$;
revoke execute on function public.admin_cancel_order(uuid) from public, anon;
grant execute on function public.admin_cancel_order(uuid) to authenticated;

-- The assigned driver, or the admin, marks an order delivered.
create or replace function public.mark_delivered(_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  update public.orders set status = 'delivered', delivered_at = now()
    where id = _id and status = 'out_for_delivery'
      and (
        (driver_id = auth.uid() and public.has_role(auth.uid(), 'driver'))
        or public.has_role(auth.uid(), 'admin')
      );
  get diagnostics _n = row_count;
  return _n > 0;
end $$;

-- Removing a driver returns their undelivered orders to the waiting list.
create or replace function public.remove_driver(_email text)
returns void language plpgsql security definer set search_path = public as $$
declare _e text := lower(trim(_email));
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can remove drivers'; end if;
  delete from public.driver_emails where email = _e;
  update public.orders set driver_id = null, status = 'placed'
    where status = 'out_for_delivery'
      and driver_id in (select id from auth.users where lower(email) = _e);
  delete from public.user_roles where role = 'driver'
    and user_id in (select id from auth.users where lower(email) = _e);
end $$;