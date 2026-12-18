\set QUIET on
\pset tuples_only on
-- Each scenario starts from an empty order book. One-jar orders unless stated.
create or replace function public.lt_scenario(_name text,_total int,_zones int[],_explicit boolean,_qty int default 1) returns table(scenario text,requested int,accepted int,refused_full int,other_errors int,zone_day_max_orders int,zone_day_max_jars int,days_used int,per_zone text) language plpgsql as $$
declare _r text; i int; _acc int:=0; _full int:=0; _oth int:=0;
begin
 truncate public.orders cascade;
 for i in 1.._total loop
  _r:=public.lt_place(_name,_zones[1+((i-1)%cardinality(_zones))],_qty,_explicit);
  if _r='accepted' then _acc:=_acc+1; elsif _r='DELIVERY_DATE_FULL' then _full:=_full+1; else _oth:=_oth+1; end if;
 end loop;
 return query select _name,_total,_acc,_full,_oth,
  (select max(c)::int from (select count(*) c from public.orders group by zone_id,delivery_date) x),
  (select max(j)::int from (select sum(quantity) j from public.orders group by zone_id,delivery_date) x),
  (select count(distinct delivery_date)::int from public.orders),
  (select string_agg(n||'='||c, ', ' order by n) from (select z.name n,count(*) c from public.orders o join public.delivery_zones z on z.id=o.zone_id group by 1) y);
end $$;
select * from lt_scenario('1 zone, chosen day, 100',100,array[0],true);
select * from lt_scenario('1 zone, chosen day, 128',128,array[0],true);
select * from lt_scenario('1 zone, chosen day, 129',129,array[0],true);
select * from lt_scenario('1 zone, chosen day, 150',150,array[0],true);
select * from lt_scenario('1 zone, chosen day, 200',200,array[0],true);
select * from lt_scenario('1 zone, next free day, 129',129,array[0],false);
select * from lt_scenario('1 zone, next free day, 200',200,array[0],false);
select * from lt_scenario('2 zones, chosen day, 100',100,array[0,1],true);
select * from lt_scenario('2 zones, chosen day, 128',128,array[0,1],true);
select * from lt_scenario('2 zones, chosen day, 129',129,array[0,1],true);
select * from lt_scenario('2 zones, chosen day, 150',150,array[0,1],true);
select * from lt_scenario('2 zones, chosen day, 200',200,array[0,1],true);
select * from lt_scenario('2 zones, chosen day, 300',300,array[0,1],true);
select * from lt_scenario('3 zones incl. 60-jar van, 200',200,array[0,1,2],true);
select * from lt_scenario('60-jar van only, 61',61,array[2],true);
select * from lt_scenario('1 zone, 2-jar orders, 65',65,array[0],true,2);
