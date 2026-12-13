alter table public.delivery_batches add column factory_lat double precision, add column factory_lng double precision;
create or replace function public.begin_delivery_batch(_date date) returns uuid language plpgsql security definer set search_path=public as $$
declare _token uuid:=gen_random_uuid(); _s public.delivery_batches; _settings public.delivery_settings;
begin
 if _date <> (now() at time zone 'Asia/Kolkata')::date then raise exception 'Only today''s delivery batch can be prepared'; end if;
 perform pg_advisory_xact_lock(hashtext('kolahai-delivery-'||_date::text));
 insert into public.delivery_batches(delivery_date) values(_date) on conflict do nothing;
 select * into _s from public.delivery_batches where delivery_date=_date for update;
 if _s.status='ready' or (_s.status='generating' and _s.started_at > now()-interval '15 minutes') then return null; end if;
 select * into _settings from public.delivery_settings where id;
 update public.delivery_batches set status='generating',generation_token=_token,started_at=now(),error=null,factory_lat=_settings.factory_lat,factory_lng=_settings.factory_lng where delivery_date=_date;
 return _token;
end $$;
create or replace function public.validate_route_factory_snapshot() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if not exists(select 1 from public.delivery_batches where delivery_date=new.delivery_date and factory_lat=new.factory_lat and factory_lng=new.factory_lng and status='generating') then raise exception 'Factory changed during route preparation. Please retry.'; end if;
 return new;
end $$;
revoke execute on function public.validate_route_factory_snapshot() from public,anon,authenticated;
create trigger delivery_routes_validate_factory before insert on public.delivery_routes for each row execute function public.validate_route_factory_snapshot();