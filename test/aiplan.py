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
    cx.add_init_script("window.Native={save(t){localStorage.setItem('plantmap',t);return true},load(){return localStorage.getItem('plantmap')||''},loadBackup(){return ''},dryPlan(t,on){window.PLAN=[JSON.parse(t),on];return true},canNotify(){return !window.NO},askNotify(){setTimeout(()=>onNotify(window.NO?'no':'yes'),0)},testNotify(){return true},googleMaps(a,b){window.GM=[a,b]},copyText(t){window.COPIED=t},pasteText(){setTimeout(()=>onPaste(window.CLIP||''),0)},importFile(){window.PICKING=1}}")
    p1=lambda n,pl,**k:dict({'name':n,'layer':'canopy','width':8,'planted':pl,'status':'alive'},**k)
    M={'app':'plantmap','name':'Home','home':{'lat':39.4,'lon':-76.6},'shapes':[],'spots':[{'lat':39.4+i*1e-4,'lon':-76.6,'plants':[p]} for i,p in enumerate([p1('Fig','2025-10-01'),p1('Plum','2026-04-01'),p1('Old oak',''),p1('Pear','2020-04-01'),p1('Dead elder','2026-04-01',status='died',ended='2026-06-01'),p1('New mint','2026-07-15')])]}
    def start(m=M):
        g.goto(U);g.wait_for_timeout(700);g.evaluate("t=>localStorage.setItem('plantmap',t)",json.dumps(m));g.reload();g.wait_for_timeout(1300)
    data=lambda:(lambda a:a['props'][a['now']])(json.loads(g.evaluate("localStorage.getItem('plantmap')")));B=lambda t:g.click(f'#modeBtns >> text={t}');A=lambda k:g.click(f'#sheet [data-a={k}]');txt=lambda:g.inner_text('#sheet')
    q=lambda e,n,la=39.4,lo=-76.6:[la+n*.3048/111320,lo+e*.3048/(111320*.7727)];box=lambda t,x,y,w,h:{'type':t,'pts':[q(x,y),q(x+w,y),q(x+w,y+h),q(x,y+h)]}
    M['spots']=[{'lat':39.4005,'lon':-76.6,'plants':[p1('Fig','2020-10-01')]}];start();g.evaluate("map.setView([39.4,-76.6],20,{animate:false})");go=lambda:(g.click('#bMenu'),A('plan'))
    P={'app':'root-recorder-plan','version':1,'name':'Side <bed>','planted':'2026-04-15','length_feet':20,'y_axis':'down','outline':{'kind':'rain garden','points':[[100,100],[500,100],[500,300],[100,300]]},'plants':[{'name':'Iris','latin':'Iris versicolor','type':'flower','quantity':2,'width_feet':1,'hardy':True,'color':'#0000ff','spots':[[100,100],[500,100]]},{'name':'Sedge','type':'Ground cover','quantity':3,'spots':[[300,300],{'x':310,'y':290}]},{'name':'Pawpaw','type':'tree','quantity':1,'width_feet':3,'hardy':True,'spots':[]},{'name':'Mint','type':'Herbs','quantity':1,'spots':[[200,200],[210,200]]}],'notes':'Water <weekly>'}
    go();g.screenshot(path='test/l1.png');A('file');ok(g.evaluate('PICKING')==1,'choose a file');go();A('copy');pr=g.evaluate('COPIED');ok('root-recorder-plan' in pr and 'copied' in g.inner_text('#toast'),'instructions copied');ok(g.evaluate("t=>{const p=Core.cleanPlan(AIPlan.convert(AIPlan.loose(t)));return[p.plants.length,p.waiting.length,p.checks.length,p.length,p.name,p.shape].join()}",pr)=='3,1,0,22,Front bed,bed','the example in the instructions loads cleanly')
    A('paste');g.click('form .go');ok('first' in g.inner_text('#aiE'),'empty');A('clip');g.wait_for_timeout(50);ok('Nothing has been copied' in g.inner_text('#aiE'),'empty clipboard');g.fill('#aiT','Sorry, I cannot read that.');g.click('form .go');ok('No plan found' in g.inner_text('#aiE'),'not a plan')
    ans='Here is the table {see below}:\n| Iris | 2 | 2 |\n```json\n'+json.dumps(P,indent=1).replace('"Water','“Water',0).replace('"y": 290\n   }\n  ]','"y": 290\n   },\n  ]')+'\n```\nLet me know {if} it helps!';g.evaluate("t=>window.CLIP=t",ans);A('clip');g.wait_for_timeout(50);g.click('form .go')
    ok('6 plants of 3 kinds' in txt() and '2 plants do not add up' in txt() and 'Sedge: 3 on the list, 2 on the drawing' in txt() and 'Mint: 1 on the list, 2 on the drawing' in txt() and 'Iris: 2' not in txt() and '2 more plants' in txt(),'reads it out of the chat, points out what does not match: '+txt()[:60].replace('\n',' '));g.screenshot(path='test/l2.png');A('ask');ok('Sedge: 3 on the list' in g.evaluate('COPIED'),'message for the AI')
    ok('rain garden' in txt() and g.input_value('#pW')=='20' and g.input_value('#pD')=='2026-04-15','kind, length and date');g.click('form .go');g.wait_for_timeout(200);B('Place it');d=data();sp=d['spots'][1:];ok([x['plants'][0]['layer'] for x in sp]==['flower','flower','cover','cover','herb','herb'],'types understood');ft=g.evaluate("map.distance(D.spots[1],D.spots[2])/.3048");ok(abs(ft-20)<.1 and sp[0]['lat']>sp[2]['lat'] and sp[0]['lon']<sp[1]['lon'],f'pixels become feet, right way up: {ft:.1f}')
    ok(d['shapes'][-1]['type']=='rgarden' and sorted(x['name'] for x in d['waiting'])==['Pawpaw','Sedge'] and 'Iris versicolor' in d['notes'][-1]['text'] and 'Water <weekly>' in d['notes'][-1]['text'],'outline, waiting list and note');g.evaluate('shut()')
    Q=dict(P,length_feet=None,outline=None,plants=[dict(P['plants'][0],color='x')]);g.evaluate("t=>onImport(t)",json.dumps(Q));ok(g.input_value('#pW')=='' and 'no scale' in txt() and g.locator('#pM').count()==0,'no scale: asks for the length');g.screenshot(path='test/l3.png');g.click('form .go');ok('Length' in g.inner_text('#pE'),'and will not go on without it');g.evaluate('shut()')
    L=dict(P,plants=[dict(x,spots=[]) for x in P['plants']],outline=None);g.evaluate("t=>onImport(t)",json.dumps(L));ok('Add to my list' in txt() and '3 Sedge' in txt(),'plant list with no drawing');g.evaluate('shut()')
    for bad in ({'app':'root-recorder-plan','plants':[]},{'app':'root-recorder-plan','plants':'x'},{'app':'root-recorder-plan','plants':[None,5,{'name':7}]}):g.evaluate('shut()');g.evaluate("t=>onImport(t)",json.dumps(bad));ok(g.is_hidden('#sheet') and 'could not be read' in g.inner_text('#toast'),'bad plan refused')
    print([e for e in errs if '502' not in e])
