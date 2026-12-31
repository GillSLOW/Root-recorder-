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
        im=Image.new('RGB',(1200,900),'#5f8a4a')
        for (px,py),c in (((300,200),'#ff0000'),((900,700),'#0000ff')):im.paste(c,(px-8,py-8,px+8,py+8))
        if 1:pass;b=io.BytesIO();im.save(b,'JPEG');return r.fulfill(body=b.getvalue(),content_type='image/jpeg')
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
    import math
    # the real answer: a picture 60 m across, turned 20 degrees clockwise, its middle 5 m east and 3 m south of the house
    M_,TURN,CX,CY=60,20,5,-3;t=math.radians(TURN);gr=lambda px,py:(lambda x,y:(CX+x*math.cos(t)+y*math.sin(t),CY-x*math.sin(t)+y*math.cos(t)))((px/1200-.5)*M_,(.5-py/900)*M_*.75);LL=lambda e:g.evaluate("([x,y])=>Shade.plane(D.home).from(x,y)",list(e));at=lambda ll:g.evaluate("ll=>map.setView(ll,23,{animate:false})",ll)
    M['spots']=[{'lat':39.4,'lon':-76.6,'plants':[p1('Pear','2024-04-01')]}];M['turn']=35;M['view']='photo';M['photo']='md';M['shapes']=[box('house',0,0,30,20)];start();ok(data()['pics']==[] and data()['photo']=='md','older maps open')
    g.click('#bLayers');A('list');A('addpic');g.screenshot(path='test/p1.png');A('pick');who=json.loads(g.evaluate('PICKED'));ok(who=={'own':1,'p':0},'opens the picker')
    g.evaluate("t=>localStorage.setItem('wait',t)",json.dumps([{'id':'photoown1','date':'2026-03-02','target':json.dumps(who)}]));g.evaluate("onPhotos('')");g.wait_for_timeout(700);mt=lambda:g.inner_text('#modeText');ok('This is your picture' in mt() and g.locator('.pin .dot').count()==0 and g.evaluate('map.getBearing()')==0,'shows the picture by itself, upright');g.screenshot(path='test/p2.png')
    r=g.evaluate("(()=>{const i=document.querySelector('.leaflet-tile-pane img.leaflet-zoom-animated').getBoundingClientRect();return[i.left,i.right,i.width/i.height]})()");ok(r[0]>=-1 and r[1]<=413 and abs(r[2]-4/3)<.01,f'whole picture on screen {r}')
    fp=lambda px,py:LL(((px/1200-.5)*80,(.5-py/900)*60));at(LL((70,0)));B('This point');ok('Keep the crosshair' in mt(),'must be on the picture');at(fp(300,200));B('This point');ok('This is the map' in mt() and abs(g.evaluate('map.getBearing()')-35)<.01 and g.locator('.pin .dot').count()==1,'then the map, turned as it was');g.screenshot(path='test/p3.png')
    at(LL(gr(300,200)));B('Same point');ok('second point in your picture' in mt(),'second point');at(fp(310,205));B('This point');ok('too close' in mt(),'needs distance');at(fp(900,700));B('This point');B('Same point');ok('too close' in mt(),'on the map too');at(LL(gr(900,700)));B('Same point');g.wait_for_timeout(300);ok('Does it line up' in mt() and '197 ft' in mt(),'size worked out: '+mt());g.evaluate("map.setView([D.home.lat,D.home.lon],19.5,{animate:false})");g.wait_for_timeout(200);g.screenshot(path='test/p4.png');B('Use it')
    q=data()['pics'][0];c=g.evaluate("p=>Shade.plane(D.home).to(p.lat,p.lon)",q);ok(abs(q['m']-60)<.05 and abs(q['turn']-20)<.05 and abs(c[0]-5)<.03 and abs(c[1]+3)<.03,f"lands exactly: {q['m']:.2f} m, {q['turn']:.2f} deg, {c}");ok(g.input_value('#qD')=='2026-03-02' and data()['photo']=='own:photoown1','date from the picture, now in use')
    g.fill('#qN','Drone <spring>');g.click('form .go');g.wait_for_timeout(500)
    # the marks on the picture must sit where the ground says, at any zoom and turn
    import io as _io
    def mark(rgb):
        im=np.asarray(Image.open(_io.BytesIO(g.screenshot())).convert('RGB')).astype(int);y,x=np.where(np.abs(im-np.array(rgb)).sum(2)<60);return (x.mean()/2,y.mean()/2) if len(x) else None
    want=lambda px,py:g.evaluate("ll=>{const r=document.getElementById('map').getBoundingClientRect(),p=map.latLngToContainerPoint(ll);return[p.x+r.left,p.y+r.top]}",LL(gr(px,py)))
    for z,b in ((19,35),(20.5,0),(20,200)):
        g.evaluate("([z,b,ll])=>{map.setBearing(b);map.setView(ll,z,{animate:false})}",[z,b,LL(gr(300,200))]);g.evaluate("map.panBy([60,-90],{animate:false})");g.wait_for_timeout(250);m,w=mark((255,0,0)),want(300,200);ok(m and math.dist(m,w)<1.5,f'picture mark matches the map at zoom {z}, turned {b}: off by {math.dist(m,w):.1f} px')
    g.evaluate("map.setBearing(35);map.setView([D.home.lat,D.home.lon],19.5,{animate:false})");g.evaluate("map.setZoom(20.5)");g.wait_for_timeout(700);m=mark((0,0,255));w=want(900,700);ok(m is None or math.dist(m,w)<1.5,'and after an animated zoom');g.screenshot(path='test/p5.png')
    ok(g.evaluate("[...document.querySelectorAll('.leaflet-tile-pane>.leaflet-layer')].length")==2,'regular photo stays around it');g.click('#bLayers');g.wait_for_timeout(300);ok('Drone <spring>' in g.inner_text('#pP') and 'your own picture' in txt() and 'My pictures' not in txt(),'in Layers');A('list');g.wait_for_timeout(300);ok('Drone <spring>' in txt() and g.locator('.mine[aria-current]').count()==1 and g.locator('#pL [data-id]').count()>3,'sits in the same list as the other photos');g.screenshot(path='test/p6.png')
    bb=g.locator('.mine').bounding_box();hx,hy=bb['x']+120,bb['y']+20;g.mouse.move(hx,hy);g.mouse.down();g.wait_for_timeout(700);ok('Delete Drone <spring>?' in txt(),'press and hold asks');g.screenshot(path='test/p7.png');g.mouse.up();g.wait_for_timeout(200);ok('Delete Drone' in txt(),'letting go does nothing by itself');A('no');ok(len(data()['pics'])==1 and g.locator('.mine').count()==1,'cancel keeps it')
    cd=cx.new_cdp_session(g);yy=780;g.evaluate("document.querySelector('.mine').style.minHeight='560px'");cd.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':300,'y':yy}]});g.wait_for_timeout(900);ok('Delete Drone' in txt(),'a held finger asks');cd.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});g.wait_for_timeout(400);ok('Delete Drone' in txt() and len(data()['pics'])==1,'lifting it where the Delete button appeared does not delete');A('no')
    g.mouse.move(hx,hy);g.mouse.down();g.wait_for_timeout(150);g.mouse.move(hx,hy+40);g.wait_for_timeout(600);ok('Delete Drone' not in txt(),'sliding calls it off');g.mouse.up();g.wait_for_timeout(100);g.evaluate('photoList()')
    A('use');ok(data()['photo']!='own:photoown1','switch to another');A('list');A('own');ok(data()['photo']=='own:photoown1','a quick tap uses it');A('cmp');g.wait_for_timeout(300);ok('own:' in g.evaluate('cmp.join()') and g.evaluate("photo(cmp.find(x=>x.startsWith('own:'))).getContainer().style.clipPath")!='','can be compared');B('Done')
    g.reload();g.wait_for_timeout(1000);ok(data()['photo']=='own:photoown1' and g.evaluate('KEEP')==['photoown1'],'kept after restart, and never tidied away')
    ok(g.evaluate("(()=>{const a=Core.toShare(D,'x',{}).props[0],b=Core.toShare(D,'x',{photos:1}).props[0];return[a.pics.length,a.photo,b.pics.length].join()})()")=='0,md,1','shared only when photos are chosen')
    g.click('#bLayers');A('list');A('ed');g.wait_for_timeout(300);ok(g.locator('#sheet [data-a=rm]').bounding_box()['y']<800,'delete is in sight on its card too');g.screenshot(path='test/p8.png');A('al');g.wait_for_timeout(500);B('Cancel');ok(data()['pics'][0]['set'] and data()['photo']=='own:photoown1' and abs(g.evaluate('map.getBearing()')-35)<.01,'cancel changes nothing');D0=json.loads(g.evaluate("localStorage.getItem('plantmap')"));g.evaluate("D.pics.push({id:'raw1',name:'Not lined',date:'',set:false});save()");g.click('#bLayers');A('list');ok('Not lined up yet' in txt(),'ones not lined up are listed too')
    bb=g.locator('.mine').first.bounding_box();g.mouse.move(bb['x']+120,bb['y']+20);g.mouse.down();g.wait_for_timeout(700);g.mouse.up();A('yes');ok(len(data()['pics'])==1 and data()['photo']=='md' and 'Drone' not in txt() and 'Not lined' in txt(),'deleted, back to the earlier photo, list still open');g.locator('.mine').click();ok('Line it up' in txt(),'tapping one not lined up opens its card');A('rm');A('yes');ok(data()['pics']==[],'and that one');g.evaluate('shut()')
    for w_ in range(1):pass
    g.wait_for_timeout(500);print([e for e in errs if '502' not in e and '404' not in e])
