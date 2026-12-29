# Compares the app's sun math with the astral library, and shadows with hand-worked cases.
import subprocess,json,datetime as dt
from astral import Observer
from astral.sun import azimuth,elevation
T=[(la,lo,dt.datetime(2026,m,d,h,20,tzinfo=dt.timezone.utc)) for la,lo in((39.3,-76.6),(45,-122),(-33,151)) for m,d in((1,5),(3,21),(6,21),(9,2),(12,21)) for h in range(0,24,3)]
js="""const S=require('./app/assets/shade.js');const T=%s;const o=T.map(t=>S.sun(new Date(t[2]),t[0],t[1]));
const home={lat:39,lon:-76},tree={id:'t',lat:39,lon:-76,plants:[{layer:'canopy',width:20,height:50,status:'alive'}]},c=S.casters({home,spots:[tree],shapes:[]}),f=.3048;
const P=S.plane(home),sq=[[-10,-10],[10,-10],[10,10],[-10,10]].map(p=>P.from(p[0]*f,p[1]*f)),H=S.casters({home,spots:[],shapes:[{id:'h',type:'house',height:20,pts:sq}]});
// sun due south at 45: a 20 ft wall shades 20 ft north of it. Tree crown centre is 30 ft up, so 30 ft north.
const L=(k,x,y,leaf=true,skip)=>S.light(k,x*f,y*f,180,45,leaf,skip);
const oak={id:'o',lat:39,lon:-76,plants:[{layer:'canopy',width:46,height:65,status:'alive'}]},ho=S.hours(S.casters({home,spots:[oak],shapes:[]}),0,0,S.track(new Date(2026,5,21),home,10),10,true);
console.log(JSON.stringify({o,house:[L(H,0,29),L(H,0,31),L(H,0,-11),L(H,14,20)],tree:[L(c,0,30),L(c,0,60),L(c,0,-15),L(c,11,30),L(c,0,30,false),L(c,0,30,true,'t')],
 oak:ho,consistent:(()=>{let bad=0,n=0;const cs=c.concat(H);for(const [az,el] of [[100,20],[200,50],[260,12]]){const sh=S.shadows(cs,home,az,el,true).map(s=>s.pts.map(p=>P.to(p[0],p[1])));for(let x=-40;x<40;x+=1.7)for(let y=-40;y<40;y+=1.7){n++;if((S.light(cs,x,y,az,el,true)===0)!==sh.some(r=>S.within(x,y,r)))bad++}}return[bad,n]})()}))"""%json.dumps([[a,b,c.isoformat()] for a,b,c in T])
r=json.loads(subprocess.run(['node','-e',js],capture_output=True,text=True,check=True).stdout)
e=max(abs(o['el']-elevation(Observer(a,b),t,with_refraction=False)) for (a,b,t),o in zip(T,r['o']))
z=max(abs((o['az']-azimuth(Observer(a,b),t)+180)%360-180) for (a,b,t),o in zip(T,r['o']) if 0<o['el']<80)
ok=lambda c,m:print(('PASS ' if c else 'FAIL ')+m)
ok(e<.1 and z<.2,f'sun position within {e:.3f} / {z:.3f} degrees of astral');ok(r['house']==[0,1,1,1],f"house shade {r['house']}");ok(r['tree']==[0,1,1,1,.6,1],f"tree shade {r['tree']}");ok(r['oak']<=3.5,f"under a big oak in June: {r['oak']:.1f} h");ok(r['consistent'][0]<=r['consistent'][1]*.01,f"drawn shadows match the sums {r['consistent']}")
