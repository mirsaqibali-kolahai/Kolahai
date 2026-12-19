import http.client,time,json,threading,statistics,sys
UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36'
K='sb_publishable_AXZL2qxw33xSN-3bjz5aIA_bn2c1WI8'; API='rfpgbdquhxmunjyzrvzc.supabase.co'
def req(host,method,path,body=None,headers=None):
    t0=time.time()
    try:
        c=http.client.HTTPSConnection(host,timeout=30); c.request(method,path,body=body,headers=headers or {})
        r=c.getresponse(); first=time.time()-t0; data=r.read(); c.close()
        return r.status,first,time.time()-t0,len(data)
    except Exception as e:
        return 'ERR:'+type(e).__name__,None,time.time()-t0,0
def visitor(out,i):
    h={'apikey':K,'Content-Type':'application/json'}
    out.append(('home',)+req('kolahai.com','GET','/',headers={'User-Agent':UA,'Accept-Encoding':'gzip'}))
    out.append(('zones',)+req(API,'POST','/rest/v1/rpc/delivery_zone_map','{}',h))
    out.append(('calendar',)+req(API,'POST','/rest/v1/rpc/delivery_availability_at',json.dumps({'_lat':34.03+(i%20)/1000,'_lng':74.83+(i%20)/1000}),h))
    out.append(('settings',)+req(API,'GET','/rest/v1/delivery_settings?select=cutoff_time,new_jar_price_paise&id=is.true',headers=h))
def pct(v,p): v=sorted(v); return v[min(len(v)-1,int(len(v)*p))]
rows=[]
for n in (20,50,100,200):
    out=[]; ths=[threading.Thread(target=visitor,args=(out,i)) for i in range(n)]; t0=time.time()
    [t.start() for t in ths]; [t.join() for t in ths]; wall=time.time()-t0
    for kind in ('home','zones','calendar','settings'):
        r=[x for x in out if x[0]==kind]; ok=[x for x in r if x[1]==200]; bad=[x[1] for x in r if x[1]!=200]
        tot=[x[3] for x in ok] or [0]; first=[x[2] for x in ok] or [0]
        row=dict(visitors=n,request=kind,sent=len(r),ok=len(ok),failed=len(bad),failures=sorted(set(map(str,bad))),first_byte_typical_ms=round(statistics.median(first)*1000),typical_ms=round(statistics.median(tot)*1000),p95_ms=round(pct(tot,0.95)*1000),slowest_ms=round(max(tot)*1000))
        rows.append(row); print(row)
    print('  wall',round(wall,1),'s'); time.sleep(5)
json.dump(rows,open(sys.argv[1],'w'),indent=1)
print('TOTAL sent',sum(r['sent'] for r in rows),'failed',sum(r['failed'] for r in rows))
