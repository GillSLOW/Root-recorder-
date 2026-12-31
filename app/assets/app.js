'use strict';
const $=i=>document.getElementById(i),C=Core,FT=.3048;
const LAYERS={canopy:['Trees',15],shrub:['Shrubs',5],vine:['Vines',4],veg:['Vegetables',2],herb:['Herbs',1.5],flower:['Flowers',1.5],cover:['Ground cover',2]};
const COLOR={canopy:'#2b6a3a',shrub:'#8a3b7a',vine:'#3949a8',veg:'#c4321c',herb:'#0b7f73',flower:'#d42d73',cover:'#9a6a00'};
const SHAPES={house:['House or shed',1],drive:['Driveway or path',1],bed:['Garden bed',1],green:['Greenhouse',1],pond:['Pond',1],pool:['Pool',1],fence:['Fence',0],line:['Property line',1],outer:['Shade tree border',1],
  swale:['Swale',0],berm:['Berm or terrace edge',0],hugel:['Hugelkultur mound',1],rgarden:['Rain garden',1],zone:['Food forest or guild',1]};
/* Traced things that get a name on the map, ones that start as an oval, and things placed as one spot: name, width in feet, colour */
const PERMA=['swale','berm','hugel','rgarden','zone'],OVAL={pond:[20,12],hugel:[12,5],rgarden:[15,10]};
const THINGS={spiral:['Herb spiral',6,'#7a6a55'],keyhole:['Keyhole bed',6,'#7b5b3a'],compost:['Compost',4,'#5a3f28'],coop:['Chicken coop',8,'#a3432f'],hive:['Beehive',2,'#c98a00'],tap:['Water tap',1,'#1f6f9f'],other:['Something else',4,'#4b5563']};
const BORDER=['line','outer'];
const CURVY=['pond','pool','bed','hugel','rgarden','zone'],ring=s=>s.round?C.smooth(s.pts):s.pts;
const STYLE={swale:{color:'#2f7f9f',weight:6,opacity:.85,fill:false},berm:{color:'#8a6a45',weight:5,fill:false},hugel:{color:'#5a3f28',weight:3,fillColor:'#9b7a55',fillOpacity:.75},rgarden:{color:'#2f7f9f',weight:2,dashArray:'6 5',fillColor:'#a5cdb8',fillOpacity:.8},zone:{color:'#4e7d3a',weight:2,dashArray:'8 5',fillColor:'#a9cc8c',fillOpacity:.4},green:{color:'#4f8f86',weight:2,fillColor:'#d9f1ec',fillOpacity:.85},pond:{color:'#1f6f9f',weight:2,fillColor:'#6fb3cf',fillOpacity:.9},pool:{color:'#1f6f9f',weight:2,fillColor:'#7fd3ea',fillOpacity:.9},house:{color:'#3b4540',weight:2,fillColor:'#8b958f',fillOpacity:1},drive:{color:'#9da39b',weight:1,fillColor:'#bfc4bb',fillOpacity:1},bed:{color:'#7b5b3a',weight:2,fillColor:'#b99b78',fillOpacity:.6},fence:{color:'#5b4a38',weight:3,dashArray:'2 6',fill:false},line:{color:'#17251c',weight:2,dashArray:'12 6',fill:false},outer:{color:'#2b6a3a',weight:2,dashArray:'3 7',fill:false}};
const today=()=>C.iso(new Date());
const nice=s=>C.parse(s).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const N=window.Native;
let ALL,D,mode=null,show=Object.assign({outside:true},...Object.keys(LAYERS).map(k=>({[k]:true}))),openSpot=null,rainMsg='',editing=null,redo=null,cmp=null;

/* ---------- saving ---------- */
function save(){planDry();const t=JSON.stringify(ALL);let ok=true;try{if(N)ok=N.save(t);else localStorage.setItem('plantmap',t)}catch(e){ok=false}if(!ok)LOG('PROBLEM: could not save');if(!ok)toast('Could not save. Check that your phone has free space.')}
function load(){const tries=N?[()=>N.load(),()=>N.loadBackup()]:[()=>localStorage.getItem('plantmap')];
  for(const f of tries){try{const t=f();if(t)return C.cleanAll(JSON.parse(t))}catch(e){LOG('PROBLEM: a saved map could not be read: '+e.name)}}return null}

/* The daily check runs without the app open, so it gets its own short list */
let pd=0;function planDry(){if(!N||!N.dryPlan)return;clearTimeout(pd);pd=setTimeout(()=>{const t=today();N.dryPlan(JSON.stringify({on:ALL.dry.on,dry:ALL.dry.dry,frost:ALL.dry.frost,limit:ALL.dry.limit,places:ALL.props.filter(p=>!p.sample&&!p.shared).map(p=>({name:p.name||'My property',lat:p.home.lat.toFixed(2),lon:p.home.lon.toFixed(2),tender:C.tender(p,t),tasks:tasksOf(p).map(x=>({text:x.t.text+(x.p?' ('+x.p.name+')':''),due:x.t.due})),plants:C.young(p,ALL.dry,t).map(x=>({name:x.name,since:x.since,until:x.until,roof:x.roof}))}))}),ALL.dry.on)},600)}

/* ---------- map ---------- */
const map=L.map('map',{zoomControl:false,attributionControl:true,maxZoom:24,minZoom:3,zoomSnap:.25,tapTolerance:20,rotate:true,touchRotate:true,rotateControl:false,shiftKeyRotate:false,touchPitch:false,center:[39.3,-76.6],zoom:16});
map.touchRotate.disable();
map.attributionControl.setPrefix('');
L.control.scale({imperial:true,metric:false,position:'topleft'}).addTo(map);
const MD=L.TileLayer.extend({getTileUrl(c){const w=40075016.685578/Math.pow(2,c.z),x=c.x*w-20037508.342789,y=20037508.342789-c.y*w;
  return 'https://mdgeodata.md.gov/imagery/rest/services/'+this._url+'?bbox='+[x,y-w,x+w,y].map(n=>n.toFixed(3)).join(',')+'&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&f=image'}});
/* Photo layers are made when first needed */
const LAY={},ESRI='Esri, Maxar, Earthstar Geographics';
/* A picture of the person's own, moved, turned and sized to fit the ground */
const Pic=L.Layer.extend({initialize(p){this.p=p;this.z=1;this.o=1},
  onAdd(m){this._map=m;const e=this.el=L.DomUtil.create('div','leaflet-layer'),i=this.im=L.DomUtil.create('img','leaflet-zoom-animated',e);i.alt='';i.style.width='1000px';i.style.height=1000*this.p.ratio+'px';i.onerror=()=>toast('This picture is not on this phone. Pick another photo in Layers.');i.src='photo/'+this.p.id+'.jpg';m.getPane('tilePane').appendChild(e);this.setZIndex(this.z);this.setOpacity(this.o);this.fix()},
  onRemove(){this.el.remove();this.el=null},getEvents(){return{zoom:this.fix,viewreset:this.fix,zoomend:this.fix,zoomanim:this.anim}},
  setZIndex(z){this.z=z;if(this.el)this.el.style.zIndex=z;return this},setOpacity(o){this.o=o;if(this.el)this.el.style.opacity=o;return this},getContainer(){return this.el},
  fix(){if(this.el)this.lay(this._map.getZoom(),this._map.getPixelOrigin())},anim(e){this.lay(e.zoom,this._map._getNewPixelOrigin(e.center,e.zoom))},
  lay(z,o){const p=this.p,P=Shade.plane({lat:p.lat,lon:p.lon}),a=p.turn*Math.PI/180,c=Math.cos(a),s=Math.sin(a),at=(x,y)=>this._map.project(L.latLng(P.from(x*c+y*s,-x*s+y*c)),z).subtract(o),w=p.m/2,h=w*p.ratio,A=at(-w,h),B=at(w,h),C=at(-w,-h),H=1000*p.ratio;
    this.im.style.transform='matrix('+[(B.x-A.x)/1000,(B.y-A.y)/1000,(C.x-A.x)/H,(C.y-A.y)/H,A.x,A.y].map(v=>v.toFixed(6)).join(',')+')'}});
const ownPic=id=>id.startsWith('own:')?D.pics.find(p=>p.set&&'own:'+p.id===id):null;
function photo(id){if(LAY[id])return LAY[id];if(ownPic(id))return LAY[id]=new Pic(ownPic(id));const T={maxZoom:24,updateWhenIdle:false,updateInterval:350},M=Object.assign({minZoom:14,maxNativeZoom:22},T),n=+id.replace(/\D/g,'');
  const l=id==='esri'?L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',Object.assign({maxNativeZoom:sharp(),attribution:'Photo: '+ESRI},T)):
    id.startsWith('wb')?L.tileLayer('https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/'+n+'/{z}/{y}/{x}',Object.assign({maxNativeZoom:19,attribution:'Photo: '+ESRI},T)):
    new MD(mdPath(id),Object.assign({attribution:id.startsWith('naip')?'Photo: USDA NAIP, MD iMAP':id==='md57'?'Photo: USDA, MDOT SHA, MD iMAP':'Photo: MD iMAP, DoIT'},M));
  tend(id,l);return LAY[id]=l}
/* The state's photo server sometimes takes minutes to answer, or never does. If nothing has arrived after a few seconds, Esri's photo goes underneath and the state's keeps trying. */
let slow='';const SLOW=6000;
function tend(id,l){let got=0,bad=0,timer=0,rounds=0;const name=id==='esri'||id.startsWith('wb')?'Esri':'Maryland';
  const late=()=>{clearTimeout(timer);timer=0;if(!map.hasLayer(l)||got)return;if(!rounds)LOG('PROBLEM: photo '+id+' is not loading, '+bad+' failed');
    if(id==='esri'||cmp){if(!rounds)toast('The photo is not loading. Check your signal, or try another photo in Layers.')}else if(slow!==id){slow=id;draw();toast((name==='Esri'?'That photo is':'Maryland\'s photos are')+' slow to load right now. Showing Esri\'s current photo until '+(name==='Esri'?'it arrives.':'they arrive.'))}
    if(rounds++<20)timer=setTimeout(()=>{timer=0;if(map.hasLayer(l)&&!got)l.redraw()},45000)};
  l.on('loading',()=>{got=bad=0;clearTimeout(timer);timer=setTimeout(late,SLOW)});
  l.on('tileload',()=>{got++;rounds=0});
  l.on('load',()=>{if(!got&&bad)return late();clearTimeout(timer);timer=0;if(slow===id&&got&&!bad){slow='';draw()}});
  l.on('remove',()=>{clearTimeout(timer);timer=0;rounds=0});
  l.on('tileerror',e=>{const t=e.tile,n=t.tries=(t.tries||0)+1,u=t.src;if(n<3)return setTimeout(()=>{if(t.parentNode&&map.hasLayer(l))t.src=u},n*2000);bad++;if(got&&!l.warned){l.warned=1;LOG('some of photo '+id+' failed');toast('Some of the photo did not load. Check your signal, or try another photo in Layers.')}})}
/* Esri has closer pictures in some places. Asking for one that is not there gives a gray square, so go by the record. */
const sharp=()=>{const p=PI.get(D);return p&&p.i&&p.i.max||19};
function sharpen(){const l=LAY.esri;if(l&&l.options.maxNativeZoom!==sharp()){l.options.maxNativeZoom=sharp();if(map.hasLayer(l)){l.remove();draw()}}}
const mdPath=id=>id==='md3'?'ThreeInch/MD_ThreeInchImagery/ImageServer/exportImage':id==='md57'?'Historical/MD_USDA_57/ImageServer/exportImage':id==='doq'?'DOQs/PanchromaticDOQs/ImageServer/exportImage':id.startsWith('naip')?'NAIP/NAIPImagery'+id.slice(4)+'/ImageServer/exportImage':id.startsWith('six')?'SixInch/'+Photos.SIX[+id[3]][0]+'/MapServer/export':'SixInch/SixInchImagery/ImageServer/exportImage';
/* The cover that hides everything past the border sits above the photo and drawings, below borders and plants. */
map.createPane('cover',map.getPane('rotatePane')).style.zIndex=410;map.createPane('top',map.getPane('rotatePane')).style.zIndex=420;
/* Each shadow is solid; the pane is see-through, so overlapping shadows do not get darker. */
for(const [n,z] of [['shade',395],['thin',394],['heat',396]])map.createPane(n,map.getPane('rotatePane')).style.zIndex=z;
const shadeR=L.svg({pane:'shade',padding:.5}),thinR=L.svg({pane:'thin',padding:.5}),gShade=L.layerGroup().addTo(map);
const coverR=L.svg({pane:'cover',padding:1}),topR=L.svg({pane:'top',padding:.5}),gCover=L.layerGroup().addTo(map);
const gShapes=L.layerGroup().addTo(map),gSpots=L.layerGroup().addTo(map),gDraft=L.layerGroup().addTo(map);
/* Show a name only where it does not cover a pin or another name. Zooming in reveals the rest. */
function near(){const m=$('map');m.style.setProperty('--ft',(FT*2**(map.getZoom()+8)/(40075016.7*Math.cos(map.getCenter().lat*Math.PI/180))).toFixed(2)+'px');m.classList.toggle('near',map.getZoom()>=19.5);const box=[...m.querySelectorAll('.dot')].map(d=>[d.getBoundingClientRect(),d.parentNode]);
  m.querySelectorAll('.tag').forEach(t=>{t.style.visibility='';const a=t.getBoundingClientRect(),hit=box.some(([b,o])=>o!==t.parentNode&&a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom);if(hit)t.style.visibility='hidden';else box.push([a,t.parentNode])})}
map.on('zoomend',()=>setTimeout(near,0));
/* Plants from a plan keep the plan's colors, and shrink to true size where they are packed close */
const tint=p=>p.status!=='alive'?'':p.color?' plan" style="--c:'+(p.tone||p.color)+';--w:'+p.width:p.tone?'" style="--c:'+p.tone:'';
/* A new plant takes the color you gave others of the same name */
const toneOf=n=>{if(!D||!n)return'';const p=sameKind(n).find(p=>p.tone);return p?p.tone:''};
const cur=s=>s.plants[s.plants.length-1];
/* Pins under a tree overlap, so open whichever visible one is closest to the finger. */
function nearest(e,s){const o=e.originalEvent;if(!o||!o.clientX)return s.id;const at=map.mouseEventToContainerPoint(o);let best=s.id,bd=1e9;
  for(const x of D.spots)if(shown(x)){const d=map.latLngToContainerPoint([x.lat,x.lon]).distanceTo(at);if(d<bd){bd=d;best=x.id}}return best}
const rings=(...t)=>D.shapes.filter(s=>t.includes(s.type)).map(s=>s.pts),within=(s,r)=>r.some(p=>C.inside([s.lat,s.lon],p));
const past=s=>{const r=rings('line');return r.length>0&&!within(s,r)};
/* While you place or trace something, nothing is hidden. */
const hiding=()=>D.hide&&!mode&&!focus&&rings('line').length>0;
/* ---------- one bed at a time ---------- */
const BEDS=['bed','hugel','rgarden','green','pond','zone'];
let focus=null; /* {s: the bed, ring, P, ax: directions of its grid, was: the view to go back to} */
const calls=s=>s.name||SHAPES[s.type][0];
/* On the bed, or within half a foot of its edge, where plants often sit */
function onRing(P,ring,at){const [x,y]=P.to(at[0],at[1]);if(C.inside([x,y],ring))return true;for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],u=b[0]-a[0],v=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*u+(y-a[1])*v)/(u*u+v*v||1)));if(Math.hypot(x-a[0]-t*u,y-a[1]-t*v)<=.5*FT)return true}return false}
const flatRing=s=>{const P=Shade.plane(D.home);return[P,ring(s).map(p=>P.to(p[0],p[1]))]};
const onBed=at=>!focus||onRing(focus.P,focus.ring,at);
const bedSpots=s=>{const [P,r]=flatRing(s);return D.spots.filter(x=>onRing(P,r,[x.lat,x.lon]))};
const offBed=()=>tell('That is off the edge of this bed. Slide back onto it.');
function openBed(s){const was=focus?focus.was:{c:map.getCenter(),z:map.getZoom(),b:map.getBearing()};shut();settled=true;const [P,flat]=flatRing(s);focus={s,P,ring:flat,was,ax:null};
  document.body.classList.add('bed');$('bedName').textContent=calls(s);map.setMaxZoom(26);map.invalidateSize({pan:false});
  /* long side up and down, whichever way round is closer to how the map was turned */
  const pts=ring(s),mid=L.latLngBounds(pts).getCenter(),box=()=>{const q=pts.map(p=>map.latLngToContainerPoint(p)),x=q.map(p=>p.x),y=q.map(p=>p.y);return[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]};
  map.setView(mid,20,{animate:false});let b=C.level(s.pts,was.b);map.setBearing(b);let k=box();if(k[2]-k[0]>k[3]-k[1])b+=90;b=((b%360)+360)%360;if(Math.abs(((b-was.b+540)%360)-180)>90)b=(b+180)%360;map.setBearing(b);
  k=box();const c=[(k[0]+k[2])/2,(k[1]+k[3])/2],ll=(x,y)=>{const q=map.containerPointToLatLng([x,y]);return P.to(q.lat,q.lng)},o=ll(...c),ax=[ll(c[0]+100,c[1]),ll(c[0],c[1]+100)].map(q=>{const l=Math.hypot(q[0]-o[0],q[1]-o[1]);return[(q[0]-o[0])/l,(q[1]-o[1])/l]});focus.ax=ax;fitBed();draw()}
function fitBed(){if(!focus)return;const pts=ring(focus.s),q=pts.map(p=>map.latLngToContainerPoint(p)),x=q.map(p=>p.x),y=q.map(p=>p.y),w=Math.max(...x)-Math.min(...x),h=Math.max(...y)-Math.min(...y),z=map.getSize(),c=map.containerPointToLatLng([(Math.max(...x)+Math.min(...x))/2,(Math.max(...y)+Math.min(...y))/2]);
  map.setView(c,Math.min(26,Math.floor((map.getZoom()+Math.log2(Math.min((z.x-44)/w,(z.y-60)/h)))*4)/4),{animate:false})}
function closeBed(back=true){if(!focus)return;const w=focus.was;focus=null;document.body.classList.remove('bed');map.invalidateSize({pan:false});if(back){map.setBearing(w.b);map.setView(w.c,Math.min(24,w.z),{animate:false})}map.setMaxZoom(24);if(back)draw()}
/* One-foot squares, starting from the bed's own corner and cut off at its edge */
function bedGrid(){const {ring:R,ax,P}=focus,[u,v]=ax,q=R.map(p=>[p[0]*u[0]+p[1]*u[1],p[0]*v[0]+p[1]*v[1]]),lim=i=>[Math.min(...q.map(p=>p[i])),Math.max(...q.map(p=>p[i]))],X=lim(0),Y=lim(1),big=Math.max(X[1]-X[0],Y[1]-Y[0])/FT,st=big>80?5:1,out=[];
  const cut=(i,at)=>{const j=1-i,hit=[];for(let k=0;k<q.length;k++){const a=q[k],b=q[(k+1)%q.length];if((a[i]>at)!==(b[i]>at))hit.push(a[j]+(at-a[i])/(b[i]-a[i])*(b[j]-a[j]))}hit.sort((a,b)=>a-b);for(let k=0;k+1<hit.length;k+=2)out.push([hit[k],hit[k+1]].map(t=>{const x=i?t:at,y=i?at:t;return P.from(x*u[0]+y*v[0],x*u[1]+y*v[1])}))};
  for(let t=X[0]+st*FT;t<X[1]-.02;t+=st*FT)cut(0,t);for(let t=Y[0]+st*FT;t<Y[1]-.02;t+=st*FT)cut(1,t);
  if(out.length)L.polyline(out,{color:'#17251c',opacity:.22,weight:1,interactive:false,smoothFactor:0}).addTo(gShapes);
  const n=bedSpots(focus.s).filter(x=>cur(x).status==='alive').length;$('bedInfo').textContent=amount(n,'plant')+'. Squares are '+(st===1?'1 foot':'5 feet')+'.';$('bedBack').disabled=!!mode}
/* Tap a spot in the bed to put the crosshair there */
map.on('click',e=>{if(!focus||!$('sheet').hidden)return;const at=[e.latlng.lat,e.latlng.lng];if(!mode){if(!onBed(at))return;addPlant()}else if($('cross').hidden)return;map.setView(e.latlng,map.getZoom(),{animate:false})});
function bedsSheet(){const a=D.shapes.filter(s=>BEDS.includes(s.type));
  sheet('<h1>Garden beds</h1><p class="soft">Open one to see it up close, by itself.</p>'+(a.map((s,i)=>'<button class="row" data-a="bed" data-i="'+i+'"><span><b>'+esc(calls(s))+'</b><span class="small soft">'+(s.name?SHAPES[s.type][0]+'. ':'')+size(s)+'. '+amount(bedSpots(s).filter(x=>cur(x).status==='alive').length,'plant')+'</span></span></button>').join('')||'<p>None drawn yet.</p>')+'<div class="acts"><button data-a="new">Draw a garden bed</button></div><p class="small soft">To name a bed, tap it on the map.</p>',{bed:b=>openBed(a[+b.dataset.i]),new:()=>trace('bed')})}

const shown=s=>focus?onBed([s.lat,s.lon]):show[cur(s).layer]&&(show.outside||!past(s))&&(!hiding()||within(s,rings(...BORDER)));
function cover(){gCover.clearLayers();if(!hiding())return;const [a,b]=[D.home.lat,D.home.lon],r=.3;let holes;
  try{holes=polygonClipping.union(...rings(...BORDER).map(p=>[p])).map(p=>p[0])}catch(e){holes=rings('outer').length?rings('outer'):rings('line')}
  L.polygon([[[a-r,b-r],[a-r,b+r],[a+r,b+r],[a+r,b-r]]].concat(holes),{renderer:coverR,stroke:false,fillColor:'#f1f3ec',fillOpacity:1,bubblingMouseEvents:true,interactive:true}).addTo(gCover)}
function reveal(s){if(focus)return;show[cur(s).layer]=true;if(past(s))show.outside=true;if(hiding()&&!within(s,rings(...BORDER))){D.hide=false;save();toast('This one is past your border, so the area outside is showing again.')}}
/* A name sits just above its bed on the screen, clear of the plants in it */
function above(s){const q=ring(s).map(p=>map.latLngToContainerPoint(p)),x=q.map(p=>p.x);return map.containerPointToLatLng([(Math.min(...x)+Math.max(...x))/2,Math.min(...q.map(p=>p.y))])}
/* Nothing but the photo, until asked otherwise. Not remembered, so the app never opens looking empty. */
let bare=false;
function setBare(on){bare=on;shut();const c=map.getCenter();document.body.classList.toggle('bare',on);$('bBare').hidden=!on;resize(c);draw()}
function draw(){
  if(D.photo.startsWith('own:')&&!ownPic(D.photo))D.photo='esri';
  const isPhoto=(D.view==='photo'&&!focus)||!!cmp||!!align||bare,own=ownPic(D.photo);
  for(const k in COLOR)document.documentElement.style.setProperty('--'+k,ALL.colors[k]||COLOR[k]);
  $('map').classList.toggle('photo',isPhoto);$('map').classList.toggle('quiet',!ALL.names);$('map').classList.toggle('nobeds',!ALL.bedNames);$('vPhoto').setAttribute('aria-pressed',isPhoto);$('vClean').setAttribute('aria-pressed',!isPhoto);
  const want=align?(align.stage==='pic'?[]:[align.base]):cmp?cmp:isPhoto?(own?[own.base,D.photo]:[D.photo]):[];if(slow&&!cmp&&want[0]===slow)want.unshift('esri');for(const k in LAY)if(!want.includes(k))LAY[k].remove();want.forEach((k,i)=>photo(k).addTo(map).setZIndex(i+1));
  gShapes.clearLayers();gSpots.clearLayers();
  cover();
  for(const t of ['outer','line','zone','drive','bed','rgarden','hugel','pond','pool','berm','swale','green','fence','house'])for(const s of D.shapes)if(s.type===t&&s!==editing&&(!focus||s===focus.s||s.pts.every(onBed))){
    const st=Object.assign({interactive:true,smoothFactor:s.round?0:1},STYLE[t]);if(isPhoto){st.fillOpacity=0;if(PERMA.includes(t))st.color={swale:'#7fe0ff',rgarden:'#7fe0ff',zone:'#c9f29b'}[t]||'#ffcf9a';else st.color=t==='line'?'#ffd54a':t==='outer'?'#b7f0a8':t==='pond'||t==='pool'?'#7fe0ff':'#fff';if(isPhoto&&t==='pond'&&!cmp){st.fillColor=st.color;st.fillOpacity=1}}
    if((PERMA.includes(t)||s.name)&&!(focus&&focus.s===s)){const c=s.name?above(s):SHAPES[t][1]?L.latLngBounds(ring(s)).getCenter():s.pts[s.pts.length>>1];if(!hiding()||within({lat:c.lat||c[0],lon:c.lng||c[1]},rings(...BORDER)))L.marker(c,{interactive:false,keyboard:false,icon:L.divIcon({className:'pin',iconSize:[44,14],iconAnchor:s.name?[22,20]:[22,7],html:'<span class="tag mid">'+esc(calls(s))+'</span>'})}).addTo(gShapes)}
    if(BORDER.includes(t))st.renderer=topR;
    (SHAPES[t][1]?L.polygon:L.polyline)(ring(s),st).on('click',()=>{if(!mode&&!focus)shapeSheet(s)}).addTo(gShapes)}
  if(focus)bedGrid();
  for(const k of Object.keys(LAYERS)){
    for(const s of D.spots){const p=cur(s);if(p.layer!==k||!shown(s))continue;const gone=p.status!=='alive';
      if(!gone)L.circle([s.lat,s.lon],{renderer:topR,dashArray:past(s)?'6 6':null,radius:p.width*FT/2,interactive:false,color:p.tone||ALL.colors[k]||COLOR[k],weight:2,fillColor:p.tone||ALL.colors[k]||COLOR[k],fillOpacity:k==='canopy'?.22:.34}).addTo(gSpots);
      const m=L.marker([s.lat,s.lon],{title:p.name,alt:p.name,icon:L.divIcon({className:'pin',iconSize:[44,44],html:'<i class="dot '+k+(gone?' gone':'')+tint(p)+'"></i>'+Fun.hat(p)+'<span class="tag">'+esc(gone?p.name+' (gone)':p.name)+'</span>'})});
      m.on('click',e=>{if(!mode)spotSheet(nearest(e,s))});m.addTo(gSpots)}}
  for(const t of D.things){if(!onBed([t.lat,t.lon]))continue;if(hiding()&&!within(t,rings(...BORDER)))continue;const c=isPhoto?'#fff':THINGS[t.kind][2],o={color:c,weight:2.5,interactive:false,renderer:topR,smoothFactor:0},P=Shade.plane(D.home),[x,y]=P.to(t.lat,t.lon),r=t.width*FT/2,at=(a,q)=>P.from(x+Math.sin(a)*q,y+Math.cos(a)*q);
    /* the spiral and the keyhole's notch are drawn to size */
    if(t.kind==='spiral')L.polyline(Array.from({length:91},(_,i)=>at(i*Math.PI/18,r*(1-i/100))),o).addTo(gShapes);
    else if(t.kind==='keyhole')L.polygon(Array.from({length:35},(_,i)=>at(Math.PI+.28+i*(2*Math.PI-.56)/34,r)).concat([at(Math.PI-.5,r*.3),at(Math.PI+.5,r*.3)]),Object.assign({fillColor:'#b99b78',fillOpacity:isPhoto?0:.6},o)).addTo(gShapes);
    else L.circle([t.lat,t.lon],Object.assign({radius:r,fillColor:c,fillOpacity:.25},o)).addTo(gShapes);
    const m=L.marker([t.lat,t.lon],{zIndexOffset:-2000,title:t.name,alt:t.name,icon:L.divIcon({className:'pin',iconSize:[44,44],html:'<i class="dot thing" style="--c:'+THINGS[t.kind][2]+'"></i><span class="tag">'+esc(t.name)+'</span>'})});m.on('click',()=>{if(!mode)thingSheet(t)});m.addTo(gSpots)}
  for(const b of D.barrels){if(!onBed([b.lat,b.lon]))continue;if(hiding()&&!within(b,rings(...BORDER)))continue;const m=L.marker([b.lat,b.lon],{title:'Rain barrel',alt:'Rain barrel',icon:L.divIcon({className:'pin',iconSize:[44,44],html:'<i class="dot barrel"></i><span class="tag">Rain barrel</span>'})});m.on('click',()=>{if(!mode)barrelSheet(b)});m.addTo(gSpots)}
  if(bare||align&&align.stage==='pic'){gShapes.clearLayers();gSpots.clearLayers();gCover.clearLayers()}
  dryBanner();$('banner').hidden=!D.sample||!!mode;$('bProp').hidden=D.sample||!!mode;$('bProp').textContent=D.name+' ▾';near();if(redo)redo();
}
/* Show the property filling the screen. Uses the property line if there is one; otherwise whatever is near the house, so one stray pin cannot zoom it out. */
function fit(){const home=[D.home.lat,D.home.lon];map.setView(home,19,{animate:false});map.setBearing(D.turn);
  const line=rings('line').flat(),pts=line.length?line:D.shapes.flatMap(s=>s.pts).concat(D.spots.map(s=>[s.lat,s.lon])).filter(q=>map.distance(q,home)<450);
  if(pts.length>1)map.fitBounds(pts,{padding:[28,28],maxZoom:20.5,animate:false});else map.setZoom(19.5,{animate:false});
  const low=line.length?15:17.5;if(!(map.getZoom()>=low))map.setView(pts.length>1?L.latLngBounds(pts).getCenter():home,low,{animate:false})}
/* The screen can still be settling while the app opens, so fit again on each size change until the first touch. */
let settled=false;$('map').addEventListener('pointerdown',()=>settled=true,true);
new ResizeObserver(()=>{if(settled||mode||!D)return;map.invalidateSize({pan:false});fit()}).observe($('map'));

/* ---------- small screen pieces ---------- */
let tt;function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,Math.max(4500,t.length*70))}
$('toast').onclick=()=>$('toast').hidden=true;
function sheet(html,wire){openSpot=null;$('toast').hidden=true;$('sheet').innerHTML=(html.startsWith('<form')?'<button class="x" data-a="close" aria-label="Close without saving">×</button>':'<button class="done" data-a="close">Done</button>')+html;$('sheet').hidden=$('shade').hidden=false;$('sheet').scrollTop=0;$('sheet').focus({preventScroll:true});on({close:shut});if(wire)on(wire)}
function on(h){$('sheet').querySelectorAll('[data-a]').forEach(b=>{const f=h[b.dataset.a];if(f)b.onclick=()=>f(b)})}
function shut(){$('sheet').hidden=$('shade').hidden=true;$('sheet').innerHTML='';openSpot=null}
$('shade').onclick=()=>{if(!$('sheet').querySelector('form'))shut()};
/* Everything that needs a location uses the same crosshair: slide the map under it. */
/* The panel changes the map's height, so put the same ground back under the crosshair. */
function resize(c){map.invalidateSize({pan:false});map.setView(c,map.getZoom(),{animate:false})}
function setMode(text,btns,turn){settled=true;$('toast').hidden=true;const at=map.getCenter();shut();mode=true;$('turn').hidden=$('guide').hidden=!turn;$('bNorth').hidden=!turn;$('bSun').hidden=$('bHome').hidden=$('bWater').hidden=true;$('planbox').hidden=$('planview').hidden=$('fadebox').hidden=true;$('sunbox').hidden=true;map.touchRotate[turn?'enable':'disable']();$('cross').hidden=false;$('bar').hidden=$('bMenu').hidden=true;$('mode').hidden=false;modeText.textContent=text;draw();
  modeBtns.innerHTML='';btns.forEach(([t,f,c])=>{const b=document.createElement('button');b.textContent=t;if(c)b.className=c;b.onclick=()=>f(b);modeBtns.append(b)});resize(at)}
const modeText=$('modeText'),modeBtns=$('modeBtns');
/* A longer message can make the panel taller, so keep the same ground under the crosshair */
function tell(t){modeText.textContent=t;if($('map').clientHeight!==map.getSize().y)resize(map.getCenter())}
function endMode(){const at=map.getCenter();mode=null;redo=null;$('turn').hidden=$('guide').hidden=true;$('bNorth').hidden=$('bSun').hidden=$('bHome').hidden=$('bWater').hidden=false;$('planbox').hidden=$('planview').hidden=true;$('sunbox').hidden=true;gShade.clearLayers();map.touchRotate.disable();$('cross').hidden=true;$('bar').hidden=$('bMenu').hidden=false;$('mode').hidden=true;gDraft.clearLayers();draw();resize(at)}
/* ---------- rotating ---------- */
const bear=()=>map.getBearing();
function turned(){const b=bear();$('bNorth').firstElementChild.style.transform='rotate('+b+'deg)';if(document.activeElement!==$('tR')||Math.abs(((+$('tR').value-b)%360+540)%360-180)>1)$('tR').value=Math.round(b>180?b-360:b);near()}
map.on('rotate',turned);
$('tR').oninput=()=>map.setBearing(+$('tR').value);$('tL').onclick=()=>map.setBearing(bear()-1);$('tN').onclick=()=>map.setBearing(bear()+1);
const quarter=['Quarter turn',()=>map.setBearing(bear()+90)];
function rotateMode(){if(mode){map.setBearing(0);return}
  const was=D.turn,view=D.view,house=D.shapes.filter(s=>s.type==='house').sort((a,b)=>C.reach(b.pts)-C.reach(a.pts))[0];if(!house)D.view='photo';
  const stop=()=>{D.view=view;endMode()};
  setMode('Slide or twist with two fingers until things line up with the grid.',[['Cancel',()=>{map.setBearing(was);stop()}],quarter].concat(house?[['Line up house',()=>map.setBearing(C.level(house.pts,bear()))]]:[],[['North up',()=>map.setBearing(0)],['Done',()=>{D.turn=bear()%360;stop();save()},'go']]),true);turned()}
const mid=()=>{const c=map.getCenter();return[c.lat,c.lng]};

/* ---------- plants ---------- */
/* A planting date can be held for the rest of the day, so a batch entered later all gets the right one */
const held=()=>ALL.hold&&ALL.hold.day===today()?ALL.hold.date:null;
const usedDates=()=>{const o=[];for(let i=D.spots.length-1;i>=0&&o.length<4;i--){const d=cur(D.spots[i]).planted;if(d&&d!==today()&&!o.includes(d))o.push(d)}return o};
const dateBox=(id,v,keep)=>'<label for="'+id+'">Date planted</label><input id="'+id+'" type="date" max="'+today()+'" value="'+v+'"><div class="chips" role="group" aria-label="Pick a date">'+[[today(),'Today'],...usedDates().map(d=>[d,nice(d)]),['','Before my time']].map(c=>'<button type="button" class="chip" data-a="day" data-d="'+c[0]+'">'+c[1]+'</button>').join('')+'</div><p class="small soft">Leave blank if it was there before you.</p>'+
  (keep?'<label class="ck"><input id="fK" type="checkbox"'+(held()!==null?' checked':'')+'><span>Keep this date for the next plants<span class="small soft kn">Until you turn it off, or tomorrow</span></span></label>':'');
function dateWire(id){const i=$(id),mark=()=>$('sheet').querySelectorAll('.chip').forEach(b=>b.setAttribute('aria-pressed',b.dataset.d===i.value&&!i.validity.badInput));i.oninput=mark;mark();$('sheet').querySelectorAll('.chip').forEach(b=>b.onclick=()=>{i.value=b.dataset.d;mark()})}
const holdDate=d=>{const k=$('fK');if(k)ALL.hold=k.checked?{date:d,day:today()}:null};
function plantForm(title,p,done,opts={}){
  const isNew=!p||!p.name,h=held();p=p||{name:'',layer:'canopy',width:LAYERS.canopy[1],planted:today(),source:''};if(isNew&&h!==null&&!(opts.after&&h<opts.after))p.planted=h;
  sheet('<form novalidate><h1>'+esc(title)+'</h1><label for="fN">What is it?</label><input id="fN" maxlength="80" autocomplete="off" placeholder="Asian pear, Shinko" value="'+esc(p.name)+'">'+
  '<div class="two"><div><label for="fL">Type</label><select id="fL">'+Object.keys(LAYERS).map(k=>'<option value="'+k+'"'+(k===p.layer?' selected':'')+'>'+LAYERS[k][0]+'</option>').join('')+'</select></div>'+
  '<div><label for="fW">Width in feet</label><input id="fW" type="number" inputmode="decimal" min="0.5" max="150" step="0.5" value="'+p.width+'"></div></div>'+
  '<p class="small soft">Use today\'s width, or the full-grown width if you are planning ahead.</p>'+
  '<label for="fH">Height in feet (optional)</label><input id="fH" type="number" inputmode="decimal" min="0.5" max="300" step="0.5" value="'+(p.height||'')+'"><p class="small soft">Used for shade. Leave blank and the app guesses from the type and width.</p>'+
  '<details><summary>Measure a tall tree by its shadow</summary><p class="small" id="fZ"></p><div class="two"><input id="fQ" type="number" inputmode="decimal" min="1" aria-label="Shadow length in feet" placeholder="Shadow, ft"><button type="button" data-a="calc">Work it out</button></div></details>'+
  '<label class="ck"><input id="fG" type="checkbox"'+(p.evergreen?' checked':'')+'>Evergreen, keeps its leaves in winter</label><label class="ck" id="fRw"><input id="fR" type="checkbox"'+(p.hardy?' checked':'')+'>Hardy, frost will not hurt it</label>'+
  dateBox('fD',p.planted,isNew)+
  '<label for="fS">Where it came from (optional)</label><input id="fS" maxlength="120" value="'+esc(p.source)+'"><p class="err" id="fE" role="alert"></p>'+
  '<div class="acts"><button type="button" data-a="cancel">Cancel</button><button class="go">Save</button></div></form>',{cancel:opts.cancel||shut,calc:()=>{const s=Shade.sun(new Date(),D.home.lat,D.home.lon),l=parseFloat($('fQ').value);
    if(s.el<10)return $('fZ').textContent='The sun is too low right now for this to work. Try again closer to midday.';if(!(l>0))return $('fZ').textContent='Enter the shadow length in feet first.';
    $('fH').value=Math.min(300,Math.max(1,Math.round(l*Math.tan(s.el*Math.PI/180))));$('fZ').textContent='That makes it about '+$('fH').value+' ft tall.'}});
  dateWire('fD');$('fZ').textContent='On level ground, measure from the trunk to the tip of the shadow, then enter it right away. The app knows how high the sun is at this moment.';
  const frosty=()=>$('fRw').hidden=!['veg','herb','flower'].includes($('fL').value);frosty();let touched=!!p.name;$('fW').oninput=()=>touched=true;$('fL').onchange=()=>{frosty();if(!touched)$('fW').value=LAYERS[$('fL').value][1]};
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const name=$('fN').value.trim(),width=parseFloat($('fW').value),planted=$('fD').value,tall=$('fH').value.trim()?parseFloat($('fH').value):0;let er='';
    if(!name)er='Give the plant a name.';else if(!(width>=.5&&width<=150))er='Width should be between 0.5 and 150 feet.';
    else if($('fH').validity.badInput||(tall!==0&&!(tall>=.5&&tall<=300)))er='Height should be between 0.5 and 300 feet, or blank.';
    else if($('fD').validity.badInput||(planted&&!C.validDay(planted)))er='That date is not complete.';
    else if(planted>today())er='The planting date is in the future.';
    else if(opts.after&&(!planted||planted<opts.after))er='The new plant needs a date on or after '+nice(opts.after)+'.';
    else if(planted&&opts.before&&planted>opts.before)er='This plant was marked gone on '+nice(opts.before)+', so it has to be planted before that.';
    if(er){$('fE').textContent=er;return}
    holdDate(planted);done({name,layer:$('fL').value,width,height:tall||0,evergreen:$('fG').checked,hardy:$('fR').checked,planted,source:$('fS').value.trim()})}}
const fresh=v=>Object.assign({status:'alive',hardy:false,color:'',tone:toneOf(v.name),ended:'',watered:'',notes:[],photos:[],harvest:[],tasks:[]},v);
function addPlant(){setMode('Slide the map until the crosshair is on the spot.',[['Cancel',endMode]].concat(D.spots.length||D.waiting.length?[['Pick from list',pickPlant]]:[],[['Plant here',()=>{const at=mid();if(!onBed(at))return offBed();endMode();
  const out=past({lat:at[0],lon:at[1]});plantForm(out?'Add a tree outside your line':'Add a plant',out?{name:'',layer:'canopy',width:40,planted:'',source:''}:null,v=>{const s={id:C.uid(),lat:at[0],lon:at[1],plants:[fresh(v)]};D.spots.push(s);lastDate=v.planted;reveal(s);save();draw();spotSheet(s.id);rain()})},'go']]))}
/* ---------- planting more of the same ---------- */
let lastDate=null;
const byName=(a,f)=>{const m=new Map();for(const x of a){const k=f(x).trim().toLowerCase();m.has(k)?m.get(k).push(x):m.set(k,[x])}return[...m.values()]};
/* The newest spot of each kind is the one that gets copied */
function pickPlant(){endMode();const g=byName(D.spots,s=>cur(s).name).sort((a,b)=>cur(a[0]).name.localeCompare(cur(b[0]).name));
  sheet('<h1>Pick a plant</h1>'+waitRows()+(D.waiting.length&&g.length?'<h2>Add another like one on the map</h2>':'')+g.map(a=>{const s=a[a.length-1],p=cur(s),n=a.filter(x=>cur(x).status==='alive').length;return'<button class="row" data-a="pick" data-id="'+s.id+'"><i class="dot '+p.layer+tint(p)+'"></i><span><b>'+esc(p.name)+'</b><span class="small soft">'+p.width+' ft wide, '+(n?n+' on the map':'none living')+'</span></span></button>'}).join(''),
  {wait:waitOpen,pick:b=>moreOf(cur(D.spots.find(s=>s.id===b.dataset.id)))})}
function moreOf(p,back){
  sheet('<form novalidate><h1>Add '+esc(p.name)+'</h1><p class="soft">Copies the size and type: '+LAYERS[p.layer][0].toLowerCase()+', '+p.width+' ft wide.</p>'+dateBox('mD',held()!==null?held():lastDate===null?today():lastDate,true)+'<p class="err" id="mE" role="alert"></p>'+
  '<h2>One at a time</h2><p class="soft">Tap once for each plant.</p><div class="acts"><button class="go">Start placing</button></div>'+
  '<h2>A whole row</h2><p class="soft">Mark the first and last plant, and the app spaces the rest evenly.</p><label for="mN">How many in the row</label><input id="mN" type="number" inputmode="numeric" min="2" max="200" step="1" value="10"><div class="acts"><button type="button" data-a="row" class="go">Place a row</button></div></form>',{close:back||shut,row:()=>go(true)});
  dateWire('mD');const go=row=>{const d=$('mD').value,n=+$('mN').value,er=$('mD').validity.badInput||(d&&!C.validDay(d))?'That date is not complete.':d>today()?'The planting date is in the future.':row&&!(Number.isInteger(n)&&n>=2&&n<=200)?'A row can have 2 to 200 plants.':'';
    if(er){$('mE').textContent=er;$('mE').scrollIntoView({block:'center'});return}lastDate=d;holdDate(d);save();
    placeMany({name:p.name,layer:p.layer,width:p.width,height:p.height||0,evergreen:!!p.evergreen,hardy:!!p.hardy,color:p.color||'',tone:p.tone||'',source:p.source||'',planted:d},row?n:0)};
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();go(false)}}
/* Every tap is saved at once. Undo takes back the last tap, or the last whole row. */
function placeMany(v,row){const done=[];let from=null,n=row;
  const count=()=>done.reduce((t,a)=>t+a.length,0),told=()=>count()?count()+' added. ':'';
  const put=pts=>{const a=pts.map(q=>({id:C.uid(),lat:q[0],lon:q[1],plants:[fresh(Object.assign({},v))]}));D.spots.push(...a);done.push(a);show[v.layer]=true;if(a.some(past))show.outside=true;save()};
  const line=()=>{const b=mid();return Array.from({length:n},(_,i)=>[from[0]+(b[0]-from[0])*i/(n-1),from[1]+(b[1]-from[1])*i/(n-1)])};
  const gap=()=>map.distance(from,mid())*3.28084/(n-1);
  const paint=()=>{gDraft.clearLayers();if(!from)return;L.polyline([from,mid()],{color:'#c2410c',weight:2,dashArray:'4 6',interactive:false}).addTo(gDraft);for(const q of line())L.circleMarker(q,{radius:6,color:'#fff',weight:2,fillColor:'#c2410c',fillOpacity:1,interactive:false}).addTo(gDraft);
    const g=gap();tell('Slide to the last one. '+n+' plants, '+(g<10?g.toFixed(1):Math.round(g))+' ft apart.')};
  const stop=()=>{map.off('move',paint);const a=done.flat();endMode();a.forEach(reveal);draw();rain();if(a.length&&$('toast').hidden)toast('Added '+a.length+' '+v.name+'.')};
  const undo=()=>{const a=done.pop();if(a){D.spots=D.spots.filter(s=>!a.includes(s));save()}step()};
  const step=()=>{const u=done.length?[['Undo',undo]]:[];
    if(!row)return setMode(told()+(count()?'Slide to the next spot.':'Slide the map until the crosshair is on the first '+v.name+'.'),[...u,['Done',stop],['Plant here',()=>{if(!onBed(mid()))return offBed();const at=mid(),l=done.length&&done[done.length-1][0];if(l&&map.distance([l.lat,l.lon],at)<.05)return tell('You just planted one here. Slide the map first.');put([at]);step()},'go']]);
    if(!from)return setMode(told()+'Slide the crosshair to the first '+v.name+' in the '+(count()?'next ':'')+'row.',[...u,['Done',stop],['Start here',()=>{if(!onBed(mid()))return offBed();from=mid();step()},'go']]);
    const c=d=>()=>{n=Math.max(2,Math.min(200,n+d));paint()};
    setMode('Slide to the last one.',[['Back',()=>{from=null;step()}],['One less',c(-1)],['One more',c(1)],['Plant the row',()=>{if(gap()<.1)return tell('Slide the map to the last plant first.');if(!onBed(mid()))return offBed();put(line());from=null;step()},'go']]);paint()};
  redo=null;map.on('move',paint);step()}
const inch=n=>(n<10?n.toFixed(1):Math.round(n))+' in';
function rainBlock(p,s){
  if(p.status==='alive'&&C.roofed(D,s))return'<p>This is <b>inside a greenhouse</b>, so rain does not reach it.'+(p.watered?' You last watered it '+nice(p.watered)+'.':' Tap Watered today to start tracking it.')+'</p>';
  const R=D.rain,y=C.addDays(today(),-1);if(!R.from)return'<p class="soft">'+esc(rainMsg||'Getting rain records…')+'</p>';
  const end=p.ended&&p.ended<R.to?p.ended:R.to,cell=(a,b,t)=>{const s=a>b?{inches:0,known:0,total:0}:C.sum(R.days,a,b);return'<div><b>'+(s.known||!s.total?inch(s.inches):'No data')+'</b><span>'+t+'</span></div>'};
  let h='<div class="rain">';
  if(p.planted)h+=cell(p.planted,end,p.status==='alive'?'since planting':'while it was here');
  if(p.status==='alive'){const jan=y.slice(0,4)+'-01-01';if(p.planted<=jan)h+=cell(jan,R.to,'in '+y.slice(0,4));h+=cell(C.addDays(R.to,-29),R.to,'last 30 days')}
  h+='</div>';
  if(p.status==='alive'){const k=C.sinceSoak(R.days,R.to,.25);if(k){const n=C.diff(k.date,today());h+='<p>Last good rain (¼ inch or more): <b>'+(n<=1?'yesterday':n+' days ago')+'</b></p>'}if(p.watered)h+='<p>You last watered it '+nice(p.watered)+'.</p>'}
  return h+'<p class="small soft">Estimated for your area through '+nice(R.to)+'. Snow counts as melted water.'+(rainMsg?' '+esc(rainMsg):'')+' Weather data by Open-Meteo.com.</p>'}
function history(s){const ev=[];s.plants.forEach((p,i)=>{
    const o=i*1e4;if(p.planted)ev.push([p.planted,o,'Planted '+p.name+(p.source?' from '+p.source:'')]);else ev.push(['',o,p.name+' was already here']);
    p.notes.forEach((n,j)=>ev.push([n.date,o+1+j,n.text,i,j]));
    p.harvest.forEach((h,j)=>ev.push([h.date,o+5000+j,'Picked '+C.qty(h.amount,h.unit)+(h.text?'. '+h.text:''),i,j,'hh']));
    if(p.status==='died')ev.push([p.ended,o+9999,p.name+' died']);if(p.status==='replaced')ev.push([p.ended,o+9999,p.name+' taken out'])});
  ev.sort((a,b)=>a[0]<b[0]?1:a[0]>b[0]?-1:b[1]-a[1]);
  return'<h2>History of this spot</h2><ul class="hist">'+ev.map(e=>'<li><time>'+(e[0]?nice(e[0]):'Before')+'</time>'+(e.length>3?'<button class="ntx" data-a="'+(e[5]||'hn')+'" data-i="'+e[3]+'" data-j="'+e[4]+'" aria-label="Edit: '+esc(e[2])+'">'+esc(e[2])+'</button>':'<span>'+esc(e[2])+'</span>')+'</li>').join('')+'</ul>'}
function spotSheet(id){const s=D.spots.find(x=>x.id===id);if(!s)return shut();const p=cur(s),alive=p.status==='alive';
  sheet('<h1>'+esc(p.name)+'</h1><p class="soft">'+(alive?LAYERS[p.layer][0]+', '+p.width+' ft wide'+(p.planted?', planted '+nice(p.planted):''):(p.status==='died'?'Died ':'Taken out ')+nice(p.ended)+'. This spot is empty.')+(past(s)?' Outside your property line.':'')+'</p>'+Fun.party(p)+(alive?sunLine(s):'')+(past(s)&&!p.planted?'':rainBlock(p,s))+strip(s)+taskLines(p,alive)+
  '<div class="acts">'+(alive?'<button data-a="note">Add note</button><button data-a="pic">Add photo</button><button data-a="pick">Log harvest</button><button data-a="task">Remind me</button><button data-a="wet">Watered today</button><button data-a="more">Add more of these</button><button data-a="hue">Icon color</button></div><div class="acts"><button data-a="died">It died</button>'+(['veg','herb','flower'].includes(p.layer)?'<button data-a="pull">Season over</button>':'')+'<button data-a="repl">Replace it</button>':'<button data-a="note">Add note</button><button data-a="pic">Add photo</button><button data-a="repl" class="go">Plant something here</button>')+'</div>'+history(s)+
  '<div class="acts"><button data-a="edit">Edit</button><button data-a="move">Move</button><button data-a="del" class="danger">Delete spot</button></div>',{
    hue:()=>plantColor(s),more:()=>moreOf(p,()=>spotSheet(id)),
    wet:()=>{p.watered=today();save();draw();spotSheet(id);toast('Saved. Its dry count starts over today.')},
    ph:b=>photoSheet(s,+b.dataset.k),pic:()=>addPhoto(s),pick:()=>harvestForm(p,null,()=>spotSheet(id)),hh:b=>harvestForm(s.plants[+b.dataset.i],s.plants[+b.dataset.i].harvest[+b.dataset.j],()=>spotSheet(id)),
    task:()=>taskForm({p,back:()=>spotSheet(id)}),tk:b=>taskForm({p,t:p.tasks[+b.dataset.j],back:()=>spotSheet(id)}),
    hn:b=>plantNote(s,s.plants[+b.dataset.i],+b.dataset.j,()=>spotSheet(id)),
    note:()=>dateForm('Add a note',true,p.planted,(d,t)=>{p.notes.push({date:d,text:t});save();spotSheet(id)},()=>spotSheet(id)),
    pull:()=>dateForm(p.name+': season over',false,p.planted,(d,t)=>{p.status='replaced';p.ended=d;if(t)p.notes.push({date:d,text:t});save();draw();spotSheet(id)},()=>spotSheet(id),'Picked 12 lb, pulled after frost'),
    died:()=>dateForm(p.name+' died',false,p.planted,(d,t)=>{p.status='died';p.ended=d;if(t)p.notes.push({date:d,text:t});save();draw();spotSheet(id)},()=>spotSheet(id)),
    repl:()=>plantForm(alive?'Replace '+p.name:'Plant something here',null,v=>{if(alive){p.status='replaced';p.ended=v.planted}s.plants.push(fresh(v));show[v.layer]=true;save();draw();spotSheet(id);rain()},{after:(alive?p.planted:p.ended)||'1900-01-01',cancel:()=>spotSheet(id)}),
    edit:()=>plantForm('Edit',p,v=>{Object.assign(p,v);show[v.layer]=true;save();draw();spotSheet(id);rain()},{before:p.ended,after:s.plants.length>1?s.plants[s.plants.length-2].ended:'',cancel:()=>spotSheet(id)}),
    move:()=>{map.setView([s.lat,s.lon],Math.max(map.getZoom(),20),{animate:false});setMode('Slide the map to where '+p.name+' should be.',[['Cancel',endMode],['Put it here',()=>{if(!onBed(mid()))return offBed();[s.lat,s.lon]=mid();save();reveal(s);endMode();if(D.hide||!past(s))toast('Moved')},'go']])},
    del:()=>sure('Delete this spot?','This erases '+p.name+' and the whole history of the spot. If the plant died, use "It died" instead so you keep the record.','Delete spot',()=>{D.spots=D.spots.filter(x=>x!==s);save();draw();shut()},()=>spotSheet(id))});
  openSpot=id;checkShots()}
function dateForm(title,need,min,done,back,hint){
  sheet('<form novalidate><h1>'+esc(title)+'</h1><label for="gD">Date</label><input id="gD" type="date" value="'+today()+'" max="'+today()+'"><label for="gT">'+(need?'Note':'What happened (optional)')+'</label><textarea id="gT" rows="3" maxlength="1000" placeholder="'+(need?'First flowers, pruned, 12 lb picked':hint||'Deer, drought, borers')+'"></textarea><p class="err" id="gE" role="alert"></p><div class="acts"><button type="button" data-a="back">Cancel</button><button class="go">Save</button></div></form>',{back});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const d=$('gD').value,t=$('gT').value.trim();
    const er=!C.validDay(d)?'Pick a date.':d>today()?'That date is in the future.':min&&d<min?'That is before it was planted ('+nice(min)+').':need&&!t?'Write something first.':'';if(er){$('gE').textContent=er;return}done(d,t)}}
function sure(t,msg,yes,go,back){sheet('<h1>'+esc(t)+'</h1><p>'+esc(msg)+'</p><div class="acts"><button data-a="no">Cancel</button><button data-a="yes" class="danger">'+esc(yes)+'</button></div>',{no:back||shut,yes:go})}

/* ---------- dry spells ---------- */
function dryBanner(){if(!ALL||!D)return;if(D.shared)return $('dryB').hidden=true;const b=$('dryB'),f=C.frost(D,ALL.dry,today()),k=D.sample?[]:tasksOf(D).filter(x=>x.t.due<=today());b.classList.toggle('cold',!!f);b.onclick=!f&&k.length?taskSheet:drySheet;b.hidden=!!mode;
  if(f)return b.textContent='Frost possible '+nightsText(f)+'. '+(f.plants.length?'Cover '+named(f.plants)+'.':'Cover anything tender.');
  if(k.length)return b.textContent=k.length===1?'To do: '+k[0].t.text+(k[0].p?' ('+k[0].p.name+')':'')+'.':k.length+' things to do. Tap to see them.';
  const d=C.dry(D,ALL.dry,today());b.hidden=!d||!!mode;if(d)b.textContent=d.days+(d.indoor?' days since watering in the greenhouse. ':' days without a good rain. ')+(d.list.length===1?d.list[0].name+' could':d.list.length+' young plants could')+' use water.'}
function drySheet(){const r=ALL.dry,d=C.dry(D,r,today()),t=today(),w=C.young(D,r,t),opt=(o,v)=>o.map(x=>'<option value="'+x[0]+'"'+(x[0]===v?' selected':'')+'>'+x[1]+'</option>').join('');
  const f=C.frost(D,r,t);sheet('<h1>Alerts</h1><h2>Frost</h2><p>'+(f?'<b>Frost possible '+nightsText(f)+'.</b> '+(f.plants.length?'Cover or bring in '+esc(named(f.plants))+'.':'Cover or bring in anything tender.'):D.sample?'Set up your property first, then this will watch the forecast.':C.frostSeason(t,D.home.lat)?'No frost in the next two nights.':'Nothing to do right now. Frost is watched from '+(D.home.lat>=0?'mid-March to mid-November':'mid-September to mid-May')+'.')+'</p><label class="row"><span><b>Frost alerts</b><span class="small soft">When the next two nights could reach 36° or lower</span></span><input type="checkbox" id="dF"'+(r.frost?' checked':'')+'></label><h2>Dry spells</h2>'+(!r.dry?'<p>Dry-spell alerts are off.</p>':d?'<p>'+(d.soon?'<b>A good rain is forecast for '+nice(d.soon)+'</b>, so you may be able to wait.':'No good rain (¼ inch or more in a day) is forecast in the next three days.')+'</p>'+byName(d.list,p=>p.name).map(([p,...o])=>'<button class="row" data-a="go" data-id="'+p.id+'"><span><b>'+esc(p.name)+(o.length?' ('+(o.length+1)+')':'')+'</b><span class="small soft">'+p.n+' days since rain or watering</span></span></button>').join('')+'<div class="acts"><button data-a="all" class="go">I watered them all today</button></div>':
    '<p>'+(D.sample?'Set up your property first, then this will watch your young plants.':!C.season(t,D.home.lat)?'Nothing to do right now. Dry spells are watched from '+(D.home.lat>=0?'April through October':'October through April')+', when plants are growing.':'Nothing is too dry right now.')+(D.sample?'':' '+(w.length===1?'1 plant is':w.length+' plants are')+' young enough to watch.')+'</p>')+
  '<label class="row"><span><b>Dry-spell alerts</b></span><input type="checkbox" id="dS"'+(r.dry?' checked':'')+'></label><label for="dL">Days without a good rain</label><select id="dL">'+opt([[7,'7 days'],[10,'10 days'],[14,'14 days'],[21,'21 days']],r.limit)+'</select><label for="dY">Plants to watch</label><select id="dY">'+opt([[1,'First year in the ground'],[2,'First two years'],[3,'First three years'],[99,'All my plants']],r.years)+'</select>'+
  '<h2>On your phone</h2><label class="row"><span><b>Phone notifications</b><span class="small soft">Frost, dry spells and reminders. Checks once a day, even when the app is closed</span></span><input type="checkbox" id="dO"'+(r.on?' checked':'')+'></label><p class="small soft" id="dN">'+(r.on&&N&&!N.canNotify()?'Your phone is blocking notifications from Root Recorder. Turn them on in the phone\'s settings.':'')+'</p>'+(r.on?'<div class="acts"><button data-a="test">Send a test notification</button></div>':''),
  {go:b=>openSpotOnMap(b.dataset.id),test:()=>toast(N&&N.testNotify()?'Sent. Look at the top of your screen.':'That did not go through. Check that notifications are allowed for Root Recorder.'),
   all:()=>{const ids=new Set(d.list.map(p=>p.id));D.spots.forEach(s=>{if(ids.has(s.id))cur(s).watered=t});save();draw();drySheet();toast('Saved. Their dry count starts over today.')}});
  $('dF').onchange=()=>{r.frost=$('dF').checked;save();draw();drySheet()};$('dS').onchange=()=>{r.dry=$('dS').checked;save();draw();drySheet()};
  $('dL').onchange=()=>{r.limit=+$('dL').value;save();draw();drySheet()};$('dY').onchange=()=>{r.years=+$('dY').value;save();draw();drySheet()};
  $('dO').onchange=()=>{if(!$('dO').checked){r.on=false;save();return drySheet()}if(!N)return toast('Notifications work in the phone app');N.askNotify()}}
window.onNotify=a=>{ALL.dry.on=a==='yes';save();drySheet();toast(a==='yes'?'Alerts are on.':'Notifications are not allowed, so alerts stay inside the app.')};
function openSpotOnMap(id){const s=D.spots.find(x=>x.id===id);if(!s)return;if(!onBed([s.lat,s.lon]))closeBed();const said=hiding();reveal(s);draw();settled=true;map.setView([s.lat,s.lon],Math.max(map.getZoom(),20),{animate:false});map.panBy([0,Math.round(map.getSize().y*.3)],{animate:false});spotSheet(s.id);if(said&&!D.hide)toast('This one is past your border, so the area outside is showing again.')}

/* ---------- plants not on the map yet ---------- */
const waitRows=(W=D.waiting)=>W.length?'<h2>Not on the map yet</h2>'+byName(W.slice().sort((a,b)=>a.name.localeCompare(b.name)),p=>p.name).map(a=>'<button class="row" data-a="wait" data-id="'+a[0].id+'"><i class="dot '+a[0].layer+(a[0].color?' plan" style="--c:'+(a[0].tone||a[0].color):a[0].tone?'" style="--c:'+a[0].tone:'')+'"></i><span><b>'+esc(a[0].name)+(a.length>1?' ('+a.length+')':'')+'</b><span class="small soft">Tap to place '+(a.length>1?'them':'it')+'</span></span></button>').join(''):'';
const sameWait=p=>D.waiting.filter(x=>x.name.trim().toLowerCase()===p.name.trim().toLowerCase());
function waitOpen(b){const p=D.waiting.find(x=>x.id===b.dataset.id),n=sameWait(p).length;
  sheet('<h1>'+esc(p.name)+(n>1?' ('+n+')':'')+'</h1><p class="soft">'+LAYERS[p.layer][0]+', '+p.width+' ft wide, '+(p.planted?'planted '+nice(p.planted):'no planting date')+'</p><p>Not on the map yet. You can change its size or date after you place it.</p><div class="acts"><button class="go" data-a="put">Place '+(n>1?'them':'it')+' on the map</button></div><div class="acts"><button data-a="back">Back</button><button data-a="rm" class="danger">Remove from list</button></div>',
  {put:()=>waitPlace(p),back:list,rm:()=>sure('Remove '+p.name+' from the list?',n>1?'This takes off one of the '+n+'.':'It was never placed on the map.','Remove',()=>{D.waiting=D.waiting.filter(x=>x!==p);save();list()},()=>waitOpen(b))})}
function waitPlace(p){let placed=0,last=null;const step=()=>{const n=sameWait(p),left=n.length;
    setMode((placed?placed+' placed, '+left+' to go. ':'')+'Slide the map until the crosshair is on the '+(left>1||placed?'next ':'')+p.name+'.',[[placed?'Done':'Cancel',placed?stop:endMode],['Put it here',()=>{if(!onBed(mid()))return offBed();const at=mid(),{id,...v}=n[0];if(last&&map.distance([last.lat,last.lon],at)<.05)return tell('You just placed one here. Slide the map first.');
      last={id:C.uid(),lat:at[0],lon:at[1],plants:[fresh(v)]};D.spots.push(last);D.waiting=D.waiting.filter(x=>x!==n[0]);show[v.layer]=true;placed++;save();left>1?step():stop()},'go']])};
  const stop=()=>{endMode();reveal(last);draw();rain();if(D.waiting.length){list();toast('Placed. '+amount(D.waiting.length,'plant')+' left on the list.')}else{spotSheet(last.id);toast('Placed. That was the last one.')}};step()}

/* ---------- planting plans ---------- */
/* The AI gives both the list's number and the spots it found, so mistakes show up here */
const checkText=p=>p.checks.map(c=>c.name+': '+c.listed+' on the list, '+c.found+' on the drawing').join('\n');
const checkBox=p=>p.checks.length?'<div class="warn"><p><b>'+(p.checks.length===1?'One plant does not':p.checks.length+' plants do not')+' add up.</b> Compare with the document before you place this.</p>'+p.checks.map(c=>'<p class="small">'+esc(c.name)+': '+c.listed+' on the list, '+c.found+' on the drawing</p>').join('')+'<div class="acts"><button type="button" data-a="ask">Copy this to send to the AI</button></div></div>':'';
function copy(t,done){if(N&&N.copyText){N.copyText(t);return toast(done)}const no=()=>toast('Could not copy. Try again.');navigator.clipboard?navigator.clipboard.writeText(t).then(()=>toast(done),no):no()}
function planStart(){if(D.sample)return toast('Set up your property first.');
  sheet('<h1>Load a planting plan</h1><p>A plan puts many plants on your map at once. You line it up before anything is placed.</p><div class="acts"><button class="go" data-a="file">Choose a plan file</button></div><h2>Make a plan from a document</h2><p>An AI that can read pictures, such as Claude, ChatGPT or Gemini, can turn a landscaper\'s drawing or plant list into a plan.</p><ol class="steps"><li>Copy the instructions.<div class="acts"><button data-a="copy">Copy instructions</button></div></li><li>Open the AI, attach the document, paste the instructions and send. Cover any names or addresses first.</li><li>Check the table it shows you against the document.</li><li>Save the file it makes and choose it above. If it only gives you text, copy all of it and paste it here.<div class="acts"><button data-a="paste">Paste the answer</button></div></li></ol><p class="small soft">AI makes mistakes, more often on where plants go than on what they are. The app points out numbers that do not match.</p>',
  {file:()=>{shut();if(N)N.importFile();else toast('Plans load in the phone app')},copy:()=>copy(AIPlan.PROMPT,'Instructions copied'),paste:()=>planPaste()})}
function planPaste(){sheet('<form novalidate><h1>Paste the answer</h1><label for="aiT">Everything the AI sent back</label><textarea id="aiT" rows="8" spellcheck="false" autocomplete="off"></textarea><p class="err" id="aiE" role="alert"></p><div class="acts">'+(N&&N.pasteText?'<button type="button" data-a="clip">Paste</button>':'<button type="button" data-a="bk">Back</button>')+'<button class="go">Read it</button></div></form>',{close:planStart,bk:planStart,clip:()=>N.pasteText()});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const t=$('aiT').value;if(!t.trim())return $('aiE').textContent='Paste the answer first.';if(!readPlan(t))$('aiE').textContent='No plan found in that. Copy the whole answer, or ask the AI to send only the JSON in one code block.'}}
window.onPaste=t=>{const e=$('aiT');if(!e)return;if(t)e.value=t;else $('aiE').textContent='Nothing has been copied yet.'};
/* True if the text held a plan, in either layout */
function readPlan(t){const o=AIPlan.loose(t);if(!o)return false;try{const p=AIPlan.isPlan(o)?C.cleanPlan(AIPlan.convert(o)):o.app==='plantmap-plan'?C.cleanPlan(o):null;if(!p)return false;planSheet(p);return true}catch(e){return false}}
function planSheet(p){if(D.sample){toast('Set up your property first, then load the plan.');return}
  if(!p.plants.length)return planList(p);const on=new Set(D.spots.map(s=>cur(s).name.trim().toLowerCase())),g=byName(p.plants,x=>x.name),twice=g.filter(a=>on.has(a[0].name.trim().toLowerCase())).length,what={hugel:'mound',bed:'bed',rgarden:'rain garden'}[p.shape],old=p.shape==='hugel'&&D.shapes.some(s=>s.type==='hugel');
  sheet('<form novalidate><h1>'+esc(p.name)+'</h1><p>'+amount(p.plants.length,'plant')+' of '+amount(g.length,'kind')+'. Nothing goes on your map until you place it.</p>'+checkBox(p)+(twice?'<p><b>'+(twice===g.length?'All':twice)+' of these kinds are already on your map.</b> If you loaded this plan before, placing it again gives you two of everything.</p>':'')+(p.waiting.length?'<p>'+amount(p.waiting.length,'more plant')+' will go in your plant list, for you to place where they really are.</p>':'')+'<details><summary>See the list</summary>'+g.map(a=>'<p class="small">'+a.length+' '+esc(a[0].name)+'</p>').join('')+(p.waiting.length?'<p class="small"><b>To place yourself</b></p>'+byName(p.waiting,x=>x.name).map(a=>'<p class="small">'+a.length+' '+esc(a[0].name)+'</p>').join(''):'')+'</details><label for="pW">'+(p.mound?'Length of the '+what:'Length of the plan')+', end to end, in feet</label>'+(p.scaled?'':'<p class="small"><b>The plan had no scale,</b> so measure this one yourself.</p>')+'<input id="pW" type="number" inputmode="decimal" min="1" max="1000" step="0.5" value="'+(p.scaled?p.length:'')+'">'+dateBox('pD',p.planted||today(),false)+
  (p.mound?'<label class="ck"><input id="pM" type="checkbox"'+(old?'':' checked')+'><span>Draw the '+what+' too'+(old?'<span class="small soft kn">You already have one drawn</span>':'')+'</span></label>':'')+'<p class="err" id="pE" role="alert"></p><div class="acts"><button type="button" data-a="close">Cancel</button><button class="go">Line it up</button></div></form>',{ask:()=>copy('These plants do not add up in the plan file you made. Please look at the document again, correct the spots or quantities, and send the whole file again.\n\n'+checkText(p),'Copied. Paste it to the AI.')});dateWire('pD');
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const l=parseFloat($('pW').value),d=$('pD').value,er=!(l>=1&&l<=1000)?'Length should be between 1 and 1,000 feet.':$('pD').validity.badInput||(d&&!C.validDay(d))?'That date is not complete.':d>today()?'The planting date is in the future.':'';if(er)return $('pE').textContent=er;planMode(p,l,d,!!p.mound&&$('pM').checked)}}
const toWait=(p,planted)=>p.waiting.map(x=>Object.assign({},x,{id:C.uid(),planted}));
function planList(p){sheet('<form novalidate><h1>'+esc(p.name)+'</h1><p>These go in your plant list. You place each one where it really is.</p>'+byName(p.waiting,x=>x.name).map(a=>'<p>'+a.length+' '+esc(a[0].name)+'</p>').join('')+dateBox('pD',p.planted||today(),false)+'<p class="err" id="pE" role="alert"></p><div class="acts"><button type="button" data-a="close">Cancel</button><button class="go">Add to my list</button></div></form>');dateWire('pD');
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const d=$('pD').value,er=$('pD').validity.badInput||(d&&!C.validDay(d))?'That date is not complete.':d>today()?'The planting date is in the future.':'';if(er)return $('pE').textContent=er;D.waiting.push(...toWait(p,d));if(p.note)D.notes.push({date:d||today(),text:p.note});save();list()}}
function planMode(p,len,planted,mound){let turn=0;const xs=(p.mound||p.plants.map(x=>x.at)).map(q=>q[0]),base=Math.max(...xs)-Math.min(...xs)||1,view=$('planview'),g=view.querySelector('g'),ns='http://www.w3.org/2000/svg',add=(t,a)=>{const e=document.createElementNS(ns,t);for(const k in a)e.setAttribute(k,a[k]);g.append(e)};
  /* where a point of the plan lands on the ground, with the plan's middle under the crosshair */
  const lay=()=>{const P=Shade.plane(D.home),[x,y]=P.to(...mid()),k=len/base*FT,a=turn*Math.PI/180,c=Math.cos(a)*k,s=Math.sin(a)*k;return q=>P.from(x+q[0]*c+q[1]*s,y-q[0]*s+q[1]*c)};
  g.innerHTML='';if(p.mound)add('polygon',{points:p.mound.map(q=>q.join()).join(' '),fill:'#9b7a55','fill-opacity':.55,stroke:'#5a3f28','stroke-width':.15});
  p.plants.forEach(x=>add('circle',{cx:x.at[0],cy:x.at[1],r:Math.max(.42,x.width/2),fill:x.color,stroke:'#fff','stroke-width':.08}));
  const paint=()=>{const f=lay(),o=map.latLngToContainerPoint(f([0,0])),a=map.latLngToContainerPoint(f([100,0])),b=map.latLngToContainerPoint(f([0,100]));g.setAttribute('transform','matrix('+[(a.x-o.x)/100,(a.y-o.y)/100,(b.x-o.x)/100,(b.y-o.y)/100,o.x,o.y].join(' ')+')')};
  const say=()=>{tell('Slide the map under the plan and turn it to match. It is '+(Math.round(len*10)/10)+' ft long.');paint()},ev='move zoom zoomend rotate resize',stop=()=>{map.off(ev,paint);endMode()},spin=v=>{turn=((v+540)%360)-180;$('planR').value=turn;paint()},grow=d=>{len=Math.max(1,Math.min(1000,len+d));say()};
  const place=()=>{const f=lay(),ids=[],was={hide:D.hide};stop();
    p.plants.forEach(x=>{const at=f(x.at),s={id:C.uid(),lat:at[0],lon:at[1],plants:[fresh({name:x.name,layer:x.layer,width:x.width,height:x.height,evergreen:false,hardy:x.hardy,color:x.color,source:x.source,planted})]};ids.push(s.id);D.spots.push(s)});
    const sh=mound?{id:C.uid(),type:p.shape,round:false,height:0,pts:p.mound.map(f)}:null,note=p.note?{date:planted||today(),text:p.note}:null;if(sh)D.shapes.push(sh);if(note)D.notes.push(note);const extra=toWait(p,planted);D.waiting.push(...extra);const mine=D.spots.slice(-ids.length);
    if(D.hide&&rings('line').length&&mine.some(s=>!within(s,rings(...BORDER))))D.hide=false;mine.forEach(s=>show[cur(s).layer]=true);if(mine.some(past))show.outside=true;save();draw();rain();
    sheet('<h1>Placed '+amount(ids.length,'plant')+'</h1><p>Close this and look it over. If it is not lined up, take it all back and try again.</p>'+(extra.length?'<p>'+amount(extra.length,'more plant')+' are waiting in <b>Plants</b>, under Not on the map yet.</p>':'')+'<div class="acts"><button data-a="undo">Take it back</button><button class="go" data-a="close">Keep it</button></div>',{undo:()=>{const S=new Set(ids);D.spots=D.spots.filter(s=>!S.has(s.id));D.shapes=D.shapes.filter(s=>s!==sh);D.notes=D.notes.filter(n=>n!==note);D.waiting=D.waiting.filter(x=>!extra.includes(x));D.hide=was.hide;save();planMode(p,len,planted,mound);spin(turn)}})};
  if(map.getZoom()<20)map.setZoom(20,{animate:false});
  setMode('Slide the map under the plan.',[['Cancel',stop],['Smaller',()=>grow(-.5)],['Bigger',()=>grow(.5)],['Place it',place,'go']]);$('planbox').hidden=view.hidden=false;$('planR').value=0;$('planR').oninput=()=>spin(+$('planR').value);$('planL').onclick=()=>spin(turn-1);$('planN').onclick=()=>spin(turn+1);const c=map.getCenter();resize(c);map.on(ev,paint);say()}

/* ---------- notes ---------- */
function noteForm(title,n,o){
  sheet('<form novalidate><h1>'+esc(title)+'</h1><label for="kD">Date</label><input id="kD" type="date" value="'+n.date+'" max="'+today()+'"><label for="kN">Note</label><textarea id="kN" rows="6" maxlength="'+o.max+'"'+(o.hint?' placeholder="'+esc(o.hint)+'"':'')+'>'+esc(n.text)+'</textarea><p class="err" id="kE" role="alert"></p><div class="acts"><button type="button" data-a="back">Cancel</button><button class="go">Save</button></div>'+(o.del?'<div class="acts"><button type="button" data-a="del" class="danger">Delete '+(o.what||'note')+'</button></div>':'')+'</form>',
  {close:o.back,back:o.back,del:()=>sure('Delete this '+(o.what||'note')+'?',n.text.length>120?n.text.slice(0,120)+'…':n.text||'It cannot be brought back.','Delete',()=>{o.del();save();o.back()},()=>noteForm(title,n,o))});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const d=$('kD').value,t=$('kN').value.trim(),er=!C.validDay(d)?'Pick a date.':d>today()?'That date is in the future.':o.min&&d<o.min?'That is before it was planted ('+nice(o.min)+').':!t&&!o.blank?'Write something first.':'';if(er)return $('kE').textContent=er;o.done({date:d,text:t});save();o.back()}}
function plantNote(s,p,j,back){const n=p.notes[j];noteForm('Note for '+p.name,n,{max:1000,min:p.planted,back,done:v=>Object.assign(n,v),del:()=>p.notes.splice(p.notes.indexOf(n),1)})}
function siteNote(n){noteForm(n?'Edit note':'New note',n||{date:today(),text:''},{max:4000,hint:'First frost, soil test results, what to plant next spring',back:()=>notes(),done:v=>n?Object.assign(n,v):D.notes.push(v),del:n&&(()=>D.notes.splice(D.notes.indexOf(n),1))})}
/* General notes and every plant's notes together, newest first */
let noteFind='',noteKind='all';
function notes(){const all=D.notes.map((n,i)=>({n,i})).concat(D.spots.flatMap(s=>s.plants.flatMap(p=>p.notes.map((n,i)=>({n,i,s,p}))))).sort((a,b)=>a.n.date<b.n.date?1:a.n.date>b.n.date?-1:b.i-a.i);
  sheet('<h1>Notes</h1><p class="soft">'+(D.sample?'':esc(D.name))+'</p><div class="acts"><button class="go" data-a="new">Write a note</button></div><p class="small soft">For a note about one plant, tap the plant on the map, then Add note. It shows up here too.</p>'+(all.length?'<div class="two"><div><label for="nQ">Search</label><input id="nQ" type="search" autocomplete="off" value="'+esc(noteFind)+'"></div><div><label for="nK">Show</label><select id="nK"><option value="all">All notes</option><option value="site">General only</option><option value="plant">Plants only</option></select></div></div><div id="nL"></div>':'<p>No notes yet.</p>'),{new:()=>{noteFind='';noteKind='all';siteNote()}});
  if(!all.length)return;$('nK').value=noteKind;
  const paint=()=>{noteFind=$('nQ').value;noteKind=$('nK').value;const q=noteFind.trim().toLowerCase(),a=all.map((x,k)=>[x,k]).filter(([x])=>(noteKind==='all'||(noteKind==='plant')===!!x.p)&&(!q||(x.n.text+' '+(x.p?x.p.name:'general')).toLowerCase().includes(q)));
    $('nL').innerHTML=a.map(([x,k])=>'<button class="row" data-a="open" data-k="'+k+'"><span><span class="small soft">'+nice(x.n.date)+', '+(x.p?esc(x.p.name):'general')+'</span><span class="ntx clip">'+esc(x.n.text)+'</span></span></button>').join('')||'<p>Nothing matches.</p>';
    on({open:b=>{const x=all[+b.dataset.k];x.p?plantNote(x.s,x.p,x.i,()=>notes()):siteNote(x.n)}})};
  $('nQ').oninput=$('nK').onchange=paint;paint()}

/* ---------- photos ---------- */
const shots=s=>s.plants.flatMap((p,i)=>p.photos.map((f,j)=>({f,p,o:i*1e4+j}))).sort((a,b)=>a.f.date<b.f.date?1:a.f.date>b.f.date?-1:b.o-a.o);
function strip(s){const a=shots(s);return a.length?'<div class="strip">'+a.map((x,k)=>'<button class="shot" data-a="ph" data-k="'+k+'" aria-label="Photo from '+nice(x.f.date)+'"><img src="photo/'+x.f.id+'_.jpg" alt=""><span>'+nice(x.f.date)+'</span></button>').join('')+'</div>':''}
/* A backup from another phone may mention photos that did not come along */
function checkShots(){$('sheet').querySelectorAll('img').forEach(i=>{const bad=()=>i.parentNode.classList.add('lost');i.onerror=bad;if(i.complete&&!i.naturalWidth&&i.src)bad()})}
function photoSheet(s,k){const a=shots(s),x=a[k];if(!x)return spotSheet(s.id);const back=()=>spotSheet(s.id);
  sheet('<h1>'+esc(x.p.name)+'</h1><p class="soft">'+nice(x.f.date)+', photo '+(k+1)+' of '+a.length+'</p><div class="big"><img src="photo/'+x.f.id+'.jpg" alt="'+esc(x.p.name)+' on '+nice(x.f.date)+'"></div>'+(x.f.text?'<p class="ntx">'+esc(x.f.text)+'</p>':'')+
  (a.length>1?'<div class="acts"><button data-a="old"'+(k<a.length-1?'':' disabled')+'>Older</button><button data-a="nu"'+(k?'':' disabled')+'>Newer</button></div>':'')+'<div class="acts"><button data-a="bk">Back to plant</button><button data-a="ed">Date and caption</button><button data-a="rm" class="danger">Delete photo</button></div>',
  {rm:()=>sure('Delete this photo?','It comes off this plant. The original in your phone\'s gallery is not touched.','Delete',()=>{x.p.photos.splice(x.p.photos.indexOf(x.f),1);save();const n=shots(s).length;n?photoSheet(s,Math.min(k,n-1)):back();toast('Photo deleted')},()=>photoSheet(s,k)),old:()=>photoSheet(s,k+1),nu:()=>photoSheet(s,k-1),bk:back,ed:()=>noteForm('Photo',x.f,{max:1000,what:'photo',blank:true,hint:'What it shows (optional)',back:()=>{const i=shots(s).findIndex(y=>y.f===x.f);i<0?back():photoSheet(s,i)},done:v=>Object.assign(x.f,v),del:()=>x.p.photos.splice(x.p.photos.indexOf(x.f),1)})});checkShots()}
/* Spots get new ids each time the app opens, so a photo is filed by property and place */
function addPhoto(s){if(!N||!N.pickPhotos)return toast('Photos work in the phone app');const who=JSON.stringify({p:ALL.props.indexOf(D),at:[s.lat,s.lon]}),cam=N.hasCamera();if(!cam)return N.pickPhotos(who);
  sheet('<h1>Add a photo</h1><p class="soft">'+esc(cur(s).name)+'</p><div class="acts"><button class="go" data-a="cam">Take a photo</button><button data-a="pick">Choose from phone</button></div><p class="small soft">The app keeps its own smaller copy. Photos you take here also go in your phone\'s gallery.</p>',{close:()=>spotSheet(s.id),cam:()=>N.takePhoto(who),pick:()=>N.pickPhotos(who)})}
function filePhotos(){if(!N||!N.newPhotos)return 0;let a;try{a=JSON.parse(N.newPhotos())}catch(e){return 0}if(!Array.isArray(a)||!a.length)return 0;let n=0,last=null,laid=null;
  for(const x of a){try{const w=JSON.parse(x.target),P=ALL.props[w.p];if(w.own){if(!P||!/^[a-z0-9]{8,24}$/.test(x.id))continue;const p={id:x.id,name:'My picture'+(P.pics.length?' '+(P.pics.length+1):''),date:C.validDay(x.date)&&x.date<=today()?x.date:'',base:'esri',set:false,lat:0,lon:0,m:0,ratio:0,turn:0};P.pics.push(p);if(P===D)laid=p;continue}const s=P&&P.spots.find(s=>s.lat===w.at[0]&&s.lon===w.at[1]);if(!s||!/^[a-z0-9]{8,24}$/.test(x.id))continue;const t=today();cur(s).photos.push({id:x.id,date:C.validDay(x.date)&&x.date<=t?x.date:t,text:''});n++;if(P===D)last=s}catch(e){}}
  save();N.filedPhotos(a.length);if(laid&&!mode){if(focus)closeBed();shut();picAlign(laid);return 0}if(last){if(mode)return n;draw();spotSheet(last.id)}return n}
window.onPhotos=bad=>{const n=filePhotos();if(bad||n)toast([n?amount(n,'photo')+' added.':'',bad].filter(Boolean).join(' '))};

/* ---------- harvest ---------- */
const alike=p=>D.spots.filter(s=>cur(s).name.trim().toLowerCase()===p.name.trim().toLowerCase()).length;
let lastUnit='lb';
function harvestForm(p,h,back){const same=alike(p),u=h?h.unit:p.harvest.length?p.harvest[p.harvest.length-1].unit:lastUnit;
  sheet('<form novalidate><h1>'+(h?'Edit harvest':'Log harvest')+'</h1><p class="soft">'+esc(p.name)+'</p><div class="two"><div><label for="hA">How much</label><input id="hA" type="number" inputmode="decimal" min="0.01" step="any" value="'+(h?h.amount:'')+'"></div><div><label for="hU">Measured in</label><select id="hU">'+Object.keys(C.UNITS).map(k=>'<option value="'+k+'"'+(k===u?' selected':'')+'>'+C.UNITS[k][1]+'</option>').join('')+'</select></div></div>'+
  (same>1&&!h?'<p class="small soft">You have '+same+' of these. If you picked them together, log the whole amount once here. Harvest totals are added up by plant name.</p>':'')+'<label for="hD">Date</label><input id="hD" type="date" max="'+today()+'" value="'+(h?h.date:today())+'"><label for="hT">Notes (optional)</label><input id="hT" maxlength="1000" value="'+esc(h?h.text:'')+'"><p class="err" id="hE" role="alert"></p><div class="acts"><button type="button" data-a="back">Cancel</button><button class="go">Save</button></div>'+(h?'<div class="acts"><button type="button" data-a="del" class="danger">Delete</button></div>':'')+'</form>',
  {close:back,back,del:()=>sure('Delete this harvest?','Picked '+C.qty(h.amount,h.unit)+' on '+nice(h.date)+'.','Delete',()=>{p.harvest.splice(p.harvest.indexOf(h),1);save();back()},()=>harvestForm(p,h,back))});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const a=parseFloat($('hA').value),d=$('hD').value,er=!(a>=.01&&a<=100000)?'Enter how much you picked.':!C.validDay(d)?'Pick a date.':d>today()?'That date is in the future.':p.planted&&d<p.planted?'That is before it was planted ('+nice(p.planted)+').':'';if(er)return $('hE').textContent=er;
    const v={amount:a,unit:$('hU').value,date:d,text:$('hT').value.trim()};lastUnit=v.unit;h?Object.assign(h,v):p.harvest.push(v);save();back();if(!h)toast('Harvest saved')}}
function harvestSheet(year,open){const all=D.spots.flatMap(s=>s.plants.flatMap(p=>p.harvest.map(h=>({h,p,name:p.name})))),yrs=[...new Set(all.map(x=>x.h.date.slice(0,4)))].sort().reverse();if(!yrs.includes(year))year=yrs[0];
  const g=byName(all.filter(x=>x.h.date.slice(0,4)===year),x=>x.name).sort((a,b)=>a[0].name.localeCompare(b[0].name)),flat=[];
  sheet('<h1>Harvest</h1>'+(all.length?'<label for="hY">Year</label><select id="hY">'+yrs.map(y=>'<option'+(y===year?' selected':'')+'>'+y+'</option>').join('')+'</select>'+g.map(a=>{const prev=all.filter(x=>x.name.trim().toLowerCase()===a[0].name.trim().toLowerCase()&&x.h.date.slice(0,4)===String(year-1)).map(x=>x.h);
    return'<details class="grp" data-n="'+esc(a[0].name)+'"'+(open===a[0].name?' open':'')+'><summary><span><b>'+esc(a[0].name)+'</b><span class="small soft">'+C.total(a.map(x=>x.h))+(prev.length?' (year before: '+C.total(prev)+')':'')+'</span></span></summary>'+a.sort((x,y)=>x.h.date<y.h.date?1:-1).map(x=>{flat.push(x);return'<button class="row" data-a="one" data-k="'+(flat.length-1)+'"><span><b>'+C.qty(x.h.amount,x.h.unit)+'</b><span class="small soft">'+nice(x.h.date)+(x.h.text?', '+esc(x.h.text):'')+'</span></span></button>'}).join('')+'</details>'}).join(''):'<p>Nothing picked yet. Tap a plant on the map, then Log harvest.</p>'),
  {one:b=>{const x=flat[+b.dataset.k];harvestForm(x.p,x.h,()=>harvestSheet(year,x.name))}});if($('hY'))$('hY').onchange=()=>harvestSheet($('hY').value)}

/* ---------- reminders ---------- */
function tasksOf(P){return P.tasks.map(t=>({t,list:P.tasks})).concat(P.spots.flatMap(s=>{const p=cur(s);return p.status==='alive'?p.tasks.map(t=>({t,p,s,list:p.tasks})):[]})).sort((a,b)=>a.t.due<b.t.due?-1:a.t.due>b.t.due?1:0)}
const whenDue=t=>{const n=C.diff(today(),t.due);return(n<0?'<b class="late">was due '+nice(t.due)+'</b>':n===0?'<b class="late">due today</b>':n===1?'due tomorrow':'due '+nice(t.due))+(t.every==='once'?'':', '+C.EVERY[t.every][0].toLowerCase())};
const taskLines=(p,alive)=>alive&&p.tasks.length?'<h2>Reminders</h2>'+p.tasks.map((t,j)=>'<button class="row" data-a="tk" data-j="'+j+'"><span><b>'+esc(t.text)+'</b><span class="small soft">'+whenDue(t)+'</span></span></button>').join(''):'';
function taskDone(x){const t=x.t,n={date:today(),text:'Done: '+t.text};x.p?x.p.notes.push(n):D.notes.push(n);const next=C.nextDue(t.due,t.every,today());if(next)t.due=next;else x.list.splice(x.list.indexOf(t),1);save();draw();return next}
function taskForm({p,t,back}){const list=p?p.tasks:D.tasks,v=t||{text:'',due:today(),every:'once'};
  sheet('<form novalidate><h1>'+(t?'Edit reminder':'New reminder')+'</h1><p class="soft">'+(p?esc(p.name):'For the whole property')+'</p><label for="rT">What to do</label><input id="rT" maxlength="120" autocomplete="off" placeholder="'+(p?'Prune, fertilize, check for borers':'Order seeds, turn the compost')+'" value="'+esc(v.text)+'"><label for="rD">Date</label><input id="rD" type="date" value="'+v.due+'"><label for="rE">Repeat</label><select id="rE">'+Object.keys(C.EVERY).map(k=>'<option value="'+k+'"'+(k===v.every?' selected':'')+'>'+C.EVERY[k][0]+'</option>').join('')+'</select>'+(ALL.dry.on?'':'<p class="small soft">You will see it in the app. To get it as a phone notification, turn those on in Menu, Alerts.</p>')+'<p class="err" id="rX" role="alert"></p><div class="acts"><button type="button" data-a="back">Cancel</button><button class="go">Save</button></div>'+(t?'<div class="acts"><button type="button" data-a="did">Done</button><button type="button" data-a="del" class="danger">Delete</button></div>':'')+'</form>',
  {close:back,back,did:()=>{const n=taskDone({t,p,list});back();toast(n?'Done. Next one is '+nice(n)+'.':'Done')},del:()=>sure('Delete this reminder?',t.text,'Delete',()=>{list.splice(list.indexOf(t),1);save();draw();back()},()=>taskForm({p,t,back}))});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const x=$('rT').value.trim(),d=$('rD').value,er=!x?'Say what to do.':!C.validDay(d)?'Pick a date.':!t&&d<today()?'Pick today or a later date.':'';if(er)return $('rX').textContent=er;const n={text:x,due:d,every:$('rE').value};t?Object.assign(t,n):list.push(n);save();draw();back()}}
function taskSheet(){const a=tasksOf(D),t=today();
  const row=(x,k)=>'<div class="prow"><button class="row" data-a="ed" data-k="'+k+'"><span><b>'+esc(x.t.text)+'</b><span class="small soft">'+(x.p?esc(x.p.name)+', ':'')+whenDue(x.t)+'</span></span></button><button class="plain" data-a="did" data-k="'+k+'" aria-label="Mark done: '+esc(x.t.text)+'">Done</button></div>',due=a.map(row).filter((_,k)=>a[k].t.due<=t),later=a.map(row).filter((_,k)=>a[k].t.due>t);
  sheet('<h1>Reminders</h1><div class="acts"><button class="go" data-a="new">New reminder</button></div><p class="small soft">For a reminder about one plant, tap the plant, then Remind me. It shows up here too.</p>'+(due.length?'<h2>To do now</h2>'+due.join(''):'')+(later.length?'<h2>Coming up</h2>'+later.join(''):'')+(a.length?'':'<p>No reminders yet.</p>'),
  {new:()=>taskForm({back:taskSheet}),ed:b=>{const x=a[+b.dataset.k];taskForm({p:x.p,t:x.t,back:taskSheet})},did:b=>{const n=taskDone(a[+b.dataset.k]);taskSheet();toast(n?'Done. Next one is '+nice(n)+'.':'Done')}})}

/* ---------- frost ---------- */
const nightsText=f=>f.nights.map(c=>(C.diff(today(),c.date)===1?'tomorrow morning':nice(c.date))+' ('+Math.round(c.low)+'°)').join(' and '),named=a=>byName(a,x=>x).map(m=>m[0]+(m.length>1?' ('+m.length+')':'')).join(', ');

/* ---------- lists and layers ---------- */
const LF={tab:'all',sort:'name',show:'all',where:'all',q:''};
const SORTS={name:'Name, A to Z',new:'Newest planted first',old:'Oldest planted first',many:'Most plants first'},SHOWS={all:'Living and gone',care:'Needs attention',nophoto:'No photo this year',alive:'Living only',gone:'Died or taken out',year:'Planted this year',nodate:'No planting date'};
/* Spots that want something done now, with the reason */
function needs(){const m=new Map(),t=today(),add=(id,why)=>m.set(id,(m.has(id)?m.get(id)+'. ':'')+why);if(D.sample||D.shared)return m;
  const f=C.frost(D,ALL.dry,t);if(f){const n=new Set(f.plants);for(const s of D.spots){const p=cur(s);if(n.has(p.name)&&p.status==='alive'&&['veg','herb','flower'].includes(p.layer)&&!p.hardy&&p.planted&&C.diff(p.planted,t)<=240&&!C.roofed(D,s))add(s.id,'Cover it, frost possible')}}
  for(const x of tasksOf(D))if(x.s&&x.t.due<=t)add(x.s.id,x.t.text+(x.t.due===t?', due today':', was due '+nice(x.t.due)));
  const d=C.dry(D,ALL.dry,t);if(d)for(const x of d.list)add(x.id,(x.roof?'Not watered in ':'No good rain in ')+x.n+' days');return m}
function list(){const care=needs(),every=focus?bedSpots(focus.s):D.spots.slice(),beds=focus?[]:D.shapes.filter(s=>BEDS.includes(s.type)),opt=(o,v)=>Object.entries(o).map(([k,t])=>'<option value="'+k+'"'+(k===v?' selected':'')+'>'+esc(t)+'</option>').join('');
  const where={all:'Anywhere'};beds.forEach(b=>where[b.id]=calls(b)+(b.name?'':', '+size(b)));if(beds.length)where.none='Not in a bed';if(!where[LF.where])LF.where='all';
  const types=Object.keys(LAYERS).filter(k=>every.some(s=>cur(s).layer===k)||D.waiting.some(p=>p.layer===k));if(LF.tab!=='all'&&!types.includes(LF.tab))LF.tab='all';
  const any=every.length||D.waiting.length;
  sheet('<h1>'+(focus?'In this bed':'Plant list')+'</h1><p class="soft" id="lsN"></p>'+(any?'<input id="lsQ" type="search" autocomplete="off" placeholder="Search by name" aria-label="Search by name" value="'+esc(LF.q)+'"><button id="lsA" data-a="care" hidden></button>'+(types.length>1?'<div class="chips" role="group" aria-label="Plant type">'+['all',...types].map(k=>'<button type="button" class="chip" data-a="tab" data-k="'+k+'"></button>').join('')+'</div>':'')+
  '<details id="lsD"><summary id="lsU"></summary><label for="lsS">Sort by</label><select id="lsS">'+opt(SORTS,LF.sort)+'</select><label for="lsW">Show</label><select id="lsW">'+opt(SHOWS,LF.show)+'</select>'+(beds.length?'<label for="lsB">Where</label><select id="lsB">'+opt(where,LF.where)+'</select>':'')+'</details><div class="acts" id="lsC" hidden><button data-a="clear">Clear search and filters</button></div><div id="lsL"></div>'+(focus?'':'<div class="acts"><button data-a="send">Share this list</button></div>'):'<p>Nothing planted yet. Tap Add plant to start.</p>'));
  if(!any){$('lsN').textContent=(D.sample||!D.name?'':D.name+', ')+'0 spots';return}
  let got=[],wait=[];
  const row=s=>{const p=cur(s),g=p.status!=='alive';return'<button class="row" data-a="go" data-id="'+s.id+'"><i class="dot '+p.layer+(g?' gone':'')+tint(p)+'"></i><span><b>'+esc(p.name)+'</b>'+(care.has(s.id)?'<span class="small late">'+esc(care.get(s.id))+'</span>':'<span class="small soft">'+(g?'Gone since '+nice(p.ended):p.planted?'Planted '+nice(p.planted):'Already here')+'</span>')+'</span></button>'};
  const need=every.filter(s=>care.has(s.id)).length,why=m=>{const w=m.filter(s=>care.has(s.id));return w.length?'<span class="small late">'+(new Set(w.map(s=>care.get(s.id))).size===1?(w.length<m.length?w.length+' of them: ':'')+esc(care.get(w[0].id)):w.length+' need attention')+'</span>':''};
  const paint=()=>{const q=LF.q.trim().toLowerCase(),yr=today().slice(0,4),bed=LF.where==='all'||LF.where==='none'?null:new Set(bedSpots(beds.find(b=>b.id===LF.where))),inAny=LF.where==='none'?new Set(beds.flatMap(bedSpots)):null;
    const base=every.filter(s=>{const p=cur(s),live=p.status==='alive';return(!q||p.name.toLowerCase().includes(q))&&(LF.show==='all'||(LF.show==='care'?care.has(s.id):LF.show==='nophoto'?live&&!p.photos.some(f=>f.date.startsWith(yr)):LF.show==='alive'?live:LF.show==='gone'?!live:LF.show==='year'?p.planted.startsWith(yr):!p.planted))&&(!bed||bed.has(s))&&(!inAny||!inAny.has(s))}),bw=LF.where!=='all'||['gone','care','nophoto'].includes(LF.show)?[]:D.waiting.filter(p=>(!q||p.name.toLowerCase().includes(q))&&(LF.show==='year'?p.planted.startsWith(yr):LF.show==='nodate'?!p.planted:true));
    const on1=k=>LF.tab==='all'||k===LF.tab;got=base.filter(s=>on1(cur(s).layer));wait=bw.filter(p=>on1(p.layer));
    $('sheet').querySelectorAll('.chip').forEach(b=>{const k=b.dataset.k,n=k==='all'?base.length+bw.length:base.filter(s=>cur(s).layer===k).length+bw.filter(p=>p.layer===k).length;b.textContent=(k==='all'?'All':LAYERS[k][0])+' '+n;b.setAttribute('aria-pressed',k===LF.tab)});
    const name=m=>cur(m[0]).name,first=m=>m.map(s=>cur(s).planted).filter(Boolean).sort(),az=(a,b)=>name(a).localeCompare(name(b)),last=m=>first(m).pop()||'';
    const g=byName(got,s=>cur(s).name).sort(LF.sort==='many'?(a,b)=>b.length-a.length||az(a,b):LF.sort==='new'?(a,b)=>last(b).localeCompare(last(a))||az(a,b):LF.sort==='old'?(a,b)=>(first(a)[0]||'9').localeCompare(first(b)[0]||'9')||az(a,b):az);
    if(LF.sort==='new'||LF.sort==='old')g.forEach(m=>m.sort((x,y)=>{const a=cur(x).planted,b=cur(y).planted;return!a||!b?(a?-1:b?1:0):LF.sort==='new'?b.localeCompare(a):a.localeCompare(b)}));
    const cut=LF.show!=='all'||LF.where!=='all';$('lsN').textContent=(focus?calls(focus.s)+', ':D.sample||!D.name?'':D.name+', ')+(got.length===every.length?amount(got.length,'spot'):got.length+' of '+amount(every.length,'spot'));
    $('lsU').textContent='Sort and filter'+(LF.sort!=='name'||cut?': '+[LF.sort!=='name'?SORTS[LF.sort].toLowerCase():'',LF.show!=='all'?SHOWS[LF.show].toLowerCase():'',LF.where!=='all'?where[LF.where]:''].filter(Boolean).join(', '):'');$('lsC').hidden=!cut&&!q;$('lsA').hidden=!need||LF.show==='care';$('lsA').textContent=need+(need===1?' plant needs':' plants need')+' attention';
    $('lsL').innerHTML=waitRows(wait)+(wait.length&&got.length?'<h2>On the map</h2>':'')+g.map(m=>m.length<2?row(m[0]):'<details class="grp"><summary><i class="dot '+cur(m[0]).layer+tint(cur(m.find(s=>cur(s).status==='alive')||m[0]))+'"></i><span><b>'+esc(name(m))+'</b><span class="small soft">'+m.length+' spots</span>'+why(m)+'</span></summary>'+m.map(row).join('')+'</details>').join('')+(got.length||wait.length?'':LF.show==='care'&&!need?'<p>Nothing needs attention right now.</p>':'<p>Nothing matches.</p>');
    on({care:()=>{LF.show='care';LF.tab='all';list()},go:b=>openSpotOnMap(b.dataset.id),wait:waitOpen,send:()=>listShare({spots:got,waiting:wait}),tab:b=>{LF.tab=b.dataset.k;paint()},clear:()=>{LF.q='';LF.show=LF.where='all';list()}})};
  $('lsQ').oninput=()=>{LF.q=$('lsQ').value;paint()};$('lsS').onchange=()=>{LF.sort=$('lsS').value;paint()};$('lsW').onchange=()=>{LF.show=$('lsW').value;paint()};if($('lsB'))$('lsB').onchange=()=>{LF.where=$('lsB').value;paint()};paint();
  const c=$('sheet').querySelector('.chip[aria-pressed=true]');if(c)c.parentNode.scrollLeft=c.offsetLeft-60}
/* ---------- icon colors ---------- */
const PAINT={'#2b6a3a':'Dark green','#5fa52f':'Leaf green','#b7d433':'Lime','#0b7f73':'Teal','#2aa7c9':'Sky blue','#1f5fd0':'Blue','#3949a8':'Indigo','#7c3aed':'Violet','#8a3b7a':'Plum','#c026d3':'Magenta','#d42d73':'Pink','#f49ac1':'Light pink','#c4321c':'Red','#7f1d1d':'Dark red','#ea6a12':'Orange','#f2b705':'Gold','#fff06a':'Yellow','#9a6a00':'Ochre','#7a4a22':'Brown','#c9a27a':'Tan','#ffffff':'White','#9ca3af':'Light gray','#4b5563':'Gray','#111827':'Black'};
const swatches=v=>'<div class="sws">'+Object.entries(PAINT).map(([c,n])=>'<button type="button" class="sw" data-a="ink" data-c="'+c+'" style="--c:'+c+'" aria-label="'+n+'" aria-pressed="'+(c===v)+'"></button>').join('')+'</div>';
const pressed=v=>$('sheet').querySelectorAll('.sw').forEach(b=>b.setAttribute('aria-pressed',b.dataset.c===v));
const sameKind=n=>D.spots.map(cur).concat(D.waiting).filter(p=>p.name.trim().toLowerCase()===n.trim().toLowerCase()&&p.status!=='died'&&p.status!=='replaced');
function plantColor(s){const p=cur(s),same=sameKind(p.name),back=()=>spotSheet(s.id),set=v=>{(($('inkA')&&$('inkA').checked)?same:[p]).forEach(x=>x.tone=v);save();draw();pressed(v);$('inkI').innerHTML='<i class="dot '+p.layer+tint(p)+'"></i>'};
  sheet('<h1><span id="inkI"><i class="dot '+p.layer+tint(p)+'"></i></span> '+esc(p.name)+'</h1><p class="soft">Pick a color for the map and your list.</p>'+(same.length>1?'<label class="ck"><input id="inkA" type="checkbox" checked>Change all '+same.length+' of them</label>':'')+swatches(p.tone)+'<div class="acts"><button data-a="usual">Usual color</button><button class="go" data-a="ok">Back to plant</button></div>',{close:back,ok:back,ink:b=>set(b.dataset.c),usual:()=>set('')})}
function typeColors(){sheet('<h1>Icon colors</h1><p class="soft">Each type\'s color. A plant with its own color keeps it.</p>'+Object.keys(LAYERS).map(k=>'<button class="row" data-a="ty" data-k="'+k+'"><i class="dot '+k+'"></i><span><b>'+LAYERS[k][0]+'</b></span></button>').join('')+'<div class="acts"><button data-a="reset">Put them all back</button><button class="go" data-a="bk">Back to Layers</button></div>',{close:layers,bk:layers,ty:b=>typeColor(b.dataset.k),reset:()=>{ALL.colors={};save();draw();toast('Type colors are back to normal')}})}
function typeColor(k){const set=v=>{v?ALL.colors[k]=v:delete ALL.colors[k];save();draw();pressed(v)};sheet('<h1><i class="dot '+k+'"></i> '+LAYERS[k][0]+'</h1>'+swatches(ALL.colors[k]||COLOR[k])+'<div class="acts"><button data-a="usual">Usual color</button><button class="go" data-a="bk">Done with '+LAYERS[k][0].toLowerCase()+'</button></div>',{close:typeColors,bk:typeColors,ink:b=>set(b.dataset.c),usual:()=>{set('');pressed(COLOR[k])}})}
/* Plain text, so anyone can read it. They see it and can change it before it goes anywhere. */
function listShare(what){what=what&&what.spots?what:D;const ck=(id,t)=>'<label class="ck"><input id="'+id+'" type="checkbox">'+t+'</label>';
  sheet('<form novalidate><h1>Share plant list</h1><p>Plain text, so anyone can read it without the app. It does not include your location.</p>'+ck('yD','Add planting dates')+ck('yF','Add where they came from')+'<label for="yT">What they will get</label><textarea id="yT" rows="11" spellcheck="false"></textarea><p class="small soft">You can change the text before you send it.</p><div class="acts"><button type="button" data-a="copy">Copy</button><button class="go">Send</button></div></form>',{close:list,copy:()=>copy($('yT').value,'List copied')});
  const make=()=>$('yT').value=C.listText(what,Object.entries(LAYERS).map(([k,v])=>[k,v[0]]),{dates:$('yD').checked,from:$('yF').checked,nice});$('yD').onchange=$('yF').onchange=make;make();
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const t=$('yT').value.trim();if(!t)return toast('The list is empty.');if(N&&N.shareText)N.shareText(t);else copy(t,'List copied')}}
/* ---------- photo choices ---------- */
const PI=new Map(),MDY=()=>Photos.inMaryland(D.home.lat,D.home.lon);
/* Their own pictures come first in every list of photos */
const picks=()=>{const a=D.pics.filter(p=>p.set);return(a.length?[['My pictures',a.map(p=>['own:'+p.id,p.name+(p.date?', '+nice(p.date):'')])]]:[]).concat(Photos.choices(D.home.lat,D.home.lon,info(),nice))};
/* Until the lookup answers, offer the ones that are safe to offer */
const info=()=>PI.get(D)&&PI.get(D).i||{md:MDY()&&D.photo!=='esri',md3:false,md57:false,doq:false,esri:{}};
/* Android shows a frozen copy of the list, so keep it shut until the whole list is ready */
function fillPhotos(el,val){const st=PI.get(D)||{},ready=!!(st.i||st.bad),g=picks(),all=g.flatMap(x=>x[1]).map(x=>x[0]);el.disabled=!ready;
  el.innerHTML=!ready?'<option value="'+esc(val)+'">Finding photos for your property…</option>':(all.includes(val)?'':'<option value="'+esc(val)+'">Photo in use</option>')+g.map(x=>'<optgroup label="'+esc(x[0])+'">'+x[1].map(o=>'<option value="'+o[0]+'">'+esc(o[1])+'</option>').join('')+'</optgroup>').join('');el.value=val;
  lookPhotos()}
/* ---------- the list of map photos: theirs first, then the rest ---------- */
const photoName=id=>{const o=picks().flatMap(x=>x[1]).find(x=>x[0]===id);return o?o[1]:'Photo in use'};
function photoNow(){const b=$('pP');if(!b)return;const st=PI.get(D)||{},ready=!!(st.i||st.bad),val=D.photo;b.querySelector('span').textContent=photoName(val);
  $('pW').textContent=val.startsWith('own:')?'This is your own picture. The regular photo shows around it.':st.i?(Photos.soft(val)?'This one is blurry up close. Zoom out until it makes sense.':val===Photos.clearest(st.i)?'This is the clearest photo of your property.':'Your pictures are in this list too.'):st.bad?'The full list did not load. Close this and open it again to retry.':'This takes a few seconds the first time.';
  $('pC').disabled=!ready||val===Photos.clearest(info());lookPhotos()}
function usePhoto(id){D.photo=id;D.view='photo';if(Photos.soft(id)&&map.getZoom()>18){settled=true;map.setZoom(18,{animate:false})}save();draw()}
function photoList(){const st=PI.get(D)||{},ready=!!(st.i||st.bad),on=id=>D.photo===id?' aria-current="true"':'',tick=id=>D.photo===id?'<b class="use">In use</b>':'',rest=ready?Photos.choices(D.home.lat,D.home.lon,info(),nice):[];
  sheet('<h1>Map photos</h1><div id="pL"><h2>My pictures</h2>'+(D.pics.length?'<p class="small soft">Press and hold one to delete it.</p>':'')+
  D.pics.map((p,i)=>'<div class="prow"><button class="row mine" data-a="own" data-i="'+i+'"'+on('own:'+p.id)+'><i class="thumb"><img src="photo/'+p.id+'.jpg" alt="" loading="lazy" decoding="async" draggable="false"></i><span><b>'+esc(p.name)+'</b><span class="small soft">'+(p.set?(p.date?nice(p.date)+', ':'')+Math.round(p.m/FT)+' ft across':'Not lined up yet')+'</span></span>'+tick('own:'+p.id)+'</button><button class="plain" data-a="ed" data-i="'+i+'" aria-label="Edit '+esc(p.name)+'">Edit</button></div>').join('')+
  '<div class="acts"><button data-a="addpic">Add my own picture</button></div>'+(ready?'':'<p class="soft">Finding photos for your property…</p>')+rest.map(g=>'<h2>'+esc(g[0])+'</h2>'+g[1].map(o=>'<button class="row" data-a="use" data-id="'+o[0]+'"'+on(o[0])+'><span>'+esc(o[1])+'</span>'+tick(o[0])+'</button>').join('')).join('')+'</div>',
  {close:layers,addpic:picAdd,ed:b=>picSheet(D.pics[+b.dataset.i]),own:b=>{const p=D.pics[+b.dataset.i];if(!p.set)return picSheet(p);usePhoto('own:'+p.id);layers()},use:b=>{usePhoto(b.dataset.id);layers()}});
  $('sheet').querySelectorAll('.mine').forEach(b=>hold(b,()=>picDrop(D.pics[+b.dataset.i],photoList)));checkShots();lookPhotos()}
/* Press and hold. Sliding or scrolling calls it off, and the tap that would follow is ignored. */
function hold(b,f){let t=0,x=0,y=0,did=false;const off=()=>clearTimeout(t),tap=b.onclick;b.onclick=e=>{if(did){did=false;return}tap(e)};b.oncontextmenu=e=>{e.preventDefault();return false};
  b.addEventListener('pointerdown',e=>{did=false;x=e.clientX;y=e.clientY;off();t=setTimeout(()=>{if(!b.isConnected)return;did=true;f()},550)});
  b.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-x,e.clientY-y)>12)off()});for(const n of ['pointerup','pointercancel','pointerleave'])b.addEventListener(n,off)}
function picDrop(p,back,stay){sure('Delete '+p.name+'?','It comes out of your map photos. Your plants and drawings are not affected, and the original in your phone\'s gallery is not touched.','Delete',()=>{const k='own:'+p.id;if(LAY[k]){LAY[k].remove();delete LAY[k]}if(D.photo===k)D.photo=p.base;D.pics=D.pics.filter(x=>x!==p);save();draw();photoList();toast('Picture deleted')},stay||back)}
/* A picture of the wrong place comes back as one flat color */
async function hasPicture(home,id){const M=L.CRS.EPSG3857,P=Shade.plane(home),a=M.project(L.latLng(P.from(-60,-60))),b=M.project(L.latLng(P.from(60,60)));
  const r=await fetch('md/'+mdPath(id)+'?bbox='+[a.x,a.y,b.x,b.y].map(v=>v.toFixed(1)).join(',')+'&bboxSR=3857&imageSR=3857&size=48,48&format=jpg&f=image');if(!r.ok)throw 0;
  const bm=await createImageBitmap(await r.blob()),c=document.createElement('canvas');c.width=c.height=48;const g=c.getContext('2d');g.drawImage(bm,0,0);const d=g.getImageData(0,0,48,48).data;let lo=255,hi=0;for(let i=0;i<d.length;i+=4){lo=Math.min(lo,d[i+1]);hi=Math.max(hi,d[i+1])}return hi-lo>14}
/* Older phones lack the short way to give up on a slow answer */
const soonest=ms=>{if(AbortSignal.timeout)return AbortSignal.timeout(ms);const c=new AbortController();setTimeout(()=>c.abort(),ms);return c.signal};
async function lookPhotos(){const who=D,home=who.home,had=PI.get(who);if(had&&(had.i||had.busy||had.bad))return;const key='photos3:'+home.lat.toFixed(4)+','+home.lon.toFixed(4);
  try{const o=JSON.parse(localStorage.getItem(key));if(o&&Date.now()-o.at<(o.part?864e5:2592e6)){PI.set(who,{i:o.i});return refill(who)}}catch(e){}
  PI.set(who,{busy:true});const q='/identify?geometry='+home.lon.toFixed(5)+','+home.lat.toFixed(5)+'&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=1&mapExtent='+[home.lon-.001,home.lat-.001,home.lon+.001,home.lat+.001].map(v=>v.toFixed(5)).join(',')+'&imageDisplay=800,800,96&returnGeometry=false&f=json';
  let failed=0,guessed=false;const i={esri:{}},jobs=[],fetch=u=>window.fetch(u,{signal:soonest(15000)});
  for(const [id,rel] of Photos.WB.concat([['live',Photos.LIVE]]))jobs.push(fetch('meta/World_Imagery_Metadata_'+rel+'/MapServer'+q).then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{if(id==='live'){const b=Photos.best(j);i.esri.live=b.date;i.max=b.max}else i.esri[id]=Photos.taken(j)}).catch(()=>failed++));
  if(Photos.inMaryland(home.lat,home.lon))jobs.push(fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat='+home.lat.toFixed(3)+'&lon='+home.lon.toFixed(3)).then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{const a=j.address||{};i.county=String(a.county||a.city||'').replace(/ County$/,'')}).catch(()=>failed++));
  if(Photos.inMaryland(home.lat,home.lon))for(const id of ['md','md3','md57','doq'])jobs.push(hasPicture(home,id).then(v=>{i[id]=v}).catch(()=>{failed++;guessed=true;i[id]=id==='md'}));
  await Promise.all(jobs);if(failed>=jobs.length){PI.set(who,{bad:true});setTimeout(()=>PI.delete(who),4000);return refill(who)}
  PI.set(who,{i});if(!guessed)try{localStorage.setItem(key,JSON.stringify({at:Date.now(),part:failed>0,i}))}catch(e){}refill(who)}
function refill(who){if(D!==who)return;sharpen();photoNow();if($('pL')){const y=$('sheet').scrollTop;photoList();$('sheet').scrollTop=y}for(const id of ['cA','cB'])if($(id)&&$(id).isConnected&&$(id).options.length){const v=$(id).value;if(v)fillPhotos($(id),v)}}
/* Two photos with a line between them */
function compareMode(){const list=picks();const flat=list.flatMap(x=>x[1]).map(x=>x[0]),spring=(list.find(x=>/bare/.test(x[0]))||[0,[]])[1].map(x=>x[0]);
  let a=spring.length>1?spring[spring.length-1]:flat.filter(x=>x!==D.photo).pop()||'esri',b=D.photo;if(a===b)a=flat.find(x=>x!==b)||(b==='esri'?'wb10':'esri');cmp=[a,b];
  const clip=()=>{if(!cmp)return;const s=map.getSize(),x=s.x*$('cX').value/100,c=photo(cmp[1]).getContainer();$('split').style.left=x+'px';if(!c)return;
    const m=60,q=[[x,-m],[s.x+m,-m],[s.x+m,s.y+m],[x,s.y+m]].map(p=>map.containerPointToLayerPoint(L.point(p[0],p[1])));c.style.clipPath='polygon('+q.map(p=>p.x.toFixed(1)+'px '+p.y.toFixed(1)+'px').join(',')+')';const l=photo(cmp[0]).getContainer();if(l)l.style.clipPath=''};
  const ev='move zoom rotate resize viewreset zoomend';
  const stop=()=>{map.off(ev,clip);for(const k of cmp){const c=photo(k).getContainer();if(c)c.style.clipPath=''}cmp=null;$('cmpbox').hidden=$('split').hidden=true;endMode()};
  const pick=()=>{let x=$('cA').value,y=$('cB').value;if(x===y){if(x===cmp[0]){x=cmp[1];$('cA').value=x}else{y=cmp[0];$('cB').value=y}}cmp=[x,y];draw();clip()};
  setMode('Drag the slider to wipe between the two photos.',[['Swap sides',()=>{cmp=[cmp[1],cmp[0]];$('cA').value=cmp[0];$('cB').value=cmp[1];draw();clip()}],['Done',stop,'go']]);modeBtns.lastChild.dataset.back=1;
  $('cross').hidden=true;$('cmpbox').hidden=$('split').hidden=false;$('cX').value=50;fillPhotos($('cA'),cmp[0]);fillPhotos($('cB'),cmp[1]);$('cA').onchange=$('cB').onchange=pick;$('cX').oninput=clip;resize(map.getCenter());map.on(ev,clip);redo=clip;clip()}
/* ---------- the person's own picture as the map's photo ---------- */
let align=null; /* while lining one up: {stage: 'pic' or 'map' or 'check', base: the photo to match against} */
function picAdd(){if(D.sample)return toast('Set up your property first.');
  sheet('<h1>Add my own picture</h1><p>Use a drone photo, a survey or a landscaper\'s drawing as your map\'s photo. You line it up by matching two points, such as opposite corners of your house or driveway.</p><p><b>What works best:</b> a picture taken straight down, cropped to your property. Use the original file, not a screenshot, if you can.</p><p class="small soft">Use only pictures you took or have permission to use. Google does not allow marking up its satellite pictures. The picture stays on this phone unless you put it in a backup or share it.</p><div class="acts"><button class="go" data-a="pick">Choose a picture</button></div>',{close:photoList,pick:()=>{if(!N||!N.pickPhotos)return toast('This works in the phone app');shut();N.pickPhotos(JSON.stringify({own:1,p:ALL.props.indexOf(D)}))}})}
function picSheet(p){sheet('<form novalidate><h1>'+esc(p.name)+'</h1><div class="big"><img src="photo/'+p.id+'.jpg" alt=""></div><div class="acts"><button type="button" data-a="rm" class="danger">Delete picture</button></div><label for="qN">Name</label><input id="qN" maxlength="60" autocomplete="off" value="'+esc(p.name)+'"><label for="qD">Date taken (optional)</label><input id="qD" type="date" max="'+today()+'" value="'+p.date+'"><p class="err" id="qE" role="alert"></p><div class="acts"><button type="button" data-a="al">'+(p.set?'Line it up again':'Line it up')+'</button><button class="go">'+(p.set?'Save and show it':'Save')+'</button></div></form>',
  {close:photoList,al:()=>picAlign(p),rm:()=>picDrop(p,photoList,()=>picSheet(p))});checkShots();
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const n=$('qN').value.trim(),d=$('qD').value,er=!n?'Give it a name.':$('qD').validity.badInput||(d&&!C.validDay(d))?'That date is not complete.':d>today()?'That date is in the future.':'';if(er)return $('qE').textContent=er;p.name=n;p.date=d;if(p.set){D.photo='own:'+p.id;D.view='photo'}save();draw();p.set?shut():photoList()}}
function picAlign(p){const im=new Image();toast('Opening the picture…');im.onerror=()=>toast('This picture is not on this phone.');im.onload=()=>{$('toast').hidden=true;if(mode)return;
    const ratio=im.naturalHeight/im.naturalWidth,home=Shade.plane(D.home),was={c:map.getCenter(),z:map.getZoom(),b:map.getBearing()},base=ownPic(D.photo)?ownPic(D.photo).base:D.photo;let see={c:was.c,z:Math.max(19,was.z)};
    /* the picture lies flat at the house, at a made-up size, just so points on it can be picked */
    const flat={id:p.id,ratio,lat:D.home.lat,lon:D.home.lon,m:ratio>1?80/ratio:80,turn:0},got=[];let layer=null,found=null;
    const put=q=>{if(layer)layer.remove();layer=q?new Pic(q).addTo(map).setZIndex(9):null},here=()=>home.to(...mid());
    const end=()=>{put(null);align=null;$('fadebox').hidden=true;map.setBearing(was.b);map.setView(was.c,was.z,{animate:false});endMode()},cancel=()=>{end();toast('Your picture is saved in Layers, in the list of photos.')};
    const onPic=n=>{align={stage:'pic',base};map.setBearing(0);setMode(n===1?'This is your picture. Zoom in and put the crosshair on a clear point on the ground, like a corner of your driveway or house.':'Now zoom in on a second point in your picture, as far from the first as you can.',[['Cancel',cancel],['This point',()=>{const q=here();if(Math.abs(q[0])>flat.m/2||Math.abs(q[1])>flat.m*ratio/2)return tell('Keep the crosshair on the picture.');if(n===2&&Math.hypot(q[0]-got[0][0],q[1]-got[0][1])<flat.m*.05)return tell('That is too close to the first point. Pick one farther away.');got[n===1?0:2]=q;onMap(n)},'go']]);
      put(flat);const z=map.getSize();map.setView([flat.lat,flat.lon],Math.floor((19+Math.log2(Math.min(z.x*.94/(flat.m/res()),z.y*.94/(flat.m*ratio/res()))))*4)/4,{animate:false})};
    const res=()=>40075016.7*Math.cos(D.home.lat*Math.PI/180)/2**27;
    const onMap=n=>{align={stage:'map',base};put(null);map.setBearing(was.b);setMode('This is the map. Zoom in and put the crosshair on '+(n===1?'that same point.':'the second point.'),[['Back',()=>onPic(n)],['Same point',()=>{const q=here();if(n===2){if(Math.hypot(q[0]-got[1][0],q[1]-got[1][1])<3)return tell('That is too close to the first point. Slide to the second one.');see={c:map.getCenter(),z:map.getZoom()};got[3]=q;const r=C.match(got[0],got[2],got[1],q),m=flat.m*r.scale;if(!(m>=2&&m<=5000))return tell('Those points do not fit together. Tap Back and try again.');const at=home.from(...r.at);found={id:p.id,ratio,lat:at[0],lon:at[1],m,turn:r.turn};return check()}got[1]=q;see={c:map.getCenter(),z:map.getZoom()};onPic(2)},'go']]);map.setView(see.c,see.z,{animate:false})};
    const check=()=>{align={stage:'check',base};setMode('Does it line up? Your picture is about '+Math.round(found.m/FT)+' ft across.',[['Start over',()=>{$('fadebox').hidden=true;got.length=0;onPic(1)}],['Use it',()=>{const k='own:'+p.id;if(LAY[k]){LAY[k].remove();delete LAY[k]}Object.assign(p,{set:true,base,ratio,lat:found.lat,lon:found.lon,m:found.m,turn:found.turn});D.photo=k;D.view='photo';was.c=map.getCenter();was.z=map.getZoom();end();save();picSheet(p)},'go']]);
      put(found);$('cross').hidden=true;$('fadebox').hidden=false;$('fade').value=70;const f=()=>layer&&layer.setOpacity($('fade').value/100);$('fade').oninput=f;f();const g=map.getCenter();resize(g)};
    onPic(1)};im.src='photo/'+p.id+'.jpg'}
/* Opens the Google Maps app at the middle of the screen */
function seeGoogle(){const c=mid();if(N&&N.googleMaps)N.googleMaps(+c[0].toFixed(6),+c[1].toFixed(6));else toast('This opens Google Maps in the phone app')}
function layers(){sheet('<h1>Layers</h1><div class="acts"><button data-a="bare">Hide everything but the photo</button></div>'+'<h2>Photo to use</h2><p class="small soft" id="pW"></p><button id="pP" data-a="list"><span></span><i>▾</i></button><div class="acts"><button data-a="best" id="pC">Use the clearest photo</button></div><div class="acts"><button data-a="cmp">Compare two photos</button><button data-a="goog">See in Google Maps</button></div>'+'<h2>Show on the map</h2><label class="row"><span><b>Plant names</b><span class="small soft">And barrels, compost and other things you placed</span></span><input type="checkbox" id="lN"'+(ALL.names?' checked':'')+'></label><label class="row"><span><b>Bed names</b><span class="small soft">And mounds, swales and other areas</span></span><input type="checkbox" id="lB"'+(ALL.bedNames?' checked':'')+'></label><label class="row"><span><b>Weather</b><span class="small soft">Temperature outside, with a little rain or snow when it opens</span></span><input type="checkbox" id="lW"'+(ALL.weather?' checked':'')+'></label>'+Object.keys(LAYERS).map(k=>'<label class="row"><i class="dot '+k+'"></i><span>'+LAYERS[k][0]+'</span><input type="checkbox" data-k="'+k+'"'+(show[k]?' checked':'')+'></label>').join('')+'<div class="acts"><button data-a="hues">Change icon colors</button></div>'+
  '<label class="row"><i class="dot canopy ring"></i><span>Plants outside the property line</span><input type="checkbox" data-k="outside"'+(show.outside?' checked':'')+'></label>'+
  '<h2>Border</h2>'+(rings('line').length?hideRow():'<p class="soft">Draw your property line and you can hide everything past it.</p><div class="acts"><button data-a="line">Draw property line</button></div>')+
  '',{line:()=>trace('line'),bare:()=>setBare(true),hues:typeColors,list:photoList,best:()=>{usePhoto(Photos.clearest(info()));photoNow()},cmp:compareMode,goog:seeGoogle});photoNow();wireHide();
  $('lW').onchange=()=>{ALL.weather=$('lW').checked;save();Fun.weather()};$('lB').onchange=()=>{ALL.bedNames=$('lB').checked;save();draw()};$('lN').onchange=()=>{ALL.names=$('lN').checked;save();draw()};
  $('sheet').querySelectorAll('[data-k]').forEach(c=>c.onchange=()=>{show[c.dataset.k]=c.checked;draw()})}

/* ---------- ground heights ---------- */
const GR=new Map(),ground=()=>GR.get(D)&&GR.get(D).g||null;
/* Everything placed near the house, in metres from it */
function placed(){const P=Shade.plane(D.home);return D.shapes.flatMap(s=>s.pts).concat(D.spots.map(s=>[s.lat,s.lon])).map(p=>P.to(p[0],p[1])).filter(p=>Math.hypot(p[0],p[1])<450).concat([[0,0]])}
async function heights(home,cx,cy,side,n){const P=Shade.plane(home),h=side/2,M=L.CRS.EPSG3857,a=M.project(L.latLng(P.from(cx-h,cy-h))),b=M.project(L.latLng(P.from(cx+h,cy+h)));
  const r=await fetch('elev?bbox='+[a.x,a.y,b.x,b.y].map(v=>v.toFixed(2)).join(',')+'&bboxSR=3857&imageSR=3857&size='+n+','+n+'&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image');if(!r.ok)throw new Error(r.status);
  const im=await(await GeoTIFF.fromArrayBuffer(await r.arrayBuffer())).getImage(),z=Float32Array.from((await im.readRasters())[0]);if(z.length!==n*n)throw new Error('size');
  const real=v=>v>-500&&v<9000,good=z.filter(real);if(good.length<z.length*.98)throw new Error('none');const m=good.sort()[good.length>>1];return z.map(v=>real(v)?v:m)}
/* Downloaded once per property and kept; fetched again only if something is placed near the edge */
async function getGround(retry){const who=D,old=GR.get(who);if(old&&(old.busy||(!retry&&old.msg)))return;
  const pts=placed(),covers=g=>pts.every(p=>g.has(p[0],p[1],25)),key='ground1:'+who.home.lat.toFixed(5)+','+who.home.lon.toFixed(5);if(old&&old.g&&covers(old.g))return;
  const tell=()=>{if(D!==who)return;if(redo)redo();else if(openSpot&&!$('sheet').hidden){const y=$('sheet').scrollTop;spotSheet(openSpot);$('sheet').scrollTop=y}};
  try{const t=localStorage.getItem(key);if(t){const g=Ground.unpack(t);if(covers(g)){GR.set(who,{g});return tell()}}}catch(e){}
  GR.set(who,{g:old&&old.g,busy:true});tell();
  try{const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),side=Math.max(x1-x0,y1-y0)+200,cx=(x0+x1)/2,cy=(y0+y1)/2,n=200;
    const z=await heights(who.home,cx,cy,side,n);let g=Ground.make(z,n,side/n,cx-side/2,cy+side/2);
    try{const far=await heights(who.home,0,0,3000,128);g=Ground.make(z,n,side/n,g.x0,g.y1,Ground.skyline(far,128,3000/128,g.at(0,0),side*.71))}catch(e){}
    GR.set(who,{g});const t=Ground.pack(g);try{localStorage.setItem(key,t)}catch(e){Object.keys(localStorage).filter(k=>k.startsWith('ground1:')).forEach(k=>localStorage.removeItem(k));try{localStorage.setItem(key,t)}catch(_){}}
  }catch(e){GR.set(who,{g:old&&old.g,msg:e.message==='none'?'There are no ground heights for this place. They cover the United States.':'Ground heights did not load.'})}
  tell()}
const ftOff=m=>{const f=Math.round(Math.abs(m)/FT);return f<1?'Level with your house':f+(f===1?' foot ':' feet ')+(m<0?'below':'above')+' your house'};
const tilt=s=>s.pct<2?'nearly flat':Math.round(s.pct)+'% slope facing '+Ground.way(s.faces);
function slopeLine(s){const G=ground();if(!G)return'';const [x,y]=Shade.plane(D.home).to(s.lat,s.lon);if(!G.has(x,y,3))return'';return'<p>Ground: <b>'+tilt(G.slope(x,y))+'</b>. '+ftOff(G.at(x,y)-G.at(0,0))+'.</p>'}
/* A picture laid over the map; paintCell gives [r,g,b,alpha] for a point in metres */
function raster(x0,y1,w,h,cell,paintCell){const P=Shade.plane(D.home),nx=Math.max(1,Math.round(w/cell)),ny=Math.max(1,Math.round(h/cell)),cv=document.createElement('canvas');cv.width=nx;cv.height=ny;const g=cv.getContext('2d'),im=g.createImageData(nx,ny);
  for(let j=0,k=0;j<ny;j++)for(let i=0;i<nx;i++,k+=4){const c=paintCell(x0+(i+.5)*w/nx,y1-(j+.5)*h/ny);if(c){im.data[k]=c[0];im.data[k+1]=c[1];im.data[k+2]=c[2];im.data[k+3]=c[3]}}g.putImageData(im,0,0);return{cv,box:[P.from(x0,y1-h),P.from(x0+w,y1)]}}
function waterMode(){
  const P=Shade.plane(D.home);let lines=true,W=null,of=null,img=null,step=1,wait=0,view='';
  const here=()=>{const G=ground();if(!G||!W)return;const c=map.getCenter(),[x,y]=P.to(c.lat,c.lng);if(!G.has(x,y,2)){modeText.textContent='Slide back toward your property.';$('sHere').textContent='';return}
    const i=Math.floor((x-G.x0)/G.cell),j=Math.floor((G.y1-y)/G.cell);let a=0,p=0;for(let q=-1;q<2;q++)for(let r=-1;r<2;r++){const k=Math.max(0,Math.min(G.n-1,j+q))*G.n+Math.max(0,Math.min(G.n-1,i+r));a=Math.max(a,W.area[k]);p=Math.max(p,W.pool[k])}
    const sq=a/FT/FT,nice=sq<1000?Math.round(sq/50)*50:Math.round(sq/500)*500,s=tilt(G.slope(x,y));modeText.textContent=s[0].toUpperCase()+s.slice(1)+'. '+ftOff(G.at(x,y)-G.at(0,0))+'.';
    $('sHere').textContent=p>.1?'Low spot. Water could sit here up to '+(p/FT<1?Math.round(p/FT*12)+' inches':(p/FT).toFixed(1)+' feet')+' deep before it spills over.':sq<600?'Little water runs through here.':'About '+nice.toLocaleString('en-US')+' square feet of ground drains through here. An inch of hard rain could bring up to '+(Math.round(nice*.623/100)*100).toLocaleString('en-US')+' gallons.'};
  const paint=()=>{const S=GR.get(D)||{},G=S.g,b=modeBtns.children[0];if(!G){gShade.clearLayers();modeText.textContent=S.msg||'Getting ground heights…';$('sHere').textContent=S.msg?'':'This happens once for each property.';b.textContent=S.msg?'Try again':'Hide contours';return}
    b.textContent=lines?'Hide contours':'Show contours';
    if(of!==G){of=G;W=Ground.water(G);img=null}const id=D.view+lines;if(!img||view!==id){view=id;img=picture(G)}
    gShade.clearLayers();L.imageOverlay(img,[P.from(G.x0,G.y1-G.n*G.cell),P.from(G.x0+G.n*G.cell,G.y1)],{pane:'heat',interactive:false,alt:'Water flow'}).addTo(gShade);here()};
  const picture=G=>{const n=G.n,K=5,photo=D.view==='photo',r=raster(G.x0,G.y1,n*G.cell,n*G.cell,G.cell,(x,y)=>{const k=Math.min(n-1,Math.floor((G.y1-y)/G.cell))*n+Math.min(n-1,Math.floor((x-G.x0)/G.cell));if(W.pool[k]>.1)return[20,120,120,150];const t=(Math.log10(W.area[k])-2.15)/1.3;return t>0?[photo?70:25,photo?170:105,photo?255:185,Math.min(1,t)*225]:null});
    const cv=document.createElement('canvas');cv.width=cv.height=n*K;const g=cv.getContext('2d');g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(r.cv,0,0,n*K,n*K);
    const lvl=(G.hi-G.lo)/FT;step=[1,2,5,10,20,50,100].find(s=>lvl/s<=28)||200;
    if(lines){const z=Float64Array.from(W.smooth,v=>v/FT);for(const heavy of [false,true]){g.beginPath();for(const s of Ground.contours(z,n,step,60000))if((s[4]%5===0)===heavy){g.moveTo((s[0]+.5)*K,(s[1]+.5)*K);g.lineTo((s[2]+.5)*K,(s[3]+.5)*K)}g.strokeStyle=photo?'rgba(255,226,170,.85)':'rgba(120,72,28,.7)';g.lineWidth=heavy?2.4:1.1;g.stroke()}}
    g.fillStyle=photo?'#fff':'#17466b';for(let j=10;j<n;j+=14)for(let i=10;i<n;i+=14){const s=G.slope(G.x0+(i+.5)*G.cell,G.y1-(j+.5)*G.cell);if(s.pct<2)continue;g.save();g.translate((i+.5)*K,(j+.5)*K);g.rotate(s.faces*Math.PI/180);g.beginPath();g.moveTo(0,-11);g.lineTo(4.5,7);g.lineTo(0,4);g.lineTo(-4.5,7);g.fill();g.restore()}
    return cv.toDataURL()};
  const moved=()=>{clearTimeout(wait);wait=setTimeout(here,40)};
  setMode('',[['Hide contours',()=>{const S=GR.get(D);if(S&&!S.g){if(S.msg)getGround(true);return}lines=!lines;paint()}],['What is this?',()=>toast('Blue is where rain runs together. Teal is a low spot. Arrows point downhill. Each brown line stays level'+(ground()?', '+step+(step===1?' foot':' feet')+' of height apart':'')+'. A swale is dug along a line.')],['Done',()=>{map.off('move',moved);clearTimeout(wait);endMode()},'go']]);
  modeBtns.lastChild.dataset.back=1;$('sunbox').hidden=false;$('sunbox').classList.add('only');redo=paint;const c=map.getCenter();paint();resize(c);map.on('move',moved);getGround(true)}

/* ---------- sun and shade ---------- */
const SM=['January','February','March','April','May','June','July','August','September','October','November','December'];
const clock=d=>d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}),HOUR=h=>(Math.round(h*10)/10).toFixed(1).replace('.0','');
const midMonth=m=>new Date(new Date().getFullYear(),m,21,12);
/* What the plant's own spot gets, not counting its own shade */
function sunLine(s){const day=midMonth(D.home.lat<0?11:5),P=Shade.plane(D.home),[x,y]=P.to(s.lat,s.lon),G=ground(),h=Shade.hours(Shade.casters(D,G),x,y,Shade.track(day,D.home,10),10,true,s.id,G);
  return'<p>Sun in '+SM[day.getMonth()]+': <b>about '+HOUR(h)+' hours a day</b> ('+Shade.kind(h)+')</p>'+slopeLine(s)}
function sunMode(){
  let G=ground(),cs=Shade.casters(D,G);const P=Shade.plane(D.home),STEP=10,guess=D.spots.filter(s=>cur(s).status==='alive'&&cur(s).layer==='canopy'&&!cur(s).height).length;
  let at=new Date(),tr,heat=false,timer=0,raf=0,wait=0;
  const stopPlay=()=>{clearInterval(timer);timer=0;const b=modeBtns.querySelector('[data-play]');if(b)b.textContent='Play the day'};
  const day=()=>{tr=Shade.track(at,D.home,STEP);$('sM').value=at.getMonth();$('sMl').textContent=at.getDate()===21?SM[at.getMonth()]:SM[at.getMonth()].slice(0,3)+' '+at.getDate();
    if(tr.length){$('sT').min=Math.max(0,tr[0].m);$('sT').max=Math.min(1439,tr[tr.length-1].m)}};
  const here=()=>{const c=map.getCenter(),[x,y]=P.to(c.lat,c.lng),h=Shade.hours(cs,x,y,tr,STEP,Shade.leafy(at,D.home.lat),null,G);
    modeText.textContent=rings('house').some(r=>C.inside([c.lat,c.lng],r))?'The crosshair is on a building.':'At the crosshair: '+HOUR(h)+' hours of sun a day, '+Shade.kind(h)};
  const paint=()=>{raf=0;gShade.clearLayers();$('sTl').textContent=clock(at);$('sT').value=at.getHours()*60+at.getMinutes();here();
    if(heat)return heatMap();const s=Shade.sun(at,D.home.lat,D.home.lon);
    if(s.el<3){$('sHere').textContent='The sun is down or too low at this time. Slide the time to see shade.';return}
    note();if(G){const leaf=Shade.leafy(at,D.home.lat),p=placed(),xs=p.map(q=>q[0]),ys=p.map(q=>q[1]),x0=Math.min(...xs)-30,x1=Math.max(...xs)+30,y0=Math.min(...ys)-30,y1=Math.max(...ys)+30;
      const r=raster(x0,y1,x1-x0,y1-y0,Math.max(.4,Math.max(x1-x0,y1-y0)/200),(x,y)=>{const k=Shade.light(cs,x,y,s.az,s.el,leaf,null,G);return k<1?[15,26,51,k?40:115]:null});L.imageOverlay(r.cv.toDataURL(),r.box,{pane:'heat',interactive:false,alt:'Shade'}).addTo(gShade);return}
    for(const q of Shade.shadows(cs,D.home,s.az,s.el,Shade.leafy(at,D.home.lat)))L.polygon(q.pts,{renderer:q.thin?thinR:shadeR,pane:q.thin?'thin':'shade',color:'#0f1a33',weight:1,fillColor:'#0f1a33',fillOpacity:1,interactive:false,smoothFactor:0}).addTo(gShade)};
  const note=()=>{$('sHere').textContent=!cs.length?'Nothing here casts shade yet. Add trees or trace your house.':guess?guess+(guess===1?' tree is using a guessed height.':' trees are using guessed heights.')+' Set the real ones with Edit.':'Slide the map to check another spot.';const S=GR.get(D)||{};if(!S.g)$('sHere').textContent+=S.msg?' '+S.msg+' Assuming flat ground.':' Getting the slope of your ground…'};
  /* Adds up a whole day of sun for a grid of points inside the border */
  const heatMap=()=>{note();const line=rings('line'),box=L.latLngBounds(line.length?line.flat():[P.from(-35,-35),P.from(35,35)]),a=P.to(box.getSouth(),box.getWest()),b=P.to(box.getNorth(),box.getEast()),w=b[0]-a[0],h=b[1]-a[1],cell=Math.max(.6,Math.max(w,h)/80),nx=Math.max(1,Math.ceil(w/cell)),ny=Math.max(1,Math.ceil(h/cell));
    const big=6,cv=document.createElement('canvas');cv.width=nx*big;cv.height=ny*big;const g=cv.getContext('2d'),leaf=Shade.leafy(at,D.home.lat),t2=Shade.track(at,D.home,20),LR=line.map(r=>r.map(p=>P.to(p[0],p[1]))),HR=rings('house').map(r=>r.map(p=>P.to(p[0],p[1])));
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const x=a[0]+(i+.5)*w/nx,y=b[1]-(j+.5)*h/ny;if((LR.length&&!LR.some(r=>Shade.within(x,y,r)))||HR.some(r=>Shade.within(x,y,r)))continue;const v=Shade.hours(cs,x,y,t2,20,leaf,null,G);g.fillStyle=v>=6?'#f4c430':v>=3?'#6fae8f':'#2d3a6b';g.fillRect(i*big,j*big,big,big)}
    L.imageOverlay(cv.toDataURL(),box,{pane:'heat',opacity:.72,interactive:false,alt:'Hours of sun'}).addTo(gShade)};
  const soon=()=>{if(!raf)raf=requestAnimationFrame(paint)},moved=()=>{clearTimeout(wait);wait=setTimeout(here,60)};
  const done=()=>{stopPlay();clearTimeout(wait);if(raf)cancelAnimationFrame(raf);map.off('move',moved);endMode()};
  setMode('',[['Now',()=>{stopPlay();setHeat(false);at=new Date();day();soon()}],['Play the day',b=>{if(timer)return stopPlay();setHeat(false);if(!tr.length)return;let m=tr[0].m;const end=tr[tr.length-1].m;b.textContent='Stop';timer=setInterval(()=>{at=new Date(at.getFullYear(),at.getMonth(),at.getDate(),0,m);soon();m+=10;if(m>end)stopPlay()},90)}],['Sun map',()=>{stopPlay();setHeat(!heat);if(tr.length)soon()}],['Done',done,'go']]);
  const setHeat=v=>{heat=v;$('sTr').hidden=v;$('legend').hidden=!v;modeBtns.children[2].textContent=v?'Shade view':'Sun map'};
  modeBtns.children[1].dataset.play=1;modeBtns.lastChild.dataset.back=1;setHeat(false);
  $('sM').oninput=()=>{stopPlay();const m=at.getHours()*60+at.getMinutes();at=new Date(at.getFullYear(),+$('sM').value,21,0,m);day();if(tr.length){const k=Math.min(Math.max(m,tr[0].m),tr[tr.length-1].m);at=new Date(at.getFullYear(),at.getMonth(),21,0,k)}soon()};
  $('sT').oninput=()=>{stopPlay();at=new Date(at.getFullYear(),at.getMonth(),at.getDate(),0,+$('sT').value);soon()};
  day();if(Shade.sun(at,D.home.lat,D.home.lon).el<4){at=new Date(at.getFullYear(),at.getMonth(),at.getDate(),12);}
  $('sunbox').hidden=false;$('sunbox').classList.remove('only');const c=map.getCenter();redo=()=>{const n=ground();if(n!==G){G=n;cs=Shade.casters(D,G)}soon()};paint();resize(c);map.on('move',moved);getGround(true)}

/* ---------- drawing the property ---------- */
const hideRow=()=>'<label class="row"><span><b>Hide everything outside</b><span class="small soft">'+(rings('outer').length?'Cuts off at your shade tree border':'Cuts off at your property line')+'</span></span><input type="checkbox" id="hO"'+(D.hide?' checked':'')+'></label>';
function wireHide(){if($('hO'))$('hO').onchange=()=>{D.hide=$('hO').checked;save();draw()}}
function shadeBorder(){const L0=rings('line');if(!L0.length)return trace('outer');
  sheet('<form novalidate><h1>Shade tree border</h1><p>This is a second border around your property line, for big trees next door that shade you.</p><label for="gF">How far past your line, in feet</label><input id="gF" type="number" inputmode="decimal" min="5" max="500" value="50"><p class="small soft">You can drag the corners in or out afterwards.</p><p class="err" id="gX" role="alert"></p><div class="acts"><button type="button" data-a="own">Trace it myself</button><button class="go">Make it</button></div></form>',{own:()=>trace('outer')});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const f=parseFloat($('gF').value);if(!(f>=5&&f<=500))return $('gX').textContent='Pick a distance from 5 to 500 feet.';
    const big=L0.slice().sort((a,b)=>C.reach(b)-C.reach(a))[0],p=C.grow(big,f);if(!p)return $('gX').textContent='That did not work with this property line. Tap Trace it myself.';
    const s={id:C.uid(),type:'outer',pts:p};D.shapes.push(s);save();draw();editShape(s)}}
function outline(){sheet('<h1>Draw the property</h1><p>Trace things on the photo once. They become your clean map.</p>'+Object.keys(SHAPES).filter(k=>!PERMA.includes(k)).map(k=>'<button class="row" data-a="t" data-k="'+k+'"><span><b>'+SHAPES[k][0]+'</b></span></button>').join('')+'<button class="row" data-a="bar"><span><b>Rain barrel</b></span></button><button class="row" data-a="perma"><span><b>Permaculture</b><span class="small soft">Swales, mounds, herb spirals and more</span></span></button>'+
  (D.shapes.length||D.barrels.length||D.things.length?'<h2>Already there</h2>'+D.things.map(thingRow).join('')+D.barrels.map(b=>'<button class="row" data-a="bo" data-id="'+b.id+'"><span><b>Rain barrel</b><span class="small soft">'+gal(b.gal)+' gallons</span></span></button>').join('')+D.shapes.map(s=>'<button class="row" data-a="ed" data-id="'+s.id+'"><span><b>'+esc(calls(s))+'</b><span class="small soft">'+size(s)+'</span></span></button>').join(''):''),
  {perma,th:thingOpen,bar:barrelAdd,bo:b=>barrelSheet(D.barrels.find(x=>x.id===b.dataset.id)),t:b=>b.dataset.k==='outer'?shadeBorder():b.dataset.k==='pond'?ovalStart('pond'):trace(b.dataset.k),ed:b=>shapeSheet(D.shapes.find(x=>x.id===b.dataset.id))})}
/* ---------- permaculture ---------- */
const thingRow=t=>'<button class="row" data-a="th" data-id="'+t.id+'"><i class="dot thing" style="--c:'+THINGS[t.kind][2]+'"></i><span><b>'+esc(t.name)+'</b><span class="small soft">'+t.width+' ft wide</span></span></button>',thingOpen=b=>thingSheet(D.things.find(x=>x.id===b.dataset.id));
function perma(){const mine=D.shapes.filter(s=>PERMA.includes(s.type)),say={swale:'Finds the level line for you',berm:'Trace along the top',hugel:'Start with an oval',rgarden:'Start with an oval',zone:'Trace around the planting'};
  sheet('<h1>Permaculture</h1><h2>Shape of the land</h2>'+PERMA.map(k=>'<button class="row" data-a="t" data-k="'+k+'"><span><b>'+SHAPES[k][0]+'</b><span class="small soft">'+say[k]+'</span></span></button>').join('')+
  '<h2>Things to place</h2>'+Object.keys(THINGS).map(k=>'<button class="row" data-a="add" data-k="'+k+'"><i class="dot thing" style="--c:'+THINGS[k][2]+'"></i><span><b>'+THINGS[k][0]+'</b>'+(k==='other'?'<span class="small soft">Worm bin, arbor, fire pit: you name it</span>':'')+'</span></button>').join('')+
  (mine.length||D.things.length?'<h2>Already there</h2>'+D.things.map(thingRow).join('')+mine.map(s=>'<button class="row" data-a="ed" data-id="'+s.id+'"><span><b>'+esc(calls(s))+'</b><span class="small soft">'+size(s)+'</span></span></button>').join(''):''),
  {t:b=>b.dataset.k==='swale'?swaleStart():OVAL[b.dataset.k]?ovalStart(b.dataset.k):trace(b.dataset.k),add:b=>thingAdd(b.dataset.k),th:thingOpen,ed:b=>shapeSheet(D.shapes.find(x=>x.id===b.dataset.id))})}
function thingAdd(kind){setMode('Slide the map until the crosshair is on the middle of it.',[['Cancel',endMode],['Put it here',()=>{const at=mid();endMode();thingForm({id:C.uid(),kind,lat:at[0],lon:at[1],name:kind==='other'?'':THINGS[kind][0],width:THINGS[kind][1],built:'',note:''},true)},'go']])}
function thingForm(t,add){
  sheet('<form novalidate><h1>'+(add?'Add: ':'Edit: ')+THINGS[t.kind][0].toLowerCase()+'</h1><label for="obN">Name</label><input id="obN" maxlength="80" autocomplete="off" placeholder="Worm bin" value="'+esc(t.name)+'"><label for="obW">Width in feet</label><input id="obW" type="number" inputmode="decimal" min="0.5" max="200" step="0.5" value="'+t.width+'"><label for="obB">Date built (optional)</label><input id="obB" type="date" max="'+today()+'" value="'+t.built+'"><label for="obT">Notes (optional)</label><textarea id="obT" rows="3" maxlength="1000">'+esc(t.note)+'</textarea><p class="err" id="obE" role="alert"></p><div class="acts"><button type="button" data-a="no">Cancel</button><button class="go">Save</button></div></form>',{no:()=>add?shut():thingSheet(t)});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const n=$('obN').value.trim(),w=parseFloat($('obW').value),b=$('obB').value,er=!n?'Give it a name.':!(w>=.5&&w<=200)?'Width should be between 0.5 and 200 feet.':$('obB').validity.badInput||(b&&!C.validDay(b))?'That date is not complete.':b>today()?'That date is in the future.':'';if(er)return $('obE').textContent=er;
    Object.assign(t,{name:n,width:w,built:b,note:$('obT').value.trim()});if(add){D.things.push(t);if(D.hide&&rings('line').length&&!within(t,rings(...BORDER)))D.hide=false}save();draw();thingSheet(t)}}
function thingSheet(t){setTimeout(Fun.pile,0);sheet('<h1>'+esc(t.name)+'</h1><p class="soft">'+(t.name!==THINGS[t.kind][0]&&t.kind!=='other'?THINGS[t.kind][0]+', ':'')+t.width+' ft wide'+(t.built?', built '+nice(t.built):'')+'</p>'+(t.note?'<p>'+esc(t.note)+'</p>':'')+(t.kind==='compost'?Fun.PILE:'')+'<div class="acts"><button data-a="ed">Edit</button><button data-a="mv">Move</button><button data-a="rm" class="danger">Remove</button></div>',
  {ed:()=>thingForm(t),mv:()=>{map.setView([t.lat,t.lon],Math.max(map.getZoom(),20),{animate:false});setMode('Slide the map to where '+t.name+' should be.',[['Cancel',endMode],['Put it here',()=>{[t.lat,t.lon]=mid();save();endMode();toast('Moved')},'go']])},
   rm:()=>sure('Remove '+t.name+'?','Your plants are not affected.','Remove',()=>{D.things=D.things.filter(x=>x!==t);save();draw();shut()},()=>thingSheet(t))})}
/* A swale only works if it is level, so follow the ground heights at one elevation */
function swaleStart(){sheet('<h1>Swale</h1><p>A swale is a shallow ditch that runs level across a slope, so rain soaks in instead of running off.</p><div class="acts"><button data-a="find" class="go">Find a level line for me</button></div><p class="small soft">For a new one. Uses the ground heights for your property.</p><div class="acts"><button data-a="own">Trace one I already have</button></div>',{own:()=>trace('swale'),find:levelLine});getGround()}
function levelLine(){let len=60,pts=null;const P=Shade.plane(D.home);
  const paint=()=>{gDraft.clearLayers();const G=ground();pts=null;const go=modeBtns.lastChild;if(!G){go.disabled=true;const g=GR.get(D);return tell(g&&g.msg?g.msg+' You can still trace a swale yourself.':'Getting the ground heights…')}
    const [x,y]=P.to(...mid()),q=Ground.level(G,x,y,len*FT);go.disabled=!q;if(!q)return tell(G.has(x,y,5)?'Too flat here to tell which way is level. Slide to more of a slope.':'This is past the area with ground heights.');
    pts=q.map(p=>P.from(p[0],p[1]));L.polyline(pts,{smoothFactor:0,color:'#ff6a1f',weight:5,interactive:false}).addTo(gDraft);const n=Math.round(pts.reduce((t,p,i)=>i?t+feet(pts[i-1],p):0,0));tell('Slide to where the swale should run. This level line is '+n+' ft long'+(n<len-4?', as far as it could follow':'')+'.')};
  const stop=()=>{map.off('move',paint);endMode()};if(map.getZoom()<19.5)map.setZoom(19.5,{animate:false});
  setMode('Slide to where the swale should run.',[['Cancel',stop],['Shorter',()=>{len=Math.max(10,len-10);paint()}],['Longer',()=>{len=Math.min(600,len+10);paint()}],['Put it here',()=>{if(!pts)return;const s={id:C.uid(),type:'swale',round:false,height:0,pts};D.shapes.push(s);stop();save();if(D.hide&&hiding()&&!within({lat:pts[0][0],lon:pts[0][1]},rings(...BORDER))){D.hide=false;save()}draw();shapeSheet(s)},'go']]);redo=paint;map.on('move',paint);paint();getGround(true)}
/* What the card says about a swale or rain garden */
function landNote(s){let h='';const P=Shade.plane(D.home);
  if(s.type==='swale'){const G=ground(),a=G&&Ground.along(G,s.pts.map(p=>P.to(p[0],p[1])));
    if(a){const inch=Math.round(a.diff/.0254),big=inch>6,w=Ground.way((Math.atan2(a.lo.x-a.hi.x,a.lo.y-a.hi.y)*180/Math.PI+360)%360);h+='<p>'+(big?'<b>Not level.</b> It drops about '+(inch<24?inch+' inches':(inch/12).toFixed(1)+' ft')+', low toward the '+w+'. Water would collect at that end.':'<b>Close to level</b> on the height map.')+'</p>'}
    else h+='<p class="soft">Ground heights are not available for this line, so the app cannot check whether it is level.</p>';
    h+='<p class="small soft">The height map can be off by several inches. Before digging, stake the line with a level, and call 811 to have buried lines marked.</p>'}
  if(s.type==='swale'||s.type==='rgarden'){const q=ring(s).map(p=>P.to(p[0],p[1])),n=q.length,seg=(p,a,b)=>{const u=b[0]-a[0],v=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*u+(p[1]-a[1])*v)/(u*u+v*v||1)));return Math.hypot(p[0]-a[0]-t*u,p[1]-a[1]-t*v)};let d=1e9;
    for(const b of D.shapes)if(b.type==='house'){const r=b.pts.map(p=>P.to(p[0],p[1]));for(let i=0;i<(SHAPES[s.type][1]?n:n-1);i++)for(let j=0;j<r.length;j++){const A=q[i],B=q[(i+1)%n],E=r[j],F=r[(j+1)%r.length];d=Math.min(d,seg(A,E,F),seg(B,E,F),seg(E,A,B),seg(F,A,B))}if(q.some(p=>C.inside(p,r)))d=0}
    if(d<10*FT)h+='<p><b>This is within 10 feet of a building.</b> Water soaking in that close can reach the foundation.</p>'}
  return h}
/* ---------- rain barrels ---------- */
const gal=n=>Math.round(n>=1000?n/50:n>=100?n/5:n)*(n>=1000?50:n>=100?5:1),commas=n=>gal(n).toLocaleString('en-US');
/* A downspout usually drains about half of one building, so start there */
function roofGuess(at){const P=Shade.plane(D.home),[x,y]=P.to(at[0],at[1]);let best=null,bd=1e9;for(const s of D.shapes)if(s.type==='house'||s.type==='green')for(const q of s.pts){const a=P.to(q[0],q[1]),d=Math.hypot(a[0]-x,a[1]-y);if(d<bd){bd=d;best=s}}
  return best?{area:Math.max(10,Math.round(C.span(best.pts).area/2/10)*10),whole:Math.round(C.span(best.pts).area/10)*10,name:best.type==='green'?'greenhouse':'building'}:null}
function barrelAdd(){setMode('Slide the map until the crosshair is on the barrel.',[['Cancel',endMode],['Put it here',()=>{const at=mid(),g=roofGuess(at);endMode();barrelForm({id:C.uid(),lat:at[0],lon:at[1],gal:55,area:g?g.area:300,level:null},true)},'go']])}
function barrelForm(b,add){const g=roofGuess([b.lat,b.lon]);
  sheet('<form novalidate><h1>Rain barrel</h1><label for="bG">Size in gallons</label><input id="bG" type="number" inputmode="decimal" min="1" max="20000" value="'+b.gal+'"><p class="small soft">For barrels linked together, enter the total.</p><label for="bA">Roof that drains into it, in square feet</label><input id="bA" type="number" inputmode="decimal" min="1" max="50000" value="'+b.area+'"><p class="small soft">'+(g?'The nearest '+g.name+' covers about '+g.whole.toLocaleString('en-US')+' square feet. One downspout usually drains a quarter to a half of that.':'Trace your house and the app can suggest this for you.')+'</p><p class="err" id="bE" role="alert"></p><div class="acts"><button type="button" data-a="no">Cancel</button><button class="go">Save</button></div></form>',{no:()=>add?shut():barrelSheet(b)});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const n=parseFloat($('bG').value),a=parseFloat($('bA').value);if(!(n>=1&&n<=20000))return $('bE').textContent='Size should be between 1 and 20,000 gallons.';if(!(a>=1&&a<=50000))return $('bE').textContent='Roof area should be between 1 and 50,000 square feet.';
    b.gal=n;b.area=a;if(add){D.barrels.push(b);if(D.hide&&rings('line').length&&!within(b,rings(...BORDER)))D.hide=false}save();draw();barrelSheet(b)}}
function barrelSheet(b){const c=C.barrel(b,D.rain),set=n=>{b.level={date:today(),gal:n};save();barrelSheet(b)};
  sheet('<h1>Rain barrel</h1><p class="soft">'+commas(b.gal)+' gallons, fed by about '+b.area.toLocaleString('en-US')+' square feet of roof</p>'+
  (c.now===null?'<p>Tap one of these and the app will track about how much is in it from the rain.</p>':'<p>Probably about <b>'+commas(c.now)+' of '+commas(b.gal)+' gallons</b> in it now.</p><div class="gauge"><i style="width:'+Math.round(c.now/b.gal*100)+'%"></i></div>')+
  '<div class="acts"><button data-a="mt">It is empty</button><button data-a="half">About half</button><button data-a="full">It is full</button></div>'+
  '<p>About <b>'+(c.fill<.1?'a tenth of an inch':c.fill.toFixed(1)+(c.fill<1.05&&c.fill>=.95?' inch':' inches'))+' of rain</b> fills it from empty.</p>'+(c.month===null?'':'<p>The last 30 days sent about '+commas(c.month)+' gallons its way'+(c.month>b.gal*1.5?', so a bigger or second barrel would have caught more':'')+'.</p>')+
  '<p class="small soft">Estimated from your area\'s rain. It does not know when you use water, so tap a level after you do. Snow counts when it falls, not when it melts.</p>'+
  '<div class="acts"><button data-a="ed">Edit</button><button data-a="mv">Move</button><button data-a="rm" class="danger">Remove</button></div>',
  {mt:()=>set(0),half:()=>set(b.gal/2),full:()=>set(b.gal),ed:()=>barrelForm(b),mv:()=>{map.setView([b.lat,b.lon],Math.max(map.getZoom(),20),{animate:false});setMode('Slide the map to where the barrel should be.',[['Cancel',endMode],['Put it here',()=>{[b.lat,b.lon]=mid();save();endMode();toast('Moved')},'go']])},
   rm:()=>sure('Remove this rain barrel?','Nothing else on the map is affected.','Remove',()=>{D.barrels=D.barrels.filter(x=>x!==b);save();draw();shut()},()=>barrelSheet(b))})}

/* Ponds and mounds are roughly oval, so start from one and pull it into shape */
function ovalStart(type){sheet('<form novalidate><h1>'+SHAPES[type][0]+'</h1><p>Start with an oval about the right size. You can pull it into shape afterwards.</p><div class="two"><div><label for="oL">Length in feet</label><input id="oL" type="number" inputmode="decimal" min="2" max="2000" value="'+OVAL[type][0]+'"></div><div><label for="oW">Width in feet</label><input id="oW" type="number" inputmode="decimal" min="2" max="2000" value="'+OVAL[type][1]+'"></div></div><p class="err" id="oE" role="alert"></p><div class="acts"><button type="button" data-a="own">Trace it myself</button><button class="go">Next</button></div></form>',{own:()=>trace(type)});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const l=parseFloat($('oL').value),w=parseFloat($('oW').value);if(!(l>=2&&l<=2000&&w>=2&&w<=2000))return $('oE').textContent='Length and width should be between 2 and 2,000 feet.';
    let turn=0;const was=D.view;D.view='photo';const make=()=>C.oval(mid(),l,w,turn-bear()),pre=()=>{gDraft.clearLayers();L.polygon(C.smooth(make()),{smoothFactor:0,color:'#ff6a1f',weight:3,fillColor:STYLE[type].fillColor,fillOpacity:.4,interactive:false}).addTo(gDraft)};
    const stop=()=>{map.off('move',pre);D.view=was;endMode()};map.fitBounds(C.oval(mid(),Math.max(l,w)*1.5,Math.max(l,w)*1.5,0),{maxZoom:21,animate:false});
    setMode('Slide the map until the oval sits where it belongs.',[['Cancel',stop],['Turn it',()=>{turn=(turn+22.5)%180;pre()}],['Put it here',()=>{const s={id:C.uid(),type,round:true,pts:make()};D.shapes.push(s);stop();save();editShape(s,true)},'go']]);map.on('move',pre);pre()}}
const feet=(a,b)=>map.distance(a,b)/FT;
function size(s){if(s.type==='pond'||s.type==='pool'||s.round){const d=C.span(ring(s)),n=s.pts.length===4&&!s.round;if(!n)return'About '+Math.round(d.len)+' by '+Math.round(d.wid)+' ft, '+Math.round(d.area).toLocaleString('en-US')+' square feet'}
  const n=s.pts.length,e=s.pts.map((p,i)=>i<n-1||SHAPES[s.type][1]?feet(p,s.pts[(i+1)%n]):0);
  return SHAPES[s.type][1]&&n===4?Math.round((e[0]+e[2])/2)+' by '+Math.round((e[1]+e[3])/2)+' ft':Math.round(e.reduce((x,y)=>x+y,0))+' ft '+(SHAPES[s.type][1]?'around':'long')}
function shapeSheet(s){const edge=BORDER.includes(s.type),same=edge?[]:Object.keys(SHAPES).filter(k=>SHAPES[k][1]===SHAPES[s.type][1]&&!BORDER.includes(k));
  sheet('<h1>'+esc(calls(s))+'</h1><p class="soft">'+size(s)+'</p>'+(BEDS.includes(s.type)?'<label for="bdN">Name</label><input id="bdN" maxlength="40" autocomplete="off" placeholder="Herb bed" value="'+esc(s.name||'')+'"><div class="acts"><button data-a="open" class="go">Open it up close</button></div>':'')+(same.length>1?'<label for="kT">What it is</label><select id="kT">'+same.map(k=>'<option value="'+k+'"'+(k===s.type?' selected':'')+'>'+SHAPES[k][0]+'</option>').join('')+'</select>':'')+landNote(s)+(s.type==='green'?'<p>Plants inside are not counted as getting rain, and the glass is treated as letting about 70% of the sun through.</p>':'')+(s.type==='house'||s.type==='green'?'<p class="soft">An inch of rain runs about '+gal(C.shed(C.span(s.pts).area,1))+' gallons off this roof.</p>':'')+(['house','fence','green'].includes(s.type)?'<label for="sH">Height in feet</label><input id="sH" type="number" inputmode="decimal" min="1" max="300" value="'+Shade.wall(s)+'"><p class="small soft">Used for shade.'+(s.height?'':' This is a guess until you change it.')+'</p>':'')+(CURVY.includes(s.type)?'<label class="row"><span><b>Curved edges</b></span><input type="checkbox" id="sR"'+(s.round?' checked':'')+'></label>':'')+(edge&&rings('line').length?hideRow():'')+(s.type==='line'&&!rings('outer').length?'<div class="acts"><button data-a="shade">Add a shade tree border</button></div>':'')+
  '<div class="acts"><button data-a="rm" class="danger">Remove</button><button data-a="ed" class="go">Edit shape</button></div>',
  {open:()=>openBed(s),shade:shadeBorder,ed:()=>editShape(s),rm:()=>sure('Remove this '+SHAPES[s.type][0].toLowerCase()+'?','Your plants are not affected.','Remove',()=>{D.shapes=D.shapes.filter(x=>x!==s);save();draw();shut()},()=>shapeSheet(s))});
  if($('bdN'))$('bdN').oninput=()=>{s.name=$('bdN').value.trim();$('sheet').querySelector('h1').textContent=calls(s);save();draw()};
  if($('sR'))$('sR').onchange=()=>{s.round=$('sR').checked;save();draw();shapeSheet(s)};
  wireHide();const kind=$('sheet').querySelector('#kT');if($('sH'))$('sH').onchange=()=>{const v=parseFloat($('sH').value);if(v>=1&&v<=300){s.height=v;save();draw();toast('Height saved')}else{$('sH').value=Shade.wall(s);toast('Height should be between 1 and 300 feet.')}};
  if(kind)kind.onchange=()=>{s.type=kind.value;s.height=0;s.round=!!OVAL[s.type]||(s.round&&CURVY.includes(s.type));save();draw();shapeSheet(s)}}
/* Corners are big handles. Small plus handles on each side add a corner. The arrows handle moves it all. */
function editShape(s,fresh){
  const round=!!s.round,W=round?'point':'corner',closed=SHAPES[s.type][1],min=closed?3:2,view=D.view,orig=JSON.stringify(s.pts),undo=[];let pts=JSON.parse(orig),sel=-1,line;
  shut();editing=s;D.view='photo';map.fitBounds(pts,{padding:[60,60],maxZoom:23.5,animate:false});
  const keep=()=>undo.push(JSON.stringify(pts)),path=()=>{const q=round?C.smooth(pts):pts;return closed?q.concat([q[0]]):q};
  const icon=(c,h,n)=>L.divIcon({className:'pin',iconSize:[n,n],html:'<i class="'+c+'">'+h+'</i>'});
  const handle=(at,c,h,n,z,name,start,move,tap)=>{const m=L.marker(at,{draggable:true,autoPan:false,zIndexOffset:z,title:name,alt:name,icon:icon(c,h,n)}).addTo(gDraft);
    m.on('dragstart',start);m.on('drag',()=>{const q=m.getLatLng();move([q.lat,q.lng]);line.setLatLngs(path())});m.on('dragend',paint);if(tap)m.on('click',tap);return m};
  const paint=()=>{gDraft.clearLayers();line=L.polyline(path(),{smoothFactor:0,color:'#ff6a1f',weight:3,interactive:false}).addTo(gDraft);
    const P=pts.map(p=>map.latLngToContainerPoint(p)),n=pts.length;
    if(closed){const b=L.latLngBounds(pts).getCenter();let from,base;handle(b,'hmove','✥',48,0,'Move the whole shape',()=>{keep();base=pts;from=[b.lat,b.lng]},q=>{pts=base.map(p=>[p[0]+q[0]-from[0],p[1]+q[1]-from[1]])})}
    for(let i=0;i<(closed?n:n-1);i++){const j=(i+1)%n;if(P[i].distanceTo(P[j])<84)continue;const at=round?C.smooth(pts)[i*8+4]:[(pts[i][0]+pts[j][0])/2,(pts[i][1]+pts[j][1])/2];
      const insert=()=>{keep();pts=pts.slice();pts.splice(i+1,0,at);sel=i+1};
      handle(at,'hadd',round?'+':'+<em>'+Math.round(feet(pts[i],pts[j]))+' ft</em>',40,100,'Add a '+W+' here',insert,q=>{pts[i+1]=q},()=>{insert();paint()})}
    pts.forEach((p,i)=>handle(p,'hcor'+(i===sel?' on':''),'',48,i===sel?400:200,'Corner '+(i+1),()=>{keep();sel=i},q=>{pts[i]=q},()=>{sel=sel===i?-1:i;paint()}));
    bs[1].disabled=!undo.length;bs[2].disabled=sel<0||pts.length<=min};
  const stop=()=>{map.off('zoomend',paint);editing=null;D.view=view;endMode()};
  setMode('Drag a '+W+' to move it. Tap + to add one'+(round?' (zoom in if you do not see any)':'')+'. Tap a '+W+' to pick it for deleting.',[
    ['Cancel',()=>{if(fresh)D.shapes=D.shapes.filter(x=>x!==s);stop();if(fresh)save()}],['Undo',()=>{pts=JSON.parse(undo.pop());sel=-1;paint()}],['Delete '+W,()=>{keep();pts=pts.filter((_,i)=>i!==sel);sel=-1;paint()}]].concat(
    closed&&!round?[['Square up',()=>{const q=C.square(pts);if(!q)return toast('This shape is too far from square corners. Straighten it a little first.');keep();pts=q;sel=-1;paint()}]]:[],
    [['Done',()=>{s.pts=pts;stop();save();if(BORDER.includes(s.type)||s.type==='pond'||s.type==='pool'||BEDS.includes(s.type)||PERMA.includes(s.type))shapeSheet(s)},'go']]));
  $('cross').hidden=true;const bs=[...modeBtns.children];map.on('zoomend',paint);paint()}
function trace(type){const round=!!OVAL[type],W=round?'point':'corner',pts=[],closed=SHAPES[type][1],min=closed?3:2;D.view='photo';
  const pre=()=>{gDraft.clearLayers();let all=pts.concat([mid()]);if(round&&all.length>2)all=C.smooth(all);L.polyline(closed&&all.length>2?all.concat([all[0]]):all,{smoothFactor:0,color:'#ff6a1f',weight:3,interactive:false}).addTo(gDraft);pts.forEach(p=>L.circleMarker(p,{radius:5,color:'#fff',fillColor:'#c2410c',fillOpacity:1,weight:2,interactive:false}).addTo(gDraft))};
  const stop=()=>{map.off('move',pre);endMode()};
  const step=()=>{setMode(SHAPES[type][0]+': '+(pts.length?pts.length+' '+W+(pts.length===1?'':'s')+' marked. '+(round?'Slide along the edge to the next one.':'Slide to the next one.'):round?'put the crosshair anywhere on the edge.':'put the crosshair on the first corner.'),
    [[pts.length?'Undo':'Cancel',()=>{if(pts.length){pts.pop();step()}else stop()}],['Mark '+W,()=>{pts.push(mid());step()},pts.length<min?'go':'']].concat(pts.length>=min?[['Done',()=>{const s={id:C.uid(),type,round,pts:pts.slice()};D.shapes.push(s);D.view='clean';stop();save();editShape(s)},'go']]:[]));pre()};
  map.on('move',pre);const z=BORDER.includes(type)?18.5:20;if(map.getZoom()<z)map.setZoom(z,{animate:false});step()}

/* ---------- setting the property ---------- */
function setup(){sheet('<form novalidate><h1>Find your property</h1><label for="aQ">Address</label><input id="aQ" autocomplete="street-address" enterkeyhint="search" placeholder="123 Main St, Baltimore, MD"><p class="small soft">If the address is not found, press and hold on your house in Google Maps, copy the two numbers it shows, and paste them here.</p><p class="err" id="aE" role="alert"></p><div class="acts"><button class="go">Search</button></div></form><div id="aR"></div>');
  $('sheet').querySelector('form').onsubmit=async e=>{e.preventDefault();const q=$('aQ').value.trim(),err=$('aE'),out=$('aR');err.textContent='';out.innerHTML='';if(!q)return err.textContent='Type an address first.';
    const m=q.match(/^\(?\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*\)?$/);if(m&&Math.abs(m[1])<=85&&Math.abs(m[2])<=180)return aim(+m[1],+m[2]);
    const b=$('sheet').querySelector('form .go');b.disabled=true;b.textContent='Searching…';
    try{const r=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q='+encodeURIComponent(q));if(!r.ok)throw 0;const a=await r.json();if(!out.isConnected)return;
      if(!a.length)err.textContent='No match. Try without the unit number, or paste the numbers from Google Maps.';
      out.innerHTML=a.map((x,i)=>'<button class="row" data-a="pick" data-i="'+i+'"><span>'+esc(x.display_name)+'</span></button>').join('')+(a.length?'<p class="small soft">Address search © OpenStreetMap contributors</p>':'');
      on({pick:k=>{const x=a[+k.dataset.i];const b=x.display_name.split(', ');aim(+x.lat,+x.lon,/Maryland/.test(x.display_name),/^\d+\w?$/.test(b[0])&&b[1]?b[0]+' '+b[1]:b[0])}})
    }catch(_){err.textContent='The address search did not answer. Check your signal and try again.'}
    b.disabled=false;b.textContent='Search'}}
function aim(lat,lon,md,name){if(md===undefined)md=lat>37.88&&lat<39.73&&lon>-79.49&&lon<-75.04;
  const old={view:D.view,photo:D.photo},was=bear(),c=map.getCenter(),z=map.getZoom();D.view='photo';D.photo=md?'md':'esri';map.setBearing(0);map.setView([lat,lon],19,{animate:false});
  setMode('Turn the photo so your house sits straight, then put the crosshair on the middle of it.',[['Cancel',()=>{Object.assign(D,old);map.setBearing(was);map.setView(c,z,{animate:false});endMode()}],quarter,['This is it',()=>{const h=mid(),turn=bear()%360;
    const photo=D.photo;Object.assign(D,old);
    const same=ALL.props.findIndex(p=>!p.sample&&C.dist([p.home.lat,p.home.lon],h)<60);
    if(same>=0){endMode();goTo(same);return toast('You already have a map here, so it opened '+D.name+'.')}
    const n=C.clean({app:'plantmap',name:name||'Property '+(ALL.props.filter(p=>!p.sample).length+1),view:'photo',photo,turn,home:{lat:h[0],lon:h[1]},spots:[]});
    ALL.props=ALL.props.filter(p=>!p.sample);ALL.props.push(n);endMode();goTo(ALL.props.length-1);map.setView(h,19.5,{animate:false});
    sheet('<h1>Now trace your house</h1><p class="soft">Saved as '+esc(n.name)+'. You can rename it under Properties.</p><p>Mark each corner on the photo. That gives you the clean map with just the house on it.</p><div class="acts"><button data-a="later">Later</button><button class="go" data-a="now">Trace it</button></div>',{later:shut,now:()=>trace('house')})},'go']],true);turned()}

/* ---------- rain ---------- */
let busy=false,again=false;
async function rain(){if(busy){again=true;return}busy=true;const who=D;
  try{const t=today(),R=D.rain;let need=t.slice(0,4)+'-01-01';const m=C.addDays(t,-60);if(m<need)need=m;
    D.spots.forEach(s=>s.plants.forEach(p=>{if(p.planted&&p.planted<need)need=p.planted}));if(need<'1940-01-01')need='1940-01-01';
    if(R.from&&need>=R.from&&R.to>=C.addDays(t,-1)&&Date.now()-R.at<216e5){rainMsg='';return}
    const q='latitude='+D.home.lat.toFixed(2)+'&longitude='+D.home.lon.toFixed(2)+'&daily=precipitation_sum&timezone=auto',got={};let soon='',cold=null,frosts=0;
    const get=async u=>{const r=await fetch(u);if(!r.ok)throw new Error(r.status);const j=await r.json();j.daily.time.forEach((d,i)=>{const v=j.daily.precipitation_sum[i];if(typeof v!=='number')return;if(d<t)got[d]=v;else if(v>=6.35&&!soon)soon=d});const low=j.daily.temperature_2m_min;if(low){cold=[];j.daily.time.forEach((d,i)=>{if(typeof low[i]!=='number'||low[i]>C.FROST)return;if(d>t)cold.push({date:d,low:low[i]});else if(C.diff(d,t)<=14)frosts++})}};
    await get('https://api.open-meteo.com/v1/forecast?'+q.replace('precipitation_sum','precipitation_sum,temperature_2m_min')+'&temperature_unit=fahrenheit&past_days=14&forecast_days=3');
    /* the archive runs a few days behind, so it goes second and replaces the forecast where it has a reading */
    for(const [a,b] of C.rainPlan(R,need,t))await get('https://archive-api.open-meteo.com/v1/archive?'+q+'&start_date='+a+'&end_date='+b);
    Object.assign(R.days,got);const ks=Object.keys(R.days).sort();if(!ks.length)throw 0;
    R.from=R.from&&R.from<need?R.from:need;R.to=ks[ks.length-1];R.at=Date.now();R.soon=soon;if(cold){R.cold=cold;R.frosts=frosts}if(D===who)rainMsg='';save();
  }catch(e){if(D===who)rainMsg=D.rain.from?'Could not update just now.':'Rain records did not load. They will be tried again next time you open the app.'}
  finally{busy=false;dryBanner();if(D!==who)again=true;if(openSpot&&!$('sheet').hidden){const y=$('sheet').scrollTop;spotSheet(openSpot);$('sheet').scrollTop=y}if(again){again=false;rain()}}}

/* ---------- properties ---------- */
const amount=(n,w)=>n+' '+w+(n===1?'':'s');
function goTo(i){closeBed(false);D=ALL.props[i];ALL.now=i;rainMsg='';settled=true;redo=null;save();shut();draw();fit();rain();Fun.weather();getGround();lookPhotos();sharpen()}
function props(note){
  sheet('<h1>Properties</h1>'+(note?'<p>'+esc(note)+'</p>':'')+ALL.props.map((p,i)=>'<div class="prow"><button class="row" data-a="open" data-i="'+i+'"><span><b>'+esc(p.name)+(p===D?' (open now)':'')+'</b><span class="small soft">'+(p.shared?'Shared with you. ':'')+amount(p.spots.length,'plant spot')+', '+amount(p.shapes.length+p.barrels.length+p.things.length,'drawing')+'</span></span></button><button class="plain" data-a="ed" data-i="'+i+'" aria-label="Edit '+esc(p.name)+'">Edit</button></div>').join('')+
  '<div class="acts"><button class="go" data-a="add">Add a property</button></div>',{open:b=>goTo(+b.dataset.i),ed:b=>propEdit(+b.dataset.i),add:setup})}
function propEdit(i){const p=ALL.props[i];
  sheet('<form novalidate><h1>Edit property</h1><label for="pN">Name</label><input id="pN" maxlength="60" autocomplete="off" value="'+esc(p.name)+'"><p class="err" id="pE" role="alert"></p><div class="acts"><button type="button" class="danger" data-a="rm">Remove</button><button class="go">Save</button></div></form>',
  {rm:()=>sure('Remove '+p.name+'?','This erases its '+amount(p.spots.length,'plant spot')+' with all their history, its '+amount(p.notes.length,'general note')+', and its '+amount(p.shapes.length+p.barrels.length+p.things.length,'drawing')+'. Your other properties are not affected.','Remove',()=>{const was=D;ALL.props.splice(i,1);if(!ALL.props.length){ALL.props=[sample()];return goTo(0)}
    if(was===p)goTo(Math.min(i,ALL.props.length-1));else{ALL.now=ALL.props.indexOf(was);save()}props()},()=>propEdit(i))});
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();const n=$('pN').value.trim();if(!n)return $('pE').textContent='Give it a name.';p.name=n;save();draw();props()}}

/* ---------- sharing one property ---------- */
function shareSheet(){if(D.sample)return toast('Set up your property first.');const ck=(id,t,s)=>'<label class="row"><span><b>'+t+'</b><span class="small soft">'+s+'</span></span><input type="checkbox" id="'+id+'"></label>';
  sheet('<form novalidate><h1>Share this property</h1><label for="zN">Name they will see</label><input id="zN" maxlength="60" autocomplete="off" value="'+esc(D.name)+'"><p>They get <b>its exact location</b>, your drawings, and your plants with their dates and sources.</p><h2>Also include</h2>'+ck('zP','Photos','Plant photos and your own map pictures. Makes the file bigger')+ck('zT','Notes','Plant notes, general notes and captions')+ck('zH','Harvests','What you picked')+ck('zR','Reminders','They will not set off alerts on their phone')+'<p class="small soft">They get a copy. Changes you make later do not reach them unless you send it again.</p><p class="err" id="zE" role="alert"></p><div class="acts"><button type="button" data-a="file">Save to phone</button><button class="go">Send</button></div></form>',{file:()=>go(true)});
  const go=file=>{const name=$('zN').value.trim();if(!name)return $('zE').textContent='Give it a name.';if(!N||!N.shareFile)return toast('Sharing works in the phone app');if(!D.sid){D.sid=C.uid()+C.uid();save()}
    const t=JSON.stringify(C.toShare(D,name,{photos:$('zP').checked,notes:$('zT').checked,harvest:$('zH').checked,tasks:$('zR').checked})),f=name.normalize('NFD').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)||'property';shut();file?N.exportAs(t,f):N.shareFile(t,f)};
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();go(false)}}
/* Opening one: it joins your list and never replaces your own map. A newer copy can take the place of the older one. */
function takeShared(p){p.shared=true;const old=p.sid?ALL.props.findIndex(x=>x.shared&&x.sid===p.sid):-1,add=()=>{if(D.sample)ALL.props=[];ALL.props.push(p);goTo(ALL.props.length-1);toast(p.name+' added. Your properties are in the Menu.')};
  sheet('<h1>'+esc(p.name)+'</h1><p>Someone shared this property with you: '+amount(p.spots.length,'plant spot')+', '+amount(p.shapes.length+p.barrels.length+p.things.length,'drawing')+'.</p><p>'+(old<0?'It goes in your list of properties. Your own map does not change.':'You already have a copy. Updating it replaces that copy, including anything you changed on it. Your own map does not change.')+'</p><div class="acts"><button data-a="close">Cancel</button>'+(old<0?'<button class="go" data-a="add">Add it</button>':'<button data-a="add">Keep both</button><button class="go" data-a="up">Update my copy</button>')+'</div>',
  {add,up:()=>{ALL.props[old]=p;goTo(old);toast(p.name+' updated')}})}

/* ---------- menu, backup, sample ---------- */
/* ---------- problem report ---------- */
function reportSheet(crashed){const w={};for(const P of ALL.props){w.s=(w.s||0)+P.spots.length;w.d=(w.d||0)+P.shapes.length+P.things.length+P.barrels.length;w.f=(w.f||0)+P.spots.reduce((t,s)=>t+s.plants.reduce((a,p)=>a+p.photos.length,0),0)}
  const facts='Properties '+ALL.props.length+(D.sample?' (sample yard)':'')+', plant spots '+w.s+', drawings '+w.d+', photos '+w.f+'. View '+D.view+', photo '+(D.photo.startsWith('own:')?'own picture':D.photo)+', zoom '+map.getZoom()+', names '+(ALL.names?'on':'off'),log=N&&N.logText?N.logText():'No log outside the phone app.';
  const all=()=>'Root Recorder problem report\n\nWHAT HAPPENED\n'+($('uW').value.trim()||'(not described)')+'\n\n'+facts+'\n'+log;
  sheet('<form novalidate><h1>'+(crashed?'The app closed unexpectedly':'Problem report')+'</h1><p>'+(crashed?'Sorry about that. Sending a report helps get it fixed.':'Send this to whoever gave you the app. It helps them find what went wrong.')+'</p><label for="uW">What happened?</label><textarea id="uW" rows="4" maxlength="2000" placeholder="I tapped Photo and the map went gray"></textarea><p class="small soft">The report has your phone model, which buttons were used and any errors. It leaves out your location, plant names and notes, unless you type them above.</p><details><summary>See what is in it</summary><pre id="uL"></pre></details><div class="acts"><button type="button" data-a="copy">Copy</button><button class="go">Send</button></div></form>',{copy:()=>copy(all(),'Report copied')});$('uL').textContent=facts+'\n'+log;
  $('sheet').querySelector('form').onsubmit=e=>{e.preventDefault();if(N&&N.shareText)N.shareText(all());else copy(all(),'Report copied')}}
function menu(){sheet('<h1>Menu</h1><button class="row" data-a="beds"><span><b>Garden beds</b><span class="small soft">Open one up close, by itself</span></span></button><button class="row" data-a="draw"><span><b>Draw the property</b><span class="small soft">House, greenhouse, beds, water, rain barrels, borders</span></span></button><button class="row" data-a="perma"><span><b>Permaculture</b><span class="small soft">Swales, mounds, herb spirals, compost and more</span></span></button><button class="row" data-a="find"><span><b>'+(D.sample?'Use my property':'Properties')+'</b>'+(D.sample?'':'<span class="small soft">Switch, add, rename or remove</span>')+'</span></button><button class="row" data-a="sun"><span><b>Sun and shade</b></span></button><button class="row" data-a="dry"><span><b>Alerts</b><span class="small soft">Frost, dry spells and phone notifications</span></span></button><button class="row" data-a="plan"><span><b>Load a planting plan</b><span class="small soft">From a landscaper\'s drawing or plant list</span></span></button><button class="row" data-a="tasks"><span><b>Reminders</b></span></button><button class="row" data-a="harv"><span><b>Harvest</b><span class="small soft">What you picked, added up by year</span></span></button><button class="row" data-a="wet"><span><b>Slope and water</b></span></button><button class="row" data-a="goog"><span><b>See in Google Maps</b><span class="small soft">Opens the spot in the middle of your screen</span></span></button><button class="row" data-a="cmp"><span><b>Compare photos over time</b></span></button><button class="row" data-a="rot"><span><b>Rotate the map</b></span></button><button class="row" data-a="share"><span><b>Share this property</b><span class="small soft">Send a friend a copy</span></span></button><button class="row" data-a="exp"><span><b>Save a backup file</b></span></button><button class="row" data-a="imp"><span><b>Open a backup or shared file</b></span></button><button class="row" data-a="bug"><span><b>Report a problem</b><span class="small soft">Send a log of what went wrong</span></span></button><p class="small soft">Your map stays on this phone. Your address goes to OpenStreetMap when you search, and the property location once to find the county. The map area to the photo service, a rounded location to Open-Meteo for rain and weather, and the property area to the US Geological Survey for ground heights.</p><button type="button" id="logo" aria-label="Root Recorder"></button><p class="small soft">Root Recorder 3.6</p>',
  {bug:()=>reportSheet(),beds:bedsSheet,share:shareSheet,plan:planStart,draw:outline,perma,tasks:taskSheet,harv:()=>harvestSheet(today().slice(0,4)),goog:seeGoogle,rot:rotateMode,cmp:compareMode,sun:sunMode,wet:waterMode,dry:drySheet,find:D.sample?setup:()=>props(),exp:()=>{shut();const t=JSON.stringify(ALL,null,1);if(N)N.exportFile(t);else toast('Backups work in the phone app')},imp:()=>{shut();if(N)N.importFile();else toast('Backups work in the phone app')}});Fun.logo()}
window.onImport=t=>{let n;if(readPlan(t))return;try{const o=JSON.parse(t);if(o&&o.share===true&&o.app==='plantmap-all')return takeShared(C.cleanAll(o).props[0]);if(o&&/plan$/.test(o.app))throw 0}catch(e){return toast('That file could not be read.')}try{n=C.cleanAll(JSON.parse(t))}catch(e){return toast('That file is not a Root Recorder backup.')}
  const go=()=>{ALL=n;goTo(n.now);toast('Backup loaded')};if(D.sample)return go();
  const names=a=>a.props.map(p=>p.name+' ('+amount(p.spots.length,'spot')+')').join(', ');
  sheet('<h1>Open this backup?</h1><p>In the backup: '+esc(names(n))+'.</p><p>On this phone: '+esc(names(ALL))+'.</p><p class="soft">Replace erases what is on this phone. Add keeps both.</p><div class="acts"><button data-a="close">Cancel</button><button data-a="both">Add</button><button data-a="yes" class="danger">Replace</button></div>',
  {yes:()=>{n.dry=ALL.dry;n.names=ALL.names;n.bedNames=ALL.bedNames;n.weather=ALL.weather;go()},both:()=>{const at=ALL.props.length;ALL.props.push(...n.props.filter(p=>!p.sample));goTo(ALL.props.length>at?at:ALL.now);toast('Backup added')}})};
window.onToast=toast;
window.onBack=()=>{if(!$('sheet').hidden){shut();return true}if(mode){const b=modeBtns.querySelector('[data-back]')||modeBtns.firstChild;b.click();return true}if(focus){closeBed();return true}if(bare){setBare(false);return true}return false};
function sample(){const h=[39.32192,-76.64395],k=Math.cos(h[0]*Math.PI/180),P=(e,n)=>[h[0]+n*FT/111320,h[1]+e*FT/(111320*k)],t=today(),ago=n=>C.addDays(t,-n);
  const S=(e,n,...pl)=>{const p=P(e,n);return{lat:p[0],lon:p[1],plants:pl}},pl=(name,layer,width,days,x)=>Object.assign({name,layer,width,planted:days?ago(days):'',status:'alive'},x);
  return C.clean({app:'plantmap',sample:true,view:'clean',photo:'md',home:{lat:h[0],lon:h[1]},
    shapes:[{type:'line',pts:[P(-85,-95),P(85,-95),P(85,75),P(-85,75)]},{type:'drive',pts:[P(26,-95),P(38,-95),P(38,8),P(26,8)]},{type:'house',pts:[P(-22,-14),P(22,-14),P(22,14),P(4,14),P(4,24),P(-22,24)]},{type:'bed',pts:[P(48,30),P(76,30),P(76,42),P(48,42)]}],
    spots:[S(-50,45,pl('Asian pear','canopy',18,1390,{source:'local nursery',notes:[{date:ago(240),text:'First real bloom'},{date:ago(120),text:'Picked 12 lb'}]})),S(-54,39,pl('Black currant','shrub',5,980)),S(-44,50,pl('Comfrey','cover',3,980)),S(-52,52,pl('Strawberries','cover',4,600)),
      S(10,52,pl('Peach','canopy',10,1500,{status:'died',ended:ago(420),notes:[{date:ago(430),text:'Borers in the trunk'}]}),pl('Persimmon','canopy',12,400)),
      S(58,-30,pl('Old white oak','canopy',46,0,{height:65})),S(52,-20,pl('Pawpaw','canopy',10,800)),S(66,-42,pl('Wild ginger','cover',5,500)),S(-60,-40,pl('Hazelnut','shrub',9,1100)),S(-46,-52,pl('Blueberry','shrub',4,700,{status:'died',ended:ago(150),notes:[{date:ago(150),text:'Dried out in the summer'}]}))]})}

$('vClean').onclick=()=>{D.view='clean';save();draw()};$('vPhoto').onclick=()=>{D.view='photo';save();draw()};
$('bMenu').onclick=menu;$('bNorth').onclick=rotateMode;$('bSun').onclick=sunMode;$('bWater').onclick=waterMode;$('bHome').onclick=fit;$('bProp').onclick=()=>props();$('bMine').onclick=setup;$('bAdd').onclick=addPlant;$('bList').onclick=()=>{LF.q='';list()};$('bedBack').onclick=()=>closeBed();$('bFit').onclick=fitBed;$('bBare').onclick=()=>setBare(false);$('bNotes').onclick=()=>{noteFind='';noteKind='all';notes()};$('bLayers').onclick=layers;
const saved=load();ALL=saved||{app:'plantmap-all',v:2,now:0,props:[sample()],dry:C.dryRules(),names:true,bedNames:true,weather:true,colors:{}};D=ALL.props[ALL.now];fit();draw();rain();Fun.wire();Fun.weather();getGround();lookPhotos();planDry();
if(ALL.split){ALL.split=false;save();props('This map had plants or drawings from more than one place. Each place now has its own map and plant list. Tap Edit to rename or remove one.')}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)rain()});
/* Photos taken while the phone had closed the app get filed now. Tidy up only if the map itself loaded. */
filePhotos();if(saved&&N&&N.keepPhotos)N.keepPhotos(JSON.stringify(ALL.props.flatMap(P=>P.pics.map(p=>p.id).concat(P.spots.flatMap(s=>s.plants.flatMap(p=>p.photos.map(f=>f.id)))))));
/* Tell the shell the page is up. After a crash, offer a report once. */
if(N&&N.started&&N.started()&&$('sheet').hidden)reportSheet(true);
