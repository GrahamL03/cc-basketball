import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newShot,activeShots,summarizeMedia,uid} from '../model.js';

test('media points and shooting splits use only active results and filter by period',()=>{
  const context={id:uid(),type:'Half Court',reversals:2};
  const shot=(zone,period,made)=>({...newShot({zone,period,context,createdBy:'netlify-coach'}),made});
  const attempts=[shot('paint','Q1',true),shot('top','Q1',true),shot('top','Q1',false),shot('ft','Q2',true),shot('ft','Q2',false),{...shot('paint','Q2',true),deleted:true}];
  const shots=activeShots({shots:Object.fromEntries(attempts.map(s=>[s.id,s]))});
  const s=summarizeMedia(shots);
  assert.equal(s.points,6);assert.equal(s.fgm,2);assert.equal(s.fga,3);assert.equal(s.threeMade,1);assert.equal(s.threeAttempts,2);
  assert.equal(s.twoMade,1);assert.equal(s.twoAttempts,1);assert.equal(s.ftm,1);assert.equal(s.fta,2);
  assert.deepEqual(s.periods.map(p=>p.points),[5,1,0,0]);
  assert.equal(summarizeMedia(shots.filter(s=>s.period==='Q2')).points,1);
  assert.equal(summarizeMedia([]).points,0);
});
