import json,datetime as dt,re,http.server,threading,functools,io,sys
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np,tifffile
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8123),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory='app/assets'));threading.Thread(target=srv.serve_forever,daemon=True).start()
b=io.BytesIO();Image.new('RGB',(64,64),'#7d8570').save(b,'JPEG');JPG=b.getvalue()
T=dt.date.today();calls=[];fail={'rain':False,'elev':True}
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
    U='http://127.0.0.1:8123/index.html';B=lambda t:g.click(f'#modeBtns >> text={t}');pan=lambda x,y:g.evaluate(f"map.panBy([{x},{y}],{{animate:false}})")
    data=lambda:(lambda a:a['props'][a['now']])(json.loads(g.evaluate("localStorage.getItem('plantmap')")));M=lambda k:(g.click('#bMenu'),g.click('[data-a=draw]'),g.click(f'[data-k={k}]'))
    g.goto(U);g.wait_for_timeout(900);g.evaluate("map.setBearing(30);map.setView([39.3217,-76.6441],20,{animate:false})")
    M('pond');g.fill('#oL','0');g.click('form .go');ok('between' in g.inner_text('#oE'),'size checked');g.fill('#oL','30');g.fill('#oW','18');g.screenshot(path='test/70start.png');g.click('form .go');g.wait_for_timeout(300);g.screenshot(path='test/71place.png');c=g.evaluate('mid()')
    B('Put it here');g.wait_for_timeout(300);g.screenshot(path='test/72edit.png');s=data()['shapes'][-1];ok(s['type']=='pond' and s['round'] and len(s['pts'])==8,'oval pond made');P=g.evaluate("D.shapes.at(-1).pts.map(p=>map.latLngToContainerPoint(p)).map(p=>[p.x,p.y])");ok(abs(P[0][1]-P[4][1])<1,'lies level on a rotated screen')
    ok(g.locator('#modeBtns >> text=Square up').count()==0,'no square up for ponds');bb=g.locator('.hcor').nth(0).bounding_box();g.mouse.move(bb['x']+24,bb['y']+24);g.mouse.down();g.mouse.move(bb['x']+50,bb['y']+10,steps=5);g.mouse.up();g.wait_for_timeout(150);g.screenshot(path='test/73pull.png');B('Done');t=g.inner_text('#sheet');ok('Pond' in t and 'square feet' in t,'card: '+g.inner_text('#sheet .soft'))
    g.click('.done');g.evaluate("map.fitBounds(D.shapes.at(-1).pts,{maxZoom:20.5,animate:false})");g.wait_for_timeout(300);g.screenshot(path='test/74clean.png');n=g.evaluate("(()=>{let d='';gShapes.eachLayer(l=>{if(l.options.fillColor==='#6fb3cf')d=l.getLatLngs()[0].length});return d})()");ok(n==64,'drawn as a smooth curve')
    sp=g.evaluate("(()=>{const s=Core.span(Core.smooth(Core.oval([39,-76],30,18,20)));return[s.len,s.wid,s.area]})()");import math;ok(abs(sp[0]-30)<.3 and abs(sp[1]-18)<.3 and abs(sp[2]-math.pi*15*9)<8,f'oval really is 30 by 18: {[round(x,1) for x in sp]}')
    M('pond');g.click('[data-a=own]')
    for d in ((0,0),(60,-20),(50,50),(-40,50),(-70,-20)):pan(*d);B('Mark point')
    g.screenshot(path='test/75trace.png');B('Done');B('Done');ok(data()['shapes'][-1]['round'] and len(data()['shapes'][-1]['pts'])==5,'hand-traced pond is curved')
    g.click('.done');M('pool')
    for d in ((0,0),(80,0),(0,40),(-80,0)):pan(*d);B('Mark corner')
    B('Done');ok(g.locator('#modeBtns >> text=Square up').count()==1,'pool squares up');B('Done');t=g.inner_text('#sheet .soft');ok(' by ' in t and not data()['shapes'][-1]['round'],'pool: '+t);g.check('#sR');ok(data()['shapes'][-1]['round'],'pool can be curved');g.select_option('#kT','house');ok(not data()['shapes'][-1]['round'],'house never curved');g.select_option('#kT','pond');ok(data()['shapes'][-1]['round'],'changed to a pond, curved')
    g.click('.done');b=[(s['type'],s['round'],len(s['pts'])) for s in data()['shapes']];g.reload();g.wait_for_timeout(500);ok([(s['type'],s['round'],len(s['pts'])) for s in g.evaluate('D.shapes')]==b,'kept after restart')
    M('pond');g.fill('#oL','6');g.fill('#oW','4');g.click('form .go');B('Put it here');g.wait_for_timeout(300);bx=[g.locator('.hcor').nth(i).bounding_box() for i in range(8)];d=min(math.hypot(bx[i]['x']-bx[i-1]['x'],bx[i]['y']-bx[i-1]['y']) for i in range(8));ok(d>38,f'tiny pond still easy to grab: {d:.0f} px apart');B('Cancel');ok(len(data()['shapes'])==len(b),'cancel leaves no stray pond');print(len(errs))
