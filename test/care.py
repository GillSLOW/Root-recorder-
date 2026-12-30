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
    if u.path.startswith('/photo/'):
        if 'missing' in u.path:return r.fulfill(status=404)
        im=Image.new('RGB',(300,400) if '_' in u.path else (1200,1600),'#5f8a4a');b=io.BytesIO();im.save(b,'JPEG');return r.fulfill(body=b.getvalue(),content_type='image/jpeg')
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
        return r.fulfill(headers=H,json={'daily':{'time':[str(d) for d in ds],'precipitation_sum':v,**({'temperature_2m_min':[fail['cold'].get((d-T).days,55) for d in ds]} if 'cold' in fail and 'temperature_2m_min' in r.request.url else {})}})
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
    cx.add_init_script("window.Native={save(t){localStorage.setItem('plantmap',t);return true},load(){return localStorage.getItem('plantmap')||''},loadBackup(){return ''},dryPlan(t,on){window.PLAN=[JSON.parse(t),on];return true},canNotify(){return !window.NO},askNotify(){setTimeout(()=>onNotify(window.NO?'no':'yes'),0)},testNotify(){return true},googleMaps(a,b){window.GM=[a,b]},hasCamera(){return !window.NOCAM},takePhoto(w){window.TOOK=w},pickPhotos(w){window.PICKED=w},newPhotos(){return localStorage.getItem('wait')||'[]'},filedPhotos(n){localStorage.setItem('wait',JSON.stringify(JSON.parse(localStorage.getItem('wait')||'[]').slice(n)))},keepPhotos(t){window.KEEP=JSON.parse(t)}}")
    p1=lambda n,pl,**k:dict({'name':n,'layer':'canopy','width':8,'planted':pl,'status':'alive'},**k)
    M={'app':'plantmap','name':'Home','home':{'lat':39.4,'lon':-76.6},'shapes':[],'spots':[{'lat':39.4+i*1e-4,'lon':-76.6,'plants':[p]} for i,p in enumerate([p1('Fig','2025-10-01'),p1('Plum','2026-04-01'),p1('Old oak',''),p1('Pear','2020-04-01'),p1('Dead elder','2026-04-01',status='died',ended='2026-06-01'),p1('New mint','2026-07-15')])]}
    def start(m=M):
        g.goto(U);g.wait_for_timeout(700);g.evaluate("t=>localStorage.setItem('plantmap',t)",json.dumps(m));g.reload();g.wait_for_timeout(1300)
    data=lambda:(lambda a:a['props'][a['now']])(json.loads(g.evaluate("localStorage.getItem('plantmap')")));B=lambda t:g.click(f'#modeBtns >> text={t}');A=lambda k:g.click(f'#sheet [data-a={k}]');txt=lambda:g.inner_text('#sheet')
    q=lambda e,n,la=39.4,lo=-76.6:[la+n*.3048/111320,lo+e*.3048/(111320*.7727)];box=lambda t,x,y,w,h:{'type':t,'pts':[q(x,y),q(x+w,y),q(x+w,y+h),q(x,y+h)]}
    S=lambda n,d,l,x,**k:{'lat':q(x,5)[0],'lon':q(x,5)[1],'plants':[dict(p1(n,d),layer=l,**k)]};ph=lambda d:[{'id':'photoaaa1','date':d,'text':''}]
    M['spots']=[S('Pear','2015-04-01','canopy',50,tasks=[{'text':'Prune <it>','due':'2026-07-18','every':'y1'}],photos=ph('2026-03-01')),S('Fig','2025-10-01','canopy',60,photos=ph('2025-03-01')),S('Fig','2018-10-01','canopy',65),S('Tomato','2026-05-10','veg',5),S('Oak','','canopy',80),S('Plum','2019-01-01','canopy',90,status='died',ended='2024-01-01',tasks=[{'text':'Spray','due':'2026-07-01','every':'once'}])]
    M['waiting']=[{'name':'Pawpaw','layer':'canopy','width':3}];start();rows=lambda:[x.replace('\n',' / ') for x in g.locator('#lsL>.row,#lsL summary').all_inner_texts()]
    g.click('#bList');ok(g.inner_text('#lsA')=='3 plants need attention','button counts them: '+g.inner_text('#lsA'));A('care');r=rows();ok(len(r)==3 and r[0].startswith('Fig / No good rain in 16 days') and r[1]=='Pear / Prune <it>, was due Jul 18, 2026' and 'Tomato' in r[2],f'each with its reason {r}');ok(g.is_hidden('#lsA') and 'Needs attention' in txt().replace('needs','Needs'),'filter shown as on');g.screenshot(path='test/u1.png')
    A('clear');r=rows();ok(any('Fig / 2 spots / 1 of them: No good rain in 16 days' in x for x in r),'reason shows in the full list, on a group too');ok(any(x=='Oak / Already here' for x in r),'others as before');g.click('#lsU');g.select_option('#lsW','nophoto');r=rows();ok([x.split(' / ')[0] for x in r]==['Fig','Oak','Tomato'],f'no photo this year {r}')
    g.select_option('#lsW','care');g.locator('#lsL .row',has_text='Pear').click();ok('Prune' in txt(),'opens the plant');g.evaluate("(()=>{const x=tasksOf(D).find(x=>x.s);taskDone(x)})()");g.evaluate("(()=>{D.spots.forEach(s=>cur(s).watered=today());save();list()})()");ok('Nothing needs attention' in txt() and g.is_hidden('#lsA'),'empty once done')
    fail['cold']={1:33};g.evaluate("ALL.props.forEach(p=>p.rain.at=0);LF.show='all';save();shut()");g.reload();g.wait_for_timeout(1000);g.click('#bList');ok(g.inner_text('#lsA')=='1 plant needs attention' and any('Tomato / Cover it, frost possible' in x for x in rows()),f'frost {rows()}');g.evaluate("(()=>{D.shared=true;list()})()");ok(g.is_hidden('#lsA'),'not for a property someone shared');g.evaluate("(()=>{D.shared=false;shut()})()")
    g.wait_for_timeout(300);print([e for e in errs if '502' not in e and '404' not in e])
