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
        if 'current' in q:
            if fail.get('wx') is None:return r.fulfill(status=502,headers=H)
            t,c,d=fail['wx'];return r.fulfill(headers=H,json={'current':{'temperature_2m':t,'weather_code':c,'is_day':d,'wind_speed_10m':8.4}})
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
    M['shapes']=[box('house',0,0,30,20)];M['things']=[{'kind':'compost','lat':39.4002,'lon':-76.6,'name':'Compost','width':4}];M['spots']=[{'lat':q(-30,5)[0],'lon':q(-30,5)[1],'plants':[p1('Fig','2023-07-20')]},{'lat':q(-30,45)[0],'lon':q(-30,45)[1],'plants':[p1('Plum','2026-07-20')]}]
    def go(w):fail['wx']=w;start();g.wait_for_timeout(500)
    drawn=lambda:g.evaluate("(()=>{const c=$('sky');return c.width?[...c.getContext('2d').getImageData(0,0,c.width,c.height).data].filter((v,i)=>i%4===3&&v>40).length:0})()")
    sky=lambda:g.evaluate("$('sky').hidden?'':$('sky').dataset.show")
    go(None);ok(g.is_hidden('#wx') and g.is_visible('#bLayers'),'no signal, no badge, app fine')
    go((86.4,63,1));ok(g.inner_text('#wx')=='86°' and sky()=='rain','rain: '+g.inner_text('#wx')+' '+sky());g.screenshot(path='test/f0.png');ok(drawn()>1000,f'rain can be seen {drawn()}');ok(g.locator('.hat').count()==1,'one party hat, not on the one planted today')
    ok(g.evaluate("document.elementFromPoint(150,500).closest('#map')!==null"),'map can be touched through the rain');g.wait_for_timeout(7500);ok(sky()=='' and not g.evaluate("$('wx').classList.contains('play')"),'stops by itself')
    ok(g.evaluate("$('sky').width")==0,'memory given back')
    g.click('#wx');ok('Rain, 86°F, wind 8 mph' in g.inner_text('#toast') and sky()=='rain','tap plays it again: '+g.inner_text('#toast'))
    g.evaluate("openSpotOnMap(D.spots[0].id)");ok('Happy birthday! Planted 3 years ago today.' in txt(),'birthday card');g.wait_for_timeout(300);g.screenshot(path='test/f1.png');g.evaluate('shut()')
    g.evaluate("thingSheet(D.things[0])");[(g.click('#pile'),g.wait_for_timeout(60)) for _ in range(4)];ok(not g.evaluate("$('pile').classList.contains('up')"),'four taps, no worm');g.click('#pile');g.wait_for_timeout(700);ok(g.evaluate("$('pile').classList.contains('up')"),'fifth brings the worm');g.screenshot(path='test/f2.png');g.wait_for_timeout(3800);ok(not g.evaluate("$('pile').classList.contains('up')"),'worm goes home');g.evaluate('shut()')
    g.click('#bLayers');g.click('#lW');g.evaluate('shut()');ok(g.is_hidden('#wx') and json.loads(g.evaluate("localStorage.getItem('plantmap')"))['weather'] is False,'weather off');g.reload();g.wait_for_timeout(1200);ok(g.is_hidden('#wx') and sky()=='','stays off');g.click('#bLayers');g.click('#lW');g.wait_for_timeout(500);g.evaluate('shut()');ok(g.is_visible('#wx'),'and back on')
    g.evaluate('setBare(true)');ok(g.is_hidden('#wx'),'gone when everything is hidden');g.evaluate('setBare(false)');g.click('#bSun');g.wait_for_timeout(300);ok(g.is_hidden('#wx'),'out of the way in sun mode');g.evaluate('onBack()');ok(g.is_visible('#wx'),'back after')
    go((28.6,75,1));ok(g.inner_text('#wx')=='29°' and sky()=='snow','snow');ok(drawn()>1000,f'snow can be seen {drawn()}');g.screenshot(path='test/f3.png');go((74,1,0));g.wait_for_timeout(1500);ok(sky()=='flies','fireflies on a July night');ok(drawn()>50,f'fireflies can be seen {drawn()}');g.screenshot(path='test/f4.png');go((50,1,0));ok(sky()=='','not when it is cold');go((-0.3,3,1));ok(g.inner_text('#wx')=='0°' and sky()=='','cloudy, and never minus zero')
    g.emulate_media(reduced_motion='reduce');go((86,63,1));ok(g.is_visible('#wx') and sky()=='','phone set to no animations: just the number');g.emulate_media(reduced_motion='no-preference')
    # roots
    ok(g.locator('#logo').count()==0,'no logo on the main screen');g.click('#bMenu');g.locator('#logo').scroll_into_view_if_needed();g.wait_for_timeout(300);g.screenshot(path='test/f6.png')
    b=g.locator('#logo').bounding_box();cxy=(b['x']+b['width']/2,b['y']+b['height']/2);blk=lambda n:(lambda a:(a.max(axis=2)<12).mean())(np.asarray(Image.open(io.BytesIO(g.screenshot(path=f'test/{n}.png'))).convert('RGB')).astype(int))
    g.mouse.move(*cxy);g.mouse.down();g.wait_for_timeout(120);g.mouse.up();g.wait_for_timeout(500);ok(g.is_hidden('#roots') and g.is_visible('#logo'),'a quick tap does nothing')
    import time;t0=time.time();g.mouse.down();L=[]
    for i,w in enumerate((1800,1800,1800,2200)):g.wait_for_timeout(w);L.append((round(time.time()-t0,1),round(float(blk(f'r{i}')),2)))
    print(L);ok(all(x[1]<=y[1]+.01 for x,y in zip(L,L[1:])),'keeps growing');[g.wait_for_timeout(100) for _ in range(150) if g.evaluate("$('roots').dataset.dark")!='1'];print('dark after',round(time.time()-t0,1));ok(blk('r9')==1,'solid black');g.wait_for_timeout(800);ok(blk('r9')==1,'stays black while held');g.mouse.up();g.wait_for_timeout(800);ok(g.is_hidden('#roots') and g.evaluate("$('roots').width")==0,'lets go')
    g.mouse.down();g.wait_for_timeout(900);g.mouse.up();g.wait_for_timeout(250);g.screenshot(path='test/r5.png');g.wait_for_timeout(500);g.mouse.down();g.wait_for_timeout(700);ok(g.is_visible('#roots'),'again');g.evaluate("window.dispatchEvent(new Event('blur'))");g.wait_for_timeout(800);ok(g.is_hidden('#roots'),'leaving the app lets go');g.mouse.up()
    g.evaluate('shut()');ok(g.locator('#logo').count()==0,'gone with the menu');g.set_viewport_size({'width':360,'height':740});g.wait_for_timeout(300);ok(g.evaluate("document.documentElement.scrollWidth<=innerWidth&&$('bMenu').getBoundingClientRect().right<=innerWidth"),'fits a narrow phone');g.screenshot(path='test/f5.png');print([e for e in errs if '502' not in e])
