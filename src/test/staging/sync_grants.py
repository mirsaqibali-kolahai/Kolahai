import json,subprocess,sys
db=sys.argv[1]; PG=open('/tmp/staging/pgbin').read().strip()
def q(sql):
    r=subprocess.run([PG+'/psql','-h','/tmp/staging/sock','-p','5599','-U','postgres','-d',db,'-qAt','-v','ON_ERROR_STOP=1','-c',sql],capture_output=True,text=True)
    if r.returncode: raise SystemExit(r.stderr)
    return r.stdout.strip()
live=json.load(open('/tmp/final/live_grants.json'))
names={'S':'select','I':'insert','U':'update','D':'delete'}
sql=["grant all on all tables in schema public to service_role","grant execute on all functions in schema public to service_role","grant usage on all sequences in schema public to service_role"]
for role,key in (('anon','anon_tables'),('authenticated','auth_tables')):
    for t,p in live[key].items():
        for c in p: sql.append(f"grant {names[c]} on public.{t} to {role}")
for role,key in (('anon','anon_exec'),('authenticated','auth_exec')):
    for f in live[key]:
        for sig in q(f"select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname='{f}'").splitlines():
            sql.append(f"grant execute on function {sig} to {role}")
q(';'.join(sql))
# report remaining differences (staging looser or stricter than live)
for role,key in (('anon','anon_exec'),('authenticated','auth_exec')):
    got=set(q(f"select distinct proname from pg_proc p where pronamespace='public'::regnamespace and has_function_privilege('{role}',p.oid,'execute') and proname not like 'lt_%'").split())
    print(role,'functions: staging-only',sorted(got-set(live[key])),'live-only',sorted(set(live[key])-got))
for role,key in (('anon','anon_tables'),('authenticated','auth_tables')):
    for t,p in live[key].items():
        got=''.join(c for c in 'SIUD' if q(f"select has_table_privilege('{role}','public.{t}','{names[c]}')")=='t')
        if got!=p: print(role,t,'staging',got,'live',p)
print('grants synced')
