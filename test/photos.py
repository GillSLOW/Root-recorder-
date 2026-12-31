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
    U='http://127.0.0.1:8123/index.html';B=lambda t:g.click(f'#modeBtns >> text={t}');rows=lambda:(g.click('#pP'),g.evaluate("[...document.querySelectorAll('#pL [data-id]')].map(o=>o.dataset.id+'|'+o.querySelector('span').textContent)"),g.evaluate('layers()'))[1];opts=lambda i:rows() if i=='pP' else g.evaluate(f"[...document.querySelectorAll('#{i} option')].map(o=>o.value+'|'+o.textContent)")
    pix=lambda x,y:Image.open(io.BytesIO(g.screenshot())).convert('RGB').getpixel((x*2,y*2));near=lambda a,b:all(abs(i-j)<14 for i,j in zip(a,b));RED,OLIVE=(0xc0,0x30,0x30),(0x7d,0x85,0x70)
    g.goto(U);g.wait_for_timeout(900);g.click('#bLayers');g.wait_for_timeout(900);o=opts('pP');print(o)
    ok('md|2025' in o and 'six0|2011' in o and 'md3|2023, close-up from the state' in o,'Baltimore years');ok(not any('md57' in x for x in o) and any('doq' in x for x in o),'blank 1957 left out')
    ok([x for x in o if x[:2]in('es','wb')]==['esri|Jan 1, 2025','wb13192|Mar 1, 2024','wb239|Aug 10, 2018','wb13161|Apr 2, 2015','wb8781|Nov 5, 2011'],'Esri by true date, repeats removed');g.locator('#pP').scroll_into_view_if_needed();g.screenshot(path='test/50layers.png')
    (g.click('#pP'),g.click('#sheet [data-id=naip2005]'));g.wait_for_timeout(300);ok(any('NAIPImagery2005/ImageServer/exportImage' in c for c in calls) and data()['photo']=='naip2005','summer 2005 used and saved');g.click('text=Done');g.reload();g.wait_for_timeout(700);ok(g.evaluate('D.photo')=='naip2005','remembered')
    n=len([c for c in calls if '/md/' in c]);g.click('#bLayers');g.wait_for_timeout(300);ok(len([c for c in calls if '/md/' in c])==n,'list kept, not looked up again');(g.click('#pP'),g.click('#sheet [data-id=md]'));g.click('[data-a=cmp]');g.wait_for_timeout(900)
    ok(g.input_value('#cA')=='six0' and g.input_value('#cB')=='md','compares oldest spring with current');ok(near(pix(30,500),RED) and near(pix(380,500),OLIVE),'left and right differ');g.screenshot(path='test/51cmp.png')
    g.evaluate("cX.value=90;cX.oninput()");g.wait_for_timeout(100);ok(near(pix(340,500),RED),'slider wipes')
    g.evaluate("cX.value=50;cX.oninput();map.setBearing(37)");g.wait_for_timeout(900);ok(all(near(pix(198,y),RED) and near(pix(214,y),OLIVE) for y in (330,480,560)),'line stays straight when rotated');g.evaluate("map.panBy([120,-90],{animate:false})");g.wait_for_timeout(700);ok(near(pix(198,480),RED) and near(pix(214,480),OLIVE),'and after sliding the map')
    g.evaluate("map.setZoom(20.75,{animate:false})");g.wait_for_timeout(700);ok(near(pix(198,480),RED) and near(pix(214,480),OLIVE),'and after zooming');B('Swap sides');g.wait_for_timeout(500);ok(near(pix(198,480),OLIVE) and near(pix(214,480),RED),'swap')
    g.select_option('#cA','six0');ok(g.input_value('#cB')!='six0','cannot compare a photo with itself');B('Done');ok(g.evaluate("D.photo")=='md' and g.is_hidden('#split') and g.evaluate("Object.values(LAY).every(l=>!l.getContainer()||!l.getContainer().style.clipPath)"),'done puts it back')
    # done button
    g.click('#bList');bb=g.locator('.done').bounding_box();ok(g.inner_text('.done')=='Done' and bb['x']>280,'red done button');g.locator('#sheet').evaluate('e=>e.scrollTop=400');ok(g.locator('.done').bounding_box()['y']>200 and g.locator('.done').is_visible(),'stays put while scrolling');g.click('.done');ok(g.is_hidden('#sheet'),'done closes')
    g.click('#bAdd');g.click('text=Plant here');ok(g.locator('.done').count()==0 and g.locator('.x').count()==1,'unsaved form keeps the x');g.fill('#fN','Fig');g.click('form .go');g.wait_for_timeout(200);g.screenshot(path='test/52done.png');ok(g.locator('.done').count()==1,'done shown after saving')
    g.click('.done');fail['photos']=True;g.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('photos')).forEach(k=>localStorage.removeItem(k))");g.reload();g.wait_for_timeout(500);g.click('#bLayers');g.wait_for_timeout(500);ok('did not load' in g.inner_text('#pW') and len(opts('pP'))>2,'outage explained, basics still offered')
    fail['photos']=False;fail['blank']=True;g.reload();g.wait_for_timeout(500);g.click('#bLayers');g.wait_for_timeout(700);ok(not any(x.startswith(('six','naip','md')) and 'in use' not in x for x in opts('pP')),'no Maryland photos where there are none')
    P=lambda e:g.evaluate('Photos.'+e);ok([P('newest(39.40,-76.60)'),P('newest(38.9,-76.9)'),P('newest(38.77,-76.07)'),P('sixYear(1,38.77,-76.07)'),P('sixYear(1,39.40,-76.60)'),P('sixYear(1,39.25,-76.9)')]==['2025','2023','2024','2013','2014','2013 or 2014'],'years by region');
    # his case: no three-inch pictures, one lookup failing, slow answers
    fail.update(blank=False,noclose=True,one=True,county='Howard County');cx.add_init_script("{const f=window.fetch;window.fetch=(u,o)=>String(u).startsWith('meta/')?new Promise(r=>setTimeout(r,1800)).then(()=>f(u,o)):f(u,o)}")
    g.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('photos')).forEach(k=>localStorage.removeItem(k))");pass
    g.reload();g.wait_for_timeout(250);g.click('#bLayers');g.click('#pP');ok('Finding photos' in g.inner_text('#sheet') and g.locator('#pL [data-id]').count()==0,'list says it is still looking');g.screenshot(path='test/90wait.png');g.wait_for_selector('#pL [data-id]',timeout=9000);ok(True,'then fills itself in');g.evaluate('layers()');g.wait_for_timeout(100)
    o=opts('pP');print(o);ok('six1|2013' in o and 'six2|2016' in o and 'six3|2020' in o and not any(' or ' in x for x in o),'exact years from the county')
    ok(g.evaluate("Photos.clearest({md:1,max:19})")=='md' and g.evaluate("Photos.choices(39.2,-76.9,{md:true,max:19,county:'Howard',esri:{live:'2025-02-23'}},nice).slice(0,1).flat(3).join('|')+'|'+Photos.choices(39.2,-76.9,{md:true,max:19,county:'Howard',esri:{live:'2025-02-23'}},nice).flatMap(x=>x[1]).find(x=>x[0]=='esri')[1]")=='Clearest for your property|md|2023|Feb 23, 2025, newest','state photo clearest, Esri newest')
    (g.click('#pP'),g.click('#sheet [data-id=doq]'));g.click('#pC');ok(g.evaluate('D.photo')==g.evaluate('Photos.clearest(info())') and g.is_disabled('#pC') and 'clearest' in g.inner_text('#pW'),'clearest button');g.screenshot(path='test/91clear.png')
    g.reload();g.wait_for_timeout(300);g.click('#bLayers');ok(len(opts('pP'))>15,'ready at once next time, even though one lookup failed')
    print([e for e in errs if '502' not in e])
