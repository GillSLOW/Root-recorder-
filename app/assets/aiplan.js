/* Instructions a person can paste into any AI that reads pictures, and the reader for what it sends back. */
(function(root){
'use strict';
const PROMPT=`I am attaching a planting plan or plant list from a landscaper. Please turn it into a plan file for my garden map app, Root Recorder.

HOW TO WORK
1. Read the plant list or legend first. For each plant, note the common name, the Latin name and the quantity.
2. If there is a drawing, find every plant symbol and match it to the legend. Measure positions as carefully as you can. If you can run code on the image, use it to find and count the symbols.
3. Compare how many symbols you found with the quantity on the list, plant by plant. Look again wherever they differ.
4. Do not guess and do not invent plants or positions. If you cannot tell where a plant goes, leave its "spots" empty. The app will let me place it myself.
5. Symbols that only explain the legend, or that sit off to the side as placeholders, are not real positions. Leave their "spots" empty. If you are not sure, ask me.
6. Before you make the file, show me a short table: plant, quantity on the list, symbols found. Mention anything you were unsure about. Then give me the file.

THE FILE
Make a file named garden-plan.json that I can download. If you cannot make files, put all of it in one code block. It must be valid JSON in exactly this layout:

{
  "app": "root-recorder-plan",
  "version": 1,
  "name": "Front bed",
  "planted": "2026-04-15",
  "length_feet": 22,
  "y_axis": "up",
  "outline": { "kind": "bed", "points": [[0, 0], [22, 0], [22, 9], [0, 9]] },
  "plants": [
    { "name": "Blue flag iris", "latin": "Iris versicolor", "type": "flower", "quantity": 3, "width_feet": 1, "hardy": true, "color": "#0000ff", "spots": [[1, 8], [2, 8.1], [3, 8]] },
    { "name": "Pawpaw", "latin": "Asimina triloba", "type": "tree", "quantity": 1, "width_feet": 3, "hardy": true, "color": "#9e0b0f", "spots": [] }
  ],
  "notes": ""
}

WHAT EACH PART MEANS
- "name" at the top: a short name for this planting.
- "planted": the planting date as YYYY-MM-DD, or "" if the document does not say.
- "length_feet": the real distance from the left end to the right end of the outline, or of the plants if there is no outline. Use the scale or grid on the drawing. Use null if there is no scale. Do not guess.
- "spots" and "points": [x, y] pairs, all in the same unit. Feet, grid squares or pixels are all fine. x goes to the right. Say in "y_axis" whether y gets bigger going "up" or "down" the page. Keep the drawing the way it is on the page. Do not rotate it to north.
- "outline": the edge of the planting area, up to 40 points in order around it. "kind" is one of: mound, bed, rain garden. Use null if no edge is drawn.
- "type": one of tree, shrub, vine, vegetable, herb, flower, ground cover. Use "ground cover" for grasses.
- "quantity": the number on the plant list, even if you found a different number of symbols. If there is no list, use the number of symbols.
- "width_feet": how wide the plant is when planted, or the size it is drawn. Use 1 for small plants if you do not know.
- "hardy": true if frost will not kill it where I live, false for tender plants such as tomato or basil.
- "color": the plant's color on the drawing as #rrggbb. If the drawing has no colors, give each plant its own clearly different color.
- "notes": anything else useful from the document, such as spacing or care. Leave out names, addresses, phone numbers and prices.

Give each kind of plant one entry, with all of its spots in that entry.`;

const TYPES={tree:'canopy',canopy:'canopy',shrub:'shrub',bush:'shrub',vine:'vine',vegetable:'veg',veg:'veg',herb:'herb',flower:'flower',perennial:'flower','ground cover':'cover',groundcover:'cover',grass:'cover'};
const KINDS={mound:'hugel',hugelkultur:'hugel',bed:'bed','rain garden':'rgarden',raingarden:'rgarden'};
const COLORS=['#1f4fd8','#e02424','#0f9d58','#f59e0b','#9333ea','#0891b2','#db2777','#65a30d','#7c2d12','#475569','#f97316','#14b8a6','#6d28d9','#facc15','#be123c','#38bdf8'];
const key=s=>String(s||'').toLowerCase().replace(/[_-]+/g,' ').trim().replace(/s$/,'');
const fin=(v,lo,hi)=>typeof v==='number'&&isFinite(v)&&v>=lo&&v<=hi;
const pt=p=>{const a=Array.isArray(p)?p:p&&typeof p==='object'?[p.x,p.y]:[];return fin(a[0],-1e5,1e5)&&fin(a[1],-1e5,1e5)?[a[0],a[1]]:null};
const txt=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';

/* The answer may come wrapped in talk or a code block, with curly quotes or a stray comma */
function loose(t){t=String(t||'').replace(/^\uFEFF/,'');const a=t.indexOf('{'),b=t.lastIndexOf('}'),tries=[t];
  const m=t.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/i);if(m)tries.push(m[1]);const k=t.search(/\{\s*["“”]app["“”]/);if(k>=0)tries.push(t.slice(k,b+1));if(a>=0&&b>a)tries.push(t.slice(a,b+1));
  for(const s of tries.concat(tries.map(s=>s.replace(/[“”]/g,'"').replace(/,\s*([\]}])/g,'$1'))))try{const o=JSON.parse(s);if(o&&typeof o==='object')return o}catch(e){}
  return null}
const isPlan=o=>!!o&&o.app==='root-recorder-plan'&&Array.isArray(o.plants);

/* Turns the AI layout into the app's own plan: feet, centered, y up. checks lists every plant whose numbers disagree. */
function convert(o){if(!isPlan(o))throw new Error('Not a planting plan');
  const flip=/down/i.test(o.y_axis)?-1:1,ring=((o.outline&&Array.isArray(o.outline.points)&&o.outline.points)||[]).slice(0,400).map(pt).filter(Boolean),list=[];let room=1000,wait=1000;
  o.plants.slice(0,300).forEach((p,i)=>{const name=txt(p&&p.name,80)||txt(p&&p.latin,80);if(!name)return;const raw=Array.isArray(p.spots)?p.spots:[],spots=raw.map(pt).filter(Boolean).slice(0,room);room-=spots.length;
    list.push({name,latin:txt(p.latin,120),layer:TYPES[key(p.type)]||'flower',width:fin(p.width_feet,.5,150)?p.width_feet:1,hardy:p.hardy===true,color:/^#[0-9a-f]{6}$/i.test(p.color)?p.color.toLowerCase():COLORS[i%COLORS.length],quantity:Number.isInteger(p.quantity)&&p.quantity>=0&&p.quantity<=1000?p.quantity:null,spots,found:raw.length})});
  const every=list.flatMap(p=>p.spots),base=ring.length>2?ring:every,xs=base.map(p=>p[0]),ys=base.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),span=x1-x0,scaled=fin(o.length_feet,1,1000);
  const length=scaled?o.length_feet:20,k=span>0?length/span:1,put=p=>[(p[0]-(x0+x1)/2)*k,(p[1]-(y0+y1)/2)*k*flip],plants=[],waiting=[],checks=[];
  for(const p of list){const v={name:p.name,layer:p.layer,width:p.width,hardy:p.hardy,color:p.color,source:''};p.spots.forEach(s=>plants.push(Object.assign({at:put(s)},v)));
    const n=p.quantity===null?p.spots.length:p.quantity,left=Math.min(wait,Math.max(0,n-p.spots.length));for(let i=0;i<left;i++)waiting.push(v);wait-=left;
    if(p.spots.length&&n!==p.spots.length)checks.push({name:p.name,listed:n,found:p.spots.length})}
  const latin=list.map(p=>(p.quantity===null?p.spots.length:p.quantity)+' '+p.name+(p.latin&&p.latin!==p.name?': '+p.latin:'')).join('\n');
  return{app:'plantmap-plan',name:txt(o.name,80)||'Planting plan',planted:txt(o.planted,10),length:Math.round(length*10)/10,scaled,shape:KINDS[key(o.outline&&o.outline.kind)]||'bed',mound:ring.length>2&&span>0?ring.map(put):null,plants,waiting,checks,note:((txt(o.name,80)||'Planting plan')+'\n'+latin+(txt(o.notes,1500)?'\n\n'+txt(o.notes,1500):'')).slice(0,4000)}}
const api={PROMPT,loose,isPlan,convert};if(typeof module!=='undefined')module.exports=api;else root.AIPlan=api;
})(this);
