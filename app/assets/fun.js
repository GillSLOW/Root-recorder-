'use strict';
/* Weather now, and a few small surprises. Everything here is drawn by code and stops by itself; nothing runs while the app is closed. */
const Fun=(()=>{
const el=i=>document.getElementById(i),still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- a full-size drawing surface that only works while something is moving ---------- */
function surface(c,most){const d=Math.min(window.devicePixelRatio||1,most),r=c.getBoundingClientRect(),x=c.getContext('2d');c.width=Math.round(r.width*d);c.height=Math.round(r.height*d);x.scale(d,d);return{x,w:r.width,h:r.height}}

/* ---------- weather now ---------- */
const SEEN=new Map(),FRESH=15*6e4,OLD=2*36e5;let last=null,playing=0,iconT=0,asking=null;
/* The service's weather codes, down to the few pictures used here */
function kind(c){return c<=1?'clear':c===2?'partly':c===3?'cloud':c===45||c===48?'fog':c>=95?'storm':(c>=71&&c<=77)||c===85||c===86?'snow':c>=51&&c<=82?'rain':'cloud'}
const WORD={0:'Clear',1:'Mostly clear',2:'Partly cloudy',3:'Cloudy',45:'Fog',48:'Freezing fog',51:'Light drizzle',53:'Drizzle',55:'Heavy drizzle',56:'Freezing drizzle',57:'Freezing drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',66:'Freezing rain',67:'Freezing rain',71:'Light snow',73:'Snow',75:'Heavy snow',77:'Snow grains',80:'Light showers',81:'Showers',82:'Heavy showers',85:'Snow showers',86:'Heavy snow showers',95:'Thunderstorm',96:'Thunderstorm with hail',99:'Thunderstorm with hail'};
const heavy=c=>[55,65,67,75,82,86,95,96,99].includes(c)?1:[51,56,61,66,71,77,80].includes(c)?.35:.65;
const CLOUD='<path class="wc" d="M10 25h13a5.500 5.500 0 0 0 .6-10.900A8 8 0 0 0 8.300 15 5 5 0 0 0 10 25z" fill="#8d9ba3"/>',SUN=(x,y,r)=>'<g class="ws" style="transform-origin:'+x+'px '+y+'px">'+Array.from({length:8},(_,i)=>{const a=i*Math.PI/4,p=q=>(x+Math.cos(a)*q).toFixed(1)+' '+(y+Math.sin(a)*q).toFixed(1);return'<path d="M'+p(r+2.5)+'L'+p(r+5.5)+'" stroke="#e0a100" stroke-width="2.4" stroke-linecap="round"/>'}).join('')+'</g><circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="#f0b400"/>',MOON=(x,y,s)=>'<path class="wm" transform="translate('+x+' '+y+') scale('+s+')" d="M4 -9A9.500 9.500 0 1 0 9 5 8 8 0 0 1 4 -9z" fill="#6474b8"/>';
const drops=(f,c)=>[11,16.5,22].map((x,i)=>'<g class="'+c+'" style="animation-delay:'+i*-.35+'s">'+f(x)+'</g>').join('');
function icon(k,day){const s=k==='clear'?(day?SUN(16,16,6.5):MOON(15,16,1.15)):k==='partly'?(day?SUN(20,11,5):MOON(21,10,.75))+CLOUD:k==='cloud'?CLOUD:k==='fog'?[10,16,22].map((y,i)=>'<path class="wf" style="animation-delay:'+i*-.8+'s" d="M6 '+y+'h20" stroke="#8d9ba3" stroke-width="3" stroke-linecap="round"/>').join(''):
  '<g transform="translate(0 -5)">'+CLOUD+'</g>'+(k==='snow'?drops(x=>'<circle cx="'+x+'" cy="24" r="1.900" fill="#5aa7d6"/>','wd slow'):k==='storm'?'<path class="wb" d="M17 18l-5 7h4l-1.500 6 6-8h-4l2-5z" fill="#e0a100"/>':drops(x=>'<path d="M'+x+' 22l-1.300 5" stroke="#2f7fb8" stroke-width="2.400" stroke-linecap="round"/>','wd'));
  return '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">'+s+'</svg>'}
function badge(){const b=el('wx');if(!b)return;const w=SEEN.get(D),on=ALL.weather&&w&&Date.now()-w.at<OLD;b.hidden=!on;if(!on){b.dataset.is='';return}
  const is=w.kind+w.day+w.temp;if(b.dataset.is!==is){b.dataset.is=is;b.innerHTML=icon(w.kind,w.day)+'<b>'+w.temp+'°</b>';b.setAttribute('aria-label',say(w))}}
const say=w=>w.word+', '+w.temp+'°F, wind '+w.wind+' mph';
function wiggle(){const b=el('wx');clearTimeout(iconT);b.classList.add('play');iconT=setTimeout(()=>b.classList.remove('play'),7000)}
async function weather(){if(!ALL.weather||document.hidden)return badge();const who=D,w=SEEN.get(who);badge();if(w&&Date.now()-w.at<FRESH){greet();return}if(asking===who)return;asking=who;
  try{const r=await fetch('https://api.open-meteo.com/v1/forecast?latitude='+who.home.lat.toFixed(2)+'&longitude='+who.home.lon.toFixed(2)+'&current=temperature_2m,weather_code,is_day,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto');if(!r.ok)throw 0;
    const c=(await r.json()).current;if(!c||typeof c.temperature_2m!=='number'||typeof c.weather_code!=='number')throw 0;
    SEEN.set(who,{at:Date.now(),temp:Math.round(c.temperature_2m)||0,code:c.weather_code,kind:kind(c.weather_code),word:WORD[c.weather_code]||'Cloudy',day:!!c.is_day,wind:Math.round(c.wind_speed_10m||0)});
  }catch(e){}finally{if(asking===who)asking=null}
  if(who!==D)return;badge();if(SEEN.get(who))greet()}
/* Once when the app opens or the property changes, and again after half an hour or when the weather turns */
function greet(){const w=SEEN.get(D);if(!w||last&&last.who===D&&last.kind===w.kind&&Date.now()-last.at<30*6e4)return;if(mode||bare||focus||document.hidden||!el('sheet').hidden)return;last={who:D,kind:w.kind,at:Date.now()};play(w)}
const season=()=>{const m=new Date().getMonth();return D.home.lat>0?m>=5&&m<=7:m===11||m<=1};
function show(w){wiggle();return w.kind==='rain'||w.kind==='storm'?'rain':w.kind==='snow'?'snow':!w.day&&season()&&w.temp>=60&&(w.kind==='clear'||w.kind==='partly')?'flies':''}
function play(w){if(still())return;const what=show(w);if(what)sky(what,heavy(w.code),w)}
function sky(what,much,w){const c=el('sky'),id=++playing;c.hidden=false;const {x,w:W,h:H}=surface(c,1.5),rnd=Math.random,LAST=what==='flies'?12000:7000,lean=Math.min(1,w.wind/30)*(what==='snow'?60:190),
  P=Array.from({length:what==='flies'?16:Math.round((what==='snow'?130:150)*much)+15},()=>({x:rnd()*W,y:rnd()*H,z:.5+rnd()*.5,p:rnd()*7,s:.6+rnd()}));c.dataset.show=what;let t0=0,was=0;
  const stop=()=>{if(id===playing){c.hidden=true;c.width=c.height=0;c.dataset.show=''}};
  const step=t=>{if(id!==playing)return;if(document.hidden||mode||bare||focus)return stop();if(!t0)t0=was=t;const e=t-t0,dt=Math.min(.05,(t-was)/1000);was=t;if(e>LAST)return stop();
    x.clearRect(0,0,W,H);const fade=Math.min(1,e/500,(LAST-e)/1500);x.globalAlpha=fade;
    if(w.kind==='storm'){const f=e>1500&&e<2100?1-(e-1500)/600:0;if(f){x.fillStyle='rgba(255,255,255,'+f*.35+')';x.fillRect(0,0,W,H)}}
    if(what==='rain'){for(const wide of [1,0]){x.beginPath();for(const p of P){if(wide){p.y+=(620+380*p.z)*dt;p.x+=lean*dt;if(p.y>H+20){p.y=-20;p.x=rnd()*(W+80)-80}}const l=15*p.z;x.moveTo(p.x,p.y);x.lineTo(p.x-lean/800*l,p.y-l)}x.strokeStyle=wide?'rgba(20,60,90,.35)':'rgba(170,215,245,.9)';x.lineWidth=wide?2.6:1.3;x.stroke()}}
    else if(what==='snow'){for(const wide of [1,0]){x.fillStyle=wide?'rgba(40,70,95,.28)':'#fff';x.beginPath();for(const p of P){if(wide){p.y+=(38+50*p.z)*dt;p.x+=(lean+Math.sin(t/900+p.p)*16)*dt;if(p.y>H+6){p.y=-6;p.x=rnd()*(W+60)-60}}const r=1.4+2.1*p.z+(wide?.9:0);x.moveTo(p.x+r,p.y);x.arc(p.x,p.y,r,0,7)}x.fill()}}
    else for(const p of P){p.x+=Math.cos(t/1700+p.p*3)*22*dt*p.s;p.y+=(Math.sin(t/1300+p.p)*18-5)*dt*p.s;const g=Math.pow(Math.max(0,Math.sin(t/(620*p.s)+p.p)),2)*fade;if(g<.03)continue;const r=17*p.z,q=x.createRadialGradient(p.x,p.y,0,p.x,p.y,r);q.addColorStop(0,'rgba(250,255,140,'+g+')');q.addColorStop(.18,'rgba(225,245,60,'+g*.85+')');q.addColorStop(1,'rgba(170,200,20,0)');x.fillStyle=q;x.fillRect(p.x-r,p.y-r,r*2,r*2)}
    requestAnimationFrame(step)};requestAnimationFrame(step)}

/* ---------- roots ---------- */
/* They look for bare ground, so every part of the screen gets eaten, and the last gaps close until it is solid black. */
const PACE=.5; /* 1 is the first, faster version */
function roots(X,Y){const c=el('roots');c.hidden=false;c.style.transition='none';c.style.clipPath='none';c.dataset.dark='0';const {x,w:W,h:H}=surface(c,2),G=12,cw=Math.ceil(W/G),ch=Math.ceil(H/G),bare=new Uint8Array(cw*ch).fill(1),rnd=Math.random,nodes=[],tips=[];let left=cw*ch,owe=0,on=true,t0=0,was=0,dark=0,turn=0;x.lineCap='round';
  const free=(a,b)=>{const i=a/G|0,j=b/G|0;return a>=0&&b>=0&&i<cw&&j<ch&&bare[j*cw+i]===1};
  const eat=(a,b,r)=>{for(let j=Math.max(0,(b-r)/G|0);j<=Math.min(ch-1,(b+r)/G|0);j++)for(let i=Math.max(0,(a-r)/G|0);i<=Math.min(cw-1,(a+r)/G|0);i++)if(bare[j*cw+i]){bare[j*cw+i]=0;left--}};
  const add=(a,b,dir,r)=>tips.push({x:a,y:b,a:dir,r,stuck:0,was:[]});
  /* New roots break out of old ones, toward ground that is still bare */
  const sprout=r=>{let i=-1;for(let k=0;k<30&&i<0;k++){const q=rnd()*bare.length|0;if(bare[q])i=q}if(i<0){i=bare.indexOf(1);if(i<0)return}const a=(i%cw+.5)*G,b=((i/cw|0)+.5)*G;let n=null,d=1e9;for(let k=0;k<60;k++){const q=nodes[rnd()*nodes.length|0],e=Math.hypot(q[0]-a,q[1]-b);if(e<d){d=e;n=q}}if(n)add(n[0],n[1],Math.atan2(b-n[1],a-n[0]),r)};
  for(let i=0;i<9;i++)add(X,Y,i*Math.PI*2/9+rnd()*.5,7);nodes.push([X,Y]);
  const grow=(p,s,e)=>{const a=p.x,b=p.y;p.a+=(rnd()-.5)*.7;let best=0,dir=0;for(const q of [-.9,-.45,0,.45,.9]){let v=q===0?.6:0;for(const m of [20,45,80])if(free(p.x+Math.cos(p.a+q)*m,p.y+Math.sin(p.a+q)*m))v++;if(v>best){best=v;dir=q}}p.a+=dir*.55;p.x+=Math.cos(p.a)*s;p.y+=Math.sin(p.a)*s;p.r=Math.max(2.2+e*.9,p.r*.993);
    x.strokeStyle='#050302';x.lineWidth=p.r*2;x.beginPath();x.moveTo(a,b);x.lineTo(p.x,p.y);x.stroke();
    const lit=Math.max(0,1-e/3.2);if(lit){const k=p.r*.35;p.was.push([p.x-k,p.y-k]);if(p.was.length>5){const [u,v]=p.was;x.strokeStyle='rgba(150,98,48,'+lit+')';x.lineWidth=Math.max(.8,p.r*.45);x.beginPath();x.moveTo(u[0],u[1]);x.lineTo(v[0],v[1]);x.stroke();p.was.shift()}}
    if(rnd()<.1){const h=p.a+(rnd()<.5?1:-1)*(.7+rnd()*.7),l=7+rnd()*17;x.strokeStyle='#050302';x.lineWidth=1.1;x.beginPath();x.moveTo(p.x,p.y);x.lineTo(p.x+Math.cos(h)*l,p.y+Math.sin(h)*l);x.stroke()}
    p.stuck=free(p.x,p.y)?0:p.stuck+1;eat(p.x,p.y,p.r*.7);if(++turn%4===0)nodes.push([p.x,p.y]);
    if(tips.length<130&&rnd()<.05+e*.03)add(p.x,p.y,p.a+(rnd()<.5?1:-1)*(.5+rnd()*.7),p.r*.8)};
  const step=t=>{if(!on)return;if(!t0)t0=was=t;const e=(t-t0)/1000*PACE,dt=Math.min(.05,(t-was)/1000)*PACE;was=t;owe+=(190+e*170)*dt;const go=owe<3?0:owe,n=Math.ceil(go/7);if(go)owe=0;
    for(let k=0;k<n;k++)for(let i=tips.length-1;i>=0;i--){const p=tips[i];grow(p,go/n,e);if(p.stuck>14||p.x<-20||p.y<-20||p.x>W+20||p.y>H+20)tips.splice(i,1)}
    for(let want=Math.min(130,8+e*26),k=0;tips.length<want&&left>0&&k<14;k++)sprout(3+e*1.6);
    if(left<cw*ch*.07||e>8){dark+=dt;x.fillStyle='rgba(0,0,0,'+Math.min(1,dark*.5)+')';x.fillRect(0,0,W,H);if(dark>=1.6){x.fillStyle='#000';x.fillRect(0,0,W,H);c.dataset.dark='1';on=false;return}}
    requestAnimationFrame(step)};requestAnimationFrame(step);
  /* Let go, and they are pulled back into the logo */
  return()=>{on=false;const far=Math.hypot(Math.max(X,W-X),Math.max(Y,H-Y))+10;c.style.clipPath='circle('+far+'px at '+X+'px '+Y+'px)';c.getBoundingClientRect();c.style.transition='clip-path .55s cubic-bezier(.5,0,.8,.4)';c.style.clipPath='circle(0px at '+X+'px '+Y+'px)';clearTimeout(gone);gone=setTimeout(()=>{c.hidden=true;c.width=c.height=0},600)}}
let gone=0,wait=0,pull=null,finger=null;
function letGo(e){if(e&&e.pointerId!==undefined&&finger!==null&&e.pointerId!==finger)return;finger=null;clearTimeout(wait);if(pull){pull();pull=null}}
function logo(){const b=el('logo');b.oncontextmenu=e=>{e.preventDefault();return false};
  b.addEventListener('pointerdown',e=>{if(finger!==null)return;finger=e.pointerId;try{b.setPointerCapture(finger)}catch(x){}const r=b.getBoundingClientRect();clearTimeout(wait);wait=setTimeout(()=>{clearTimeout(gone);LOG('roots');pull=roots(r.left+r.width/2,r.top+r.height/2)},300)});
  for(const n of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(n,letGo)}
function wire(){for(const n of ['pointerup','pointercancel'])window.addEventListener(n,letGo);window.addEventListener('blur',()=>letGo());document.addEventListener('visibilitychange',()=>{if(document.hidden)letGo();else weather()});
  el('wx').onclick=()=>{const w=SEEN.get(D);if(!w)return;if(!still())play(w);toast(say(w)+'. The weather service\'s estimate as of '+new Date(w.at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})+'.')};
  setInterval(()=>{if(!document.hidden)weather()},FRESH+2000)}

/* ---------- compost ---------- */
const PILE='<button id="pile" type="button" aria-label="Compost pile"><svg viewBox="0 0 160 80" width="160" height="80" aria-hidden="true"><g class="worm"><path d="M78 80C78 62 70 56 76 44S88 30 82 18" fill="none" stroke="#d98a86" stroke-width="11" stroke-linecap="round"/><path d="M71 56l11 3M72 47l11 4M77 38l10 5" stroke="#b9655f" stroke-width="2"/><circle cx="79" cy="17" r="1.800" fill="#17251c"/><circle cx="85.500" cy="17" r="1.800" fill="#17251c"/><path d="M79.500 22q3 2.500 6 0" fill="none" stroke="#17251c" stroke-width="1.600" stroke-linecap="round"/></g><path d="M8 80C22 60 38 58 52 48c12-8 22-10 34-4 16 8 26 6 38 16 10 8 20 10 28 20z" fill="#5a3f28"/><path d="M40 66l9-4M96 58l9 4M66 72l10-2M112 72l8 2" stroke="#8a6a45" stroke-width="3" stroke-linecap="round"/><path d="M58 60c5-5 10-4 12-1-4 4-9 4-12 1zM118 66c4-4 8-3 10 0-3 3-8 3-10 0z" fill="#6f9a4d"/><circle cx="86" cy="64" r="3" fill="#c98a3d"/></svg></button>';
let pokes=0;function pile(){const b=el('pile');if(!b)return;pokes=0;b.onclick=()=>{if(b.classList.contains('up'))return;b.classList.remove('poke');b.getBoundingClientRect();b.classList.add('poke');if(++pokes>=5){pokes=0;b.classList.add('up');setTimeout(()=>b.classList.remove('up'),4200)}}}

/* ---------- plant birthdays ---------- */
function years(p){if(p.status!=='alive'||!p.planted)return 0;const n=today(),y=+n.slice(0,4),a=p.planted.slice(5),leap=y%4===0&&(y%100!==0||y%400===0);return (a==='02-29'&&!leap?'02-28':a)===n.slice(5)?Math.max(0,y-p.planted.slice(0,4)):0}
const HAT='<svg class="hat" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3L4 21q8 3 16 0z" fill="#d42d73" stroke="#fff" stroke-width="1.500"/><path d="M8.800 11l7 3.500M6.300 16.500l9 4" stroke="#ffd95a" stroke-width="2.200"/><circle cx="12" cy="3.600" r="2.800" fill="#ffd95a" stroke="#fff"/></svg>';
return{weather,badge,wire,logo,PILE,pile,hat:p=>years(p)?HAT:'',party:p=>{const n=years(p);return n?'<p class="party">'+HAT+'<span><b>Happy birthday!</b> Planted '+n+' year'+(n===1?'':'s')+' ago today.</span></p>':''}}
})();
