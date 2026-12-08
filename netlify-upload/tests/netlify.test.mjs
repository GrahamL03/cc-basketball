import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGameHandler} from '../server/game-api.mjs';
import {newShot,uid,activeShots,summarize} from '../model.js';
import {Store} from '../store.js';

function mockStorage(){
  const entries=new Map();let revision=0,conflicts=0;
  return {
    get conflicts(){return conflicts;},
    async getWithMetadata(key){return entries.has(key)?structuredClone(entries.get(key)):null;},
    async setJSON(key,data,options){
      const entry=entries.get(key);
      if(options.onlyIfNew?entry:entry?.etag!==options.onlyIfMatch){conflicts++;return {modified:false};}
      const etag=String(++revision);entries.set(key,{etag,data:structuredClone(data)});return {modified:true,etag};
    }
  };
}
const call=(handler,role,body,extra={})=>handler(new Request('https://cc.example/.netlify/functions/game?game=cc-demo-12%2F7',{
  method:body?'POST':'GET',headers:{'X-CC-Role':role,'Content-Type':'application/json',...extra},...(body?{body:JSON.stringify(body)}:{})
}));

test('Netlify server enforces roles, preserves grades on retries, and isolates games',async()=>{
  const handler=createGameHandler(mockStorage());
  assert.equal((await call(handler,'invalid')).status,400);
  assert.equal((await call(handler,'shots')).status,200);
  assert.equal((await call(handler,'viewer',{path:'context',value:{}})).status,403);
  const context={id:uid(),type:'Half Court',reversals:2};
  assert.equal((await call(handler,'shots',{path:'context',value:context})).status,403);
  assert.equal((await call(handler,'quality',{path:'context',value:context})).status,200);
  const shot={...newShot({zone:'center-mid',period:'Q1',context,createdBy:'netlify-shots'}),made:true};
  assert.equal((await call(handler,'shots',{path:'shots/'+shot.id,value:shot})).status,200);
  assert.equal((await call(handler,'quality',{path:`shots/${shot.id}/grade`,value:'Gold'})).status,403);
  assert.equal((await call(handler,'shots',{path:`shots/${shot.id}/grade`,value:'Gold'})).status,200);
  await call(handler,'shots',{path:'shots/'+shot.id,value:shot});
  let state=await (await call(handler,'viewer')).json();
  assert.equal(state.shots[shot.id].grade,'Gold');assert.equal(state.shots[shot.id].reversals,2);
  assert.equal((await call(handler,'shots',{path:`shots/${shot.id}/grade`,value:'Fake'})).status,400);
  await call(handler,'shots',{path:`shots/${shot.id}/deleted`,value:true});
  await call(handler,'shots',{path:'shots/'+shot.id,value:shot});
  state=await (await call(handler,'viewer')).json();assert.equal(state.shots[shot.id].deleted,true);
  const other=await handler(new Request('https://cc.example/.netlify/functions/game?game=another-game',{headers:{'X-CC-Role':'viewer'}}));
  assert.deepEqual(await other.json(),{});
  const noKeys=createGameHandler(mockStorage());assert.equal((await call(noKeys,'shots')).status,200);
});

test('Netlify concurrent writes retry without losing a possession or a shot',async()=>{
  const storage=mockStorage(),handler=createGameHandler(storage);
  const context={id:uid(),type:'Half Court',reversals:2};
  const shot={...newShot({zone:'paint',period:'Q1',context,createdBy:'netlify-shots'}),made:false};
  const responses=await Promise.all([
    call(handler,'quality',{path:'context',value:context}),
    call(handler,'shots',{path:'shots/'+shot.id,value:shot})
  ]);
  assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.ok(storage.conflicts>=1);
  const state=await (await call(handler,'viewer')).json();
  assert.equal(state.context.id,context.id);assert.equal(state.shots[shot.id].id,shot.id);
  const ft={...newShot({zone:'ft',period:'Q1',context,createdBy:'netlify-shots'}),made:true};
  await Promise.all([call(handler,'shots',{path:'shots/'+ft.id,value:ft}),call(handler,'shots',{path:`shots/${shot.id}/grade`,value:'Review'})]);
  const stats=summarize(activeShots(await (await call(handler,'viewer')).json()));
  assert.equal(stats.ft.length,1);assert.equal(stats.fg.length,1);assert.equal(stats.grades.Review,1);
});

test('coach can run all tools and media is read only',async()=>{
  const handler=createGameHandler(mockStorage());
  const context={id:uid(),type:'Transition',reversals:0};
  assert.equal((await call(handler,'coach',{path:'context',value:context})).status,200);
  const shot={...newShot({zone:'top',period:'Q1',context,createdBy:'netlify-coach'}),made:true};
  assert.equal((await call(handler,'coach',{path:'shots/'+shot.id,value:shot})).status,200);
  assert.equal((await call(handler,'coach',{path:`shots/${shot.id}/grade`,value:'Silver'})).status,200);
  assert.equal((await call(handler,'media')).status,200);
  assert.equal((await call(handler,'media',{path:'context',value:context})).status,403);
  assert.equal((await call(handler,'media',{path:`shots/${shot.id}/grade`,value:'Gold'})).status,403);
  assert.equal((await call(handler,'coach',{path:`shots/${shot.id}/deleted`,value:true})).status,200);
  const client=new Store({},'test-game',()=>{},()=>{});client.demo=false;client.user={role:'coach'};
  assert.equal(client.can('shots'),true);assert.equal(client.can('quality'),true);assert.equal(client.can('media'),true);
  client.user={role:'media'};assert.equal(client.can('shots'),false);assert.equal(client.can('quality'),false);
});

test('three real client instances use the Netlify handler for the full courtside workflow',async()=>{
  const originalFetch=globalThis.fetch,handler=createGameHandler(mockStorage()),clients=[];
  globalThis.fetch=(url,options={})=>handler(new Request('https://cc.example'+url,options));
  try{
    for(const role of ['shots','quality','viewer']){
      const client=new Store({},'cc-demo-12/7',()=>{},()=>{});client.netlify=true;client.demo=false;
      await client.connect(role);clients.push(client);
    }
    const [shots,quality,viewer]=clients;
    await quality.write('context',{id:uid(),type:'Half Court',reversals:2},'quality');
    const shot={...newShot({zone:'center-mid',period:'Q2',context:await shots.read('context'),createdBy:shots.user.uid}),made:true};
    await shots.write('shots/'+shot.id,shot,'shots');
    await shots.write(`shots/${shot.id}/grade`,'Silver','shots');
    await viewer.refresh();
    const stats=summarize(activeShots(viewer.state));assert.equal(stats.swungMakes,1);assert.equal(stats.grades.Silver,1);
    await assert.rejects(()=>viewer.write(`shots/${shot.id}/grade`,'Gold','shots'),/requires/);
  }finally{clients.forEach(c=>c.close());globalThis.fetch=originalFetch;}
});
