\set QUIET on
do $$
declare _today date:=(now() at time zone 'Asia/Kolkata')::date; _t1 uuid; _t2 uuid; _t3 uuid; _a uuid:='00000000-0000-0000-0000-0000000000a1'; _b uuid:='00000000-0000-0000-0000-0000000000b2'; _za uuid:='00000000-0000-0000-0000-00000000000a'; _zb uuid:='00000000-0000-0000-0000-00000000000b'; _routes jsonb; _n int; i int; _before text; _after text;
begin
 truncate public.orders, public.delivery_routes, public.delivery_batches cascade;
 for i in 1..256 loop perform public.lt_place('drill',(i-1)%2,1,true); end loop;
 update public.orders set delivery_date=_today;
 select count(*)||':'||md5(string_agg(id::text||order_number||total_paise,'' order by id)) into _before from public.orders;
 select jsonb_build_array(
   jsonb_build_object('driverId',_a,'orderIds',(select jsonb_agg(id) from public.orders where zone_id=_za),'distanceMeters',1000,'durationSeconds',0,'distanceSource','gps_estimate'),
   jsonb_build_object('driverId',_b,'orderIds',(select jsonb_agg(id) from public.orders where zone_id=_zb),'distanceMeters',1000,'durationSeconds',0,'distanceSource','gps_estimate')) into _routes;
 raise notice '1 before the night: orders=% (zone A=%, zone B=%), delivery date=%', (select count(*) from public.orders),(select count(*) from public.orders where zone_id=_za),(select count(*) from public.orders where zone_id=_zb),_today;
 _t1:=public.begin_delivery_batch(_today);
 update public.delivery_batches set status='failed',error='Simulated failure',completed_at=now() where delivery_date=_today and generation_token=_t1;
 select count(*)||':'||md5(string_agg(id::text||order_number||total_paise,'' order by id)) into _after from public.orders;
 raise notice '2 after the failed night: batch status=%, recorded error=%, routes saved=%, orders with a route=%, orders still waiting (placed)=%, order list unchanged=%', (select status from public.delivery_batches where delivery_date=_today),(select error from public.delivery_batches where delivery_date=_today),(select count(*) from public.delivery_routes),(select count(*) from public.orders where route_id is not null),(select count(*) from public.orders where status='placed'),(_before=_after);
 _t2:=public.begin_delivery_batch(_today);
 raise notice '3 retry allowed after failure (new lease issued)=%', (_t2 is not null and _t2<>_t1);
 _n:=public.finish_delivery_batch(_today,_t2,_routes);
 raise notice '4 retry saved: batch status=%, still waiting=%, routes=%, orders routed=%, orders total=% (none lost or added)', (select status from public.delivery_batches where delivery_date=_today),_n,(select count(*) from public.delivery_routes),(select count(*) from public.orders where route_id is not null),(select count(*) from public.orders);
 raise notice '5 duplicates: orders appearing twice=%, repeated stop numbers within a route=%, drivers with two routes=%, stop numbers per route=%', (select count(*) from (select id from public.orders group by id having count(*)>1) x),(select count(*) from (select route_id,stop_sequence from public.orders where route_id is not null group by 1,2 having count(*)>1) y),(select count(*) from (select driver_id from public.delivery_routes where status<>'cancelled' group by 1 having count(*)>1) z),(select string_agg(mn||'-'||mx||' ('||c||' stops)',', ') from (select min(stop_sequence) mn,max(stop_sequence) mx,count(*) c from public.orders where route_id is not null group by route_id) s);
 raise notice '6 delivery date: routes on another date=%, routed orders whose date differs from their route=%', (select count(*) from public.delivery_routes where delivery_date<>_today),(select count(*) from public.orders o join public.delivery_routes r on r.id=o.route_id where o.delivery_date<>r.delivery_date);
 raise notice '7 driver assignment: orders routed to a driver other than their zone''s driver=%, orders whose driver differs from their route''s driver=%, zone A orders with driver A=%, zone B orders with driver B=%', (select count(*) from public.orders o join public.delivery_routes r on r.id=o.route_id join public.delivery_zones z on z.id=o.zone_id join auth.users u on lower(u.email)=lower(z.driver_email) where r.driver_id<>u.id),(select count(*) from public.orders o join public.delivery_routes r on r.id=o.route_id where o.driver_id is distinct from r.driver_id),(select count(*) from public.orders where zone_id=_za and driver_id=_a),(select count(*) from public.orders where zone_id=_zb and driver_id=_b);
 raise notice '8 jars: route totals=% against vehicle capacity 128', (select string_agg(total_jars::text,', ') from public.delivery_routes);
 _t3:=public.begin_delivery_batch(_today);
 raise notice '9 pressing Retry again on a ready day is refused (no lease)=%', (_t3 is null);
 begin perform public.finish_delivery_batch(_today,_t2,_routes); raise notice '10 DUPLICATE SAVE WAS ACCEPTED'; exception when others then raise notice '10 late duplicate save refused: %', sqlerrm; end;
 update public.delivery_batches set status='failed' where delivery_date=_today;
 _t3:=public.begin_delivery_batch(_today);
 begin perform public.finish_delivery_batch(_today,_t3,_routes); raise notice '11 SECOND ROUTE WAS ACCEPTED'; exception when others then raise notice '11 forced second save refused: %', sqlerrm; end;
 raise notice '12 final: routes=%, orders routed=%, orders total=%', (select count(*) from public.delivery_routes),(select count(*) from public.orders where route_id is not null),(select count(*) from public.orders);
end $$;
