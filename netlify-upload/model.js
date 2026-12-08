export const ZONES = [
  {id:'left-corner',name:'Left corner 3',points:3,x:27,y:49,path:'M8 8H48V110H8Z'},
  {id:'right-corner',name:'Right corner 3',points:3,x:313,y:49,path:'M292 8H332V110H292Z'},
  {id:'left-wing',name:'Left wing 3',points:3,x:53,y:174,path:'M8 110H48Q58 160 102 190L75 250H8Z'},
  {id:'top',name:'Top 3',points:3,x:170,y:233,path:'M75 250L102 190Q170 229 238 190L265 250Z'},
  {id:'right-wing',name:'Right wing 3',points:3,x:287,y:174,path:'M292 110H332V250H265L238 190Q282 160 292 110Z'},
  {id:'left-mid',name:'Left midrange',points:2,x:79,y:99,path:'M48 8H128V139L102 190Q58 160 48 110Z'},
  {id:'right-mid',name:'Right midrange',points:2,x:261,y:99,path:'M212 8H292V110Q282 160 238 190L212 139Z'},
  {id:'center-mid',name:'Center midrange',points:2,x:170,y:172,path:'M128 139H212L238 190Q170 229 102 190Z'},
  {id:'paint',name:'Paint',points:2,x:170,y:103,path:'M128 8H212V139H128Z'}
];
export const GRADES = ['Gold','Silver','Bronze','Review','Pending'];
export const uid = () => crypto.randomUUID();
export const activeShots = state => Object.values(state.shots || {}).filter(s=>!s.deleted).sort((a,b)=>b.createdAt-a.createdAt || b.id.localeCompare(a.id));
export const pct = (n,d) => d ? `${(100*n/d).toFixed(1)}%` : '—';
export function summarize(shots){
  const fg=shots.filter(s=>s.zone!=='ft'), ft=shots.filter(s=>s.zone==='ft');
  const swung=fg.filter(s=>s.type==='Half Court' && s.reversals>=2);
  const makes=a=>a.filter(s=>s.made).length;
  return {fg,ft,swung,fgm:makes(fg),ftm:makes(ft),swungMakes:makes(swung),grades:Object.fromEntries(GRADES.map(g=>[g,shots.filter(s=>s.grade===g).length]))};
}
export function summarizeMedia(shots){
  const s=summarize(shots),two=s.fg.filter(s=>s.points===2),three=s.fg.filter(s=>s.points===3);
  const makes=a=>a.filter(s=>s.made).length;
  const periods=['Q1','Q2','Q3','Q4',...['OT1','OT2','OT3','OT4'].filter(p=>shots.some(s=>s.period===p))];
  return {points:shots.reduce((sum,s)=>sum+(s.made?s.points:0),0),fgm:s.fgm,fga:s.fg.length,ftm:s.ftm,fta:s.ft.length,twoMade:makes(two),twoAttempts:two.length,threeMade:makes(three),threeAttempts:three.length,periods:periods.map(period=>({period,points:shots.filter(s=>s.period===period&&s.made).reduce((sum,s)=>sum+s.points,0)}))};
}
export function newShot({zone,period,context,createdBy,now=Date.now()}){
  // Only the quality tracker manages possessions. Shot entry can proceed before
  // the first possession, without inventing a Half Court / zero-reversal record.
  context=context?.id?context:{id:'',type:'Unassigned',reversals:0};
  const z=ZONES.find(z=>z.id===zone);
  if(!z && zone!=='ft') throw new Error('Choose a valid zone.');
  return {id:uid(),zone,points:zone==='ft'?1:z.points,period,possessionId:context.id,type:context.type,reversals:context.reversals,selectedAt:now,createdAt:now,createdBy,grade:zone==='ft'?'Gold':'Pending',deleted:false};
}
export function toCSV(shots){
  const keys=['id','period','zone','points','made','grade','possessionId','type','reversals','selectedAt','createdAt','createdBy','deleted'];
  const cell=x=>'"'+String(x??'').replaceAll('"','""')+'"';
  return '\uFEFF'+[keys,...shots.map(s=>keys.map(k=>s[k]))].map(row=>row.map(cell).join(',')).join('\r\n');
}
