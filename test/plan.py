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
    cx.add_init_script("window.Native={save(t){localStorage.setItem('plantmap',t);return true},load(){return localStorage.getItem('plantmap')||''},loadBackup(){return ''},dryPlan(t,on){window.PLAN=[JSON.parse(t),on];return true},canNotify(){return !window.NO},askNotify(){setTimeout(()=>onNotify(window.NO?'no':'yes'),0)},testNotify(){return true},googleMaps(a,b){window.GM=[a,b]}}")
    p1=lambda n,pl,**k:dict({'name':n,'layer':'canopy','width':8,'planted':pl,'status':'alive'},**k)
    M={'app':'plantmap','name':'Home','home':{'lat':39.4,'lon':-76.6},'shapes':[],'spots':[{'lat':39.4+i*1e-4,'lon':-76.6,'plants':[p]} for i,p in enumerate([p1('Fig','2025-10-01'),p1('Plum','2026-04-01'),p1('Old oak',''),p1('Pear','2020-04-01'),p1('Dead elder','2026-04-01',status='died',ended='2026-06-01'),p1('New mint','2026-07-15')])]}
    def start(m=M):
        g.goto(U);g.wait_for_timeout(700);g.evaluate("t=>localStorage.setItem('plantmap',t)",json.dumps(m));g.reload();g.wait_for_timeout(1300)
    data=lambda:(lambda a:a['props'][a['now']])(json.loads(g.evaluate("localStorage.getItem('plantmap')")));B=lambda t:g.click(f'#modeBtns >> text={t}');A=lambda k:g.click(f'#sheet [data-a={k}]');txt=lambda:g.inner_text('#sheet')
    q=lambda e,n,la=39.4,lo=-76.6:[la+n*.3048/111320,lo+e*.3048/(111320*.7727)];box=lambda t,x,y,w,h:{'type':t,'pts':[q(x,y),q(x+w,y),q(x+w,y+h),q(x,y+h)]}
    import math;PL={'app':'plantmap-plan','name':'Test <mound>','planted':'2026-07-15','length':20,'mound':[[-10,3],[10,3],[10,-3],[-10,-3]],'note':'Plan <note>','plants':[{'at':[-10,0],'color':'#0000ff','name':'Iris','layer':'flower','width':1,'hardy':True,'source':'plan'},{'at':[10,0],'color':'#ff0000','name':'Beebalm','layer':'flower','width':1,'hardy':True},{'at':[0,3],'color':'bad','name':'Mint','layer':'herb','width':1},{'at':['x',1],'name':'Broken'}]}
    imp=lambda o:g.evaluate("t=>onImport(t)",json.dumps(o));M['spots']=[{'lat':39.4005,'lon':-76.6,'plants':[p1('Fig','2020-10-01')]}]
    start();g.evaluate("map.setView([39.4,-76.6],20,{animate:false})");n0=len(data()['spots']);imp(PL);ok('3 plants of 3 kinds' in txt() and 'Test <mound>' in txt() and g.input_value('#pD')=='2026-07-15' and len(data()['spots'])==n0,'plan opens, nothing placed yet');g.fill('#pW','0');g.click('form .go');ok('Length' in g.inner_text('#pE'),'length checked');g.fill('#pW','30');g.click('form .go');g.wait_for_timeout(200)
    ov=lambda i:g.evaluate("i=>{const r=document.querySelectorAll('#planview circle')[i].getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]}",i)
    pin=lambda i:g.evaluate("i=>{const s=D.spots[i],p=map.latLngToContainerPoint([s.lat,s.lon]),r=document.getElementById('map').getBoundingClientRect();return[p.x+r.left,p.y+r.top]}",i)
    ok(ov(1)[0]>ov(0)[0] and abs(ov(1)[1]-ov(0)[1])<1,'starts the way it is on the page');ft=lambda a,b:g.evaluate("([a,b])=>map.distance(D.spots[a],D.spots[b])/.3048",[a,b])
    g.evaluate("(()=>{const e=document.getElementById('planR');e.value=30;e.oninput()})()");g.click('#planN');B('Bigger');g.evaluate("map.panBy([35,20],{animate:false});map.setBearing(25)");g.wait_for_timeout(200);a=[ov(i) for i in range(3)];c0=g.evaluate("map.getCenter()");z0=g.evaluate('map.getZoom()');B('Place it');g.wait_for_timeout(300);ok('Placed 3 plants' in txt(),'placed')
    g.evaluate("([c,z])=>{shut();map.setView(c,z,{animate:false})}",[c0,z0]);ok(len(data()['spots'])==n0+3 and abs(ft(n0,n0+1)-30.5)<.1,'true to size: '+str(round(ft(n0,n0+1),2)));w=lambda p:(p[1][0]-p[0][0],p[1][1]-p[0][1]);b=[pin(n0+i) for i in range(3)];ok(abs(w(a)[0]-w(b)[0])<1.5 and abs(w(a)[1]-w(b)[1])<1.5,f'pins match the preview {w(a)} {w(b)}')
    ang=g.evaluate("n=>{const P=Shade.plane(D.home),a=P.to(D.spots[n].lat,D.spots[n].lon),b=P.to(D.spots[n+1].lat,D.spots[n+1].lon);return Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI}",n0);ok(abs(ang+31)<.2,'turned 31 degrees clockwise: '+str(round(ang,1)))
    d=data();p=d['spots'][n0]['plants'][0];ok(p['planted']=='2026-07-15' and p['hardy'] is True and p['color']=='#0000ff' and p['source']=='plan' and d['shapes'][-1]['type']=='hugel' and d['notes'][-1]['text']=='Plan <note>','date, source, mound and note');ok(g.evaluate("Core.tender(D,today())")==['Mint'],'hardy plants stay out of frost alerts')
    g.evaluate("(()=>{spotSheet(D.spots[1].id)})()");A('edit');ok(g.is_checked('#fR'),'hardy box shows for flowers');g.select_option('#fL','shrub');ok(g.is_hidden('#fR'),'not for shrubs');g.evaluate('shut()');g.reload();g.wait_for_timeout(800);ok(data()['spots'][n0]['plants'][0]['hardy'] is True,'kept after restart')
    # the real plan
    R=json.load(open('/home/claude/work/plan/mound-plan.json')) if __import__('os').path.exists('/home/claude/work/plan/mound-plan.json') else None
    if R:
        g.evaluate("(()=>{D.spots=D.spots.slice(0,1);D.shapes=[];D.notes=[];save();draw();map.setView([39.4,-76.6],20,{animate:false})})()");n0=1;imp(R);g.screenshot(path='test/i1.png');ok('150 plants of 14 kinds' in txt() and '10 more plants' in txt(),'real plan: '+txt()[:140].replace('\n',' '));g.click('form .go');g.evaluate("map.setZoom(21.5,{animate:false})");g.wait_for_timeout(300);g.screenshot(path='test/i2.png');B('Place it');g.wait_for_timeout(500);ok(len(data()['spots'])==151 and len(data()['notes'])==1 and len(data()['waiting'])==10 and '10 more plants are waiting' in txt(),'all placed');A('undo');g.wait_for_timeout(200);d=data();ok(len(d['spots'])==1 and d['shapes']==[] and d['notes']==[] and d['waiting']==[] and g.is_visible('#planview'),'taken back, ready to try again');B('Place it');g.evaluate("shut()");t=g.evaluate("(()=>{const t=performance.now();draw();return performance.now()-t})()");ok(t<400,f'redraw takes {t:.0f} ms');g.wait_for_timeout(300);g.screenshot(path='test/i3.png');g.click('#vPhoto');g.wait_for_timeout(300);g.screenshot(path='test/i4.png');g.click('#vClean');g.click('#bList');g.wait_for_timeout(100);g.screenshot(path='test/i5.png');g.evaluate('shut()');imp(R);ok(not g.is_checked('#pM') and 'All of these kinds are already' in txt(),'warns if loaded twice, no second mound');g.evaluate('shut()')
    # plants waiting for a place
    g.evaluate("(()=>{D.spots=D.spots.slice(0,1);D.waiting=[];D.notes=[];save();draw()})()");WL={'app':'plantmap-plan','name':'Shrubs','planted':'2026-07-15','plants':[],'waiting':[{'name':'Hazelnut','layer':'shrub','width':3,'color':'#fbaf5d'}]*2+[{'name':'Pawpaw <b>','layer':'canopy','width':3,'height':3}]};imp(WL);ok('2 Hazelnut' in txt() and 'Pawpaw <b>' in txt() and data()['waiting']==[],'shrubs-only file');g.click('form .go');ok('Not on the map yet' in txt() and 'Hazelnut (2)' in txt() and 'On the map' in txt(),'waiting in the plant list');g.screenshot(path='test/i6.png')
    g.click('.row:has-text("Hazelnut")');g.screenshot(path='test/i7.png');A('put');B('Put it here');ok(g.inner_text('#modeText').startswith('1 placed, 1 to go') and len(data()['waiting'])==2,'first one placed');B('Put it here');ok('Slide the map first' in g.inner_text('#modeText') and len(data()['waiting'])==2,'double tap does not stack');g.evaluate("map.panBy([80,0],{animate:false})");B('Put it here');d=data();ok([x['name'] for x in d['waiting']]==['Pawpaw <b>'] and [x['plants'][0]['name'] for x in d['spots'][-2:]]==['Hazelnut']*2 and d['spots'][-1]['plants'][0]['planted']=='2026-07-15' and 'Pawpaw' in txt(),'second one placed, back to the list')
    g.evaluate('shut()');g.reload();g.wait_for_timeout(800);ok(len(data()['waiting'])==1,'kept after restart');g.click('#bAdd');B('Pick from list');ok('Not on the map yet' in txt(),'also under Add plant');g.click('.row:has-text("Pawpaw")');A('put');B('Cancel');ok(len(data()['waiting'])==1,'cancel keeps it waiting');g.click('#bList');g.click('.row:has-text("Pawpaw")');A('put');g.evaluate("map.panBy([0,90],{animate:false})");B('Put it here');ok('Pawpaw <b>' in g.inner_text('h1') and data()['waiting']==[],'last one opens its card');g.evaluate('shut()');g.click('#bList');ok('Not on the map' not in txt(),'list is clear');imp(WL);g.click('form .go');g.click('.row:has-text("Hazelnut")');A('rm');A('yes');ok(len(data()['waiting'])==2,'can be removed');g.evaluate('shut()')
    imp({'app':'plantmap-plan','plants':[]});ok('could not be read' in g.inner_text('#toast'),'empty plan refused');imp(json.loads(g.evaluate("JSON.stringify(ALL)")));ok('Open this backup' in txt(),'backups still open');g.evaluate('shut()');print([e for e in errs if '502' not in e])
