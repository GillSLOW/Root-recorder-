import subprocess,json
js=r"""const S=require('./app/assets/shade.js'),G=require('./app/assets/ground.js');const n=100,c=1,mk=f=>{const z=new Float32Array(n*n);for(let j=0;j<n;j++)for(let i=0;i<n;i++)z[j*n+i]=f(i+.5-50,50-(j+.5));return G.make(z,n,c,-50,50)};
const home={lat:39,lon:-76},P=S.plane(home),pt=(x,y)=>P.from(x,y),D={home,spots:[],shapes:[{id:'w',type:'fence',height:10/.3048,pts:[pt(-20,0),pt(20,0)]}]};
// wall 10 m, sun due south at 45. Flat: shadow 10 m. Falling 20% to the north: 12.5 m. Rising 20%: 8.33 m.
const len=g=>{const cs=S.casters(D,g);let y=.2;while(y<40&&S.light(cs,0,y,180,45,true,null,g)===0)y+=.02;return y};
const flat=mk(()=>100),down=mk((x,y)=>100-.2*y),up=mk((x,y)=>100+.2*y);
const ridge=mk((x,y)=>100+(y<-20&&y>-26?20:0)); // 20 m ridge to the south
const valley=mk((x,y)=>100+Math.abs(x)*.1+y*.05),w=G.water(valley),row=r=>Array.from(w.area.slice(r*n,r*n+n));
const bowl=mk((x,y)=>100+Math.max(0,3-Math.hypot(x,y)*.3)*-1+y*.02),wb=G.water(bowl);
const T=S.track(new Date(2026,5,21),home,10);
const pk=G.unpack(G.pack(valley));let pe=0;for(let i=0;i<n*n;i++)pe=Math.max(pe,Math.abs(pk.z[i]-valley.z[i]));
const cone=new Float32Array(81*81).fill(100);for(let j=0;j<81;j++)cone[j*81+70]=400; // wall of hills 750 m east
const sky=G.skyline(cone,81,25,100,60);
console.log(JSON.stringify({len:[len(flat),len(down),len(up)],flatSame:len(null),ridge:[S.light([],0,-10,180,40,true,null,ridge),S.light([],0,-10,180,70,true,null,ridge),S.light([],0,40,180,20,true,null,ridge)],
 slope:[down.slope(0,0),G.way(down.slope(0,0).faces),G.way(mk((x,y)=>100+x*.1).slope(0,0).faces)],
 center:Math.max(...row(98).slice(47,53)),side:row(98)[20],total:row(99).reduce((a,b)=>a+b,0)+w.area.filter((v,k)=>k%n===0||k%n===n-1).reduce((a,b)=>a+b,0),pool:wb.pool[50*n+50],noPool:Math.max(...w.pool),cont:G.contours(down.z,n,1,1e6).length,pe,
 tree:(()=>{const d={home,shapes:[],spots:[{id:'t',lat:39,lon:-76,plants:[{layer:'canopy',width:20,height:50,status:'alive'}]}]};const far=g=>{const cs=S.casters(d,g);let m=0;for(let y=0;y<45;y+=.1)if(S.light(cs,0,y,180,45,true,null,g)===0)m=y;return m};return[far(null),far(flat),far(down),far(up)]})(),
 sky:[sky[18],sky[54],sky[0]],ms:(()=>{const t=Date.now();const g=mk((x,y)=>100-.1*y+Math.sin(x/9));g.n;G.water(g);return Date.now()-t})()}))"""
r=json.loads(subprocess.run(['node','-e',js],capture_output=True,text=True,check=True).stdout)
ok=lambda c,m:print(('PASS ' if c else 'FAIL ')+m);near=lambda a,b,t:abs(a-b)<=t
L=r['len'];ok(near(L[0],10,.1) and near(L[1],12.5,.15) and near(L[2],8.33,.15),f'wall shadow flat/downhill/uphill {[round(x,2) for x in L]} (expect 10, 12.5, 8.33)');ok(near(r['flatSame'],L[0],.05),'no height data behaves as flat')
ok(r['ridge']==[0,1,1] or r['ridge']==[0,1,0],f"ridge blocks low sun only {r['ridge']}");ok(near(r['slope'][0]['pct'],20,.5) and r['slope'][1:]==['north','west'],f"slope and facing {r['slope']}")
ok(r['center']>8*r['side'],f"water gathers in the valley {r['center']:.0f} vs {r['side']:.0f} m2");ok(r['pool']>1 and r['noPool']<.05,f"hollow found {r['pool']:.2f} m, none in open valley");ok(r['cont']>1500,'contours drawn');ok(r['pe']<.006,f"storage error {r['pe']*100:.2f} cm")
t=r['tree'];ok(near(t[0],t[1],.2) and t[2]>t[1]>t[3],f'tree shadow none/flat/down/up {[round(x,1) for x in t]}');ok(r['sky'][0]>15 and r['sky'][1]==0,f"hills to the east only {r['sky']}")
