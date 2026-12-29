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
        im=Image.new('RGB',(300,400) if '_' in u.path else (1200,1600),'#5f8a4a');b=io.BytesIO();im.save(b,'JPEG');return r.fulfill(body=b.getvalue(),content_type='image/jpeg')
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
    M['spots']=[{'lat':39.4,'lon':-76.6,'plants':[p1('Pear','2024-04-01')]}]+[{'lat':39.4002+i*2e-5,'lon':-76.6,'plants':[dict(p1('Tomato','2026-05-10'),layer='veg',width=2)]} for i in range(3)]
    P=lambda i=0:data()['spots'][i]['plants'][-1];card=lambda i=0:g.evaluate(f'openSpotOnMap(D.spots[{i}].id)');wait=lambda *x:g.evaluate("t=>localStorage.setItem('wait',t)",json.dumps(list(x)));menu=lambda k:(g.click('#bMenu'),A(k))
    start();ok(P()['photos']==[] and P()['harvest']==[] and data()['tasks']==[] and g.evaluate('KEEP')==[],'older maps open')
    # photos
    card();g.screenshot(path='test/f1card.png');A('pic');g.screenshot(path='test/f2add.png');A('cam');who=g.evaluate('TOOK');ok(json.loads(who)=={'p':0,'at':[39.4,-76.6]},'camera knows the plant');A('pick');ok(g.evaluate('PICKED')==who,'so does the picker')
    wait({'id':'photoaaa1','date':'','target':who},{'id':'photobbb2','date':'2025-06-01','target':who},{'id':'photoccc3','date':'2031-01-01','target':who},{'id':'../x','date':'','target':who});g.evaluate("onPhotos('')");g.wait_for_timeout(300)
    ok([f['date'] for f in P()['photos']]==['2026-07-20','2025-06-01','2026-07-20'] and '3 photos added' in g.inner_text('#toast') and g.evaluate("localStorage.getItem('wait')")=='[]','filed with the date taken, odd ones dropped');ok(g.locator('.shot').count()==3 and 'Jun 1, 2025' in g.locator('.shot').nth(2).inner_text(),'strip, newest first');g.screenshot(path='test/f3strip.png')
    g.locator('.shot').nth(2).click();g.wait_for_timeout(200);ok('photo 3 of 3' in txt() and g.is_disabled('[data-a=old]'),'big view');g.screenshot(path='test/f4big.png');A('nu');ok('photo 2 of 3' in txt(),'newer');A('old');A('ed');g.fill('#kN','Before <pruning>');g.click('form .go');ok('Before <pruning>' in txt() and 'photo 3 of 3' in txt(),'caption');A('ed');A('del');A('yes');ok(len(P()['photos'])==2 and 'Pear' in g.inner_text('h1'),'deleted');g.evaluate('shut()')
    wait({'id':'photoddd4','date':'','target':who});g.reload();g.wait_for_timeout(900);ok(len(P()['photos'])==3,'a photo taken while the app was closed is filed at the next start');ok(sorted(g.evaluate('KEEP'))==['photoaaa1','photoccc3','photoddd4'],'tidy keeps the ones in use')
    g.evaluate("D.spots[0].plants[0].photos[0].id='missing99';save()");card();g.wait_for_timeout(300);ok(g.locator('.shot.lost').count()==1,'missing photo explained');g.evaluate("window.NOCAM=1");A('pic');ok(g.evaluate('PICKED')==who,'old phones go straight to the picker');g.evaluate("onPhotos('One photo could not be added.')");ok('could not' in g.inner_text('#toast'),'failure reported');g.evaluate('shut()')
    g.evaluate("localStorage.setItem('keepmap',localStorage.getItem('plantmap'));localStorage.setItem('plantmap','{broken');window.KEEP=0");g.reload();g.wait_for_timeout(700);ok(g.evaluate('window.KEEP===undefined'),'never tidies photos if the map did not load');g.evaluate("localStorage.setItem('plantmap',localStorage.getItem('keepmap'))");g.reload();g.wait_for_timeout(900)
    card();g.locator('.shot').first.click();n=len(P()['photos']);g.wait_for_timeout(200);g.screenshot(path='test/f4del.png');ok(g.evaluate("document.querySelector('#sheet [data-a=rm]').getBoundingClientRect().bottom<=innerHeight"),'delete is on screen without scrolling');A('rm');A('no');ok('photo 1 of' in txt() and len(P()['photos'])==n,'delete can be cancelled')
    for i in range(n):A('rm');A('yes')
    ok(P()['photos']==[] and g.locator('.shot').count()==0 and 'Add photo' in txt(),'deleted from the photo itself, last one returns to the plant');g.evaluate('shut()')
    # harvest
    card(1);A('pick');ok('You have 3 of these' in txt(),'row hint');g.screenshot(path='test/f5harvest.png');g.click('form .go');ok('how much' in g.inner_text('#hE').lower(),'amount needed');g.fill('#hA','2.5');g.click('form .go');ok('Picked 2.5 lb' in txt(),'on the card')
    card(2);A('pick');g.fill('#hA','24');g.select_option('#hU','oz');g.fill('#hT','Split skins');g.click('form .go');card(2);A('pick');g.fill('#hA','1');g.select_option('#hU','each');g.click('form .go');ok('Picked 1 piece' in txt(),'one piece');g.evaluate("D.spots[1].plants[0].harvest.push({date:'2025-08-01',amount:3,unit:'lb',text:''});save();shut()")
    menu('harv');ok('4 lb, 1 piece (year before: 3 lb)' in txt(),'added up by name: '+txt()[:120].replace('\n',' '));g.click('.grp summary');g.screenshot(path='test/f6total.png');g.click('.grp .row:has-text("24 oz")');g.fill('#hA','8');g.click('form .go');ok('3 lb, 1 piece' in txt() and g.locator('.grp[open]').count()==1,'edited');g.select_option('#hY','2025');ok('3 lb' in txt() and 'piece' not in txt(),'other year');g.evaluate('shut()')
    card(2);g.click('.hist button:has-text("8 oz")');A('del');A('yes');ok('8 oz' not in txt(),'deleted from the card');g.evaluate('shut()')
    # reminders
    card();A('task');g.fill('#rT','Prune');g.fill('#rD','2026-07-19');g.click('form .go');ok('today or a later' in g.inner_text('#rX'),'past date refused');g.fill('#rD','2026-07-20');g.select_option('#rE','y1');g.screenshot(path='test/f7task.png');g.click('form .go');ok('due today, every year' in txt(),'on the card');g.evaluate('shut()');ok(g.inner_text('#dryB')=='To do: Prune (Pear).','banner');g.screenshot(path='test/f8banner.png')
    g.click('#dryB');A('new');g.fill('#rT','Order seeds');g.fill('#rD','2027-01-31');g.select_option('#rE','m1');g.click('form .go');ok('To do now' in txt() and 'Coming up' in txt() and 'Order seeds' in txt(),'list');g.screenshot(path='test/f9tasks.png');g.wait_for_timeout(800);pl=g.evaluate('PLAN')[0]['places'][0];ok(pl['tasks']==[{'text':'Prune (Pear)','due':'2026-07-20'},{'text':'Order seeds','due':'2027-01-31'}] and pl['tender']==['Tomato']*3,'daily check gets them')
    g.locator('[data-a=did]').first.click();ok(P()['tasks'][0]['due']=='2027-07-20' and P()['notes'][-1]=={'date':'2026-07-20','text':'Done: Prune'} and 'Next one is Jul 20, 2027' in g.inner_text('#toast'),'done moves it on and leaves a note');g.click('.row:has-text("Order seeds")');A('del');A('yes');ok(data()['tasks']==[],'deleted');g.evaluate('shut()')
    ok(g.evaluate("[Core.nextDue('2027-01-31','m1','2027-01-31'),Core.nextDue('2026-01-31','m1','2026-07-20'),Core.nextDue('2024-02-29','y1','2026-07-20'),Core.nextDue('2026-07-01','w2','2026-07-20'),Core.nextDue('2026-07-01','once','2026-07-20')].join()")=='2027-02-28,2026-07-31,2027-02-28,2026-07-29,','next dates')
    # frost
    menu('dry');ok('No frost in the next two nights' in txt() and 'Dry spells' in txt(),'alerts sheet');g.uncheck('#dS');ok('alerts are off' in txt(),'dry spells can be turned off');g.click('.done');ok(g.is_hidden('#dryB'),'and stay quiet');menu('dry');g.check('#dS');g.evaluate('shut()')
    fail['cold']={1:35.6,2:31};g.evaluate("ALL.props.forEach(p=>p.rain.at=0);save()");g.reload();g.wait_for_timeout(1000);ok(g.inner_text('#dryB')=='Frost possible tomorrow morning (36°) and Jul 22, 2026 (31°). Cover Tomato (3).','frost banner: '+g.inner_text('#dryB'));g.screenshot(path='test/g1frost.png');g.click('#dryB');g.screenshot(path='test/g2alerts.png');g.uncheck('#dF');g.click('.done');ok('Frost' not in g.inner_text('#dryB'),'frost can be turned off')
    f=lambda day,cold,fr=0:g.evaluate(f"!!Core.frost(Object.assign(JSON.parse(JSON.stringify(D)),{{rain:{{from:'2026-01-01',to:'{day}',cold:{json.dumps(cold)},frosts:{fr}}}}}),{{}},'{day}')")
    ok([f('2026-04-20',[{'date':'2026-04-21','low':33}],9),f('2026-10-20',[{'date':'2026-10-21','low':33}],1),f('2026-11-05',[{'date':'2026-11-06','low':33}],3),f('2026-01-05',[{'date':'2026-01-06','low':20}]),f('2026-04-20',[{'date':'2026-04-20','low':30}])]==[True,True,False,False,False],'same seasons as the daily check')
    g.reload();g.wait_for_timeout(800);x=json.loads(g.evaluate("localStorage.getItem('plantmap')"));ok(x['dry']['frost'] is False and x['dry']['dry'] is True and len(P(1)['harvest'])==2,'kept after restart');g.evaluate("onImport(JSON.stringify(ALL))");ok('Open this backup' in txt(),'backup reads');g.evaluate('shut()')
    print([e for e in errs if '502' not in e and '404' not in e])
