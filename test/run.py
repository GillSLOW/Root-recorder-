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
        if 'current' in q:return r.fulfill(status=502,headers={'Access-Control-Allow-Origin':'*'})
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
    g.goto('http://127.0.0.1:8123/index.html');g.wait_for_timeout(900);shot('1clean')
    # sun and shade on the sample yard
    g.click('#bSun');g.wait_for_timeout(300);ok(g.is_visible('#sunbox') and g.locator('.leaflet-shade-pane path').count()>0,'shade draws')
    sl=lambda i,v:(g.evaluate(f"document.getElementById('{i}').value={v};document.getElementById('{i}').oninput()"),g.wait_for_timeout(250))
    sl('sM',5);sl('sT',16*60);ok(g.inner_text('#sMl')=='June' and '4:00' in g.inner_text('#sTl'),'month and time sliders');shot('25june');n=g.locator('.leaflet-shade-pane path').count()
    sl('sM',0);sl('sT',13*60);shot('26jan');ok(g.locator('.leaflet-thin-pane path').count()>0 and g.locator('.leaflet-shade-pane path').count()<n,'bare trees thin in winter')
    sl('sM',5);txt=lambda:g.inner_text('#modeText');g.evaluate("map.setView([39.32192,-76.64395],20,{animate:false})");g.wait_for_timeout(200);ok('on a building' in txt(),'under the house: '+txt())
    g.evaluate("map.panBy([-20,140],{animate:false})");g.wait_for_timeout(200);ok('full sun' in txt(),'open lawn: '+txt());g.evaluate("fit()");g.click('#modeBtns >> text=Sun map');g.wait_for_timeout(500);ok(g.locator('.leaflet-heat-pane img').count()==1 and g.is_visible('#legend'),'sun map');print('sun map ms',g.evaluate("(()=>{const t=performance.now();const i=document.getElementById('sM');i.value=6;i.oninput();return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(Math.round(performance.now()-t)))))})()"));shot('27heat')
    g.click('#modeBtns >> text=Shade view');g.click('#modeBtns >> text=Play the day');g.wait_for_timeout(700);a1=g.inner_text('#sTl');g.wait_for_timeout(500);ok(a1!=g.inner_text('#sTl'),'day plays');g.click('#modeBtns >> text=Now');g.wait_for_timeout(200);ok(g.evaluate('onBack()') and g.is_hidden('#sunbox') and g.locator('.leaflet-shade-pane path').count()==0,'back closes shade')
    g.click('#vPhoto');g.wait_for_timeout(600);shot('2photo');ok(any('mdgeodata' in c for c in calls),'photo tiles requested');print([c for c in calls if 'mdgeo' in c][0]);g.click('#vClean')
    g.click('#bList');g.click('.row:has-text("Asian pear")');g.wait_for_timeout(300);shot('3pear')
    planted=T-dt.timedelta(1390);exp=sum(1 for i in range(1390) if (planted+dt.timedelta(i)).toordinal()%10==0)
    txt=g.inner_text('.rain');ok('hours a day' in g.inner_text('#sheet'),'plant card shows sun');ok(f'{exp} in' in txt,f'rain since planting = {exp}: '+txt.replace('\n',' '))
    last=next(i for i in range(1,20) if (T-dt.timedelta(i)).toordinal()%10==0);ok(('yesterday' if last==1 else f'{last} days ago') in g.inner_text('#sheet'),'last good rain '+str(last))
    g.click('#sheet [data-a=close]')
    g.click('#bList');g.click('.row:has-text("Persimmon")');h=g.inner_text('.hist');ok(h.index('Planted Persimmon')<h.index('Peach died')<h.index('Borers')<h.index('Planted Peach'),'replacement history order');g.click('#sheet [data-a=close]')
    # own property
    g.click('#bMine');g.fill('#aQ','zzz');g.click('form .go');g.wait_for_timeout(200);ok('No match' in g.inner_text('#aE'),'address miss');g.fill('#aQ','1 Test');g.click('form .go');g.wait_for_selector('[data-a=pick]');ok('<b>' in g.inner_text('[data-a=pick]'),'html escaped');shot('4find');g.click('[data-a=pick]');g.wait_for_timeout(400);shot('5aim')
    g.click('text=Cancel');ok(g.evaluate('D.sample'),'cancel keeps sample');g.click('#bMine');g.fill('#aQ','39.40, -76.60');g.click('form .go');
    g.evaluate("document.getElementById('tR').value=30;document.getElementById('tR').oninput()");g.click('#tN');g.click('#tN');g.click('#tN');g.click('#tN');g.wait_for_timeout(300);c0=g.evaluate('mid()');shot('16aim')
    ok(abs(g.evaluate('bear()')-34)<.01,'turned 34 before picking');ok(abs(c0[0]-39.40)<1e-6 and abs(c0[1]+76.60)<1e-6,'turning keeps the house centred '+str(c0))
    g.click('text=This is it');ok(data()['turn']==g.evaluate('bear()')and abs(data()['turn']-34)<.01,'turn saved with property');ok(not data()['sample'] and not data()['spots'],'new empty property')
    act('now')
    def drag(dx,dy):g.evaluate(f"map.panBy([{dx},{dy}],{{animate:false}})")
    g.click('text=Mark corner')
    for d in((90,0),(0,70),(-90,0)):drag(*d);g.click('text=Mark corner')
    g.wait_for_timeout(200);shot('6trace');g.click('#modeBtns >> text=Done');ok(len(data()['shapes'][0]['pts'])==4,'house traced')
    P=lambda:data()['shapes'][0]['pts'];o0=P();g.wait_for_timeout(200);shot('12edit')
    def dragto(sel,i,dx,dy):
        c=g.locator(sel).nth(i).bounding_box();x,y=c['x']+c['width']/2,c['y']+c['height']/2;g.mouse.move(x,y);g.mouse.down();g.mouse.move(x+dx/2,y+dy/2,steps=4);g.mouse.move(x+dx,y+dy,steps=4);g.mouse.up();g.wait_for_timeout(120)
    B=lambda t:g.click(f'#modeBtns >> text={t}')
    dragto('.hcor',1,14,9);n=g.locator('.hcor').count();ok(n==4,'corner dragged');g.locator('.hadd').first.click();ok(g.locator('.hcor').count()==5,'corner added');shot('13edit')
    B('Delete corner');ok(g.locator('.hcor').count()==4,'corner deleted');B('Square up');shot('14square');B('Done');a=P()
    import math
    k=math.cos(math.radians(a[0][0]));V=[((a[(i+1)%4][1]-a[i][1])*k,a[(i+1)%4][0]-a[i][0]) for i in range(4)];ok(len(a)==4 and all(abs(V[i][0]*V[(i+1)%4][0]+V[i][1]*V[(i+1)%4][1])/(math.hypot(*V[i])*math.hypot(*V[(i+1)%4]))<.001 for i in range(4)) and a!=o0,'squared to right angles')
    H="D.shapes.length&&(q=map.latLngToContainerPoint(L.latLngBounds(D.shapes[0].pts).getCenter()),r=document.getElementById('map').getBoundingClientRect(),[q.x+r.left,q.y+r.top])"
    g.touchscreen.tap(*g.evaluate(H));g.wait_for_timeout(400);ok('House' in g.inner_text('h1'),'tap house opens it');shot('15shape');act('ed');dragto('.hmove',0,40,30);B('Undo');dragto('.hmove',0,30,20);B('Cancel');ok(P()==a and g.evaluate("JSON.stringify(D.shapes[0].pts)")==json.dumps(a,separators=(',',':')),'cancel puts it back')
    g.touchscreen.tap(*g.evaluate(H));g.wait_for_timeout(400);act('ed');dragto('.hmove',0,40,30);B('Done');z=P();ok(abs((z[0][0]-a[0][0])-(z[2][0]-a[2][0]))<1e-9 and z!=a,'whole shape moved')
    ok(g.evaluate("Core.square([[39,-76],[39.0002,-76.0001],[39,-76.0003]])")is None,'triangle not squared');ok(len(g.evaluate("Core.square([[39,-76],[39,-76.0003],[39.0001,-76.00031],[39.0001,-76.0002],[39.0002,-76.0002],[39.00021,-76]])"))==6,'L shape squared')
    def add(name,layer,w,d,dx,dy):
        g.click('#bAdd');drag(dx,dy);g.click('text=Plant here');g.fill('#fN',name);g.select_option('#fL',layer);g.fill('#fW',str(w));g.fill('#fD',d);g.click('form .go')
    # rotated: finger and corner stay together, line up, restart
    g.evaluate("map.fitBounds(D.shapes[0].pts,{animate:false,maxZoom:20})")
    g.touchscreen.tap(*g.evaluate(H));g.wait_for_timeout(400);act('ed');bb=g.locator('.hcor').nth(2).bounding_box();dragto('.hcor',2,25,-18);b2=g.locator('.hcor').nth(2).bounding_box();ok(abs(b2['x']-bb['x']-25)<2 and abs(b2['y']-bb['y']+18)<2,'corner follows finger when rotated');shot('17editrot')
    ok(all(0<=x['x'] and x['x']+x['width']<=412 and x['y']>60 for x in [g.locator('.hcor').nth(i).bounding_box() for i in range(4)]),'whole shape on screen');B('Undo');B('Done')
    g.click('#bNorth');B('North up');ok(g.evaluate('bear()')==0,'north up');B('Line up house');g.wait_for_timeout(200);shot('18level')
    e=g.evaluate("D.shapes[0].pts.map(p=>map.latLngToContainerPoint(p)).map(p=>[p.x,p.y])");ok(all(min(abs(e[i][0]-e[(i+1)%4][0]),abs(e[i][1]-e[(i+1)%4][1]))<1 for i in range(4)),'house square on screen');B('Cancel');ok(abs(g.evaluate('bear()')-34)<.01,'cancel restores turn')
    g.click('#bNorth');B('Quarter turn');B('Done');t0=data()['turn'];ok(abs(t0-124)<.01,'quarter turn saved');g.reload();g.wait_for_timeout(500);ok(abs(g.evaluate('bear()')-t0)<.01,'turn survives restart')
    q=g.evaluate("(()=>{const c=mid(),p=map.latLngToContainerPoint(c),s=map.getSize();return[p.x-s.x/2,p.y-s.y/2]})()");ok(max(map(abs,q))<1.5,'crosshair is true centre when rotated')
    add('Pear','canopy',18,str(T-dt.timedelta(400)),140,60);g.wait_for_timeout(300);g.click('#sheet [data-a=close]')
    add('Currant "Ben"','shrub',4,'',20,15);g.wait_for_timeout(300);ok('Already' in g.inner_text('#sheet') or 'already here' in g.inner_text('#sheet'),'unknown date ok');g.click('#sheet [data-a=close]')
    # validation
    g.click('#bAdd');g.click('text=Plant here');g.click('form .go');ok('name' in g.inner_text('#fE'),'needs name');g.fill('#fN','x');g.evaluate("document.getElementById('fD').value='2099-01-01'");g.click('form .go');ok('future' in g.inner_text('#fE'),'no future date');act('cancel')
    # tap a pin, die, replace
    g.evaluate("map.setView([D.spots[0].lat,D.spots[0].lon],20,{animate:false})");g.wait_for_timeout(300);g.evaluate("q=map.latLngToContainerPoint([D.spots[0].lat,D.spots[0].lon]);r=document.getElementById('map').getBoundingClientRect();window.Q=[q.x+r.left,q.y+r.top]");g.touchscreen.tap(*g.evaluate('Q'));g.wait_for_timeout(300);ok('Pear' in g.inner_text('h1'),'tap pin opens it')
    act('died');g.fill('#gT','Deer');g.click('form .go');ok('empty' in g.inner_text('#sheet'),'died');shot('7dead');act('repl');g.fill('#fN','Plum');g.fill('#fD',str(T-dt.timedelta(5)));g.click('form .go');ok('on or after' in g.inner_text('#fE'),'replacement date checked');g.fill('#fD',str(T));g.click('form .go');g.wait_for_timeout(200);s=data()['spots'][0];ok([x['status'] for x in s['plants']]==['died','alive'],'replaced');shot('8replaced')
    act('edit');g.fill('#fH','999');g.click('form .go');ok('Height' in g.inner_text('#fE'),'height checked');g.fill('#fH','35');g.check('#fG');g.click('form .go');q=data()['spots'][0]['plants'][-1];ok(q['height']==35 and q['evergreen'],'height and evergreen saved')
    hh=g.evaluate("(()=>{const o=Shade.sun;Shade.sun=()=>({az:180,el:45});return 1})()");act('edit');g.click('summary');g.fill('#fQ','42');shot('28form');act('calc');ok(g.input_value('#fH')=='42','height from shadow');act('cancel');g.evaluate("document.querySelector('#sheet [data-a=close]').click();shapeSheet(D.shapes[0])");g.fill('#sH','24');g.press('#sH','Tab');ok(data()['shapes'][0]['height']==24,'house height saved');g.evaluate("spotSheet(D.spots[0].id)")
    b4=(s['lat'],s['lon']);act('move');w=g.evaluate('mid()');ok(abs(w[0]-b4[0])<1e-6 and abs(w[1]-b4[1])<1e-6,'move starts exactly on the plant');drag(30,0);g.click('text=Put it here');s=data()['spots'][0];ok((s['lat'],s['lon'])!=b4,'moved')
    g.click('#bLayers');shot('9layers');g.uncheck('[data-k=canopy]');g.click('#sheet [data-a=close]');ok(g.locator('.pin').count()==1,'layer hidden');
    g.wait_for_timeout(300);g.click('#bLayers');g.check('[data-k=canopy]');g.click('#sheet [data-a=close]');shot('10mine')
    # borders
    pix=lambda x,y:Image.open(io.BytesIO(g.screenshot())).convert('RGB').getpixel((x*2,y*2));cover=(241,243,236)
    g.click('#bLayers');act('line');g.evaluate("map.setView(D.shapes[0].pts[0],19.5,{animate:false})")
    drag(-90,-90);g.click('text=Mark corner')
    for d in((220,0),(0,220),(-220,0)):drag(*d);g.click('text=Mark corner')
    B('Done');B('Done');ok(g.inner_text('h1')=='Property line','border card opens after drawing');shot('19line');g.check('#hO');g.click('#sheet [data-a=close]');g.wait_for_timeout(400)
    g.evaluate("map.fitBounds(D.shapes.find(s=>s.type=='line').pts,{padding:[70,70],animate:false})");g.wait_for_timeout(500);shot('20hide');ok(pix(12,700)==cover,'outside hidden, clean view');g.click('#vPhoto');g.wait_for_timeout(500);shot('21hidephoto');c=g.evaluate("(()=>{const q=map.latLngToContainerPoint(L.latLngBounds(D.shapes.find(s=>s.type=='line').pts).getCenter()),r=document.getElementById('map').getBoundingClientRect();return[q.x+r.left,q.y+r.top]})()")
    ok(pix(12,700)==cover and pix(int(c[0]),int(c[1])+60)!=cover,'outside hidden, photo view, inside visible')
    g.mouse.move(200,600);g.mouse.down();g.mouse.move(200,420,steps=5);ok(pix(12,720)==cover,'still hidden while sliding');g.mouse.up();g.click('#vClean')
    n0=len(data()['spots']);g.click('#bAdd');ok(pix(12,600)!=cover,'all visible while placing')
    g.evaluate("(()=>{const b=L.latLngBounds(D.shapes.find(s=>s.type=='line').pts);map.setView([b.getSouth()-.0001,b.getCenter().lng],19.5,{animate:false})})()");g.click('text=Plant here');ok('outside' in g.inner_text('h1') and g.input_value('#fW')=='40' and g.input_value('#fD')=='','outside tree defaults');g.fill('#fN','Neighbor oak');g.click('form .go')
    ok(not data()['hide'] and 'Outside your property line' in g.inner_text('#sheet') and g.locator('.rain').count()==0,'outside tree shown, not lost');g.click('#sheet [data-a=close]')
    g.click('#bMenu');act('draw');g.click('[data-k=outer]');shot('22shade');g.click('form .go');g.wait_for_timeout(300);ok(g.locator('.hcor').count()==4,'shade border made');B('Done');ok('250' in g.inner_text('#sheet') or 'by' in g.inner_text('#sheet'),'shade border size '+g.inner_text('#sheet .soft'));g.check('#hO');g.click('#sheet [data-a=close]');g.evaluate("map.fitBounds(D.shapes.find(s=>s.type=='outer').pts,{padding:[20,20],animate:false})");g.wait_for_timeout(500);shot('23outer')
    ok(g.locator('.pin').count()==n0+1 and pix(5,770)==cover,'shade tree visible, rest hidden')
    g.click('#bLayers');shot('24layers');g.uncheck('[data-k=outside]');ok(g.locator('.pin').count()==n0,'outside trees toggle');g.check('[data-k=outside]');g.click('#sheet [data-a=close]')
    L5="[[0,0],[0,.0009],[.0003,.0009],[.0003,.0005],[.0006,.0005],[.0006,.0009],[.0009,.0009],[.0009,0]].map(p=>[39+p[0],-76+p[1]])"
    for f in(20,50,300):ok(g.evaluate(f"(()=>{{const p={L5},o=Core.grow(p,{f}),r=Core.grow(p.slice().reverse(),{f});return p.every(a=>Core.inside(a,o)&&Core.inside(a,r))}})()"),f'U-shaped lot grows {f} ft')
    D0=g.evaluate("(()=>{const p=[[39,-76],[39,-75.999],[39.001,-75.999],[39.001,-76]],o=Core.grow(p,50);return[map.distance([Math.min(...o.map(a=>a[0])),-76],[39,-76])/.3048,o.length]})()");ok(abs(D0[0]-50)<1 and D0[1]==4,f'50 ft is 50 ft {D0}')
    # reload, backup round trip, bad file
    before=data();g.reload();g.wait_for_timeout(500);ok(len(g.evaluate('D.spots'))==3 and g.evaluate('D.hide'),'survives restart')
    g.evaluate("t=>window.onImport(t)",'{"a":1}');ok(len(data()['spots'])==3 and 'not a Root Recorder' in g.inner_text('#toast'),'bad backup refused')
    g.evaluate("t=>window.onImport(t)",json.dumps(before));act('yes');ok([x['plants'] for x in data()['spots']]==[x['plants'] for x in before['spots']],'backup round trip')
    ok(g.evaluate('onBack()')==False,'back exits at home');g.click('#bMenu');shot('11menu');ok(g.evaluate('onBack()'),'back closes menu')
    n=len([c for c in calls if 'meteo' in c]);g.reload();g.wait_for_timeout(500);ok(len([c for c in calls if 'meteo' in c])==n,'rain not re-downloaded on every open')
    # rain outage
    fail['rain']=True;g.evaluate("localStorage.clear()");errs2=len(errs);g.reload();g.wait_for_timeout(500);g.click('#bList');g.click('.row:has-text("Pawpaw")');g.wait_for_timeout(200);ok('did not load' in g.inner_text('#sheet'),'rain outage message')
    print('errors',errs[:errs2],'| after outage',len(errs)-errs2)
