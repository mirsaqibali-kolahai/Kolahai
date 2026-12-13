revoke insert,update,delete on public.delivery_settings,public.delivery_batches,public.delivery_routes from authenticated,anon;
revoke select on public.delivery_settings,public.delivery_batches,public.delivery_routes from anon;
grant select on public.delivery_settings,public.delivery_batches,public.delivery_routes to authenticated;
grant all on public.delivery_settings,public.delivery_batches,public.delivery_routes to service_role;