create type public.app_role as enum ('admin', 'driver');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read own roles" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create table public.driver_emails (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
grant select on public.driver_emails to authenticated;
grant all on public.driver_emails to service_role;
alter table public.driver_emails enable row level security;
create policy "Owner reads driver list" on public.driver_emails for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  customer_name text not null,
  phone text not null,
  address text not null,
  landmark text not null default '',
  lat double precision not null check (lat between 33.95 and 34.25),
  lng double precision not null check (lng between 74.65 and 75.00),
  quantity integer not null check (quantity between 1 and 20),
  unit_price_paise integer not null check (unit_price_paise > 0),
  total_paise integer not null check (total_paise > 0),
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'paid', 'out_for_delivery', 'delivered', 'cancelled')),
  rzp_order_id text unique,
  driver_id uuid,
  paid_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);
create index orders_customer_created_idx on public.orders (customer_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at);
create index orders_driver_idx on public.orders (driver_id);
grant select on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy "Read orders by role" on public.orders for select to authenticated using (
  customer_id = (select auth.uid())
  or (select public.has_role((select auth.uid()), 'admin'))
  or (
    (select public.has_role((select auth.uid()), 'driver'))
    and (status = 'paid' or driver_id = (select auth.uid()))
  )
);

-- Gives the signed-in user the roles they are entitled to. The first account becomes the owner.
create or replace function public.claim_roles()
returns void language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _email text;
begin
  if _uid is null then return; end if;
  select lower(email) into _email from auth.users where id = _uid and email_confirmed_at is not null;
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (_uid, 'admin') on conflict do nothing;
  end if;
  if _email is not null and exists (select 1 from public.driver_emails where email = _email) then
    insert into public.user_roles (user_id, role) values (_uid, 'driver') on conflict do nothing;
  end if;
end $$;
revoke execute on function public.claim_roles() from public, anon;
grant execute on function public.claim_roles() to authenticated;

create or replace function public.add_driver(_email text)
returns void language plpgsql security definer set search_path = public as $$
declare _e text := lower(trim(_email));
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can add drivers'; end if;
  if _e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(_e) > 254 then raise exception 'Enter a valid email address'; end if;
  insert into public.driver_emails (email) values (_e) on conflict do nothing;
  insert into public.user_roles (user_id, role)
    select id, 'driver' from auth.users where lower(email) = _e and email_confirmed_at is not null
    on conflict do nothing;
end $$;
revoke execute on function public.add_driver(text) from public, anon;
grant execute on function public.add_driver(text) to authenticated;

create or replace function public.remove_driver(_email text)
returns void language plpgsql security definer set search_path = public as $$
declare _e text := lower(trim(_email));
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only the owner can remove drivers'; end if;
  delete from public.driver_emails where email = _e;
  delete from public.user_roles where role = 'driver'
    and user_id in (select id from auth.users where lower(email) = _e);
end $$;
revoke execute on function public.remove_driver(text) from public, anon;
grant execute on function public.remove_driver(text) to authenticated;

-- A driver (or the owner) takes paid orders that nobody has taken yet.
create or replace function public.take_orders(_ids uuid[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  if not (public.has_role(auth.uid(), 'driver') or public.has_role(auth.uid(), 'admin')) then
    raise exception 'Only drivers can take orders';
  end if;
  update public.orders set driver_id = auth.uid(), status = 'out_for_delivery'
    where status = 'paid' and (_ids is null or id = any(_ids));
  get diagnostics _n = row_count;
  return _n;
end $$;
revoke execute on function public.take_orders(uuid[]) from public, anon;
grant execute on function public.take_orders(uuid[]) to authenticated;

create or replace function public.mark_delivered(_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare _n integer;
begin
  update public.orders set status = 'delivered', delivered_at = now()
    where id = _id and driver_id = auth.uid() and status = 'out_for_delivery';
  get diagnostics _n = row_count;
  return _n > 0;
end $$;
revoke execute on function public.mark_delivered(uuid) from public, anon;
grant execute on function public.mark_delivered(uuid) to authenticated;