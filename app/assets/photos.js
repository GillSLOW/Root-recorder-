/* Which aerial photos exist, and what year each one is at a given spot. No screen code. */
(function(root){
'use strict';
/* Maryland flies its two halves in different years. Each row: service, year on the Eastern Shore, year west of the bay. */
const SIX=[['SixInchImagery2010_2011',2010,2011],['SixInchImagery2013_2014',2013,2014],['SixInchImagery2016_2017',2016,2017],['SixInchImagery2019_2020',2019,2020],['SixInchImagery2022_2023',2022,2023]];
const NAIP=[2005,2006,2007,2009,2011,2013,2015,2017,2018,2021];
/* One Esri release a year, with the matching record of when its pictures were taken */
const WB=[[10,'2014_r01'],[5844,'2014_r21'],[8781,'2015_r20'],[18966,'2016_r22'],[13161,'2017_r21'],[239,'2018_r16'],[4756,'2019_r16'],[29260,'2020_r16'],[26120,'2021_r17'],[45134,'2022_r15'],[56102,'2023_r11'],[16453,'2024_r13'],[13192,'2025_r12']];
const LIVE='2026_r12';
/* Rough middle of the Chesapeake, south to north */
const BAY=[[37.8,-76.1],[38.3,-76.35],[38.9,-76.42],[39.2,-76.33],[39.4,-76.12],[39.6,-76.1],[39.8,-76.2]];
function east(lat,lon){let x=BAY[0][1];for(let i=1;i<BAY.length;i++)if(lat>=BAY[i-1][0]){const a=BAY[i-1],b=BAY[i],t=Math.min(1,(lat-a[0])/(b[0]-a[0]));x=a[1]+(b[1]-a[1])*t}return lon>x}
const howard=(lat,lon)=>lat>39.1&&lat<39.37&&lon>-77.19&&lon<-76.71;
const SHORE=['Cecil','Kent',"Queen Anne's",'Talbot','Caroline','Dorchester','Wicomico','Somerset','Worcester'],NORTH=['Allegany','Baltimore','Carroll','Frederick','Garrett','Harford','Washington'],SOUTH=['Anne Arundel','Calvert','Charles','Howard','Montgomery',"Prince George's","Saint Mary's","St. Mary's"];
/* Newest state photos: 2024 on the Shore, 2025 in the northern counties, 2023 in the southern ones. The county settles it; without one, go by position. */
function newest(lat,lon,co){if(SHORE.includes(co))return'2024';if(NORTH.includes(co))return'2025';if(SOUTH.includes(co))return'2023';
  if(east(lat,lon))return'2024';if(lat>=39.372||(lat>39.197&&lon>-76.7115&&lon<-76.529))return'2025';return lat<39.13?'2023':'2023 or 2025'}
/* Howard County flew with the Shore in 2013 and 2016, and with the rest of the west otherwise */
function sixYear(i,lat,lon,co){const r=SIX[i],known=SHORE.concat(NORTH,SOUTH).includes(co);if(co==='Howard')return String(i===1||i===2?r[1]:r[2]);if(known)return String(SHORE.includes(co)?r[1]:r[2]);return howard(lat,lon)&&(i===1||i===2)?r[1]+' or '+r[2]:String(east(lat,lon)?r[1]:r[2])}
const inMaryland=(lat,lon)=>lat>37.86&&lat<39.75&&lon>-79.5&&lon<-75.03;
/* When was this picture taken? Uses the record for the closest zoom the app shows. */
/* The sharpest picture on record: its date and how far it can be zoomed */
function best(j){let m=null;for(const r of (j&&j.results)||[]){const a=r.attributes||{};if(/^(19|20)\d{6}$/.test(a.SRC_DATE)&&+a.MaxMapLevel>=19&&(!m||+a.MaxMapLevel>+m.MaxMapLevel))m=a}return m?{date:m.SRC_DATE.slice(0,4)+'-'+m.SRC_DATE.slice(4,6)+'-'+m.SRC_DATE.slice(6),max:Math.min(21,+m.MaxMapLevel)}:{date:'',max:19}}
function taken(j){const ok=r=>/^(19|20)\d{6}$/.test(r.attributes&&r.attributes.SRC_DATE),rs=(j&&j.results||[]).filter(ok),at=rs.find(r=>+r.attributes.MinMapLevel<=19&&+r.attributes.MaxMapLevel>=19)||rs[0];if(!at)return'';const d=at.attributes.SRC_DATE;return d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6)}
/* The clearest one here: three-inch pictures, then the state's six-inch, then Esri's one-foot */
const clearest=info=>info.max>=21?'esri':info.md3?'md3':info.md?'md':'esri';
/* The menu for a place. info: {md,md3,md57,doq: is there a picture here}, max: closest Esri zoom, county, esri: {release: date} */
function choices(lat,lon,info,nice){const out=[],six=[],sum=[],old=[],es=[],e=info.esri||{},live=e.live||'',y=info.md?newest(lat,lon,info.county):'',a=+live.slice(0,4)||0,b=/^\d{4}$/.test(y)?+y:0;
  const names={esri:live?nice(live)+(a&&(!info.md||(b&&a>b))?', newest':''):'Current',md3:'2023, close-up from the state',md:y+(b&&a&&b>a?', newest':'')},top=clearest(info);
  if(info.md){if(top!=='md')six.push(['md',names.md]);if(info.md3&&top!=='md3')six.push(['md3',names.md3]);for(let i=SIX.length-1;i>=0;i--){const z=sixYear(i,lat,lon,info.county);if(z!==y)six.push(['six'+i,z])}
    for(const n of NAIP.slice().reverse())sum.push(['naip'+n,String(n)]);if(info.doq)old.push(['doq','Around the 1990s, black and white']);if(info.md57)old.push(['md57','Around 1957, black and white'])}
  const seen={[live]:1};if(top!=='esri')es.push(['esri',names.esri]);
  for(const [id] of WB.slice().reverse()){const d=e[id];if(!d||seen[d])continue;seen[d]=1;es.push(['wb'+id,nice(d)])}
  out.push(['Clearest for your property',[[top,names[top]]]]);if(six.length)out.push(['Maryland, early spring, bare trees',six]);if(es.length)out.push(['Esri, by date taken',es]);if(sum.length)out.push(['Summer, leaves on (blurry up close)',sum]);if(old.length)out.push(['Old photos (very blurry up close)',old]);return out}
const soft=id=>/^(naip|doq|md57)/.test(id);
const api={clearest,soft,best,SIX,NAIP,WB,LIVE,east,newest,sixYear,inMaryland,taken,choices};
if(typeof module!=='undefined')module.exports=api;else root.Photos=api;
})(this);
