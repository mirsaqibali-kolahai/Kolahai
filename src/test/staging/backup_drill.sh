set -e
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
PGBIN=$(cat /tmp/staging/pgbin); C="-h /tmp/staging/sock -p 5599 -U postgres"; P="$PGBIN/psql $C -qAt -v ON_ERROR_STOP=1"
now() { date +%s.%N; }
drill() { # $1 source db, $2 restored db
  $P -d postgres -c "drop database if exists $2" 
  rm -f /tmp/final/$1.backup
  t0=$(now); $PGBIN/pg_dump $C -Fc -d $1 -f /tmp/final/$1.backup; t1=$(now)
  $P -d postgres -c "create database $2"
  $PGBIN/pg_restore $C -d $2 --exit-on-error /tmp/final/$1.backup; t2=$(now)
  $P -d $1 -f /tmp/final/fp.sql > /tmp/final/$1.fp; $P -d $2 -f /tmp/final/fp.sql > /tmp/final/$2.fp
  echo "== $1 -> $2: backup file $(stat -c %s /tmp/final/$1.backup) bytes, export $(echo "$t1-$t0"|bc) s, restore $(echo "$t2-$t1"|bc) s"
  if diff -q /tmp/final/$1.fp /tmp/final/$2.fp >/dev/null; then echo "FINGERPRINTS IDENTICAL ($(wc -l </tmp/final/$1.fp) items)"; else echo "FINGERPRINTS DIFFER"; diff /tmp/final/$1.fp /tmp/final/$2.fp || true; fi
}
drill kolahai kolahai_restored
cat /tmp/final/kolahai.fp
echo "== working checks on the restored copy"
R="$P -d kolahai_restored"
echo "customers(profiles with type)=$($R -c "select count(*) from public.profiles where customer_type is not null") orders=$($R -c "select count(*) from public.orders") paid=$($R -c "select count(*) from public.orders where payment_status='paid'") refund_due=$($R -c "select count(*) from public.orders where payment_status='refund_due'") refunded=$($R -c "select count(*) from public.orders where payment_status='refunded'") drivers=$($R -c "select count(*) from public.driver_emails") routes=$($R -c "select count(*) from public.delivery_routes") routed_stops=$($R -c "select count(*) from public.orders where route_id is not null") zones=$($R -c "select count(*) from public.delivery_zones")"
echo "max order number before new order: $($R -c "select max(order_number) from public.orders")"
echo "new order after restore: $($R -c "select public.lt_place('restored',0,1,false)") -> number $($R -c "select max(order_number) from public.orders"), duplicates: $($R -c "select count(*) from (select order_number from public.orders group by 1 having count(*)>1) x")"
echo "customer A sees orders: $($R -c "begin; set local role authenticated; select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-00000000000a',true); select count(*)||' own, '||count(*) filter (where customer_id<>'10000000-0000-0000-0000-00000000000a')||' of others' from public.orders; rollback;" | tail -1)"
echo "paid-without-payment-reference rule: $($R -c "update public.orders set payment_status='paid' where id='a0000000-0000-0000-0000-000000000002'" 2>&1 | head -1)"
echo "order number change attempt: $($R -c "update public.orders set order_number='KB-000001' where id='a0000000-0000-0000-0000-000000000002' returning order_number" 2>&1 | head -1)"
echo "== one year of orders (36,500 extra rows) to time a larger restore"
$P -d postgres -c "drop database if exists kolahai_big" -c "create database kolahai_big template kolahai"
$P -d kolahai_big -c "set session_replication_role=replica; insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,status,delivery_date,zone_id,formatted_address,address_components) select gen_random_uuid(),'Customer '||g,'9'||lpad(g::text,9,'0'),'House '||g||', Srinagar',34.02,74.72,1+g%3,9900,(1+g%3)*9900,'delivered',current_date-(g/100),'00000000-0000-0000-0000-00000000000a','House '||g||', Rajbagh, Srinagar, Jammu and Kashmir 190008','[{\"name\":\"Rajbagh\",\"types\":[\"sublocality\"]},{\"name\":\"Srinagar\",\"types\":[\"locality\"]}]' from generate_series(1,36500) g"
echo "big db size: $($P -d kolahai_big -c "select pg_size_pretty(pg_database_size('kolahai_big'))") orders: $($P -d kolahai_big -c "select count(*) from public.orders")"
drill kolahai_big kolahai_big_restored
