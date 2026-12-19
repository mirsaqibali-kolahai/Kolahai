create or replace function pg_temp.fp() returns table(item text, val text) language plpgsql as $$
declare r record; c bigint; h text;
begin
 for r in select n.nspname s, c2.relname t from pg_class c2 join pg_namespace n on n.oid=c2.relnamespace where c2.relkind='r' and (n.nspname='public' or (n.nspname,c2.relname) in (('auth','users'),('storage','objects'),('storage','buckets'))) order by 1,2 loop
  execute format('select count(*), coalesce(md5(string_agg(md5(t::text), '''' order by md5(t::text))),''empty'') from %I.%I t', r.s, r.t) into c, h;
  item:='rows '||r.s||'.'||r.t; val:=c||' '||h; return next;
 end loop;
 item:='functions'; select count(*)||' '||md5(string_agg(md5(pg_get_functiondef(p.oid)),'' order by p.oid::regprocedure::text)) into val from pg_proc p where pronamespace='public'::regnamespace and prokind='f'; return next;
 item:='triggers'; select count(*)||' '||md5(string_agg(pg_get_triggerdef(t.oid),'' order by tgrelid::regclass::text,tgname)) into val from pg_trigger t where not tgisinternal; return next;
 item:='policies'; select count(*)||' '||md5(string_agg(tablename||policyname||cmd||coalesce(qual,'')||coalesce(with_check,'')||roles::text,'' order by tablename,policyname)) into val from pg_policies; return next;
 item:='rls tables'; select count(*)::text into val from pg_class where relnamespace='public'::regnamespace and relkind='r' and relrowsecurity; return next;
 item:='constraints'; select count(*)||' '||md5(string_agg(conrelid::regclass::text||conname||pg_get_constraintdef(oid),'' order by conrelid::regclass::text,conname)) into val from pg_constraint where connamespace='public'::regnamespace; return next;
 item:='indexes'; select count(*)||' '||md5(string_agg(indexdef,'' order by indexname)) into val from pg_indexes where schemaname='public'; return next;
 item:='table grants'; select count(*)||' '||md5(string_agg(grantee||table_name||privilege_type,'' order by grantee,table_name,privilege_type)) into val from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated','service_role'); return next;
 item:='function grants'; select count(*)||' '||md5(string_agg(grantee||specific_name||privilege_type,'' order by grantee,routine_name,specific_name)) into val from information_schema.role_routine_grants where routine_schema='public' and grantee in ('anon','authenticated','service_role','PUBLIC'); return next;
 item:='order number sequence'; select last_value::text into val from public.order_number_seq; return next;
end $$;
select item||' | '||val from pg_temp.fp();
