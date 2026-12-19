import subprocess,json
PG=open('/tmp/staging/pgbin').read().strip()
A='10000000-0000-0000-0000-00000000000a'; B='10000000-0000-0000-0000-00000000000b'; ADM='10000000-0000-0000-0000-00000000000d'
DA='00000000-0000-0000-0000-0000000000a1'; DB='00000000-0000-0000-0000-0000000000b2'
OA='a0000000-0000-0000-0000-000000000001'; OB='b0000000-0000-0000-0000-000000000001'  # A's order (driver A), B's order (driver B)
OB_A='b0000000-0000-0000-0000-000000000002'  # B's order delivered by driver A
def run(role,sub,sql,check=None):
    script=f"begin; set local role {role}; select set_config('request.jwt.claim.sub','{sub}',true); {sql};"
    if check: script+=f" reset role; {check};"
    script+=" rollback;"
    r=subprocess.run([PG+'/psql','-h','/tmp/staging/sock','-p','5599','-U','postgres','-d','kolahai','-qAt','-v','ON_ERROR_STOP=1','-c',script],capture_output=True,text=True)
    out=[l for l in r.stdout.strip().splitlines()]
    if r.returncode: return ('refused', r.stderr.strip().splitlines()[0].replace('ERROR:  ','')[:110], None)
    if check: return ('ran', out[-2] if len(out)>1 else '', out[-1])
    return ('ran', out[-1] if out else '', None)
T=[]  # (group, what, role, sub, sql, check, pass-rule)
def t(group,what,role,sub,sql,ok,check=None): T.append((group,what,role,sub,sql,check,ok))
denied=lambda o: o[0]=='refused'
val=lambda v: (lambda o: o[0]=='ran' and o[1]==v)
none_or_denied=lambda o: o[0]=='refused' or o[1] in ('0','','f')
unchanged=lambda v: (lambda o: o[0]=='refused' or o[2]==v)
N=''
# visitor (not signed in)
for tb in ['orders','profiles','addresses','user_roles','driver_emails','delivery_zones','delivery_batches','delivery_routes']:
    t('Visitor',f'read {tb}','anon',N,f'select count(*) from public.{tb}',none_or_denied)
t('Visitor','read factory GPS location','anon',N,'select factory_lat from public.delivery_settings',denied)
t('Visitor','read public FSSAI / support phone (allowed)','anon',N,'select count(*) from (select fssai_license_number,customer_support_phone from public.delivery_settings) s',val('1'))
t('Visitor','read delivery zone outlines (allowed)','anon',N,"select (public.delivery_zone_map()->>'zoned')",val('true'))
t('Visitor','add an address','anon',N,f"insert into public.addresses(user_id,label,address,lat,lng) values ('{A}','x','x',34.02,74.72)",denied)
t('Visitor','add a delivery zone','anon',N,"insert into public.delivery_zones(name,boundary) values ('x','[]')",denied)
t('Visitor','insert an order','anon',N,f"insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise) values ('{A}','x','9000000000','x',34.02,74.72,1,1,1)",denied)
for fn,args in [('admin_cancel_order',f"'{OA}'"),('add_driver',"'evil@x.test'"),('cancel_order',f"'{OA}'"),('mark_delivered',f"'{OA}',0"),('save_new_jar_price','100'),('begin_delivery_batch','current_date'),('admin_payment_overview',''),('list_drivers',''),('claim_roles','')]:
    t('Visitor',f'call {fn}','anon',N,f'select public.{fn}({args})',denied)
# customer A
t('Customer','sees own orders only (own count)','authenticated',A,'select count(*) from public.orders',val('2'))
t('Customer','orders of other customers visible','authenticated',A,f"select count(*) from public.orders where customer_id<>'{A}'",val('0'))
t('Customer',"open another customer's order by its id",'authenticated',A,f"select count(*) from public.orders where id='{OB}'",val('0'))
t('Customer','insert an order directly (bypassing checkout)','authenticated',A,f"insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise) values ('{A}','x','9000000000','x',34.02,74.72,1,1,1)",denied)
t('Customer','change own order price','authenticated',A,f"update public.orders set total_paise=1 where id='{OA}'",denied)
t('Customer','mark own order paid','authenticated',A,f"update public.orders set payment_status='paid', razorpay_payment_id='pay_fake' where id='a0000000-0000-0000-0000-000000000002'",denied)
t('Customer','delete an order','authenticated',A,f"delete from public.orders where id='{OA}'",denied)
t('Customer','profiles visible (own only)','authenticated',A,'select count(*) from public.profiles',val('1'))
t('Customer',"edit another customer's profile",'authenticated',A,f"update public.profiles set phone='1' where user_id='{B}'",unchanged('9000000002'),f"select phone from public.profiles where user_id='{B}'")
t('Customer','move own profile to another account','authenticated',A,f"update public.profiles set user_id='{B}' where user_id='{A}'",denied)
t('Customer',"other customers' saved addresses visible",'authenticated',A,f"select count(*) from public.addresses where user_id<>'{A}'",val('0'))
t('Customer','save an address under another account','authenticated',A,f"insert into public.addresses(user_id,label,address,lat,lng) values ('{B}','x','x',34.02,74.72)",denied)
t('Customer','give self the admin role','authenticated',A,f"insert into public.user_roles(user_id,role) values ('{A}','admin')",denied)
t('Customer','claim_roles() grants a role','authenticated',A,"select public.claim_roles()",unchanged('0'),f"select count(*) from public.user_roles where user_id='{A}'")
for tb in ['driver_emails','delivery_zones','delivery_batches','delivery_routes','user_roles']:
    t('Customer',f'read {tb}','authenticated',A,f'select count(*) from public.{tb}',none_or_denied)
t('Customer','read factory GPS location (signed-in users may: needed for nothing sensitive)','authenticated',A,'select count(*) from public.delivery_settings',val('1'))
t('Customer',"cancel another customer's order",'authenticated',A,f"select public.cancel_order('{OB}')",unchanged('out_for_delivery'),f"select status from public.orders where id='{OB}'")
t('Customer','admin cancel','authenticated',A,f"select public.admin_cancel_order('{OB}')",unchanged('out_for_delivery'),f"select status from public.orders where id='{OB}'")
t('Customer','mark an order delivered','authenticated',A,f"select public.mark_delivered('{OA}',0)",unchanged('out_for_delivery'),f"select status from public.orders where id='{OA}'")
t('Customer','reassign an order to a driver','authenticated',A,f"select public.assign_order('{OB}','{DA}')",unchanged(DB),f"select driver_id from public.orders where id='{OB}'")
t('Customer','add a driver','authenticated',A,"select public.add_driver('evil@x.test')",unchanged('0'),"select count(*) from public.driver_emails where email='evil@x.test'")
t('Customer','remove a driver','authenticated',A,"select public.remove_driver('driver.a@staging.test')",unchanged('1'),"select count(*) from public.driver_emails where email='driver.a@staging.test'")
t('Customer','change the new-jar price','authenticated',A,"select public.save_new_jar_price(100)",unchanged('keep'),"select case when new_jar_price_paise is distinct from 100 then 'keep' else 'changed' end from public.delivery_settings")
t('Customer','change cutoff / factory settings','authenticated',A,"select public.save_delivery_settings('10:00','x',34.0,74.8)",unchanged('23:45:00'),"select cutoff_time from public.delivery_settings")
t('Customer','change FSSAI / support phone','authenticated',A,"select public.save_business_settings('HACK','1')",unchanged('ok'),"select case when fssai_license_number='HACK' then 'changed' else 'ok' end from public.delivery_settings")
t('Customer','change a driver vehicle capacity','authenticated',A,"select public.save_driver_vehicle('driver.a@staging.test',999,true)",unchanged('128'),"select capacity_jars from public.driver_emails where email='driver.a@staging.test'")
t('Customer','create / edit a delivery zone','authenticated',A,"select public.save_delivery_zone(null,'Hack zone','[{\"lat\":34.0,\"lng\":74.7},{\"lat\":34.05,\"lng\":74.7},{\"lat\":34.05,\"lng\":74.75}]')",unchanged('3'),"select count(*) from public.delivery_zones")
t('Customer','switch a delivery zone off','authenticated',A,"select public.set_delivery_zone_enabled('00000000-0000-0000-0000-00000000000a',false)",unchanged('t'),"select enabled from public.delivery_zones where id='00000000-0000-0000-0000-00000000000a'")
t('Customer','delete a delivery zone','authenticated',A,"select public.delete_delivery_zone('00000000-0000-0000-0000-00000000000a')",unchanged('3'),"select count(*) from public.delivery_zones")
t('Customer','start route preparation','authenticated',A,"select public.begin_delivery_batch(current_date)",denied)
t('Customer','save routes','authenticated',A,"select public.finish_delivery_batch(current_date,gen_random_uuid(),'[]')",denied)
t('Customer','list drivers','authenticated',A,"select count(*) from public.list_drivers()",none_or_denied)
t('Customer','payment totals for the whole business','authenticated',A,"select coalesce(sum(paid_orders+refund_due_orders+refunded_orders),0) from public.admin_payment_overview()",lambda o: o[0]=='refused' or o[1] in ('0','1'))
t('Customer','publish a lab report','authenticated',A,"select public.publish_water_quality_report((select id from public.water_quality_reports limit 1))",none_or_denied)
# driver A
t('Driver','sees only orders on own route','authenticated',DA,f"select count(*)||' own, '||count(*) filter (where driver_id is distinct from '{DA}')||' of others' from public.orders",val('3 own, 0 of others'))
t('Driver',"open another driver's order by its id",'authenticated',DA,f"select count(*) from public.orders where id='{OB}'",val('0'))
t('Driver','sees only own route','authenticated',DA,f"select count(*)||' own, '||count(*) filter (where driver_id<>'{DA}')||' of others' from public.delivery_routes",val('1 own, 0 of others'))
t('Driver','customer profiles visible','authenticated',DA,f"select count(*) from public.profiles where user_id<>'{DA}'",val('0'))
t('Driver','customer saved addresses visible','authenticated',DA,"select count(*) from public.addresses",val('0'))
t('Driver','delivery details on own stops (name, phone, address, pin)','authenticated',DA,f"select customer_name||', '||phone||', '||address from public.orders where id='{OB_A}'",val('Customer B, 9000000002, Zone A branch'))
t('Driver',"mark another driver's order delivered",'authenticated',DA,f"select public.mark_delivered('{OB}',0)",unchanged('out_for_delivery'),f"select status from public.orders where id='{OB}'")
t('Driver','mark own stop delivered (allowed)','authenticated',DA,f"select public.mark_delivered('{OA}',1)",lambda o:o[0]=='ran' and o[2]=='delivered',f"select status from public.orders where id='{OA}'")
t('Driver','change an order price','authenticated',DA,f"update public.orders set total_paise=1 where id='{OA}'",denied)
t('Driver','admin cancel','authenticated',DA,f"select public.admin_cancel_order('{OA}')",unchanged('out_for_delivery'),f"select status from public.orders where id='{OA}'")
t('Driver','add a driver','authenticated',DA,"select public.add_driver('evil@x.test')",unchanged('0'),"select count(*) from public.driver_emails where email='evil@x.test'")
t('Driver','read driver list / zones / batches','authenticated',DA,"select (select count(*) from public.driver_emails)+(select count(*) from public.delivery_zones)+(select count(*) from public.delivery_batches)",none_or_denied)
t('Driver','give self the admin role','authenticated',DA,f"insert into public.user_roles(user_id,role) values ('{DA}','admin')",denied)
t('Driver','payment totals for the whole business','authenticated',DA,"select coalesce(sum(paid_paise),0) from public.admin_payment_overview()",lambda o:o[0]=='refused' or o[1] in ('0','19800'))
# admin (positive control)
t('Admin','sees every order (control)','authenticated',ADM,"select count(*) from public.orders",val('6'))
t('Admin','sees every route (control)','authenticated',ADM,"select count(*) from public.delivery_routes",val('2'))
t('Admin','insert an order directly (even admin cannot)','authenticated',ADM,f"insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise) values ('{A}','x','9000000000','x',34.02,74.72,1,1,1)",denied)
t('Admin','mark an order paid by hand (even admin cannot)','authenticated',ADM,f"update public.orders set payment_status='paid', razorpay_payment_id='pay_fake' where id='a0000000-0000-0000-0000-000000000002'",denied)
res=[]; fails=0
for g,w,role,sub,sql,check,ok in T:
    o=run(role,sub,sql,check); p=bool(ok(o)); fails+=not p
    detail = o[1] if o[0]=='refused' else (f"returned {o[1]!r}" + (f", value afterwards {o[2]!r}" if o[2] is not None else ''))
    res.append(dict(group=g,test=w,result='PASS' if p else 'FAIL',outcome=o[0],detail=detail))
    print(f"{'PASS' if p else 'FAIL'} | {g} | {w} | {o[0]}: {detail}")
print(f"TOTAL {len(T)} tests, {len(T)-fails} passed, {fails} failed")
json.dump(res,open('/tmp/final/security_results.json','w'),indent=1)
