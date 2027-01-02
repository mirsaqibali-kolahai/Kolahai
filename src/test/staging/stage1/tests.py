"""Stage 1 (business ordering) database tests. Run only on the throwaway database built by build.sh."""
import json, subprocess, sys, threading, uuid

PGB = open('/tmp/s1/env.sh').read().split('export PGB=')[1].split()[0]
BASE = [PGB + '/psql', '-h', '/tmp/s1', '-p', '5611', '-d', 'w1', '-qAt', '-v', 'ON_ERROR_STOP=1']
LAT, LNG = 34.0634485, 74.9424243
RESULTS = []

def psql(user, script):
    r = subprocess.run(BASE + ['-U', user, '-c', script], capture_output=True, text=True)
    out = [l for l in r.stdout.strip().splitlines() if l != '']
    if r.returncode:
        err = next((l for l in r.stderr.splitlines() if l.startswith('ERROR')), r.stderr.strip()[:200])
        return False, err.replace('ERROR:  ', ''), out
    return True, (out[-1] if out else ''), out

def su(sql):
    ok, val, out = psql('supabase_admin', sql)
    if not ok: raise RuntimeError(f'setup failed: {val}\n{sql}')
    return val

def owner(sql):  # the database owner, directly
    return psql('postgres', f'begin; {sql}; commit;')

def as_role(role, sub, sql, pre=''):
    claims = json.dumps({'sub': sub, 'role': role}) if sub else json.dumps({'role': role})
    s = f"begin; {pre} set local role {role}; do $x$ begin perform set_config('request.jwt.claim.sub','{sub or ''}',true); perform set_config('request.jwt.claims','{claims}',true); end $x$; {sql}; commit;"
    return psql('postgres', s)

def user(sub, sql, pre=''): return as_role('authenticated', sub, sql, pre)
def service(sql): return as_role('service_role', None, sql)
def anon(sql): return as_role('anon', None, sql)

def check(group, name, passed, detail=''):
    RESULTS.append((group, name, bool(passed), str(detail)[:160]))

def ok(group, name, res, expect=None):
    good = res[0] and (expect is None or res[1] == str(expect))
    check(group, name, good, res[1])

def refused(group, name, res, text=None):
    good = (not res[0]) and (text is None or text in res[1])
    check(group, name, good, res[1])

def new_user(email):
    uid = str(uuid.uuid4())
    su(f"insert into auth.users(id,email,email_confirmed_at,aud,role) values ('{uid}','{email}',now(),'authenticated','authenticated')")
    return uid

def make_residential(uid, name='Test Home'):
    return user(uid, f"update public.profiles set customer_type='residential', customer_name='{name}', phone='9000000001', address='Test address 1' where user_id='{uid}'")

def make_business(uid, name='Test Traders'):
    return user(uid, f"update public.profiles set customer_type='business', business_name='{name}', contact_name='Test Contact', phone='9000000002', address='Test address 2', gst_number='01ABCDE1234F1Z5', monthly_consumption=200 where user_id='{uid}'")

def status(uid): return su(f"select coalesce(business_approval_status,'NULL') from public.profiles where user_id='{uid}'")
def balance(uid): return int(su(f"select coalesce((select balance_paise from public.business_wallets where user_id='{uid}'),0)"))
def ledger_count(uid): return int(su(f"select count(*) from public.wallet_transactions where user_id='{uid}'"))
def order_count(uid): return int(su(f"select count(*) from public.orders where customer_id='{uid}'"))
def day(n): return su(f"select public.first_open_delivery_date() + {n}")

def insert_order(uid, qty, date, method='cod', unit=9900):
    return service(f"insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,payment_method,delivery_date) values ('{uid}','T','9000000001','Test address',{LAT},{LNG},{qty},{unit},{qty*unit},'{method}','{date}') returning id")

def wallet_json(uid, qty, date, new=0, unit=None, jar=24900):
    tiers = lambda q: 9900 if q <= 5 else 8900 if q <= 10 else 7900
    return json.dumps({'customer_id': uid, 'customer_name': 'Test Traders', 'phone': '9000000002', 'address': 'Test address 2', 'lat': LAT, 'lng': LNG,
                       'quantity': qty, 'new_jar_quantity': new, 'unit_price_paise': unit if unit is not None else tiers(qty),
                       'new_jar_unit_price_paise': jar if new else 0, 'delivery_date': date})

def wallet_order(uid, qty, date, **kw):
    return service(f"select public.place_wallet_order('{wallet_json(uid, qty, date, **kw)}'::jsonb)->>'id'")

def topup(uid, paise, pay=None, credit=True):
    rzp = 'order_T' + uuid.uuid4().hex[:12]
    res = service(f"select public.register_wallet_topup('{uid}',{paise},'{rzp}')")
    if not res[0] or not credit: return res, rzp, None
    pay = pay or 'pay_T' + uuid.uuid4().hex[:12]
    return service(f"select public.confirm_wallet_topup_atomic('{res[1]}','{pay}','{rzp}',{paise})"), rzp, (res[1], pay)

def parallel(calls):
    """Each call is (role-runner, sql). Both hold their transaction open briefly so they really overlap."""
    out = [None] * len(calls)
    def run(i, fn, sql): out[i] = fn(sql + '; select pg_sleep(1.2)')
    ts = [threading.Thread(target=run, args=(i, fn, sql)) for i, (fn, sql) in enumerate(calls)]
    for t in ts: t.start()
    for t in ts: t.join()
    return out

# ---------------------------------------------------------------- setup
ADMIN = su("select user_id from public.user_roles where role='admin' limit 1")
su("delete from public.delivery_holidays")                      # test copy only: keep every date open
su("update public.delivery_settings set cutoff_time='23:59:59'")  # first open day = tomorrow
JAR = int(su("select new_jar_price_paise from public.delivery_settings"))
D0 = day(0)

# ---------------------------------------------------------------- A. approval
G = 'A. Business approval'
home = new_user('home@s1.test'); biz = new_user('biz@s1.test'); biz2 = new_user('biz2@s1.test'); other = new_user('other@s1.test')
check(G, 'sign-up creates a profile with no approval status', status(home) == 'NULL' and status(biz) == 'NULL')
ok(G, 'home customer saves a residential profile', make_residential(home))
check(G, 'residential profile keeps NULL approval status', status(home) == 'NULL')
ok(G, 'business registration saves (with GST and monthly consumption)', make_business(biz)); make_business(biz2)
check(G, 'new business profile is pending_approval automatically', status(biz) == 'pending_approval', status(biz))
refused(G, 'business profile without an approval status is refused by the table rule',
        owner(f"alter table public.profiles disable trigger profiles_business_approval_guard; update public.profiles set business_approval_status=null where user_id='{biz}'"), 'profiles_business_approval_status_check')
refused(G, 'a profile with no customer type cannot carry approved',
        owner(f"alter table public.profiles disable trigger profiles_business_approval_guard; update public.profiles set business_approval_status='approved' where user_id='{other}'"), 'profiles_business_approval_status_check')
refused(G, 'a residential profile cannot carry approved',
        owner(f"alter table public.profiles disable trigger profiles_business_approval_guard; update public.profiles set business_approval_status='approved' where user_id='{home}'"), 'profiles_business_approval_status_check')
refused(G, 'customer cannot approve themselves', user(biz, f"update public.profiles set business_approval_status='approved' where user_id='{biz}'"), 'permission denied')
refused(G, 'customer cannot write approval date / admin / reason', user(biz, f"update public.profiles set business_approved_at=now(), business_approved_by='{biz}', business_approval_reason='x' where user_id='{biz}'"), 'permission denied')
refused(G, 'customer cannot approve while changing type in the same request', user(home, f"update public.profiles set customer_type='business', business_name='X Co', contact_name='X Y', business_approval_status='approved' where user_id='{home}'"), 'permission denied')
refused(G, 'server (service role) cannot write approval status', service(f"update public.profiles set business_approval_status='approved' where user_id='{biz}'"), 'permission denied')
refused(G, 'server (service role) cannot insert a profile', service(f"insert into public.profiles(user_id,email) values ('{uuid.uuid4()}','x@x.test')"), 'permission denied')
refused(G, 'database owner updating directly is refused by the trigger', owner(f"update public.profiles set business_approval_status='approved' where user_id='{biz}'"), 'BUSINESS_APPROVAL_FORBIDDEN')
owner("create function public.s1_evil(_u uuid) returns void language sql security definer set search_path='' as $f$ update public.profiles set business_approval_status='approved' where user_id=_u $f$; grant execute on function public.s1_evil(uuid) to authenticated, service_role")
refused(G, 'another owner-run (SECURITY DEFINER) function cannot approve', user(biz, f"select public.s1_evil('{biz}')"), 'BUSINESS_APPROVAL_FORBIDDEN')
refused(G, 'forged setting app.approval_rpc=on does not help a customer', user(biz, f"set local app.approval_rpc='on'; update public.profiles set business_approval_status='approved' where user_id='{biz}'"), 'permission denied')
refused(G, 'forged setting does not help the server role', service(f"set local app.approval_rpc='on'; update public.profiles set business_approval_status='approved' where user_id='{biz}'"), 'permission denied')
refused(G, 'forged setting does not help an owner-run function', user(biz, f"set local app.approval_rpc='on'; select public.s1_evil('{biz}')"), 'BUSINESS_APPROVAL_FORBIDDEN')
owner("drop function public.s1_evil(uuid)")
for r in ['anon', 'authenticated', 'service_role']:
    refused(G, f'{r} cannot become the approval executor', as_role(r, None, 'set local role kolahai_approval_executor'), 'permission denied')
refused(G, 'database owner cannot become the approval executor', owner('set local role kolahai_approval_executor'), 'permission denied')
refused(G, 'login role (authenticator) cannot become the approval executor', psql('authenticator', 'set role kolahai_approval_executor'), 'permission denied')
check(G, 'executor owns exactly one function: decide_business_approval', su("select string_agg(proname, ',') from pg_proc where proowner='kolahai_approval_executor'::regrole") == 'decide_business_approval')
check(G, 'executor owns no tables and cannot create objects', su("select (select count(*) from pg_class where relowner='kolahai_approval_executor'::regrole)::text || has_schema_privilege('kolahai_approval_executor','public','CREATE')::text") == '0false')
check(G, 'executor cannot sign in, inherit or bypass row security', su("select rolcanlogin::text||rolinherit::text||rolbypassrls::text||rolsuper::text||rolcreaterole::text from pg_roles where rolname='kolahai_approval_executor'") == 'falsefalsefalsefalsefalse')
check(G, 'nobody is a member of the executor with SET or INHERIT', su("select count(*) from pg_auth_members where roleid='kolahai_approval_executor'::regrole and (set_option or inherit_option)") == '0')
refused(G, 'customer calling the decision function is refused', user(biz, f"select public.decide_business_approval('{biz}','approved','')"), 'ADMIN_ONLY')
refused(G, 'another customer calling it is refused', user(home, f"select public.decide_business_approval('{biz}','approved','')"), 'ADMIN_ONLY')
refused(G, 'visitor calling it is refused', anon(f"select public.decide_business_approval('{biz}','approved','')"), 'permission denied')
refused(G, 'server role calling it is refused', service(f"select public.decide_business_approval('{biz}','approved','')"), 'permission denied')
check(G, 'still pending after every refused attempt', status(biz) == 'pending_approval')
refused(G, 'admin cannot "approve" a residential profile', user(ADMIN, f"select public.decide_business_approval('{home}','approved','')"), 'BUSINESS_PROFILE_NOT_FOUND')
ok(G, 'admin approves through the decision function', user(ADMIN, f"select public.decide_business_approval('{biz}','approved','')->>'decision'"), 'approved')
check(G, 'profile approved with admin id and time', su(f"select business_approval_status||'|'||(business_approved_by='{ADMIN}')::text||'|'||(business_approved_at is not null)::text from public.profiles where user_id='{biz}'") == 'approved|true|true')
check(G, 'decision written to the history with admin id', su(f"select previous_status||'>'||new_status||'|'||(decided_by='{ADMIN}')::text from public.business_approval_audit where user_id='{biz}'") == 'pending_approval>approved|true')
check(G, 'decision email queued as pending', su(f"select status||'|'||decision||'|'||recipient_email||'|'||attempt_count from public.business_approval_notifications where user_id='{biz}'") == 'pending|approved|biz@s1.test|0')
ok(G, 'admin rejects with a reason', user(ADMIN, f"select public.decide_business_approval('{biz2}','rejected','Documents incomplete')->>'decision'"), 'rejected')
check(G, 'rejection reason saved on profile and history', su(f"select (select business_approval_reason from public.profiles where user_id='{biz2}')||'|'||(select reason from public.business_approval_audit where user_id='{biz2}')") == 'Documents incomplete|Documents incomplete')
refused(G, 'repeating the same decision is refused', user(ADMIN, f"select public.decide_business_approval('{biz}','approved','')"), 'ALREADY_DECIDED')
for what, sql in [('changed', "update public.business_approval_audit set reason='x'"), ('deleted', 'delete from public.business_approval_audit'), ('emptied', 'truncate public.business_approval_audit cascade')]:
    refused(G, f'approval history cannot be {what}, even by the database owner', owner(sql), 'AUDIT_LOG_IMMUTABLE')
refused(G, 'server role cannot write approval history', service(f"insert into public.business_approval_audit(user_id,new_status,decided_by) values ('{biz}','approved','{ADMIN}')"), 'permission denied')
check(G, 'customer cannot read approval history or emails', user(biz, "select (select count(*) from public.business_approval_audit)+(select count(*) from public.business_approval_notifications)")[1] == '0')
# transitions
t = new_user('switch@s1.test'); make_residential(t)
ok(G, 'residential -> business is allowed for the customer', make_business(t))
check(G, 'residential -> business lands on pending_approval', status(t) == 'pending_approval')
user(ADMIN, f"select public.decide_business_approval('{t}','approved','')")
ok(G, 'approved business edits own details without losing approval', user(t, f"update public.profiles set phone='9000000009', gst_number='' where user_id='{t}'"))
check(G, 'approval kept after an ordinary edit', status(t) == 'approved')
ok(G, 'business -> residential is allowed for the customer', make_residential(t))
check(G, 'business -> residential clears status and details', su(f"select coalesce(business_approval_status,'NULL')||'|'||business_approval_reason||'|'||coalesce(business_approved_at::text,'NULL')||'|'||coalesce(business_approved_by::text,'NULL') from public.profiles where user_id='{t}'") == 'NULL||NULL|NULL')
make_business(t)
check(G, 'coming back to business never keeps the old approval', status(t) == 'pending_approval', status(t))
# emails
nid = su(f"select id from public.business_approval_notifications where user_id='{biz}'")
refused(G, 'customer cannot record an email result', user(biz, f"select public.record_business_approval_email_result('{nid}','sent','')"), 'permission denied')
ok(G, 'failed email is recorded', service(f"select public.record_business_approval_email_result('{nid}','failed','Sender not configured')"), 'failed')
check(G, 'failure kept with attempt count and error', su(f"select status||'|'||attempt_count||'|'||last_error from public.business_approval_notifications where id='{nid}'") == 'failed|1|Sender not configured')
check(G, 'a failed email does not undo the decision', status(biz) == 'approved')
ok(G, 'retry that succeeds is recorded as sent', service(f"select public.record_business_approval_email_result('{nid}','sent','')"), 'sent')
check(G, 'sent email keeps both attempts', su(f"select status||'|'||attempt_count||'|'||(sent_at is not null)::text from public.business_approval_notifications where id='{nid}'") == 'sent|2|true')
ok(G, 'a sent email is not reopened by a later failure', service(f"select public.record_business_approval_email_result('{nid}','failed','late')"), 'sent')
check(G, 'admin list shows all business registrations', int(user(ADMIN, "select count(*) from public.list_business_approvals(null)")[1]) >= 5)
ok(G, 'admin list filters pending', user(ADMIN, "select bool_and(approval_status='pending_approval') from public.list_business_approvals('pending_approval')"), 't')
refused(G, 'customer cannot open the approval list', user(biz, "select count(*) from public.list_business_approvals(null)"), 'ADMIN_ONLY')
check(G, 'two existing business records kept and pending', su("select count(*) from public.profiles where customer_number in ('KC-000005','KC-000010') and business_approval_status='pending_approval'") == '2')
ok(G, 'existing customer can still edit own address (order address sync)', user(home, f"update public.profiles set address='New address 5', landmark='Gate' where user_id='{home}'"))
refused(G, 'customer cannot edit another profile', user(home, f"update public.profiles set address='hack' where user_id='{biz}' returning 1"), None) if False else check(G, 'customer cannot edit another profile', user(home, f"update public.profiles set address='hack' where user_id='{biz}'")[0] and su(f"select address from public.profiles where user_id='{biz}'") == 'Test address 2')

# ---------------------------------------------------------------- B. ordering rules
G = 'B. Ordering rules'
pend = new_user('pending@s1.test'); make_business(pend)
rej = biz2
refused(G, 'pending business cannot place an order', insert_order(pend, 2, D0), 'BUSINESS_NOT_APPROVED')
refused(G, 'rejected business cannot place an order', insert_order(rej, 2, D0), 'BUSINESS_NOT_APPROVED')
refused(G, 'existing test business KC-000005 (pending) cannot place an order', insert_order(su("select user_id from public.profiles where customer_number='KC-000005'"), 1, D0), 'BUSINESS_NOT_APPROVED')
ok(G, 'residential order of 20 jars is accepted', insert_order(home, 20, day(1)))
refused(G, 'residential order of 21 jars is refused by the database', insert_order(home, 21, day(1)), 'QUANTITY_EXCEEDS_RESIDENTIAL_LIMIT')
refused(G, 'account with no customer type cannot exceed 20 either', insert_order(other, 21, day(1)), 'QUANTITY_EXCEEDS_RESIDENTIAL_LIMIT')
ok(G, 'approved business order of 21 jars is accepted', insert_order(biz, 21, day(2), unit=7900))
ok(G, 'approved business order of 128 jars is accepted on an empty day', insert_order(biz, 128, day(10), unit=7900))
refused(G, 'order of 129 jars is refused', insert_order(biz, 129, day(11), unit=7900), None)
check(G, 'order keeps the customer type it was booked with', su(f"select string_agg(distinct customer_type, ',') from public.orders where customer_id='{biz}'") == 'business' and su(f"select string_agg(distinct customer_type, ',') from public.orders where customer_id='{home}'") == 'residential')
ok(G, 'residential can book day 7', insert_order(home, 1, day(6)))
refused(G, 'residential cannot book day 8', insert_order(home, 1, day(7)), 'DELIVERY_DATE_CLOSED')
ok(G, 'approved business can book day 30', insert_order(biz, 1, day(29)))
refused(G, 'approved business cannot book day 31', insert_order(biz, 1, day(30)), 'DELIVERY_DATE_CLOSED')
refused(G, 'residential cannot use wallet payment', insert_order(home, 1, day(3), method='wallet'), 'WALLET_BUSINESS_ONLY')
ok(G, 'calendar for a residential customer has 7 days', user(home, f"select count(*) from public.delivery_availability_window({LAT},{LNG})"), 7)
ok(G, 'calendar for an approved business has 30 days', user(biz, f"select count(*) from public.delivery_availability_window({LAT},{LNG})"), 30)
refused(G, 'pending business gets no calendar', user(pend, f"select count(*) from public.delivery_availability_window({LAT},{LNG})"), 'BUSINESS_NOT_APPROVED')
refused(G, 'rejected business gets no calendar', user(rej, f"select count(*) from public.delivery_availability_window({LAT},{LNG})"), 'BUSINESS_NOT_APPROVED')
refused(G, 'visitor cannot call the signed-in calendar', anon(f"select count(*) from public.delivery_availability_window({LAT},{LNG})"), 'permission denied')
ok(G, 'public 7-day calendar unchanged for visitors', anon(f"select count(*) from public.delivery_availability_at({LAT},{LNG})"), 7)
ok(G, 'public 7-day calendar unchanged for a business too', user(biz, f"select count(*) from public.delivery_availability_at({LAT},{LNG})"), 7)
for q, p in [(1, 9900), (5, 9900), (6, 8900), (10, 8900), (11, 7900), (15, 7900), (20, 7900), (50, 7900), (128, 7900)]:
    check(G, f'business price for {q} jars is Rs {p // 100}', su(f"select public.business_unit_price_paise({q})") == str(p))
ok(G, 'approved business sees the 3 price tiers', user(biz, "select count(*) from public.business_pricing_tiers"), 3)
ok(G, 'admin sees the 3 price tiers', user(ADMIN, "select count(*) from public.business_pricing_tiers"), 3)
for who, uid in [('pending business', pend), ('rejected business', rej), ('residential customer', home)]:
    ok(G, f'{who} sees no business prices', user(uid, "select count(*) from public.business_pricing_tiers"), 0)
refused(G, 'visitor cannot read business prices', anon("select count(*) from public.business_pricing_tiers"), 'permission denied')
refused(G, 'customer cannot change price tiers', user(biz, "update public.business_pricing_tiers set unit_price_paise=100"), 'permission denied')
refused(G, 'overlapping price tiers are refused', owner("insert into public.business_pricing_tiers(min_jars,max_jars,unit_price_paise) values (4,7,5000)"), 'PRICING_TIERS_OVERLAP')
# shared 128-jar day
DS = day(4)
ok(G, 'shared day: residential books 20', insert_order(home, 20, DS))
ok(G, 'shared day: business books 100 (total 120)', insert_order(biz, 100, DS, unit=7900))
ok(G, 'shared day: residential books 8 (total 128)', insert_order(home, 8, DS))
refused(G, 'shared day: the 129th jar is refused for a residential customer', insert_order(home, 1, DS), 'DELIVERY_DATE_FULL')
refused(G, 'shared day: the 129th jar is refused for a business', insert_order(biz, 1, DS), 'DELIVERY_DATE_FULL')
check(G, 'shared day holds exactly 128 jars', su(f"select sum(quantity) from public.orders where delivery_date='{DS}' and status<>'cancelled'") == '128')
# payment rules kept
oid = insert_order(home, 1, day(5))[1]
refused(G, 'door order cannot be marked paid without a Razorpay payment', service(f"update public.orders set payment_status='paid' where id='{oid}'"), 'orders_paid_has_payment')
ok(G, 'online payment confirmation still records (paid + Razorpay payment id)', service(f"update public.orders set payment_status='paid', payment_method='online', razorpay_payment_id='pay_S1regress', paid_at=now() where id='{oid}' and payment_status='unpaid' returning payment_status"), 'paid')
ok(G, 'customer cancels own paid online order before the cutoff', user(home, f"select public.cancel_order('{oid}')"), 't')
check(G, 'paid online order cancelled -> refund due (existing refund process)', su(f"select status||'|'||payment_status||'|'||(cancelled_by='{home}')::text from public.orders where id='{oid}'") == 'cancelled|refund_due|true')
ok(G, 'existing refund step still marks it refunded', service(f"update public.orders set payment_status='refunded', refunded_at=now() where id='{oid}' and payment_status='refund_due' returning payment_status"), 'refunded')
refused(G, 'customer cannot insert an order directly', user(home, f"insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise) values ('{home}','T','9000000001','x',{LAT},{LNG},1,1,1)"), 'permission denied')

# ---------------------------------------------------------------- C. wallet
G = 'C. Wallet and ledger'
refused(G, 'customer cannot register a recharge directly', user(biz, f"select public.register_wallet_topup('{biz}',10000,'order_Tx1')"), 'permission denied')
refused(G, 'recharge for a pending business is refused', topup(pend, 10000, credit=False)[0], 'BUSINESS_NOT_APPROVED')
refused(G, 'recharge for a residential customer is refused', topup(home, 10000, credit=False)[0], 'BUSINESS_NOT_APPROVED')
refused(G, 'recharge of Rs 99 is refused', topup(biz, 9900, credit=False)[0], 'TOPUP_AMOUNT_INVALID')
refused(G, 'recharge of Rs 50,001 is refused', topup(biz, 5000100, credit=False)[0], 'TOPUP_AMOUNT_INVALID')
r, rzp1, ids1 = topup(biz, 10000)
check(G, 'recharge of Rs 100 is credited', r[0] and json.loads(r[1])['credited'] is True and balance(biz) == 10000, r[1])
r, rzp2, ids2 = topup(biz, 5000000)
check(G, 'recharge of Rs 50,000 is credited', r[0] and balance(biz) == 5010000, r[1])
r = service(f"select public.confirm_wallet_topup_atomic('{ids2[0]}','{ids2[1]}','{rzp2}',5000000)")
check(G, 'same payment delivered again: success, already processed, no second credit', r[0] and json.loads(r[1]) == {'credited': False, 'alreadyProcessed': True, 'balancePaise': 5010000} and balance(biz) == 5010000 and ledger_count(biz) == 2, r[1])
refused(G, 'repeat with a different amount is refused', service(f"select public.confirm_wallet_topup_atomic('{ids2[0]}','{ids2[1]}','{rzp2}',4000000)"), 'TOPUP_MISMATCH')
refused(G, 'repeat with a different Razorpay order is refused', service(f"select public.confirm_wallet_topup_atomic('{ids2[0]}','{ids2[1]}','order_Tother',5000000)"), 'TOPUP_MISMATCH')
refused(G, 'a different payment id on a paid recharge is refused', service(f"select public.confirm_wallet_topup_atomic('{ids2[0]}','pay_Tdifferent','{rzp2}',5000000)"), 'PAYMENT_ID_MISMATCH')
biz3 = new_user('biz3@s1.test'); make_business(biz3); user(ADMIN, f"select public.decide_business_approval('{biz3}','approved','')")
r3, rzp3, _ = topup(biz3, 20000, credit=False)
refused(G, "one customer's payment cannot be attached to another customer's recharge", service(f"select public.confirm_wallet_topup_atomic('{r3[1]}','{ids2[1]}','{rzp3}',20000)"), 'MISMATCH')
check(G, 'no credit after the refused attempts', balance(biz3) == 0 and balance(biz) == 5010000 and su(f"select status from public.wallet_topups where id='{r3[1]}'") == 'created')
check(G, 'ledger entry has opening and closing balance', su(f"select opening_balance_paise||'>'||closing_balance_paise||'|'||tx_type||'|'||direction from public.wallet_transactions where user_id='{biz}' order by entry_no desc limit 1") == '10000>5010000|recharge|credit')
# wallet order: independent water and jar prices
before = balance(biz)
r = wallet_order(biz, 10, day(3), new=3)
total = 10 * 8900 + 3 * JAR
check(G, f'wallet order: 10 jars at Rs 89 + 3 new jars at Rs {JAR // 100} = Rs {total / 100:.0f} debited', r[0] and balance(biz) == before - total, r[1])
WO = r[1]
check(G, 'wallet order saved as paid, with its own prices', su(f"select payment_method||'|'||payment_status||'|'||unit_price_paise||'|'||new_jar_unit_price_paise||'|'||total_paise||'|'||(paid_at is not null)::text from public.orders where id='{WO}'") == f'wallet|paid|8900|{JAR}|{total}|true')
check(G, 'its debit entry matches order, customer and amount', su(f"select count(*) from public.wallet_transactions where order_id='{WO}' and tx_type='order_debit' and user_id='{biz}' and amount_paise={total} and opening_balance_paise={before} and closing_balance_paise={before - total}") == '1')
n0, l0, b0 = order_count(biz), ledger_count(biz), balance(biz)
refused(G, 'wallet order with a tampered water price is refused', wallet_order(biz, 10, day(3), unit=7900), 'PRICE_CHANGED')
refused(G, 'wallet order with a tampered jar price is refused', wallet_order(biz, 10, day(3), new=2, jar=100), 'PRICE_CHANGED')
refused(G, 'wallet order over the balance is refused', wallet_order(biz3, 2, day(3)), 'INSUFFICIENT_WALLET_BALANCE')
refused(G, 'wallet order on the full shared day is refused', wallet_order(biz, 1, DS), 'DELIVERY_DATE_FULL')
refused(G, 'wallet order for a pending business is refused', wallet_order(pend, 1, day(3)), 'BUSINESS_NOT_APPROVED')
refused(G, 'wallet order beyond day 30 is refused', wallet_order(biz, 1, day(30)), 'DELIVERY_DATE_CLOSED')
check(G, 'every refused wallet order left no order, no ledger entry and no balance change', (order_count(biz), ledger_count(biz), balance(biz)) == (n0, l0, b0) and order_count(biz3) == 0 and ledger_count(biz3) == 0)
refused(G, 'customer cannot call the wallet order function', user(biz, f"select public.place_wallet_order('{wallet_json(biz, 1, day(3))}'::jsonb)"), 'permission denied')
# both-sided consistency at commit
refused(G, 'wallet-paid order without a ledger debit is refused at commit', service(f"insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,payment_method,payment_status,paid_at,delivery_date) values ('{biz}','T','9000000002','x',{LAT},{LNG},1,9900,9900,'wallet','paid',now(),'{day(3)}')"), 'WALLET_ORDER_LEDGER_MISSING')
refused(G, 'unpaid wallet order is refused', service(f"insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,payment_method,delivery_date) values ('{biz}','T','9000000002','x',{LAT},{LNG},1,9900,9900,'wallet','{day(3)}')"), 'orders_paid_has_payment')
refused(G, 'balance changed without a ledger entry is refused at commit (database owner)', owner(f"update public.business_wallets set balance_paise=balance_paise+5000 where user_id='{biz}'"), 'WALLET_RECONCILIATION_MISMATCH')
refused(G, 'ledger credit without a balance change is refused at commit (database owner)', owner(f"insert into public.wallet_transactions(user_id,tx_type,direction,amount_paise,opening_balance_paise,closing_balance_paise,idempotency_key,note,created_by) select '{biz}','admin_credit','credit',5000,balance_paise,balance_paise+5000,'s1-orphan','test entry','{ADMIN}' from public.business_wallets where user_id='{biz}'"), 'WALLET_RECONCILIATION_MISMATCH')
refused(G, 'ledger entry for a customer without a wallet is refused', owner(f"insert into public.wallet_transactions(user_id,tx_type,direction,amount_paise,opening_balance_paise,closing_balance_paise,idempotency_key,note,created_by) values ('{home}','admin_credit','credit',5000,0,5000,'s1-nowallet','test entry','{ADMIN}')"), None)
refused(G, 'new wallet created with money but no ledger is refused at commit', owner(f"insert into public.business_wallets(user_id,balance_paise) values ('{pend}',5000)"), 'WALLET_RECONCILIATION_MISMATCH')
ok(G, 'balance and ledger written together are accepted at commit', owner(f"update public.business_wallets set balance_paise=balance_paise+5000 where user_id='{biz}'; insert into public.wallet_transactions(user_id,tx_type,direction,amount_paise,opening_balance_paise,closing_balance_paise,idempotency_key,note,created_by) select '{biz}','admin_credit','credit',5000,balance_paise-5000,balance_paise,'s1-pair','test pair','{ADMIN}' from public.business_wallets where user_id='{biz}'"))
refused(G, 'entry whose closing balance breaks the running balance is refused at commit', owner(f"update public.business_wallets set balance_paise=balance_paise+5000 where user_id='{biz}'; insert into public.wallet_transactions(user_id,tx_type,direction,amount_paise,opening_balance_paise,closing_balance_paise,idempotency_key,note,created_by) values ('{biz}','admin_credit','credit',5000,1,5001,'s1-chain','test chain','{ADMIN}')"), 'WALLET_RECONCILIATION_MISMATCH')
check(G, 'refused attempts changed nothing', balance(biz) == b0 + 5000 and ledger_count(biz) == l0 + 1)
# no direct writes for any application role
for tb in ['wallet_transactions', 'business_wallets', 'wallet_topups']:
    for what, sql in [('insert into', f"insert into public.{tb} default values"), ('update', f"update public.{tb} set user_id=user_id"), ('delete from', f"delete from public.{tb}"), ('empty', f"truncate public.{tb} cascade")]:
        refused(G, f'server role cannot {what} {tb}', service(sql), 'permission denied')
    refused(G, f'customer cannot write {tb}', user(biz, f"update public.{tb} set user_id=user_id"), 'permission denied')
for what, sql in [('changed', "update public.wallet_transactions set note='x'"), ('deleted', 'delete from public.wallet_transactions'), ('emptied', 'truncate public.wallet_transactions'), ('emptied with CASCADE', 'truncate public.business_wallets cascade')]:
    refused(G, f'ledger cannot be {what}, even by the database owner', owner(sql), 'WALLET_LEDGER_IMMUTABLE')
refused(G, 'a wallet holding money cannot be deleted', owner(f"delete from public.business_wallets where user_id='{biz}'"), None)
for fn, args in [('wallet_post_entry', f"'{biz}','credit','admin_credit',100,'k1',null,null,null,'free money','{biz}'"), ('credit_wallet_atomic', f"'{biz}','admin_credit',100,'k2'"), ('debit_wallet_atomic', f"'{biz}','admin_debit',100,'k3'")]:
    refused(G, f'server role cannot call {fn} directly', service(f"select public.{fn}({args})"), 'permission denied')
    refused(G, f'customer cannot call {fn} directly', user(biz, f"select public.{fn}({args})"), 'permission denied')
refused(G, 'customer cannot confirm a recharge', user(biz, f"select public.confirm_wallet_topup_atomic('{ids1[0]}','{ids1[1]}','{rzp1}',10000)"), 'permission denied')
# admin adjustments
refused(G, 'customer cannot adjust a wallet', user(biz, f"select public.admin_adjust_wallet('{biz}','credit',1000,'free money','a1')"), 'ADMIN_ONLY')
refused(G, 'server role cannot adjust a wallet', service(f"select public.admin_adjust_wallet('{biz}','credit',1000,'free money','a1')"), 'permission denied')
refused(G, 'admin adjustment without a reason is refused', user(ADMIN, f"select public.admin_adjust_wallet('{biz}','credit',1000,' ','a1')"), 'WALLET_NOTE_REQUIRED')
refused(G, 'admin cannot credit a pending business', user(ADMIN, f"select public.admin_adjust_wallet('{pend}','credit',1000,'goodwill','a1')"), 'BUSINESS_NOT_APPROVED')
b1 = balance(biz)
ok(G, 'admin credit with a reason is applied', user(ADMIN, f"select public.admin_adjust_wallet('{biz}','credit',1000,'Goodwill credit','a1')->>'applied'"), 'true')
ok(G, 'admin debit with a reason is applied', user(ADMIN, f"select public.admin_adjust_wallet('{biz}','debit',400,'Correction','a2')->>'applied'"), 'true')
ok(G, 'same admin request repeated: already processed, applied once', user(ADMIN, f"select public.admin_adjust_wallet('{biz}','credit',1000,'Goodwill credit','a1')->>'alreadyProcessed'"), 'true')
refused(G, 'same request key with a different amount is a consistency error', user(ADMIN, f"select public.admin_adjust_wallet('{biz}','credit',9000,'Goodwill credit','a1')"), 'WALLET_PAYMENT_IDENTITY_MISMATCH')
refused(G, 'same request key on another wallet is a consistency error', user(ADMIN, f"select public.admin_adjust_wallet('{biz3}','credit',1000,'Goodwill credit','a1')"), 'WALLET_PAYMENT_IDENTITY_MISMATCH')
refused(G, 'admin debit beyond the balance is refused', user(ADMIN, f"select public.admin_adjust_wallet('{biz3}','debit',1000,'Correction','a3')"), 'INSUFFICIENT_WALLET_BALANCE')
check(G, 'admin adjustments: balance = +1000 -400, entries carry admin id and reason', balance(biz) == b1 + 600 and su(f"select count(*) from public.wallet_transactions where user_id='{biz}' and tx_type like 'admin_%' and created_by='{ADMIN}' and note in ('Goodwill credit','Correction')") == '2')
# privacy
ok(G, 'business sees only its own wallet', user(biz, "select count(*) from public.business_wallets"), 1)
ok(G, 'business sees no ledger entries of another business', user(biz3, f"select count(*) from public.wallet_transactions where user_id='{biz}'"), 0)
ok(G, 'business sees no recharges of another business', user(biz3, f"select count(*) from public.wallet_topups where user_id='{biz}'"), 0)
ok(G, 'residential customer sees no wallets', user(home, "select (select count(*) from public.business_wallets)+(select count(*) from public.wallet_transactions)+(select count(*) from public.wallet_topups)"), 0)
refused(G, 'visitor cannot read wallets', anon("select count(*) from public.business_wallets"), 'permission denied')
check(G, 'admin sees every wallet and ledger entry', int(user(ADMIN, "select count(*) from public.wallet_transactions")[1]) == int(su("select count(*) from public.wallet_transactions")))
refused(G, 'customer cannot run the reconciliation report', user(biz, "select count(*) from public.wallet_reconciliation_check()"), 'ADMIN_ONLY')
ok(G, "business cannot read another customer's orders", user(biz3, f"select count(*) from public.orders where customer_id='{biz}'"), 0)

# ---------------------------------------------------------------- D. cancellation
G = 'D. Cancellation and refunds'
b2 = balance(biz)
ok(G, 'customer cancels a wallet order before the cutoff', user(biz, f"select public.cancel_order('{WO}')"), 't')
check(G, 'wallet refunded immediately with the full amount (water + new jars)', balance(biz) == b2 + total, balance(biz) - b2)
check(G, 'order shows cancelled and refunded, never refund_due', su(f"select status||'|'||payment_status||'|'||(refunded_at is not null)::text from public.orders where id='{WO}'") == 'cancelled|refunded|true')
check(G, 'exactly one refund entry for the order', su(f"select count(*)||'|'||min(amount_paise) from public.wallet_transactions where order_id='{WO}' and tx_type='cancellation_refund'") == f'1|{total}')
ok(G, 'cancelling again does nothing', user(biz, f"select public.cancel_order('{WO}')"), 'f')
refused(G, 'a cancelled wallet order cannot be re-opened and cancelled again for a second refund', service(f"update public.orders set status='placed' where id='{WO}'"), 'WALLET_ORDER_LOCKED')
check(G, 'still one refund, balance unchanged', balance(biz) == b2 + total and su(f"select count(*) from public.wallet_transactions where order_id='{WO}'") == '2')
ok(G, 'admin cancels a wallet order before the cutoff (refund follows)', user(ADMIN, f"select public.admin_cancel_order('{wallet_order(biz, 2, day(3))[1]}')"), 't')
check(G, 'admin cancellation refunded the wallet', balance(biz) == b2 + total)
# orders for tomorrow, then the cutoff passes
W2 = wallet_order(biz, 6, D0)[1]; C1 = insert_order(home, 2, D0)[1]; C2 = insert_order(home, 1, D0)[1]; C3 = insert_order(home, 1, D0)[1]
P1 = insert_order(home, 1, D0)[1]; service(f"update public.orders set payment_status='paid', payment_method='online', razorpay_payment_id='pay_S1late', paid_at=now() where id='{P1}'")
b3, l3 = balance(biz), ledger_count(biz)
ok(G, 'admin cancels a door order before the cutoff without a reason (unchanged)', user(ADMIN, f"select public.admin_cancel_order('{C3}')"), 't')
su("update public.delivery_settings set cutoff_time='00:00:00'")   # the cutoff for tomorrow's delivery has now passed
refused(G, 'after cutoff: business customer cannot cancel the wallet order', user(biz, f"select public.cancel_order('{W2}')"), 'cutoff time has passed')
refused(G, 'after cutoff: residential customer cannot cancel', user(home, f"select public.cancel_order('{C1}')"), 'cutoff time has passed')
refused(G, 'after cutoff: admin cannot cancel the wallet order', user(ADMIN, f"select public.admin_cancel_order('{W2}')"), 'WALLET_REFUND_CUTOFF_PASSED')
refused(G, 'after cutoff: admin cannot cancel the wallet order even with a reason', user(ADMIN, f"select public.admin_cancel_order_with_reason('{W2}','Customer asked')"), 'WALLET_REFUND_CUTOFF_PASSED')
refused(G, 'after cutoff: server role updating the order directly cannot cancel it', service(f"update public.orders set status='cancelled' where id='{W2}'"), 'WALLET_REFUND_CUTOFF_PASSED')
refused(G, 'after cutoff: database owner updating directly cannot cancel it', owner(f"update public.orders set status='cancelled' where id='{W2}'"), 'WALLET_REFUND_CUTOFF_PASSED')
refused(G, 'after cutoff: marking it refunded directly is refused', service(f"update public.orders set status='cancelled', payment_status='refunded', refunded_at=now() where id='{W2}'"), 'WALLET_REFUND_CUTOFF_PASSED')
refused(G, 'moving the delivery date to escape the cutoff is refused', service(f"update public.orders set delivery_date='{day(20)}' where id='{W2}'"), 'WALLET_ORDER_LOCKED')
refused(G, 'changing a wallet order into a door order is refused', service(f"update public.orders set payment_method='cod', payment_status='unpaid' where id='{W2}'"), 'WALLET_ORDER_LOCKED')
refused(G, 'changing a wallet order amount is refused', service(f"update public.orders set total_paise=1 where id='{W2}'"), 'WALLET_ORDER_LOCKED')
check(G, 'no refund was credited after the cutoff', balance(biz) == b3 and ledger_count(biz) == l3 and su(f"select status||'|'||payment_status from public.orders where id='{W2}'") == 'placed|paid')
refused(G, 'after cutoff: admin cancelling a door order without a reason is refused', user(ADMIN, f"select public.admin_cancel_order('{C1}')"), 'ADMIN_CANCEL_REASON_REQUIRED')
refused(G, 'after cutoff: a blank or two-letter reason is refused', user(ADMIN, f"select public.admin_cancel_order_with_reason('{C1}',' ab ')"), 'ADMIN_CANCEL_REASON_REQUIRED')
refused(G, 'customer cannot use the admin cancellation', user(home, f"select public.admin_cancel_order_with_reason('{C1}','let me out')"), 'Only the owner')
ok(G, 'after cutoff: admin cancels a door order with a reason', user(ADMIN, f"select public.admin_cancel_order_with_reason('{C1}','Vehicle breakdown')"), 't')
check(G, 'reason and admin id saved on the order', su(f"select status||'|'||cancellation_reason||'|'||(cancelled_by='{ADMIN}')::text||'|'||payment_status from public.orders where id='{C1}'") == 'cancelled|Vehicle breakdown|true|unpaid')
ok(G, 'after cutoff: admin cancels a paid online order with a reason', user(ADMIN, f"select public.admin_cancel_order_with_reason('{P1}','Customer not available')"), 't')
check(G, 'paid online order stays in the existing refund process (refund_due)', su(f"select status||'|'||payment_status from public.orders where id='{P1}'") == 'cancelled|refund_due')
ok(G, 'wallet order after the cutoff can still go out and be delivered', service(f"update public.orders set status='out_for_delivery' where id='{W2}' returning status"), 'out_for_delivery')
su("update public.delivery_settings set cutoff_time='23:59:59'")

# ---------------------------------------------------------------- E. concurrency
G = 'E. Simultaneous requests'
def fresh_business(email, paise):
    u = new_user(email); make_business(u); user(ADMIN, f"select public.decide_business_approval('{u}','approved','')")
    if paise: topup(u, paise)
    return u
# 1. two debits against one balance (2 jars = Rs 198)
c1 = fresh_business('c1@s1.test', 19800)
sql = lambda u, q, d, **kw: f"select public.place_wallet_order('{wallet_json(u, q, d, **kw)}'::jsonb)->>'id'"
r = parallel([(service, sql(c1, 2, day(12))), (service, sql(c1, 2, day(13)))])
check(G, 'two orders for the whole balance at once: exactly one succeeds', sorted(x[0] for x in r) == [False, True], [x[1] for x in r])
check(G, '... the other is refused for insufficient balance', any('INSUFFICIENT_WALLET_BALANCE' in x[1] for x in r if not x[0]))
check(G, '... balance is 0 with one order and one debit', balance(c1) == 0 and order_count(c1) == 1 and su(f"select count(*) from public.wallet_transactions where user_id='{c1}' and tx_type='order_debit'") == '1')
# 2. credit and debit together
c2 = fresh_business('c2@s1.test', 50000)
rz = 'order_T' + uuid.uuid4().hex[:12]; tid = service(f"select public.register_wallet_topup('{c2}',100000,'{rz}')")[1]
r = parallel([(service, f"select public.confirm_wallet_topup_atomic('{tid}','pay_Tc2','{rz}',100000)->>'credited'"), (service, sql(c2, 5, day(14)))])
check(G, 'recharge and order at the same moment: both succeed', all(x[0] for x in r), [x[1] for x in r])
check(G, '... final balance is exact (500 + 1000 - 495 = Rs 1005)', balance(c2) == 50000 + 100000 - 5 * 9900, balance(c2))
check(G, '... ledger runs without a gap (each opening = previous closing)', su(f"select bool_and(opening_balance_paise = prev) from (select opening_balance_paise, coalesce(lag(closing_balance_paise) over (order by entry_no),0) prev from public.wallet_transactions where user_id='{c2}') x") == 't')
# 3. identical webhook deliveries
c3 = fresh_business('c3@s1.test', 0)
rz = 'order_T' + uuid.uuid4().hex[:12]; tid = service(f"select public.register_wallet_topup('{c3}',250000,'{rz}')")[1]
call = f"select public.confirm_wallet_topup_atomic('{tid}','pay_Tc3','{rz}',250000)::text"
r = parallel([(service, call), (service, call), (service, call)])
res = [json.loads(x[1]) for x in r if x[0]]
check(G, 'three identical payment notices at once: all answer successfully', len(res) == 3, [x[1] for x in r])
check(G, '... exactly one credits, the others report already processed', sorted(x['credited'] for x in res) == [False, False, True] and sorted(x['alreadyProcessed'] for x in res) == [False, True, True])
check(G, '... one ledger entry, balance credited once', balance(c3) == 250000 and ledger_count(c3) == 1)
# 3b. same payment racing for two different recharges
c4 = fresh_business('c4@s1.test', 0); c5 = fresh_business('c5@s1.test', 0)
ra, rb = 'order_T' + uuid.uuid4().hex[:12], 'order_T' + uuid.uuid4().hex[:12]
ta = service(f"select public.register_wallet_topup('{c4}',30000,'{ra}')")[1]; tb = service(f"select public.register_wallet_topup('{c5}',30000,'{rb}')")[1]
r = parallel([(service, f"select public.confirm_wallet_topup_atomic('{ta}','pay_Tshared','{ra}',30000)->>'credited'"), (service, f"select public.confirm_wallet_topup_atomic('{tb}','pay_Tshared','{rb}',30000)->>'credited'")])
check(G, 'one payment claimed by two recharges at once: one credit, one consistency error', sorted(x[0] for x in r) == [False, True] and any('MISMATCH' in x[1] for x in r if not x[0]), [x[1] for x in r])
check(G, '... money credited to one wallet only', balance(c4) + balance(c5) == 30000)
# 4. wallet orders racing for the last jars of a day
c6 = fresh_business('c6@s1.test', 5000000); c7 = fresh_business('c7@s1.test', 5000000)
DC = day(15); insert_order(biz, 100, DC, unit=7900)
b6, b7 = balance(c6), balance(c7)
r = parallel([(service, sql(c6, 20, DC)), (service, sql(c7, 20, DC))])
check(G, 'two 20-jar wallet orders for the last 28 jars: exactly one succeeds', sorted(x[0] for x in r) == [False, True], [x[1] for x in r])
check(G, '... the other is refused as fully booked', any('DELIVERY_DATE_FULL' in x[1] for x in r if not x[0]))
check(G, '... the day holds 120 jars, never more than 128', su(f"select sum(quantity) from public.orders where delivery_date='{DC}' and status<>'cancelled'") == '120')
check(G, '... only the successful order was charged', sorted([b6 - balance(c6), b7 - balance(c7)]) == [0, 20 * 7900] and order_count(c6) + order_count(c7) == 1)
# 5. residential and business racing for one jar
DR = day(5); left = int(su(f"select public.delivery_zone_remaining((select id from public.delivery_zones limit 1),'{DR}',128)"))
insert_order(biz, left - 1, DR, unit=7900) if left > 1 else None
r = parallel([(service, f"insert into public.orders(customer_id,customer_name,phone,address,lat,lng,quantity,unit_price_paise,total_paise,payment_method,delivery_date) values ('{home}','T','9000000001','x',{LAT},{LNG},1,9900,9900,'cod','{DR}') returning id"), (service, sql(c6, 1, DR))])
check(G, 'residential door order and business wallet order for the last jar: exactly one succeeds', sorted(x[0] for x in r) == [False, True], [x[1] for x in r])
check(G, '... that day holds exactly 128 jars', su(f"select sum(quantity) from public.orders where delivery_date='{DR}' and status<>'cancelled'") == '128')
# 6. double cancellation
c8 = fresh_business('c8@s1.test', 100000); o8 = wallet_order(c8, 3, day(16))[1]
r = parallel([(lambda s: user(c8, s), f"select public.cancel_order('{o8}')"), (lambda s: user(ADMIN, s), f"select public.admin_cancel_order('{o8}')")])
check(G, 'customer and admin cancel the same wallet order at once: refunded once', balance(c8) == 100000 and su(f"select count(*) from public.wallet_transactions where order_id='{o8}' and tx_type='cancellation_refund'") == '1', [x[1] for x in r])

# ---------------------------------------------------------------- F. reconciliation
G = 'F. Reconciliation'
ok(G, 'admin reconciliation report finds no mismatched wallet', user(ADMIN, "select count(*) from public.wallet_reconciliation_check()"), 0)
check(G, 'independent check: every balance = credits - debits', su("select count(*) from public.business_wallets w where w.balance_paise <> coalesce((select sum(case direction when 'credit' then amount_paise else -amount_paise end) from public.wallet_transactions t where t.user_id=w.user_id),0)") == '0')
check(G, 'independent check: every entry satisfies opening +/- amount = closing', su("select count(*) from public.wallet_transactions where closing_balance_paise <> opening_balance_paise + case direction when 'credit' then amount_paise else -amount_paise end") == '0')
check(G, 'independent check: every entry opens on the previous closing balance', su("select count(*) from (select opening_balance_paise o, coalesce(lag(closing_balance_paise) over (partition by user_id order by entry_no),0) p from public.wallet_transactions) x where o<>p") == '0')
check(G, 'every wallet-paid order has exactly one matching debit', su("select count(*) from public.orders o where o.payment_method='wallet' and (select count(*) from public.wallet_transactions t where t.order_id=o.id and t.tx_type='order_debit' and t.amount_paise=o.total_paise and t.user_id=o.customer_id)<>1") == '0')
check(G, 'every refunded wallet order has exactly one matching refund, paid ones none', su("select count(*) from public.orders o where o.payment_method='wallet' and (select count(*) from public.wallet_transactions t where t.order_id=o.id and t.tx_type='cancellation_refund' and t.amount_paise=o.total_paise)<>(o.payment_status='refunded')::int") == '0')
check(G, 'no order ledger entry points at a non-wallet order', su("select count(*) from public.wallet_transactions t join public.orders o on o.id=t.order_id where o.payment_method<>'wallet'") == '0')
check(G, 'wallets tested', int(su("select count(*) from public.business_wallets")) >= 8, su("select count(*)||' wallets, '||(select count(*) from public.wallet_transactions)||' ledger entries' from public.business_wallets"))
check(G, 'the 13 original accounts and 53 original orders are untouched', su("select (select count(*) from public.profiles where customer_number <= 'KC-000013')||'|'||(select count(*) from public.orders where order_number <= 'KB-000076')") == '13|53')

# ---------------------------------------------------------------- report
failed = [r for r in RESULTS if not r[2]]
group = None
for g, name, passed, detail in RESULTS:
    if g != group: print(f'\n== {g}'); group = g
    print(f"  {'PASS' if passed else 'FAIL'}  {name}" + (f'   <- {detail}' if (not passed or '-v' in sys.argv) and detail else ''))
print(f'\n{len(RESULTS) - len(failed)} passed, {len(failed)} failed, {len(RESULTS)} total')
sys.exit(1 if failed else 0)
