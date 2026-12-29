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
    ALL=lambda:json.loads(g.evaluate("localStorage.getItem('plantmap')"));U='http://127.0.0.1:8123/index.html'
    pl=lambda n,la,lo:{'lat':la,'lon':lo,'plants':[{'name':n,'layer':'canopy','width':10,'planted':'2026-05-01','status':'alive'}]}
    hs=lambda la,lo:{'type':'house','pts':[[la,lo],[la+.0001,lo],[la+.0001,lo+.0001],[la,lo+.0001]]}
    # exactly what happened: a plant and house at a first address, then the address was changed
    old={'app':'plantmap','v':1,'home':{'lat':39.40,'lon':-76.60},'shapes':[hs(39.40,-76.60),hs(39.30,-76.50),hs(39.4003,-76.6)],'spots':[pl('First place plum',39.3001,-76.5),pl('Pear',39.4001,-76.6002)]}
    g.goto(U);g.wait_for_timeout(1000);g.evaluate("t=>localStorage.setItem('plantmap',t)",json.dumps(old));g.reload();g.wait_for_timeout(500);a=ALL()
    ok([(p['name'],len(p['spots']),len(p['shapes'])) for p in a['props']]==[('My property',1,2),('Other place',1,1)],'old mixed map split in two');ok('more than one place' in g.inner_text('#sheet'),'explains the split');g.screenshot(path='test/30split.png')
    g.click('#sheet [data-a=close]');g.click('#bList');ok('Pear' in g.inner_text('#sheet') and 'plum' not in g.inner_text('#sheet'),'plant list is per property');g.click('#sheet [data-a=close]');g.wait_for_timeout(200);g.screenshot(path='test/31map.png')
    c0=len([c for c in calls if 'meteo' in c]);g.click('#bProp');g.click('.row:has-text("Other place")');g.wait_for_timeout(500);m=g.evaluate('mid()');ok(abs(m[0]-39.30)<.001 and g.evaluate('map.getZoom()')>=17.5,'switching jumps there');ok(any('latitude=39.30' in c for c in calls[-6:]),'each place gets its own rain')
    g.click('#bList');ok('plum' in g.inner_text('#sheet') and 'Pear' not in g.inner_text('#sheet'),'second list');g.click('#sheet [data-a=close]');g.reload();g.wait_for_timeout(400);ok('Other place' in g.inner_text('#bProp') and g.is_hidden('#sheet'),'reopens where you left off, explains only once')
    def add(q):g.click('#bProp');g.click('[data-a=add]');g.fill('#aQ',q);g.click('form .go')
    add('39.4000, -76.6001');g.click('text=This is it');g.wait_for_timeout(200);ok(len(ALL()['props'])==2 and data()['name']=='My property' and len(data()['spots'])==1,'same address reopens the existing map')
    add('39.5000, -76.7000');g.click('#modeBtns >> text=Cancel');ok(len(ALL()['props'])==2 and data()['view']=='clean','cancel adds nothing')
    add('1 Test');g.click('[data-a=pick]');g.evaluate("map.setView([39.7,-76.9],19,{animate:false})");g.click('text=This is it');g.wait_for_timeout(300);ok(len(ALL()['props'])==3 and not data()['spots'] and len(ALL()['props'][0]['spots'])==1,'new property starts empty, others untouched: '+data()['name']);g.click('[data-a=later]')
    g.click('#bProp');g.click('[data-a=ed][data-i="2"]');g.fill('#pN','<i>Farm</i>');g.click('form .go');ok('<i>Farm</i>' in g.inner_text('#sheet'),'rename, shown as typed');g.screenshot(path='test/32props.png')
    g.click('[data-a=ed][data-i="1"]');g.click('[data-a=rm]');ok('1 plant spot' in g.inner_text('#sheet'),'remove warns');g.click('[data-a=yes]');ok([p['name'] for p in ALL()['props']]==['My property','<i>Farm</i>'] and data()['name']=='<i>Farm</i>','removed one, still on the open one')
    bk=json.dumps(ALL());g.click('#sheet [data-a=close]');g.evaluate('t=>onImport(t)',bk);g.click('[data-a=both]');ok(len(ALL()['props'])==4,'backup can be added');g.evaluate('t=>onImport(t)',bk);g.click('[data-a=yes]');ok(len(ALL()['props'])==2,'backup can replace')
    for i in (0,0):g.click('#bProp');g.click('[data-a=ed][data-i="0"]');g.click('[data-a=rm]');g.click('[data-a=yes]');g.wait_for_timeout(100);g.evaluate("shut()")
    ok(data()['sample'] and g.is_visible('#banner'),'removing the last one brings back the sample')
    # how many fit: 200 properties, 50 plants each, 5 years of rain each
    r=g.evaluate("""()=>{const days={};for(let d='2022-01-01';d<'2026-12-28';d=Core.addDays(d,1))days[d]=3.4;const one=i=>({app:'plantmap',name:'P'+i,home:{lat:39+i*.01,lon:-76},shapes:[],spots:Array.from({length:50},(_,k)=>({lat:39+i*.01,lon:-76+k*1e-5,plants:[{name:'Plant '+k,layer:'shrub',width:4,planted:'2022-01-01',status:'alive',notes:[{date:'2024-01-01',text:'x'.repeat(200)}]}]})),rain:{from:'2022-01-01',to:'2026-12-27',at:1,days}});
      const out=[];for(const n of [10,50,200]){const o={app:'plantmap-all',now:0,props:Array.from({length:n},(_,i)=>one(i))};const s=JSON.stringify(o);let t=performance.now();const c=Core.cleanAll(JSON.parse(s));const load=performance.now()-t;t=performance.now();JSON.stringify(c);out.push([n,(s.length/1e6).toFixed(1)+' MB','open '+Math.round(load)+' ms','save '+Math.round(performance.now()-t)+' ms'])}return out}""");print(r);print(errs)
