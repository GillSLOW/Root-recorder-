/* Sun and shadow math. Flat ground; feet and metres from the house; no screen code. */
(function(root){
'use strict';
const R=Math.PI/180,FT=.3048;
/* Sun direction (degrees clockwise from north) and height above the horizon, NOAA method */
function sun(date,lat,lon){
  const jd=date.getTime()/864e5+2440587.5,t=(jd-2451545)/36525,L0=(280.46646+t*(36000.76983+t*.0003032))%360,M=357.52911+t*(35999.05029-.0001537*t),e=.016708634-t*.000042037;
  const c=Math.sin(M*R)*(1.914602-t*.004817)+Math.sin(2*M*R)*(.019993-.000101*t)+Math.sin(3*M*R)*.000289,om=125.04-1934.136*t,lam=L0+c-.00569-.00478*Math.sin(om*R);
  const ob=23.439291-.0130042*t+.00256*Math.cos(om*R),dec=Math.asin(Math.sin(ob*R)*Math.sin(lam*R)),y=Math.tan(ob*R/2)**2;
  const eq=4/R*(y*Math.sin(2*L0*R)-2*e*Math.sin(M*R)+4*e*y*Math.sin(M*R)*Math.cos(2*L0*R)-.5*y*y*Math.sin(4*L0*R)-1.25*e*e*Math.sin(2*M*R));
  const min=date.getUTCHours()*60+date.getUTCMinutes()+date.getUTCSeconds()/60,ha=((min+eq+4*lon)/4-180)*R,la=lat*R;
  const el=Math.asin(Math.sin(la)*Math.sin(dec)+Math.cos(la)*Math.cos(dec)*Math.cos(ha)),az=Math.atan2(-Math.sin(ha),Math.tan(dec)*Math.cos(la)-Math.sin(la)*Math.cos(ha));
  return{az:(az/R+360)%360,el:el/R}}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
/* Height in feet: what was entered, or a guess from the width */
const tall=p=>p.height||(p.layer==='canopy'?Math.round(clamp(p.width*1.1,8,90)):p.layer==='shrub'?p.width:p.layer==='vine'?6:p.layer==='cover'?Math.min(1,p.width/2):clamp(p.width,.5,3));
const wall=s=>s.height||(s.type==='house'?18:s.type==='fence'?6:s.type==='green'?9:0);
/* Leaves on from late April to early November; half a year off south of the equator */
function leafy(date,lat){let d=(date.getMonth()*30.4+date.getDate())%365;if(lat<0)d=(d+182)%365;return d>=110&&d<=309}
const GLASS=.7; /* share that gets through greenhouse glass or plastic */
const BARE=.6; /* share of sun that gets through bare branches */
function plane(home){const k=111320*Math.cos(home.lat*R);return{to:(la,lo)=>[(lo-home.lon)*k,(la-home.lat)*111320],from:(x,y)=>[home.lat+y/111320,home.lon+x/k]}}
/* Everything that casts shade. A crown is full width from its lowest branches to halfway up, then a dome. */
function casters(D,G){const P=plane(D.home),out=[];
  for(const s of D.spots){const p=s.plants[s.plants.length-1];if(p.status!=='alive')continue;const h=tall(p)*FT,b=p.layer==='canopy'?Math.min(h*.15,2.5):0,[x,y]=P.to(s.lat,s.lon);out.push({id:s.id,x,y,r:p.width*FT/2,base:b,mid:(h+b)/2,half:(h-b)/2,evergreen:p.evergreen})}
  for(const s of D.shapes){const h=wall(s)*FT;if(h&&(s.type==='house'||s.type==='fence'||s.type==='green'))out.push({id:s.id,pass:s.type==='green'?GLASS:0,ring:s.pts.map(p=>P.to(p[0],p[1])),closed:s.type!=='fence',h})}
  if(G)for(const c of out){if(c.ring){c.zs=c.ring.map(p=>G.at(p[0],p[1]));c.z=c.zs.reduce((a,b)=>a+b,0)/c.zs.length}else c.z=G.at(c.x,c.y)}
  return out}
const within=(x,y,q)=>{let r=false;for(let i=0,j=q.length-1;i<q.length;j=i++){const a=q[i],b=q[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])r=!r}return r};
/* Share of direct sun reaching a ground point, 0 to 1 */
function light(cs,x,y,az,el,leaf,skip,G){
  const z0=G?G.at(x,y):0;if(G&&G.blocked(x,y,z0,az,el))return 0;
  const ux=-Math.sin(az*R),uy=-Math.cos(az*R),cot=1/Math.tan(el*R);let k=1;
  for(const c of cs){if(c.id===skip)continue;
    if(c.ring){if(c.closed&&within(x,y,c.ring)){if(!c.pass)return 0;k*=c.pass;continue}const n=c.ring.length;
      for(let i=0;i<(c.closed?n:n-1);i++){const H=G?c.h+(c.closed?c.z:(c.zs[i]+c.zs[(i+1)%n])/2)-z0:c.h;if(H<=0)continue;const ex=-ux*H*cot,ey=-uy*H*cot;const a=c.ring[i],b=c.ring[(i+1)%n],dx=b[0]-a[0],dy=b[1]-a[1],den=ex*dy-ey*dx;if(Math.abs(den)<1e-12)continue;const t=((a[0]-x)*dy-(a[1]-y)*dx)/den,u=((a[0]-x)*ey-(a[1]-y)*ex)/den;if(t>=0&&t<=1&&u>=0&&u<=1){if(!c.pass)return 0;k*=c.pass;break}}
    }else{const up=G?c.z-z0:0,mid=c.mid+up,base=Math.max(0,c.base+up);if(mid<=0)continue;const dx=x-c.x,dy=y-c.y,al=dx*ux+dy*uy-mid*cot,pe=dx*uy-dy*ux;
      const flat=al<-(mid-base)*cot?al+(mid-base)*cot:al>0?al:0;
      if(flat*flat+pe*pe<=c.r*c.r||al*al/(c.r*c.r+c.half*c.half*cot*cot)+pe*pe/(c.r*c.r)<=1){if(leaf||c.evergreen)return 0;k*=BARE}}}
  return k}
/* The sun through one day, sampled every step minutes, ignoring the last few degrees by the horizon */
function track(day,home,step){const o=[];for(let m=0;m<1440;m+=step){const d=new Date(day.getFullYear(),day.getMonth(),day.getDate(),0,m),s=sun(d,home.lat,home.lon);if(s.el>4)o.push({m,az:s.az,el:s.el})}return o}
function hours(cs,x,y,tr,step,leaf,skip,G){let h=0;for(const s of tr)h+=light(cs,x,y,s.az,s.el,leaf,skip,G);return h*step/60}
/* Outlines of the shadows at one moment, as lat/lon rings; thin = bare branches */
function shadows(cs,home,az,el,leaf){const P=plane(home),ux=-Math.sin(az*R),uy=-Math.cos(az*R),cot=1/Math.tan(el*R),out=[];
  for(const c of cs){if(c.ring){const s=q=>[q[0]+ux*c.h*cot,q[1]+uy*c.h*cot],n=c.ring.length,add=r=>out.push({thin:!!c.pass,pts:r.map(q=>P.from(q[0],q[1]))});
      if(c.closed){add(c.ring);add(c.ring.map(s))}for(let i=0;i<(c.closed?n:n-1);i++){const a=c.ring[i],b=c.ring[(i+1)%n];add([a,b,s(b),s(a)])}
    }else{const A=Math.sqrt(c.r*c.r+c.half*c.half*cot*cot),pts=[];for(let i=0;i<40;i++){const t=i*Math.PI/20,al=c.mid*cot+A*Math.cos(t),pe=c.r*Math.sin(t);pts.push(P.from(c.x+al*ux+pe*uy,c.y+al*uy-pe*ux))}const thin=!(leaf||c.evergreen),low=[];out.push({thin,pts});
      for(let i=0;i<=40;i++){const t=-Math.PI/2+i*Math.PI/20,far=i<=20,al=(far?c.mid:c.base)*cot+c.r*Math.cos(t),pe=c.r*Math.sin(t);low.push(P.from(c.x+al*ux+pe*uy,c.y+al*uy-pe*ux))}out.push({thin,pts:low})}}
  return out}
const kind=h=>h>=6?'full sun':h>=3?'part sun':'shade';
const api={sun,tall,wall,leafy,plane,casters,light,track,hours,shadows,kind,within};
if(typeof module!=='undefined')module.exports=api;else root.Shade=api;
})(this);
