import {createHash,timingSafeEqual} from 'node:crypto';
import {ZONES,GRADES} from '../model.js';

class ApiError extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new ApiError(status,message);};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const equal=(a,b)=>timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
const exact=(object,keys)=>object&&typeof object==='object'&&!Array.isArray(object)&&Object.keys(object).length===keys.length&&keys.every(k=>Object.hasOwn(object,k));
const reversal=x=>Number.isInteger(x)&&x>=0&&x<=99;
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const shotKeys=['id','zone','points','period','possessionId','type','reversals','selectedAt','createdAt','createdBy','grade','deleted','made'];

function validateShot(shot,id){
  if(!exact(shot,shotKeys)||!uuid(id)||shot.id!==id)fail(400,'Invalid shot record.');
  const zone=ZONES.find(z=>z.id===shot.zone),ft=shot.zone==='ft';
  if((!zone&&!ft)||shot.points!==(ft?1:zone.points)||typeof shot.made!=='boolean')fail(400,'Invalid shot zone or result.');
  if(!/^(Q[1-4]|OT[1-4])$/.test(shot.period))fail(400,'Invalid period.');
  if(!reversal(shot.reversals)||!['Half Court','Transition','Unassigned'].includes(shot.type))fail(400,'Invalid shot context.');
  if(shot.type==='Unassigned'?(shot.possessionId!==''||shot.reversals!==0):!uuid(shot.possessionId))fail(400,'Invalid possession snapshot.');
  if(![shot.selectedAt,shot.createdAt].every(n=>Number.isSafeInteger(n)&&n>0))fail(400,'Invalid shot timestamp.');
  if(shot.createdBy!=='netlify-shots'||shot.deleted!==false||shot.grade!==(ft?'Gold':'Pending'))fail(400,'Invalid initial shot grade or owner.');
}

function mutate(state,path,value,role){
  if(path==='context'){
    if(role!=='quality')fail(403,'Only the possession tracker can change possessions.');
    if(!exact(value,['id','type','reversals'])||!uuid(value.id)||!['Half Court','Transition'].includes(value.type)||!reversal(value.reversals))fail(400,'Invalid possession.');
    state.context=value;return;
  }
  const match=/^shots\/([a-f0-9-]{36})(?:\/(grade|deleted))?$/.exec(path);
  if(!match)fail(400,'Unsupported write path.');
  if(role!=='shots')fail(403,'Only the shot tracker can enter, grade, or undo shots.');
  const [,id,field]=match;state.shots??={};const current=state.shots[id];
  if(!field){
    validateShot(value,id);
    if(current){
      // Idempotent retries retain a newer grade and never restore an undone shot.
      if(shotKeys.filter(k=>!['grade','deleted'].includes(k)).every(k=>current[k]===value[k]))return;
      fail(409,'This shot ID already belongs to another attempt.');
    }
    if(Object.keys(state.shots).length>=1200)fail(409,'This game has reached its attempt limit. Export it and start a new game.');
    state.shots[id]=value;return;
  }
  if(!current)fail(404,'Shot not found.');
  if(field==='grade'){
    if(current.deleted)fail(409,'This attempt was undone.');
    if(!GRADES.filter(g=>g!=='Pending').includes(value))fail(400,'Invalid grade.');
    current.grade=value;
  }else{
    if(value!==true||current.createdBy!=='netlify-shots')fail(400,'Invalid undo.');
    current.deleted=true;
  }
}

export function createGameHandler(storage,env){
  return async request=>{
    try{
      const secrets={shots:env.CC_SHOTS_KEY,quality:env.CC_POSSESSIONS_KEY,viewer:env.CC_VIEWER_KEY};
      if(Object.values(secrets).some(v=>typeof v!=='string'||v.length<16)||new Set(Object.values(secrets)).size!==3)fail(503,'Set three different access keys (16+ characters each) in Netlify, then redeploy.');
      const role=request.headers.get('X-CC-Role'),token=request.headers.get('Authorization')?.replace(/^Bearer /,'');
      if(!Object.hasOwn(secrets,role)||!token||token.length>256||!equal(token,secrets[role]))fail(401,'Incorrect role or access key.');
      if(!['GET','POST'].includes(request.method))fail(405,'Method not allowed.');
      if(request.headers.has('Origin')&&request.headers.get('Origin')!==new URL(request.url).origin)fail(403,'Use this site directly to connect.');
      const url=new URL(request.url),game=url.searchParams.get('game');
      if(!game||!/^[a-z0-9/-]{3,48}$/.test(game))fail(400,'Invalid game code.');
      const key='games/'+game.replaceAll('/','~');
      if(request.method==='GET'){
        const entry=await storage.getWithMetadata(key,{type:'json',consistency:'strong'});
        const state=entry?.data||{};const path=url.searchParams.get('path')||'';
        if(path&&!/^(context|shots\/[a-f0-9-]{36})$/.test(path))fail(400,'Unsupported read path.');
        let result=state;for(const part of path.split('/').filter(Boolean))result=result?.[part];
        return response(result??null);
      }
      if(role==='viewer')fail(403,'The dashboard account is read only.');
      const raw=await request.text();if(raw.length>16000)fail(413,'Entry is too large.');
      let body;try{body=JSON.parse(raw);}catch{fail(400,'Invalid JSON.');}
      if(!exact(body,['path','value'])||typeof body.path!=='string')fail(400,'Invalid write request.');
      // Conditional writes prevent two phones from overwriting each other's work.
      for(let retry=0;retry<8;retry++){
        const entry=await storage.getWithMetadata(key,{type:'json',consistency:'strong'});
        const state=structuredClone(entry?.data||{});
        mutate(state,body.path,body.value,role);
        const result=await storage.setJSON(key,state,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true});
        if(result.modified&&result.etag)return response({saved:true});
        if(result.modified&&!result.etag)fail(503,'Storage did not confirm this write. Retry the same entry.');
      }
      fail(409,'Another entry arrived at the same time. Retry your entry.');
    }catch(error){return response({error:error.status?error.message:'Shared storage unavailable. Retry when connected.'},error.status||503);}
  };
}
