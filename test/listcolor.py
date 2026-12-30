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
    S=lambda n,d,l,x,**k:{'lat':q(x,5)[0],'lon':q(x,5)[1],'plants':[dict(p1(n,d),layer=l,**k)]};Y=T.isoformat()[:4]
    M['shapes']=[dict(box('bed',0,0,20,10),name='Salsa')];M['spots']=[S('Pear','2020-04-01','canopy',50),S('Apple','2023-04-01','canopy',60),S('Blueberry','2022-04-01','shrub',70),S('Blueberry','2025-05-01','shrub',74),S('Blueberry','','shrub',78),S('Tomato','2026-05-10','veg',5),S('Basil','2026-05-12','herb',12),S('Plum','2019-01-01','canopy',90,status='died',ended='2024-01-01'),S('Iris','2024-05-01','flower',95,color='#0000ff',width=1)];M['waiting']=[{'name':'Pawpaw','layer':'canopy','width':3}]
    start();chips=lambda:g.locator('.chip').all_inner_texts();rows=lambda:[x.split('\n')[0] for x in g.locator('#lsL .row:visible,#lsL summary').all_inner_texts()];tab=lambda t:g.click(f'.chip:has-text("{t}")')
    g.click('#bList');ok(chips()==['All 10','Trees 4','Shrubs 3','Vegetables 1','Herbs 1','Flowers 1'],f'a tab for each type you have: {chips()}');ok(rows()==['Pawpaw','Apple','Basil','Blueberry','Iris','Pear','Plum','Tomato'],'everything by name');g.screenshot(path='test/t1.png')
    tab('Trees');ok(rows()==['Pawpaw','Apple','Pear','Plum'] and '3 of 9 spots' in g.inner_text('#lsN'),'just trees');tab('Shrubs');ok(rows()==['Blueberry'],'just shrubs');g.click('#lsL summary');g.locator('#lsL .grp .row').first.click();ok('Blueberry' in g.inner_text('h1'),'opens a plant');g.evaluate('shut()');g.click('#bList');ok(g.locator('.chip[aria-pressed=true]').inner_text().startswith('Shrubs'),'comes back to the same tab')
    tab('All');g.click('#lsU');g.select_option('#lsS','new');ok(rows()[1:]==['Basil','Tomato','Blueberry','Iris','Apple','Pear','Plum'],f'newest first {rows()}');g.select_option('#lsS','old');ok(rows()[1:4]==['Plum','Pear','Blueberry'],'oldest first');g.select_option('#lsS','many');ok(rows()[1]=='Blueberry','most first');g.screenshot(path='test/t2.png');g.select_option('#lsS','name')
    g.select_option('#lsW','gone');ok(rows()==['Plum'] and chips()[1]=='Trees 1','gone only');g.select_option('#lsW','alive');ok('Plum' not in rows() and 'Pawpaw' in rows(),'living only');g.select_option('#lsW','year');ok(rows()==['Basil','Tomato'],'this year');g.select_option('#lsW','nodate');ok(rows()==['Pawpaw','Blueberry'],'no date');g.select_option('#lsW','all');g.select_option('#lsB',label='Salsa');ok(rows()==['Basil','Tomato'],'one bed');g.select_option('#lsB','none');ok('Tomato' not in rows() and 'Pear' in rows() and 'Pawpaw' not in rows(),'not in a bed');ok('Not in a bed' in g.inner_text('#lsU'),'says what is filtered');A('clear');ok(len(rows())==8 and g.is_hidden('#lsC'),'cleared')
    g.fill('#lsQ','BLUE');ok(rows()==['Blueberry'] and g.evaluate("document.activeElement.id")=='lsQ','search while typing');g.fill('#lsQ','zz');ok('Nothing matches' in txt(),'no match');A('clear');tab('Trees');A('send');ok('Blueberry' not in g.input_value('#yT') and '- Pear' in g.input_value('#yT') and 'Pawpaw' in g.input_value('#yT'),'shares what is showing');g.evaluate('shut()')
    # colors
    css=lambda sel:g.evaluate("s=>getComputedStyle(document.querySelector(s)).backgroundColor",sel);P=lambda i:data()['spots'][i]['plants'][-1];g.evaluate("spotSheet(D.spots[2].id)");A('hue');ok('Change all 3' in txt(),'offers all of a kind');g.screenshot(path='test/t3.png');g.click('[aria-label=Blue]');ok([P(i)['tone'] for i in (2,3,4)]==['#1f5fd0']*3 and P(0)['tone']=='','all blueberries');ok(css('#inkI .dot')=='rgb(31, 95, 208)' and g.locator('.sw[aria-pressed=true]').count()==1,'preview');g.uncheck('#inkA');g.click('[aria-label=Orange]');ok([P(i)['tone'] for i in (2,3)]==['#ea6a12','#1f5fd0'],'or just one');A('usual');ok(P(2)['tone']=='','back to usual');A('ok');ok('Blueberry' in g.inner_text('h1') and g.locator('#inkI').count()==0,'back to the plant');g.evaluate('shut()')
    g.evaluate("map.setView([D.spots[3].lat,D.spots[3].lon],21,{animate:false})");g.wait_for_timeout(200);ok(g.evaluate("[...document.querySelectorAll('.pin .shrub')].map(e=>getComputedStyle(e).backgroundColor).sort().join('|')")=='rgb(138, 59, 122)|rgb(31, 95, 208)|rgb(31, 95, 208)','pins on the map, shape kept')
    g.evaluate("spotSheet(D.spots[8].id)");A('hue');g.click('[aria-label=Gold]');A('ok');g.evaluate('shut()');ok(P(8)['tone']=='#f2b705' and P(8)['color']=='#0000ff' and g.evaluate("getComputedStyle(document.querySelector('.pin .plan')).backgroundColor")=='rgb(242, 183, 5)','plants from a plan too, plan color remembered')
    g.click('#bAdd');B('Plant here');g.fill('#fN','blueberry');g.select_option('#fL','shrub');g.click('form .go');ok(data()['spots'][-1]['plants'][0]['tone']=='#1f5fd0','a new one matches the others');g.evaluate('shut()')
    g.click('#bLayers');A('hues');g.click('.row:has-text("Trees")');g.click('[aria-label=Teal]');g.screenshot(path='test/t4.png');A('bk');ok(css('#sheet .dot.canopy')=='rgb(11, 127, 115)','whole type');g.evaluate('shut()');g.screenshot(path='test/t5.png');g.reload();g.wait_for_timeout(900);ok(g.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--canopy')")=='#0b7f73' and P(3)['tone']=='#1f5fd0','kept after restart');g.click('#bLayers');A('hues');A('reset');ok(css('#sheet .dot.canopy')=='rgb(43, 106, 58)','all back to normal');g.evaluate('shut()')
    g.evaluate("(()=>{D.spots=[];D.waiting=[];save();draw()})()");g.click('#bList');ok('Nothing planted yet' in txt() and g.locator('#lsQ').count()==0,'empty list');g.wait_for_timeout(400);print([e for e in errs if '502' not in e])
