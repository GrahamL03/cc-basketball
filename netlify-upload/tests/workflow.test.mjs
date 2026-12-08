import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newShot,activeShots,summarize,toCSV,uid} from '../model.js';
import {Store} from '../store.js';

test('two reversals → field goal → exact-shot grade → read-only dashboard; putback remains distinct',()=>{
  const context={id:uid(),type:'Half Court',reversals:2};
  const shot=newShot({zone:'left-wing',period:'Q2',context,createdBy:'logger',now:1000});
  context.reversals=3;context.type='Transition';
  assert.equal(shot.reversals,2);assert.equal(shot.type,'Half Court');
  const putback=newShot({zone:'paint',period:'Q2',context,createdBy:'logger',now:1001});
  assert.notEqual(shot.id,putback.id);
  const state={shots:{[shot.id]:{...shot,made:true},[putback.id]:{...putback,made:false}}};
  state.shots[shot.id].grade='Gold';
  let stats=summarize(activeShots(state));
  assert.equal(stats.swung.length,1);assert.equal(stats.swungMakes,1);assert.equal(stats.grades.Gold,1);assert.equal(stats.grades.Pending,1);
  state.shots[putback.id].grade='Review';
  assert.equal(summarize(activeShots(state)).grades.Review,1);
  const ft=newShot({zone:'ft',period:'Q2',context,createdBy:'logger',now:1002});
  state.shots[ft.id]={...ft,made:false};
  stats=summarize(activeShots(state));
  assert.equal(stats.fg.length,2);assert.equal(stats.ft.length,1);assert.equal(stats.ftm,0);assert.equal(ft.grade,'Gold');
  state.shots[putback.id].deleted=true;
  assert.equal(activeShots(state).length,2);
  assert.match(toCSV(Object.values(state.shots)),new RegExp(shot.id));
  assert.match(toCSV(Object.values(state.shots)),/"deleted"/);
  const early=newShot({zone:'center-mid',period:'Q1',createdBy:'logger'});
  assert.equal(early.points,2);assert.equal(early.type,'Unassigned');assert.equal(early.possessionId,'');
  assert.equal(summarize([{...early,made:true}]).swung.length,0);
});

test('three independent REST clients exchange exact shot records and grade-only writes',async()=>{
  // In-memory HTTP mock: tests REST paths and client behavior, NOT Firebase service or rules.
  const originalFetch=globalThis.fetch;
  let game={members:{logger:'shots',grader:'quality',viewer:'viewer'}};
  const writes=[];
  globalThis.fetch=async(url,options={})=>{
    const path=new URL(url).pathname.replace('/games/test-game','').replace(/\.json$/,'').split('/').filter(Boolean);
    let node=game;
    if(options.method==='PUT'){
      writes.push(path.join('/'));for(const part of path.slice(0,-1))node=node[part]??={};node[path.at(-1)]=JSON.parse(options.body);
    }
    let value=game;for(const part of path)value=value?.[part];
    return new Response(JSON.stringify(value??null),{status:200});
  };
  const clients=['logger','grader','viewer'].map(id=>{
    const s=new Store({apiKey:'test-key',databaseURL:'https://test.invalid'},'test-game',()=>{},()=>{});
    s.user={uid:id,role:game.members[id]};s.token='test';s.expires=Date.now()+3600000;return s;
  });
  try{
    const [logger,grader,viewer]=clients;
    const datedGame=new Store({apiKey:'test-key',databaseURL:'https://test.invalid'},'cc-demo-12/7',()=>{},()=>{});
    datedGame.token='test';datedGame.expires=Date.now()+3600000;
    assert.equal(new URL(await datedGame.url()).pathname,'/games/cc-demo-12~7.json');
    await grader.write('context',{id:uid(),type:'Half Court',reversals:2},'quality');
    const shot={...newShot({zone:'center-mid',period:'Q1',context:await logger.read('context'),createdBy:'logger'}),made:true};
    await logger.write(`shots/${shot.id}`,shot,'shots');
    await grader.refresh();assert.equal(grader.state.shots[shot.id].grade,'Pending');
    await assert.rejects(()=>grader.write(`shots/${shot.id}/grade`,'Gold','shots'),/requires the shots/);
    await logger.write(`shots/${shot.id}/grade`,'Gold','shots');
    await viewer.refresh();
    const stats=summarize(activeShots(viewer.state));
    assert.equal(stats.swungMakes,1);assert.equal(stats.swung.length,1);assert.equal(stats.grades.Gold,1);
    assert.deepEqual(writes,['context',`shots/${shot.id}`,`shots/${shot.id}/grade`]);
    await assert.rejects(()=>viewer.write('context',{},'quality'),/requires the quality/);
    // A failed follow-up refresh must not turn an acknowledged write into a retry.
    logger.refresh=async()=>{throw new Error('read unavailable');};
    await logger.write(`shots/${shot.id}/grade`,'Silver','shots');
    assert.equal(game.shots[shot.id].grade,'Silver');
  }finally{globalThis.fetch=originalFetch;clients.forEach(s=>s.close());}
});
