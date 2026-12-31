/* Pure logic: dates, rain sums, data checks. No screen code, so it can be tested alone. */
(function(root){
'use strict';
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const parse=s=>{const a=s.split('-').map(Number);return new Date(a[0],a[1]-1,a[2],12)};
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return iso(d)};
const diff=(a,b)=>Math.round((parse(b)-parse(a))/864e5);
const validDay=s=>typeof s==='string'&&DAY.test(s)&&iso(parse(s))===s;
/* total between two dates, inclusive; known = days that have a reading */
function sum(days,from,to){let mm=0,known=0,total=0;for(let d=from;d<=to;d=addDays(d,1)){total++;if(typeof days[d]==='number'){mm+=days[d];known++}}return{inches:mm/25.4,known,total}}
/* days since the last day with at least min inches; null if none on record */
function sinceSoak(days,upto,min){for(let i=0,d=upto;i<400;i++,d=addDays(d,-1)){if(typeof days[d]!=='number')continue;if(days[d]/25.4>=min)return{date:d}}return null}
const num=(v,lo,hi)=>typeof v==='number'&&isFinite(v)&&v>=lo&&v<=hi;
const str=(v,n)=>typeof v==='string'?v.slice(0,n):'';
const okPt=p=>Array.isArray(p)&&num(p[0],-85,85)&&num(p[1],-180,180);
let seq=0;const uid=()=>Date.now().toString(36)+(seq++).toString(36)+Math.random().toString(36).slice(2,6);
/* ---------- harvests ---------- */
const UNITS={lb:['lb','lb'],oz:['oz','oz'],each:['piece','pieces'],bunch:['bunch','bunches'],pint:['pint','pints'],quart:['quart','quarts'],gallon:['gallon','gallons'],bushel:['bushel','bushels']};
const qty=(n,u)=>{const v=Math.round(n*100)/100;return v.toLocaleString('en-US')+' '+UNITS[u][v===1?0:1]};
/* Adds like with like. Ounces join pounds once there are pounds, or a pound's worth of ounces. */
function total(list){const t={};for(const h of list)t[h.unit]=(t[h.unit]||0)+h.amount;if(t.oz&&(t.lb||t.oz>=16)){t.lb=(t.lb||0)+t.oz/16;delete t.oz}return Object.keys(UNITS).filter(u=>t[u]).map(u=>qty(t[u],u)).join(', ')}
/* ---------- reminders ---------- */
const EVERY={once:['Just once'],w1:['Every week',7],w2:['Every 2 weeks',14],m1:['Every month',0,1],m3:['Every 3 months',0,3],y1:['Every year',0,12]};
const cleanTasks=a=>(Array.isArray(a)?a:[]).filter(t=>t&&validDay(t.due)&&str(t.text,120).trim()).map(t=>({text:str(t.text,120),due:t.due,every:EVERY[t.every]?t.every:'once'}));
/* The next date after today, counting from the date it was due */
function nextDue(due,every,today){const [,days,months]=EVERY[every];if(!days&&!months)return'';for(let k=1;k<5000;k++){let d;if(days)d=addDays(due,days*k);else{const a=due.split('-').map(Number),m=a[1]-1+months*k,y=a[0]+Math.floor(m/12),mo=m%12;d=iso(new Date(y,mo,Math.min(a[2],new Date(y,mo+1,0).getDate()),12))}if(d>today)return d}return''}
/* Rebuilds saved or imported data from known fields only. Throws if it is not a plant map. */
function clean(o){
  if(!o||o.app!=='plantmap'||!Array.isArray(o.spots)||!o.home||!okPt([o.home.lat,o.home.lon]))throw new Error('Not a Root Recorder backup');
  const L=['canopy','shrub','vine','veg','herb','flower','cover'],S=['alive','died','replaced'],T=['house','drive','fence','bed','line','outer','pool','pond','green','swale','berm','hugel','rgarden','zone'],K=['spiral','keyhole','compost','coop','hive','tap','other'];
  const r=o.rain&&typeof o.rain==='object'?o.rain:{},days={};
  for(const k in (r.days||{}))if(validDay(k)&&num(r.days[k],0,3000))days[k]=r.days[k];
  const AERIAL=/^(md|esri|md3|md57|doq|six[0-4]|naip20\d\d|wb\d{1,6})$/,pics=(Array.isArray(o.pics)?o.pics:[]).slice(0,50).filter(p=>p&&/^[a-z0-9]{8,24}$/.test(p.id)).map(p=>{const set=okPt([p.lat,p.lon])&&num(p.m,1,1e4)&&num(p.ratio,.05,20);return{id:p.id,name:str(p.name,60).trim()||'My picture',date:validDay(p.date)?p.date:'',base:AERIAL.test(p.base)?p.base:'esri',set,lat:set?p.lat:0,lon:set?p.lon:0,m:set?p.m:0,ratio:set?p.ratio:0,turn:num(p.turn,-1e4,1e4)?p.turn:0}});
  return{app:'plantmap',v:1,shared:o.shared===true,sid:/^[a-z0-9]{8,40}$/.test(o.sid)?o.sid:'',name:str(o.name,60).trim(),hide:o.hide===true,sample:o.sample===true,view:o.view==='photo'?'photo':'clean',photo:AERIAL.test(o.photo)||pics.some(p=>p.set&&'own:'+p.id===o.photo)?o.photo:'esri',pics,turn:num(o.turn,0,360)?o.turn%360:0,
    home:{lat:o.home.lat,lon:o.home.lon},
    shapes:(Array.isArray(o.shapes)?o.shapes:[]).filter(s=>s&&T.includes(s.type)&&Array.isArray(s.pts)&&s.pts.length>1&&s.pts.every(okPt)).map(s=>({id:uid(),type:s.type,round:s.round===true&&['pool','pond','bed','hugel','rgarden','zone'].includes(s.type),height:num(s.height,1,300)?s.height:0,name:str(s.name,40).trim(),pts:s.pts.map(p=>[p[0],p[1]])})),
    spots:o.spots.filter(s=>s&&okPt([s.lat,s.lon])&&Array.isArray(s.plants)&&s.plants.length).map(s=>({id:uid(),lat:s.lat,lon:s.lon,plants:s.plants.map(p=>{p=p||{};return{
      name:str(p.name,80)||'Unnamed plant',layer:L.includes(p.layer)?p.layer:'shrub',width:num(p.width,.5,150)?p.width:4,height:num(p.height,.5,300)?p.height:0,evergreen:p.evergreen===true,hardy:p.hardy===true,color:/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'',tone:/^#[0-9a-f]{6}$/i.test(p.tone)?p.tone:'',watered:validDay(p.watered)?p.watered:'',
      planted:validDay(p.planted)?p.planted:'',source:str(p.source,120),status:S.includes(p.status)?p.status:'alive',ended:validDay(p.ended)?p.ended:'',
      photos:(Array.isArray(p.photos)?p.photos:[]).filter(f=>f&&/^[a-z0-9]{8,24}$/.test(f.id)&&validDay(f.date)).map(f=>({id:f.id,date:f.date,text:str(f.text,1000)})),
      harvest:(Array.isArray(p.harvest)?p.harvest:[]).filter(h=>h&&validDay(h.date)&&num(h.amount,.01,100000)).map(h=>({date:h.date,amount:h.amount,unit:UNITS[h.unit]?h.unit:'each',text:str(h.text,1000)})),
      tasks:cleanTasks(p.tasks),
      notes:(Array.isArray(p.notes)?p.notes:[]).filter(n=>n&&validDay(n.date)).map(n=>({date:n.date,text:str(n.text,1000)}))}})})),
    tasks:cleanTasks(o.tasks),waiting:cleanWaiting(o.waiting),
    notes:(Array.isArray(o.notes)?o.notes:[]).filter(n=>n&&validDay(n.date)&&str(n.text,4000).trim()).map(n=>({date:n.date,text:str(n.text,4000)})),
    things:(Array.isArray(o.things)?o.things:[]).filter(t=>t&&okPt([t.lat,t.lon])).map(t=>({id:uid(),kind:K.includes(t.kind)?t.kind:'other',lat:t.lat,lon:t.lon,name:str(t.name,80)||'Unnamed',width:num(t.width,.5,200)?t.width:4,built:validDay(t.built)?t.built:'',note:str(t.note,1000)})),
    barrels:(Array.isArray(o.barrels)?o.barrels:[]).filter(b=>b&&okPt([b.lat,b.lon])).map(b=>({id:uid(),lat:b.lat,lon:b.lon,gal:num(b.gal,1,20000)?b.gal:55,area:num(b.area,1,50000)?b.area:300,level:b.level&&validDay(b.level.date)&&num(b.level.gal,0,20000)?{date:b.level.date,gal:b.level.gal}:null})),
    rain:validDay(r.from)&&validDay(r.to)?{from:r.from,to:r.to,at:num(r.at,0,1e14)?r.at:0,days,soon:validDay(r.soon)?r.soon:'',cold:(Array.isArray(r.cold)?r.cold:[]).filter(c=>c&&validDay(c.date)&&num(c.low,-80,60)).map(c=>({date:c.date,low:c.low})),frosts:num(r.frosts,0,20)?r.frosts:0}:{from:'',to:'',at:0,days:{},cold:[],frosts:0}};
}
/* All properties. Also reads the old one-map format, where changing the address could leave
   plants from two places in one list: anything more than 600 m from the house becomes its own property. */
const dist=(a,b)=>Math.hypot((a[0]-b[0])*111320,(a[1]-b[1])*111320*Math.cos(a[0]*Math.PI/180));
const DRY={on:false,limit:10,years:2};
function dryRules(o){o=o&&typeof o==='object'?o:{};return{on:o.on===true,limit:[7,10,14,21].includes(o.limit)?o.limit:DRY.limit,years:[1,2,3,99].includes(o.years)?o.years:DRY.years,dry:o.dry!==false,frost:o.frost!==false}}
/* The plant list as plain text: living plants and ones waiting for a place, counted by name under each type. No locations. */
function listText(D,types,o){const all=D.spots.map(s=>s.plants[s.plants.length-1]).filter(p=>p.status==='alive').concat(D.waiting),out=['Plant list'];
  for(const [k,label] of types){const m=new Map();for(const p of all)if(p.layer===k){const n=p.name.trim(),i=n.toLowerCase();m.has(i)?m.get(i).push(p):m.set(i,[p])}if(!m.size)continue;
    out.push('',label.toUpperCase());for(const a of [...m.values()].sort((a,b)=>a[0].name.localeCompare(b[0].name))){let t='- '+a[0].name.trim()+(a.length>1?' ('+a.length+')':'');
      if(o.dates){const d=[...new Set(a.map(p=>p.planted).filter(Boolean))].sort();if(d.length)t+=', planted '+(d.length<4?d.map(o.nice).join('; '):o.nice(d[0])+' to '+o.nice(d[d.length-1]))}
      if(o.from){const f=[...new Set(a.map(p=>(p.source||'').trim()).filter(Boolean))];if(f.length)t+=', from '+f.join('; ')}out.push(t)}}
  return out.join('\n')}
/* Two matching points, in metres: where a picture lands. a,b on the picture laid flat at the origin, A,B on the ground. */
function match(a,b,A,B){const u=[b[0]-a[0],b[1]-a[1]],U=[B[0]-A[0],B[1]-A[1]],d=u[0]*u[0]+u[1]*u[1];if(!d)return null;const re=(U[0]*u[0]+U[1]*u[1])/d,im=(U[1]*u[0]-U[0]*u[1])/d;
  return{scale:Math.hypot(re,im),turn:-Math.atan2(im,re)*180/Math.PI,at:[A[0]-(re*a[0]-im*a[1]),A[1]-(im*a[0]+re*a[1])]}}
/* One property to give away. keep says which of the private parts go along. */
function toShare(D,name,keep){const p=JSON.parse(JSON.stringify(D));p.name=name;p.shared=true;p.hide=false;
  if(!keep.notes){p.notes=[];p.things.forEach(t=>t.note='')}if(!keep.tasks)p.tasks=[];if(!keep.photos){const own=p.pics.find(x=>'own:'+x.id===p.photo);if(own)p.photo=own.base;p.pics=[]}
  for(const s of p.spots)for(const x of s.plants){if(!keep.notes){x.notes=[];x.photos.forEach(f=>f.text='');x.harvest.forEach(h=>h.text='')}if(!keep.photos)x.photos=[];if(!keep.harvest)x.harvest=[];if(!keep.tasks)x.tasks=[]}
  return{app:'plantmap-all',v:2,share:true,now:0,props:[p]}}
function cleanAll(o){const a=cleanProps(o);a.names=!(o&&o.names===false);a.weather=!(o&&o.weather===false);a.colors={};if(o&&o.colors)for(const k of ['canopy','shrub','vine','veg','herb','flower','cover'])if(/^#[0-9a-f]{6}$/i.test(o.colors[k]))a.colors[k]=o.colors[k];a.bedNames=o&&typeof o.bedNames==='boolean'?o.bedNames:a.names;a.dry=dryRules(o&&o.dry);const h=o&&o.hold;a.hold=h&&validDay(h.day)&&(h.date===''||validDay(h.date))?{date:h.date,day:h.day}:null;return a}
const season=(day,lat)=>{const m=+day.slice(5,7);return lat>=0?m>=4&&m<=10:m>=10||m<=4};
const plusYears=(day,n)=>{const d=parse(day);d.setFullYear(d.getFullYear()+n);return iso(d)};
/* Plants young enough to need watching: when their dry count starts and when watching ends */
/* Rain does not reach a plant in a greenhouse */
const roofed=(D,s)=>D.shapes.some(g=>g.type==='green'&&inside([s.lat,s.lon],g.pts));
function young(D,rules,today){const out=[];for(const s of D.spots){const p=s.plants[s.plants.length-1];if(p.status!=='alive')continue;if(!p.planted&&rules.years!==99)continue;const until=rules.years===99?'':plusYears(p.planted,rules.years);if(until&&today>until)continue;
    out.push({id:s.id,name:p.name,since:[p.planted,p.watered,'1940-01-01'].sort().pop(),until,roof:roofed(D,s),watered:p.watered})}
  return out.filter(p=>!p.roof||p.watered)}
/* Which of them have gone too long. Null when the season, the data or a coming rain says to stay quiet. */
function dry(D,rules,today){const R=D.rain;if(rules.dry===false||D.sample||!season(today,D.home.lat)||!R.from||diff(R.to,today)>4)return null;const k=sinceSoak(R.days,R.to,.25),soak=k?k.date:R.from;
  const list=young(D,rules,today).map(p=>Object.assign(p,{n:diff(p.roof||p.since>soak?p.since:soak,today)})).filter(p=>p.n>=rules.limit).sort((a,b)=>b.n-a.n);const open=list.filter(p=>!p.roof);return list.length?{list,indoor:!open.length,days:(open[0]||list[0]).n,soon:R.soon&&R.soon>=today?R.soon:''}:null}
/* ---------- frost: same rules as DryCheck.java ---------- */
const FROST=36,frostSeason=(day,lat)=>{const d=day.slice(5);return lat>=0?d>='03-15'&&d<='11-20':d>='09-15'||d<='05-20'},spring=(day,lat)=>{const m=+day.slice(5,7);return lat>=0?m<=6:m>=9};
/* Vegetables, herbs and flowers planted this season and not under glass */
const tender=(D,today)=>D.spots.filter(s=>{const p=s.plants[s.plants.length-1];return p.status==='alive'&&['veg','herb','flower'].includes(p.layer)&&!p.hardy&&p.planted&&diff(p.planted,today)<=240&&!roofed(D,s)}).map(s=>s.plants[s.plants.length-1].name);
function frost(D,rules,today){const R=D.rain;if(rules.frost===false||D.sample||!R.from||!frostSeason(today,D.home.lat)||(!spring(today,D.home.lat)&&R.frosts>=3))return null;const nights=R.cold.filter(c=>c.date>today&&diff(today,c.date)<=2);return nights.length?{nights,plants:tender(D,today)}:null}
/* Gallons a roof sheds: 0.623 a square foot for each inch, less a tenth for splash and gutters */
const shed=(area,inches)=>area*inches*.5607;
/* What is probably in a barrel, from the last time its level was set and the rain since */
function barrel(b,R){const out={fill:b.gal/shed(b.area,1),now:null,month:null};if(!R.from)return out;out.month=shed(b.area,sum(R.days,addDays(R.to,-29),R.to).inches);
  if(b.level){let g=Math.min(b.gal,b.level.gal);for(let d=addDays(b.level.date,1);d<=R.to;d=addDays(d,1))if(typeof R.days[d]==='number')g=Math.min(b.gal,g+shed(b.area,R.days[d]/25.4));out.now=g}return out}
/* Plants that are owned but not on the map yet */
const cleanWaiting=a=>(Array.isArray(a)?a:[]).slice(0,1000).filter(p=>p&&str(p.name,80).trim()).map(p=>({id:uid(),name:str(p.name,80),layer:['canopy','shrub','vine','veg','herb','flower','cover'].includes(p.layer)?p.layer:'shrub',width:num(p.width,.5,150)?p.width:3,height:num(p.height,.5,300)?p.height:0,evergreen:p.evergreen===true,hardy:p.hardy===true,color:/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'',tone:/^#[0-9a-f]{6}$/i.test(p.tone)?p.tone:'',source:str(p.source,120),planted:validDay(p.planted)?p.planted:''}));
/* A planting plan: plants laid out in feet around the middle of the plan, x to the right and y up the page */
function cleanPlan(o){const xy=a=>Array.isArray(a)&&num(a[0],-1000,1000)&&num(a[1],-1000,1000);
  if(!o||o.app!=='plantmap-plan'||!Array.isArray(o.plants))throw new Error('Not a planting plan');
  const plants=o.plants.slice(0,1000).filter(p=>p&&xy(p.at)&&str(p.name,80).trim()).map(p=>({at:[p.at[0],p.at[1]],color:/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'#4b5563',name:str(p.name,80),layer:['canopy','shrub','vine','veg','herb','flower','cover'].includes(p.layer)?p.layer:'flower',width:num(p.width,.5,150)?p.width:1,height:num(p.height,.5,300)?p.height:0,hardy:p.hardy===true,source:str(p.source,120)}));
  const ring=(Array.isArray(o.mound)?o.mound:[]).filter(xy).map(p=>[p[0],p[1]]);const waiting=cleanWaiting(o.waiting);if(!plants.length&&!waiting.length)throw new Error('Empty plan');
  return{name:str(o.name,80)||'Planting plan',planted:validDay(o.planted)?o.planted:'',length:num(o.length,1,1000)?o.length:20,note:str(o.note,4000),mound:ring.length>2?ring:null,plants,waiting,scaled:o.scaled!==false,shape:['hugel','bed','rgarden'].includes(o.shape)?o.shape:'hugel',checks:(Array.isArray(o.checks)?o.checks:[]).slice(0,300).filter(c=>c&&num(c.listed,0,1e4)&&num(c.found,0,1e4)).map(c=>({name:str(c.name,80),listed:c.listed,found:c.found}))}}
function cleanProps(o){
  if(o&&o.app==='plantmap-all'&&Array.isArray(o.props)&&o.props.length){const props=o.props.map(clean);props.forEach((p,i)=>p.name=p.name||'Property '+(i+1));return{app:'plantmap-all',v:2,now:Number.isInteger(o.now)&&o.now>=0&&o.now<props.length?o.now:0,props,split:false}}
  const m=clean(o),FAR=600,home=[m.home.lat,m.home.lon],mine={shapes:[],spots:[]},rest=[];
  if(m.sample)return{app:'plantmap-all',v:2,now:0,props:[m],split:false};
  for(const k of ['shapes','spots'])for(const x of m[k]){const at=k==='spots'?[x.lat,x.lon]:x.pts[0];if(dist(home,at)<FAR){mine[k].push(x);continue}
    let g=rest.find(g=>g.pins.some(q=>dist(q,at)<FAR));if(!g)rest.push(g={pins:[],shapes:[],spots:[]});g.pins.push(at);g[k].push(x)}
  const props=[Object.assign(m,mine,{name:m.name||'My property'})];
  rest.forEach((g,i)=>{const h=(g.shapes.find(s=>s.type==='house')||g.shapes[0]||{pts:[g.pins[0]]}).pts,n=h.length;
    props.push(clean({app:'plantmap',name:'Other place'+(rest.length>1?' '+(i+1):''),photo:m.photo,view:m.view,home:{lat:h.reduce((a,p)=>a+p[0],0)/n,lon:h.reduce((a,p)=>a+p[1],0)/n},shapes:g.shapes,spots:g.spots}))});
  return{app:'plantmap-all',v:2,now:0,props,split:rest.length>0}}
/* What to download so the record covers need..yesterday */
function rainPlan(r,need,today){const y=addDays(today,-1);if(need>y)need=y;
  if(!r.from)return[[need,y]];
  const out=[];if(need<r.from)out.push([need,addDays(r.from,-1)]);
  let tail=addDays(r.to<y?r.to:y,-14);if(tail<r.from)tail=r.from;out.push([tail,y]);return out}
/* How far the sides lean from level, in radians, -45 to 45 degrees. Long sides count more. */
function tilt(q){let sx=0,sy=0;q.forEach((a,i)=>{const b=q[(i+1)%q.length],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy),t=4*Math.atan2(dy,dx);sx+=l*Math.cos(t);sy+=l*Math.sin(t)});return Math.atan2(sy,sx)/4}
const flat=pts=>{const k=Math.cos(pts[0][0]*Math.PI/180);return pts.map(p=>[(p[1]-pts[0][1])*k*111320,(p[0]-pts[0][0])*111320])};
/* Map rotation nearest to now that puts the shape square on the screen */
function level(pts,now){const t=tilt(flat(pts))*180/Math.PI;return(((t+90*Math.round((now-t)/90))%360)+360)%360}
/* Snap an almost-square outline to right angles. Returns null when it is not close to square. */
function square(pts){
  const la=pts[0][0],lo=pts[0][1],kx=111320*Math.cos(la*Math.PI/180),ky=111320;let q=pts.map(p=>[(p[1]-lo)*kx,(p[0]-la)*ky]);
  const th=tilt(q),c=Math.cos(th),s=Math.sin(th);q=q.map(p=>[p[0]*c+p[1]*s,-p[0]*s+p[1]*c]);
  /* each side becomes flat (0) or upright (1); neighbours of the same kind join into one side */
  let runs=[];for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length],dx=Math.abs(b[0]-a[0]),dy=Math.abs(b[1]-a[1]),l=Math.hypot(dx,dy);if(l<.05)continue;
    const k=dy>dx?1:0;if(Math.min(dx,dy)/l>.5)return null;const v=k?(a[0]+b[0])/2:(a[1]+b[1])/2,e=runs[runs.length-1];
    if(e&&e.k===k){e.v=(e.v*e.l+v*l)/(e.l+l);e.l+=l}else runs.push({k,v,l})}
  if(runs.length>1&&runs[0].k===runs[runs.length-1].k){const e=runs.pop(),f=runs[0];f.v=(f.v*f.l+e.v*e.l)/(f.l+e.l);f.l+=e.l}
  if(runs.length<4||runs.length%2)return null;
  return runs.map((r,i)=>{const p=runs[(i+runs.length-1)%runs.length],x=r.k?r.v:p.v,y=r.k?p.v:r.v;return[la+(x*s+y*c)/ky,lo+(x*c-y*s)/kx]})}
/* A smooth closed curve through the points, 8 steps between each pair */
function smooth(p){const n=p.length,o=[];if(n<3)return p;for(let i=0;i<n;i++){const a=p[(i+n-1)%n],b=p[i],c=p[(i+1)%n],d=p[(i+2)%n];
  for(let k=0;k<8;k++){const t=k/8,u=t*t,v=u*t;o.push([0,1].map(q=>.5*(2*b[q]+(c[q]-a[q])*t+(2*a[q]-5*b[q]+4*c[q]-d[q])*u+(3*b[q]-a[q]-3*c[q]+d[q])*v)))}}return o}
/* Eight points around an oval; turn is degrees clockwise from east-west */
function oval(at,len,wid,turn){const k=111320*Math.cos(at[0]*Math.PI/180),r=turn*Math.PI/180,o=[];for(let i=0;i<8;i++){const t=i*Math.PI/4,x=len*.1524*Math.cos(t),y=wid*.1524*Math.sin(t);o.push([at[0]+(y*Math.cos(r)-x*Math.sin(r))/111320,at[1]+(x*Math.cos(r)+y*Math.sin(r))/k])}return o}
/* Longest way across, the width square to it, and the area, in feet */
function span(pts){const q=flat(pts);let best=[0,1,0];for(const a of q)for(const b of q){const x=b[0]-a[0],y=b[1]-a[1],l=Math.hypot(x,y);if(l>best[2])best=[x/l,y/l,l]}
  const w=q.map(p=>p[0]*-best[1]+p[1]*best[0]),area=Math.abs(q.reduce((s,a,i)=>{const b=q[(i+1)%q.length];return s+a[0]*b[1]-b[0]*a[1]},0)/2);return{len:best[2]/.3048,wid:(Math.max(...w)-Math.min(...w))/.3048,area:area/.3048/.3048}}
/* Is a point inside an outline? */
function inside(pt,ring){let r=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[0]>pt[0])!==(b[0]>pt[0])&&pt[1]<(b[1]-a[1])*(pt[0]-a[0])/(b[0]-a[0])+a[1])r=!r}return r}
/* Push an outline outward by some feet. Falls back to wrapping the whole shape when notches would tangle. */
function grow(pts,ft){
  const la=pts[0][0],lo=pts[0][1],k=111320*Math.cos(la*Math.PI/180),d=ft*.3048,cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  let q=flat(pts).filter((p,i,a)=>{const b=a[(i+1)%a.length];return Math.hypot(p[0]-b[0],p[1]-b[1])>.05});
  const area=r=>r.reduce((s,a,i)=>{const b=r[(i+1)%r.length];return s+a[0]*b[1]-b[0]*a[1]},0)/2;if(q.length<3||Math.abs(area(q))<1)return null;if(area(q)<0)q.reverse();
  const push=r=>{const n=r.length,o=[];for(let i=0;i<n;i++){const a=r[(i+n-1)%n],p=r[i],b=r[(i+1)%n],u=[p[0]-a[0],p[1]-a[1]],v=[b[0]-p[0],b[1]-p[1]],lu=Math.hypot(...u),lv=Math.hypot(...v);
    const m=[u[1]/lu,-u[0]/lu],w=[v[1]/lv,-v[0]/lv],c=1+m[0]*w[0]+m[1]*w[1],turn=cross(a,p,b);
    if(turn>0&&c<.5)o.push([p[0]+(m[0]+u[0]/lu)*d,p[1]+(m[1]+u[1]/lu)*d],[p[0]+(w[0]-v[0]/lv)*d,p[1]+(w[1]-v[1]/lv)*d]);else if(c<.1)return null;else o.push([p[0]+(m[0]+w[0])*d/c,p[1]+(m[1]+w[1])*d/c])}return o};
  const good=o=>{if(!o||!q.every(p=>inside(p,o)))return false;const n=o.length;for(let i=0;i<n;i++)for(let j=i+2;j<n;j++){if(i===0&&j===n-1)continue;const a=o[i],b=o[(i+1)%n],c=o[j],e=o[(j+1)%n];if(cross(a,b,c)*cross(a,b,e)<0&&cross(c,e,a)*cross(c,e,b)<0)return false}
    return q.every(p=>o.every((a,i)=>{const b=o[(i+1)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,t=Math.max(0,Math.min(1,((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/l/l));return Math.hypot(a[0]+t*(b[0]-a[0])-p[0],a[1]+t*(b[1]-a[1])-p[1])>d*.98}))};
  let o=push(q);if(!good(o)){const s=q.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),half=a=>{const h=[];for(const p of a){while(h.length>1&&cross(h[h.length-2],h[h.length-1],p)<=0)h.pop();h.push(p)}h.pop();return h};o=push(half(s).concat(half(s.reverse())))}
  return o&&o.map(p=>[la+p[1]/111320,lo+p[0]/k])}
const reach=pts=>{let r=0;const q=flat(pts);q.forEach((a,i)=>{const b=q[(i+1)%q.length];r+=Math.hypot(a[0]-b[0],a[1]-b[1])});return r};
const api={match,listText,toShare,cleanPlan,UNITS,EVERY,FROST,qty,total,nextDue,frost,frostSeason,tender,shed,barrel,roofed,smooth,oval,span,dist,cleanAll,dryRules,season,young,dry,inside,grow,reach,square,level,iso,parse,addDays,diff,validDay,sum,sinceSoak,clean,uid,rainPlan};
if(typeof module!=='undefined')module.exports=api;else root.Core=api;
})(this);
