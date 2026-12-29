import json,datetime as dt,re,http.server,threading,functools,io,sys
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np,tifffile
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8123),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory='app/assets'));threading.Thread(target=srv.serve_forever,daemon=True).start()
b=io.BytesIO();Image.new('RGB',(64,64),'#7d8570').save(b,'JPEG');JPG=b.getvalue()
T=dt.date.today();calls=[];fail={'rain':False}
def color(u):
    c='#7d8570'
    for k,v in (('2010_2011','#c03030'),('NAIPImagery','#3030c0'),('/tile/10/','#30c030'),('server.arcgis','#c0c030')):
        if k in u:c=v
    b=io.BytesIO();Image.new('RGB',(64,64),c).save(b,'JPEG',quality=95);return b.getvalue()
def route(r):
    u=urlparse(r.request.url);q=parse_qs(u.query)
    if u.path=='/elev':
        if fail.get('elev'):return r.fulfill(status=502)
        # a valley running north-south just west of the house, falling to the south
        calls.append(r.request.url);x0,y0,x1,y1=[float(v) for v in q['bbox'][0].split(',')];n=int(q['size'][0].split(',')[0]);k=.7735
        X,Y=np.meshgrid(x0+(np.arange(n)+.5)*(x1-x0)/n,y1-(np.arange(n)+.5)*(y1-y0)/n);cx,cy=(x0+x1)/2,(y0+y1)/2;z=(100+np.abs((X-cx)*k+18)*.09+(Y-cy)*k*.07).astype('float32')
        b=io.BytesIO();tifffile.imwrite(b,z,compression=fail.get('comp'),tile=(128,128) if fail.get('tile') else None);return r.fulfill(body=b.getvalue(),content_type='image/tiff')
    if u.path.startswith('/md/'):
        calls.append(r.request.url)
        if fail.get('photos'):return r.fulfill(status=502)
        im=Image.new('RGB',(48,48),'black')
        if 'USDA_57' not in u.path and not fail.get('blank'):im.paste('#aabbaa',(0,0,24,48))
        b=io.BytesIO();im.save(b,'JPEG');return r.fulfill(body=b.getvalue(),content_type='image/jpeg')
    if u.path.startswith('/meta/'):
        if fail.get('slow'):
            import time;time.sleep(.12)
        if fail.get('photos') or (fail.get('one') and '2017_r21' in u.path):return r.fulfill(status=502)
        y=int(u.path.split('Metadata_')[1][:4]);d={2014:'20111105',2015:'20111105',2016:'20150402',2017:'20150402',2018:'20180810'}.get(y,'20240301')
        return r.fulfill(json={'results':[{'layerId':2,'attributes':{'SRC_DATE':'20250101','MinMapLevel':'20','MaxMapLevel':'21' if not fail.get('noclose') else '0'}},{'layerId':4,'attributes':{'SRC_DATE':d,'MinMapLevel':'12','MaxMapLevel':'19'}},{'layerId':12,'attributes':{'SRC_DATE':'Null','MinMapLevel':'0','MaxMapLevel':'11'}}]})
    if u.hostname=='127.0.0.1':return r.continue_()
    H={'Access-Control-Allow-Origin':'*'}
    if 'open-meteo' in u.hostname:
        calls.append(r.request.url)
        if fail['rain']:return r.fulfill(status=429,headers=H,json={'error':True})
        if 'archive' in u.hostname:a,z=[dt.date.fromisoformat(q[k][0]) for k in('start_date','end_date')]
        else:a,z=T-dt.timedelta(14),T
        ds=[a+dt.timedelta(i) for i in range((z-a).days+1)]
        # 25.4mm (1 inch) every 10th ordinal day; archive has nulls for last 3 days
        v=[(None if 'archive' in u.hostname and (T-d).days<=3 else 25.4 if d.toordinal()%10==0 else 0) for d in ds]
        if 'dry' in fail:
            if 'archive' not in u.hostname:ds=[a+dt.timedelta(i) for i in range(17)]
            v=[25.4 if d==T-dt.timedelta(fail['dry']) else 12.0 if fail.get('soon') and d==T+dt.timedelta(2) else 1.0 for d in ds]
        return r.fulfill(headers=H,json={'daily':{'time':[str(d) for d in ds],'precipitation_sum':v}})
    if u.path=='/reverse':return r.fulfill(headers=H,json={'address':{'county':fail.get('county','Baltimore County')}}) if not fail.get('photos') else r.fulfill(status=502)
    if 'nominatim' in u.hostname:return r.fulfill(headers=H,json=[] if 'zzz' in q['q'][0] else [{'lat':'39.40','lon':'-76.60','display_name':'1 <b>Test</b> St, Maryland'}])
    calls.append(r.request.url);return r.fulfill(body=color(r.request.url),content_type='image/jpeg')
ok=lambda c,m:print(('PASS ' if c else 'FAIL ')+m)
with sync_playwright() as p:
    br=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']);cx=br.new_context(viewport={'width':412,'height':860},device_scale_factor=2,is_mobile=True,has_touch=True);cx.route('**/*',route)
    g=cx.new_page();errs=[];g.on('pageerror',lambda e:errs.append(str(e)));g.on('console',lambda m:m.type=='error' and errs.append(m.text))
    shot=lambda n:g.screenshot(path=f'test/{n}.png');data=lambda:(lambda a:a['props'][a['now']])(json.loads(g.evaluate("localStorage.getItem('plantmap')")))
    act=lambda a:g.click(f'#sheet [data-a={a}]')
    T=dt.date(2026,7,20);fail['dry']=16;U='http://127.0.0.1:8123/index.html'
    cx.add_init_script("{const R=Date,o=new R(2026,6,20,10).getTime()-R.now();window.Date=class extends R{constructor(...a){a.length?super(...a):super(R.now()+o)}static now(){return R.now()+o}}}")
    cx.add_init_script("window.Native={save(t){localStorage.setItem('plantmap',t);return true},load(){return localStorage.getItem('plantmap')||''},loadBackup(){return ''},dryPlan(t,on){window.PLAN=[JSON.parse(t),on];return true},canNotify(){return !window.NO},askNotify(){setTimeout(()=>onNotify(window.NO?'no':'yes'),0)},testNotify(){return true},googleMaps(a,b){window.GM=[a,b]},exportAs(t,n){window.SAVED=[t,n]},shareFile(t,n){window.SENT=[t,n]}}")
    p1=lambda n,pl,**k:dict({'name':n,'layer':'canopy','width':8,'planted':pl,'status':'alive'},**k)
    M={'app':'plantmap','name':'Home','home':{'lat':39.4,'lon':-76.6},'shapes':[],'spots':[{'lat':39.4+i*1e-4,'lon':-76.6,'plants':[p]} for i,p in enumerate([p1('Fig','2025-10-01'),p1('Plum','2026-04-01'),p1('Old oak',''),p1('Pear','2020-04-01'),p1('Dead elder','2026-04-01',status='died',ended='2026-06-01'),p1('New mint','2026-07-15')])]}
    def start(m=M):
        g.goto(U);g.wait_for_timeout(700);g.evaluate("t=>localStorage.setItem('plantmap',t)",json.dumps(m));g.reload();g.wait_for_timeout(1300)
    data=lambda:(lambda a:a['props'][a['now']])(json.loads(g.evaluate("localStorage.getItem('plantmap')")));B=lambda t:g.click(f'#modeBtns >> text={t}');A=lambda k:g.click(f'#sheet [data-a={k}]');txt=lambda:g.inner_text('#sheet')
    q=lambda e,n,la=39.4,lo=-76.6:[la+n*.3048/111320,lo+e*.3048/(111320*.7727)];box=lambda t,x,y,w,h:{'type':t,'pts':[q(x,y),q(x+w,y),q(x+w,y+h),q(x,y+h)]}
    M['name']='GillFAST\u2019s Yard <1>';M['notes']=[{'date':'2026-01-01','text':'SECRETgeneral'}];M['tasks']=[{'text':'SECRETtask','due':'2026-07-01','every':'once'}];M['things']=[{'kind':'compost','lat':39.4,'lon':-76.6,'name':'Compost','width':4,'note':'SECRETthing'}];M['shapes']=[box('house',0,0,40,30)]
    M['spots']=[{'lat':39.4,'lon':-76.6,'plants':[dict(p1('Pear','2024-04-01'),notes=[{'date':'2026-01-01','text':'SECRETnote'}],photos=[{'id':'photoaaa1','date':'2026-01-01','text':'SECRETcaption'}],harvest=[{'date':'2026-07-01','amount':3,'unit':'lb','text':'SECRETpick'}],tasks=[{'text':'SECRETprune','due':'2026-07-01','every':'y1'}])]}]
    ALLD=lambda:json.loads(g.evaluate("localStorage.getItem('plantmap')"));menu=lambda k:(g.click('#bMenu'),A(k));sent=lambda:json.loads(g.evaluate('SENT')[0])
    start();menu('share');g.screenshot(path='test/k1.png');g.fill('#zN','');g.click('form .go');ok('name' in g.inner_text('#zE'),'needs a name');g.fill('#zN','Gill Yard <1>');g.click('form .go');raw=g.evaluate('SENT')[0];s=sent();ok('SECRET' not in raw and 'photoaaa1' not in raw and '"harvest":[]' in raw,'private parts left out unless chosen');ok(g.evaluate('SENT')[1]=='Gill-Yard-1' and len(s['props'])==1 and s['props'][0]['name']=='Gill Yard <1>' and s['props'][0]['spots'][0]['plants'][0]['name']=='Pear' and len(s['props'][0]['shapes'])==1,'plants and drawings go along')
    ok(data()['notes'][0]['text']=='SECRETgeneral' and data()['spots'][0]['plants'][0]['photos'] and not data()['shared'] and data()['name'].startswith('GillFAST'),'my own map is untouched')
    menu('share');[g.check(x) for x in ('#zP','#zT','#zH','#zR')];g.click('form .go');raw2=g.evaluate('SENT')[0];ok(all(x in raw2 for x in ('SECRETgeneral','SECRETtask','SECRETthing','SECRETnote','SECRETcaption','SECRETpick','SECRETprune','photoaaa1')),'all of it when chosen');menu('share');g.check('#zP');A('file');sv=g.evaluate('SAVED');ok('photoaaa1' in sv[0] and 'SECRET' not in sv[0],'photos without captions, saved to the phone')
    # the friend, with a map of their own
    g.evaluate("(()=>{D.name='Friend home';D.sid='';D.notes=[];D.tasks=[];D.spots[0].plants[0].tasks=[];save()})()");g.evaluate("t=>onImport(t)",raw2);g.screenshot(path='test/k2.png');ok('Someone shared this' in txt() and g.locator('[data-a=yes]').count()==0,'no replace button');A('close');ok(len(ALLD()['props'])==1,'cancel adds nothing');g.evaluate("t=>onImport(t)",raw2);A('add');a=ALLD();ok(len(a['props'])==2 and a['now']==1 and a['props'][1]['shared'] and a['props'][0]['name']=='Friend home','added beside their own');g.wait_for_timeout(900);pl=g.evaluate('PLAN')[0];ok(len(pl['places'])==1 and pl['places'][0]['name']=='Friend home' and g.is_hidden('#dryB'),'no alerts from a shared property')
    menu('find');ok('Shared with you' in txt(),'marked in the list');g.screenshot(path='test/k3.png');g.evaluate('shut()');s['props'][0]['spots'][0]['plants'][0]['name']='Pear, updated';g.evaluate("t=>onImport(t)",json.dumps(s));ok('already have a copy' in txt(),'knows the copy');A('up');a=ALLD();ok(len(a['props'])==2 and a['props'][1]['spots'][0]['plants'][0]['name']=='Pear, updated' and a['props'][0]['spots'][0]['plants'][0]['name']=='Pear','updated, their own untouched');g.reload();g.wait_for_timeout(800);ok(ALLD()['props'][1]['shared'] is True,'kept after restart')
    g.evaluate("localStorage.clear()");g.reload();g.wait_for_timeout(800);menu('share');ok('Set up your property' in g.inner_text('#toast'),'sample cannot be shared');g.evaluate('shut()');g.evaluate("t=>onImport(t)",raw);A('add');a=ALLD();ok([p['name'] for p in a['props']]==['Gill Yard <1>'],'a brand-new user gets it in place of the sample');g.wait_for_timeout(1500);print([e for e in errs if '502' not in e and '404' not in e])
