/* Ground heights: a square grid around the property, in metres. No screen code. */
(function(root){
'use strict';
/* z runs west to east, then north to south. x0,y1 is the north-west corner in metres from the house. */
function make(z,n,cell,x0,y1,horizon){
  let lo=1e9,hi=-1e9;for(const v of z){if(v<lo)lo=v;if(v>hi)hi=v}
  const at=(x,y)=>{const fx=Math.max(0,Math.min(n-1.001,(x-x0)/cell-.5)),fy=Math.max(0,Math.min(n-1.001,(y1-y)/cell-.5)),i=fx|0,j=fy|0,u=fx-i,v=fy-j,k=j*n+i;return(z[k]*(1-u)+z[k+1]*u)*(1-v)+(z[k+n]*(1-u)+z[k+n+1]*u)*v};
  const has=(x,y,pad)=>x>x0+pad&&x<x0+n*cell-pad&&y<y1-pad&&y>y1-n*cell+pad;
  /* steepness over about 6 m, so a small bump does not count */
  const slope=(x,y)=>{const d=3,gx=(at(x+d,y)-at(x-d,y))/(2*d),gy=(at(x,y+d)-at(x,y-d))/(2*d);return{pct:Math.hypot(gx,gy)*100,faces:(Math.atan2(-gx,-gy)*180/Math.PI+360)%360}};
  /* Does the hill itself block the sun? Walk toward it until the ray clears the highest ground around. */
  const blocked=(x,y,z0,az,el)=>{if(horizon&&el<horizon[Math.round(az/5)%72])return true;const t=Math.tan(el*Math.PI/180),sx=Math.sin(az*Math.PI/180),sy=Math.cos(az*Math.PI/180),far=Math.min((hi-z0)/t,n*cell*1.5),st=cell*1.5;
    for(let d=st*2;d<far;d+=st){const px=x+sx*d,py=y+sy*d;if(!has(px,py,0))return false;if(at(px,py)>z0+.25+d*t)return true}return false};
  return{z,n,cell,x0,y1,lo,hi,horizon,at,has,slope,blocked}}
/* Skyline seen from the house, every 5 degrees, from a wide coarse grid centred on it */
function skyline(z,n,cell,z0,near){const out=new Array(72).fill(0),c=(n-1)/2;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const dx=(i-c)*cell,dy=(c-j)*cell,d=Math.hypot(dx,dy);if(d<near)continue;const a=Math.atan2(z[j*n+i]-z0-2,d)*180/Math.PI;if(a<=0)continue;
    const k=Math.atan2(dx,dy)*180/Math.PI/5,w=Math.max(.5,Math.atan2(cell/2,d)*180/Math.PI/5);for(let q=Math.round(k-w);q<=Math.round(k+w);q++){const b=((q%72)+72)%72;if(a>out[b])out[b]=a}}
  return out}
/* Where water runs: smooth lightly, fill hollows so water can get out, then pass each cell's area downhill */
function water(G){const n=G.n,N=n*n,s=new Float64Array(N);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){let a=0,w=0;for(let q=-1;q<2;q++)for(let p=-1;p<2;p++){const x=i+p,y=j+q;if(x<0||y<0||x>=n||y>=n)continue;const k=(p?1:2)*(q?1:2);a+=G.z[y*n+x]*k;w+=k}s[j*n+i]=a/w}
  const f=Float64Array.from(s),seen=new Uint8Array(N),heap=[];
  const push=k=>{let i=heap.push(k)-1;while(i){const p=(i-1)>>1;if(f[heap[p]]<=f[heap[i]])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}},pop=()=>{const t=heap[0],l=heap.pop();if(heap.length){heap[0]=l;let i=0;for(;;){let a=2*i+1;if(a>=heap.length)break;if(a+1<heap.length&&f[heap[a+1]]<f[heap[a]])a++;if(f[heap[i]]<=f[heap[a]])break;[heap[a],heap[i]]=[heap[i],heap[a]];i=a}}return t};
  for(let i=0;i<n;i++)for(const k of [i,(n-1)*n+i,i*n,i*n+n-1])if(!seen[k]){seen[k]=1;push(k)}
  const D8=[[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.4142],[-1,1,1.4142],[1,-1,1.4142],[-1,-1,1.4142]],order=[];
  while(heap.length){const k=pop(),i=k%n,j=(k-i)/n;order.push(k);for(const [p,q] of D8){const x=i+p,y=j+q;if(x<0||y<0||x>=n||y>=n)continue;const m=y*n+x;if(seen[m])continue;seen[m]=1;f[m]=Math.max(f[m],f[k]+1e-5);push(m)}}
  const area=new Float64Array(N).fill(G.cell*G.cell),w=new Float64Array(8);
  for(let o=N-1;o>=0;o--){const k=order[o],i=k%n,j=(k-i)/n;let sum=0;for(let d=0;d<8;d++){const x=i+D8[d][0],y=j+D8[d][1];w[d]=0;if(x<0||y<0||x>=n||y>=n)continue;const g=(f[k]-f[y*n+x])/D8[d][2];if(g>0)sum+=w[d]=g**1.5}
    if(sum)for(let d=0;d<8;d++)if(w[d])area[(j+D8[d][1])*n+i+D8[d][0]]+=area[k]*w[d]/sum}
  const pool=new Float64Array(N);for(let k=0;k<N;k++)pool[k]=f[k]-s[k];
  return{area,pool,smooth:s}}
/* Contour line pieces, in cell units: [x1,y1,x2,y2,level] */
function contours(z,n,step,cap){const out=[];for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){const a=z[j*n+i],b=z[j*n+i+1],c=z[(j+1)*n+i+1],d=z[(j+1)*n+i],lo=Math.min(a,b,c,d),hi=Math.max(a,b,c,d);
    for(let l=Math.ceil(lo/step);l*step<hi;l++){const v=l*step,p=[];const e=(u,w,x1,y1,x2,y2)=>{if((u<v)!==(w<v)){const t=(v-u)/(w-u);p.push(x1+(x2-x1)*t,y1+(y2-y1)*t)}};e(a,b,i,j,i+1,j);e(b,c,i+1,j,i+1,j+1);e(c,d,i+1,j+1,i,j+1);e(d,a,i,j+1,i,j);
      for(let q=0;q+3<p.length;q+=4)out.push([p[q],p[q+1],p[q+2],p[q+3],l]);if(out.length>cap)return out}}return out}
/* Heights averaged over a few feet, so one bump does not decide */
const soft=(G,x,y)=>(G.at(x,y)*2+G.at(x+1.5,y)+G.at(x-1.5,y)+G.at(x,y+1.5)+G.at(x,y-1.5))/6;
/* A line through x,y that stays at one height, len metres long. Null where it is too flat to tell. */
function level(G,x,y,len){const z0=soft(G,x,y),gr=(a,b)=>{const d=3,u=(soft(G,a+d,b)-soft(G,a-d,b))/(2*d),v=(soft(G,a,b+d)-soft(G,a,b-d))/(2*d);return[u,v,Math.hypot(u,v)]};if(!G.has(x,y,5)||gr(x,y)[2]<.01)return null;
  const half=dir=>{const o=[];let a=x,b=y,left=len/2;while(left>.01){const st=Math.min(1,left);let g=gr(a,b);if(g[2]<.006)break;let p=a-g[1]/g[2]*st*dir,q=b+g[0]/g[2]*st*dir;
      for(let i=0;i<4;i++){g=gr(p,q);if(g[2]<.006)break;const m=Math.max(-1,Math.min(1,(soft(G,p,q)-z0)/g[2]));p-=g[0]/g[2]*m;q-=g[1]/g[2]*m}
      if(!G.has(p,q,5)||Math.abs(soft(G,p,q)-z0)>.05||Math.hypot(p-a,q-b)>3||Math.hypot(p-a,q-b)<st*.3)break;a=p;b=q;o.push([a,b]);left-=st}
    return o.filter((_,i)=>i===o.length-1||(i%3===2&&i<o.length-2))};
  const l=half(-1).reverse().concat([[x,y]],half(1));return l.length>1?l:null}
/* Highest and lowest places along a line */
function along(G,pts){let lo=null,hi=null;for(let i=0;i<pts.length-1;i++){const [a,b]=pts[i],[c,d]=pts[i+1],n=Math.max(1,Math.ceil(Math.hypot(c-a,d-b)));for(let k=0;k<=n;k++){const x=a+(c-a)*k/n,y=b+(d-b)*k/n;if(!G.has(x,y,2))return null;const z=soft(G,x,y);if(!lo||z<lo.z)lo={x,y,z};if(!hi||z>hi.z)hi={x,y,z}}}return lo&&{lo,hi,diff:hi.z-lo.z}}
/* Compact storage: centimetres above the lowest point */
function pack(G){const a=new Uint16Array(G.n*G.n);const k=Math.max(.01,(G.hi-G.lo)/65000);for(let i=0;i<a.length;i++)a[i]=Math.round((G.z[i]-G.lo)/k);const b=new Uint8Array(a.buffer);let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));
  return JSON.stringify({n:G.n,cell:G.cell,x0:G.x0,y1:G.y1,lo:G.lo,k,h:G.horizon&&G.horizon.map(v=>Math.round(v*10)/10),d:btoa(s)})}
function unpack(t){const o=JSON.parse(t),s=atob(o.d),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);const a=new Uint16Array(b.buffer);if(a.length!==o.n*o.n)throw 0;return make(Float32Array.from(a,v=>o.lo+v*o.k),o.n,o.cell,o.x0,o.y1,o.h)}
const WAY=['north','northeast','east','southeast','south','southwest','west','northwest'],way=d=>WAY[Math.round(d/45)%8];
const api={level,along,make,skyline,water,contours,pack,unpack,way};
if(typeof module!=='undefined')module.exports=api;else root.Ground=api;
})(this);
