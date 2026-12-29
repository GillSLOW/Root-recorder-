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
    import math;R=lambda x,y,a=math.radians(28):q(x*math.cos(a)-y*math.sin(a)+30,x*math.sin(a)+y*math.cos(a)+30)
    M['shapes']=[{'type':'bed','pts':[R(0,0),R(8,0),R(8,4),R(0,4)]},{'type':'bed','pts':[R(20,0),R(28,0),R(28,4),R(20,4)]},box('house',-40,-40,30,30)];sp=lambda n,x,y:{'lat':R(x,y)[0],'lon':R(x,y)[1],'plants':[dict(p1(n,'2026-05-01'),layer='veg',width=1)]};M['spots']=[sp('Tomato',1,1),sp('Edge basil',4,-.3),sp('Far bean',21,1)];M['view']='photo'
    start();txtm=lambda:g.inner_text('#modeText');px=lambda la,lo:g.evaluate("([a,b])=>{const r=document.getElementById('map').getBoundingClientRect(),p=map.latLngToContainerPoint([a,b]);return[p.x+r.left,p.y+r.top]}",[la,lo]);v0=g.evaluate("[map.getCenter().lat,map.getZoom(),map.getBearing()]")
    g.evaluate("shapeSheet(D.shapes[0])");g.fill('#bdN','Salsa <bed>');ok('Salsa <bed>' in g.inner_text('h1'),'named on its card');g.screenshot(path='test/o1.png');g.click('.done');g.evaluate("([a,b])=>{map.setView([a,b],21.5,{animate:false});draw()}",R(4,2));g.wait_for_timeout(300);g.screenshot(path='test/o6.png');g.evaluate("([a,z])=>map.setView([a,map.getCenter().lng],z,{animate:false})",v0[:2]);v0=g.evaluate('[map.getCenter().lat,map.getZoom(),map.getBearing()]');g.evaluate("([a,b])=>map.setView([a,b],21.5,{animate:false})",R(4,2));g.wait_for_timeout(200);v0=g.evaluate('[map.getCenter().lat,map.getZoom(),map.getBearing()]');ok('Salsa <bed>' in g.inner_text('#map'),'name shows on the map');g.click('#bMenu');A('beds');ok('Salsa <bed>' in txt() and '2 plants' in txt() and '1 plant\n' in txt()+'\n','bed list with counts: '+txt()[60:200].replace('\n',' '));g.screenshot(path='test/o2.png')
    g.click('.row:has-text("Salsa")');g.wait_for_timeout(300);ok(g.inner_text('#bedName')=='Salsa <bed>' and '2 plants. Squares are 1 foot' in g.inner_text('#bedInfo'),'title');ok(g.locator('.pin .dot').count()==2 and g.locator('#map img.leaflet-tile').count()==0 and g.is_hidden('#bMenu') and g.is_hidden('#bNorth'),'only this bed and its plants, no photo');g.screenshot(path='test/o3.png')
    c=[px(*R(*k)) for k in ((0,0),(8,0),(8,4),(0,4))];xs=[k[0] for k in c];ys=[k[1] for k in c];w,hh=max(xs)-min(xs),max(ys)-min(ys);ok(abs(hh/w-2)<.03 and w>200 and min(xs)>=0 and max(xs)<=412,f'long side up, square to the screen, fills it: {w:.0f} by {hh:.0f} px');z=g.evaluate('map.getZoom()');ok(z>24,f'closer than the main map allows: {z}')
    # tap to place
    g.touchscreen.tap(*px(*R(6,3)));g.wait_for_timeout(400);ok('crosshair is on the spot' in txtm(),'tap starts adding');B('Plant here');g.fill('#fN','Pepper');g.select_option('#fL','veg');g.click('form .go');s=data()['spots'][-1];d=math.hypot((s['lat']-R(6,3)[0])*111320,(s['lon']-R(6,3)[1])*111320*.7727)/.3048;ok(s['plants'][0]['name']=='Pepper' and d<.1,f'lands where I tapped, off by {d*12:.1f} inches');g.evaluate('shut()');ok('3 plants' in g.inner_text('#bedInfo'),'counted')
    g.click('#bAdd');g.evaluate("map.panBy([900,0],{animate:false})");B('Plant here');ok('off the edge' in txtm() and len(data()['spots'])==4,'cannot plant off the bed');ok(g.is_disabled('#bedBack'),'finish or cancel first');B('Cancel');g.click('#bFit');g.wait_for_timeout(100);ok(abs(px(*R(4,2))[0]-206)<3,'whole bed again')
    g.touchscreen.tap(*px(*R(1,3)));g.wait_for_timeout(300);B('Pick from list');g.click('#sheet .row:has-text("Pepper")');g.fill('#mN','4');A('row');B('Start here');g.touchscreen.tap(*px(*R(1,1.9)));g.wait_for_timeout(300);g.screenshot(path='test/o4.png');B('Plant the row');B('Done');g.wait_for_timeout(200);ok(len(data()['spots'])==8,'a row works by tapping both ends');g.click('#toast') if g.is_visible('#toast') else None
    g.screenshot(path='test/o5.png');g.click('#bList');ok('In this bed' in txt() and 'Far bean' not in txt() and 'Pepper' in txt(),'list of just this bed');g.click('.row:has-text("Edge basil")');ok('Edge basil' in g.inner_text('h1'),'a plant on the edge belongs to it');g.evaluate('shut()')
    g.touchscreen.tap(*px(*R(1,1)));g.wait_for_timeout(300);ok('Tomato' in g.inner_text('h1'),'tapping a plant opens it');g.evaluate('shut()');g.click('#bedBack');g.wait_for_timeout(200);v1=g.evaluate("[map.getCenter().lat,map.getZoom(),map.getBearing()]");ok(all(abs(a-b)<1e-4 for a,b in zip(v0,v1)) and g.is_visible('#bMenu') and g.locator('.pin .dot').count()==8 and data()['view']=='photo','back to the same map view');ok(g.evaluate('map.getMaxZoom()')==24,'zoom limit back')
    g.reload();g.wait_for_timeout(900);ok(data()['shapes'][0]['name']=='Salsa <bed>','name kept');g.evaluate("openBed(D.shapes[1])");ok(g.evaluate('onBack()') is True and g.is_visible('#bMenu'),'phone back button leaves the bed');g.evaluate("openBed(D.shapes[1])");g.evaluate("openSpotOnMap(D.spots[0].id)");ok(g.is_visible('#bMenu') and 'Tomato' in g.inner_text('h1'),'a plant elsewhere opens on the main map');g.wait_for_timeout(500);print([e for e in errs if '502' not in e])
