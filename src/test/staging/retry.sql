\set QUIET on
do $$
declare _today date:=(now() at time zone 'Asia/Kolkata')::date; _t1 uuid; _t2 uuid; _t3 uuid; _a uuid:='00000000-0000-0000-0000-0000000000a1'; _b uuid:='00000000-0000-0000-0000-0000000000b2'; _za uuid:='00000000-0000-0000-0000-00000000000a'; _zb uuid:='00000000-0000-0000-0000-00000000000b'; _routes jsonb; _n int; _err text; i int;
begin
 truncate public.orders, public.delivery_routes, public.delivery_batches cascade;
 for i in 1..256 loop perform public.lt_place('retry',(i-1)%2,1,true); end loop;
 update public.orders set delivery_date=_today;
 select jsonb_build_array(
   jsonb_build_object('driverId',_a,'orderIds',(select jsonb_agg(id) from public.orders where zone_id=_za),'distanceMeters',1000,'durationSeconds',0,'distanceSource','gps_estimate'),
   jsonb_build_object('driverId',_b,'orderIds',(select jsonb_agg(id) from public.orders where zone_id=_zb),'distanceMeters',1000,'durationSeconds',0,'distanceSource','gps_estimate')) into _routes;
 -- 1. A night that fails: the batch is marked failed exactly as the generator records it.
 _t1:=public.begin_delivery_batch(_today);
 update public.delivery_batches set status='failed',error='Simulated failure',completed_at=now() where delivery_date=_today and generation_token=_t1;
 select count(*) into _n from public.orders where route_id is not null;
 raise notice 'after failed night: orders with a route=% (expect 0), orders still waiting=%', _n, (select count(*) from public.orders where status='placed');
 -- 2. Retry is allowed after a failure and saves both routes.
 _t2:=public.begin_delivery_batch(_today);
 raise notice 'retry after failure gets a new lease: %', (_t2 is not null and _t2<>_t1);
 _n:=public.finish_delivery_batch(_today,_t2,_routes);
 raise notice 'retry saved: waiting=% batch=% routes=% routed orders=% max stops per route=% duplicate stop numbers=%', _n,(select status from public.delivery_batches where delivery_date=_today),(select count(*) from public.delivery_routes),(select count(*) from public.orders where route_id is not null),(select max(c) from (select count(*) c from public.orders group by route_id) x),(select count(*) from (select route_id,stop_sequence from public.orders group by 1,2 having count(*)>1) y);
 -- 3. Pressing Retry again when routes are ready does nothing.
 _t3:=public.begin_delivery_batch(_today);
 raise notice 'second retry on a ready batch refused (no lease): %', (_t3 is null);
 -- 4. A late duplicate save with the old lease is refused.
 begin perform public.finish_delivery_batch(_today,_t2,_routes); raise notice 'DUPLICATE SAVE WAS ACCEPTED'; exception when others then raise notice 'duplicate save with old lease refused: %', sqlerrm; end;
 -- 5. Even if the batch is forced open again, the same orders and drivers cannot get a second route.
 update public.delivery_batches set status='failed' where delivery_date=_today;
 _t3:=public.begin_delivery_batch(_today);
 begin perform public.finish_delivery_batch(_today,_t3,_routes); raise notice 'SECOND ROUTE WAS ACCEPTED'; exception when others then raise notice 'second route for same driver/orders refused: %', sqlerrm; end;
 raise notice 'final: routes=% (expect 2), orders routed=% (expect 256), orders on more than one route=0 by design (single route_id column), drivers with 2 routes=%',(select count(*) from public.delivery_routes),(select count(*) from public.orders where route_id is not null),(select count(*) from (select driver_id from public.delivery_routes where status<>'cancelled' group by 1 having count(*)>1) z);
end $$;
do $$
declare _today date:=(now() at time zone 'Asia/Kolkata')::date; _t uuid; _a uuid:='00000000-0000-0000-0000-0000000000a1'; _routes jsonb; i int;
begin
 -- 6. One driver can never be handed more than 128 stops, even if a plan asks for it.
 truncate public.orders, public.delivery_routes, public.delivery_batches cascade;
 for i in 1..256 loop perform public.lt_place('over',(i-1)%2,1,true); end loop;
 update public.orders set delivery_date=_today;
 _t:=public.begin_delivery_batch(_today);
 select jsonb_build_array(jsonb_build_object('driverId',_a,'orderIds',(select jsonb_agg(id) from (select id from public.orders order by id limit 129) q),'distanceMeters',1,'durationSeconds',0)) into _routes;
 begin perform public.finish_delivery_batch(_today,_t,_routes); raise notice '129-STOP ROUTE WAS ACCEPTED'; exception when others then raise notice '129-stop route for one driver refused: %', sqlerrm; end;
 raise notice 'after refusal: routed orders=% (expect 0), waiting=% (expect 256)',(select count(*) from public.orders where route_id is not null),(select count(*) from public.orders where status='placed');
end $$;
