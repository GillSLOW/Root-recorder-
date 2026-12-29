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
    M['shapes']=[box('house',0,0,40,30)];M['spots']=[{'lat':39.4005,'lon':-76.6,'plants':[p1('Fig','2025-10-01')]}]
    start();go=lambda x,y,z=20.5:(g.evaluate(f"map.setView([{q(x,y)[0]},{q(x,y)[1]}],{z},{{animate:false}})"),g.wait_for_timeout(80));P=lambda k,t='t':(g.click('#bMenu'),A('perma'),g.click(f'#sheet [data-a={t}][data-k={k}]'));SH=lambda:data()['shapes']
    g.click('#bMenu');A('perma');g.screenshot(path='test/c1list.png');g.click('.done')
    go(90,60);P('swale');g.screenshot(path='test/c2swale.png');A('find');g.wait_for_timeout(400);ok('60 ft long' in g.inner_text('#modeText'),'level line: '+g.inner_text('#modeText'));B('Longer');B('Longer');g.wait_for_timeout(100);ok('80 ft' in g.inner_text('#modeText'),'longer')
    c=g.evaluate("(()=>{const p=map.latLngToContainerPoint(gDraft.getLayers()[0].getLatLngs().reduce((b,q)=>{const d=map.distance(q,map.getCenter());return!b||d<b.d?{d,q}:b},null).q),r=document.getElementById('map').getBoundingClientRect(),k=document.getElementById('cross').getBoundingClientRect();return[p.x+r.left-k.left-k.width/2,p.y+r.top-k.top-k.height/2]})()");ok(abs(c[0])<2 and abs(c[1])<2,f'line runs under the crosshair {c}');g.screenshot(path='test/c3level.png');B('Put it here');ok('Close to level' in txt() and '811' in txt(),'found line checks as level');g.screenshot(path='test/c4card.png');g.click('.done')
    s=g.evaluate("(()=>{const s={id:'z',type:'swale',pts:["+json.dumps(q(-10,-5))+","+json.dumps(q(-60,-60))+"]};shapeSheet.call(null,s);return document.getElementById('sheet').innerText})()");ok('Not level' in s and 'southwest' in s,'downhill line flagged: '+s[20:130].replace('\n',' '));ok('within 10 feet' not in s,'far enough from the house')
    s=g.evaluate("(()=>{shapeSheet({id:'z',type:'swale',pts:["+json.dumps(q(-5,-5))+","+json.dumps(q(45,-5))+"]});return document.getElementById('sheet').innerText})()");ok('within 10 feet' in s,'too close to the house');g.evaluate('shut()')
    go(90,-40);P('hugel');ok(g.input_value('#oL')=='12','mound starts as an oval');g.click('form .go');B('Put it here');g.wait_for_timeout(200);B('Done');ok('Hugelkultur' in txt() and SH()[-1]['round'],'mound');g.click('.done');go(60,-40);P('rgarden');g.click('form .go');B('Put it here');B('Done');g.click('.done')
    P('zone')
    for x,y in ((60,-100),(130,-100),(130,-60),(60,-60)):go(x,y);B('Mark corner')
    B('Done');g.wait_for_timeout(200);B('Done');ok('Food forest' in txt(),'food forest traced');g.click('.done')
    for i,k in enumerate(('spiral','keyhole','compost','coop','hive','tap')):go(-30+i*18,-30);P(k,'add');B('Put it here');g.click('form .go');g.click('.done')
    go(-30,-60);P('other','add');B('Put it here');g.click('form .go');ok('name' in g.inner_text('#obE'),'other needs a name');g.fill('#obN','Worm <b>bin</b>');g.fill('#obT','Under the sink');g.fill('#obB','2026-05-01');g.click('form .go');ok('Worm <b>bin</b>' in txt() and 'built May 1, 2026' in txt() and 'Under the sink' in txt(),'named thing');g.click('.done')
    ok(len(data()['things'])==7,'seven placed');g.click('#bHome');g.wait_for_timeout(300);g.screenshot(path='test/c5map.png');go(15,-35,21);g.wait_for_timeout(200);g.screenshot(path='test/c6close.png');g.click('#vPhoto');g.wait_for_timeout(300);g.screenshot(path='test/c7photo.png');g.click('#vClean')
    n=len(SH());g.reload();g.wait_for_timeout(1000);ok(len(data()['things'])==7 and len(SH())==n==5 and [s['type'] for s in SH()]==['house','swale','hugel','rgarden','zone'],'kept after restart')
    go(-30,-30,21);xy=g.evaluate("(()=>{const r=document.getElementById('map').getBoundingClientRect(),p=map.latLngToContainerPoint([D.things[0].lat,D.things[0].lon]);return[p.x+r.left,p.y+r.top]})()");g.touchscreen.tap(*xy);g.wait_for_timeout(300);ok('Herb spiral' in txt(),'tap opens it');A('mv');g.evaluate("map.panBy([40,0],{animate:false})");o=data()['things'][0]['lon'];B('Put it here');ok(data()['things'][0]['lon']!=o,'moved')
    g.click('#bMenu');A('perma');ok('Already there' in txt(),'listed');g.locator('#sheet [data-a=th]').first.click();A('rm');A('yes');ok(len(data()['things'])==6,'removed')
    cl=g.evaluate("JSON.stringify(Core.cleanAll?1:0)");print([e for e in errs if '502' not in e])
