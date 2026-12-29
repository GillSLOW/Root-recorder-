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
    U='http://127.0.0.1:8123/index.html';txt=lambda:g.inner_text('#mode');B=lambda t:g.click(f'#modeBtns >> text={t}')
    g.goto(U);g.wait_for_timeout(1200);ok(g.evaluate('!!ground()'),'heights load on opening');ne=lambda:len([c for c in calls if '/elev' in c]);ok(ne()==2,'two downloads');print([c for c in calls if '/elev' in c][0][:190])
    g.reload();g.wait_for_timeout(800);ok(g.evaluate('!!ground()') and ne()==2,'kept after restart, not downloaded again')
    g.click('#bWater');g.wait_for_timeout(500);print(txt().replace('\n',' | '));g.screenshot(path='test/40water.png');ok('slope facing' in txt(),'slope at crosshair')
    g.evaluate("(()=>{const p=Shade.plane(D.home).from(-18,-20);map.setView(p,20,{animate:false})})()");g.wait_for_timeout(200);print(txt().replace('\n',' | '));ok('drains through' in txt() and 'below your house' in txt(),'water in the valley')
    g.click('#vPhoto');g.wait_for_timeout(400);g.evaluate('fit()');g.wait_for_timeout(300);g.screenshot(path='test/41waterphoto.png');B('Hide contours');ok('Show contours' in txt(),'contours toggle');B('What is this');g.wait_for_timeout(100);ok('2 feet' in g.inner_text('#toast') or 'foot' in g.inner_text('#toast') or 'feet' in g.inner_text('#toast'),g.inner_text('#toast')[-90:]);g.click('#vClean');ok(g.evaluate('onBack()') and g.is_visible('#bWater'),'back closes')
    g.click('#bSun');g.wait_for_timeout(300);sl=lambda i,v:(g.evaluate(f"document.getElementById('{i}').value={v};document.getElementById('{i}').oninput()"),g.wait_for_timeout(300))
    sl('sM',5);sl('sT',17*60);g.screenshot(path='test/42shade.png');ok('Getting' not in txt() and g.locator('.leaflet-heat-pane img').count()==1,'shade uses the slope')
    fr=g.evaluate("(()=>{const t=performance.now();const e=document.getElementById('sT');e.value=600;e.oninput();return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(Math.round(performance.now()-t)))))})()");B('Sun map');g.wait_for_timeout(1200);t=g.evaluate("(()=>{const t=performance.now();const e=document.getElementById('sM');e.value=9;e.oninput();return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(Math.round(performance.now()-t)))))})()");print('frame ms',fr,'sun map ms',t);g.screenshot(path='test/43map.png');B('Done')
    g.click('#bList');g.click('.row:has-text("Persimmon")');ok('Ground:' in g.inner_text('#sheet'),'plant card slope');g.screenshot(path='test/44card.png');g.click('#sheet [data-a=close]')
    for comp,tile in (('lzw',False),('deflate',True)):
        fail['comp']=comp;fail['tile']=tile;g.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('ground')).forEach(k=>localStorage.removeItem(k))");g.reload();g.wait_for_timeout(1000);ok(g.evaluate('!!ground()'),f'reads {comp} files')
    g.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('ground')).forEach(k=>localStorage.removeItem(k))");fail['elev']=True;g.reload();g.wait_for_timeout(700);g.click('#bWater');g.wait_for_timeout(300);ok('did not load' in txt(),'failure explained');fail['elev']=False;B('Try again');g.wait_for_timeout(900);ok('slope' in txt() or 'flat' in txt(),'try again works');B('Done')
    fail['elev']=True;g.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('ground')).forEach(k=>localStorage.removeItem(k))");g.reload();g.wait_for_timeout(600);g.click('#bSun');g.wait_for_timeout(400);ok('Assuming flat ground' in txt(),'shade says when it assumes flat');print(errs)
