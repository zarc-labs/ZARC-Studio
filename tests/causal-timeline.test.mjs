// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCausalTimeline,inspectCausalChain,TimelineBookmarks,compareMissionPositions} from '../studio/causal-timeline.mjs';

const fixture=()=>({commands:[{},{}],events:[
  {kind:'command',timeMs:0,logSequence:2,type:'start'},
  {kind:'command',timeMs:100,logSequence:4,type:'tick'}],
  lab:{dropped:3,log:[
    {seq:1,timeMs:0,kind:'frame',action:'SEND',bus:'CAN',source:'a',destination:'b',signal:'speed',value:1},
    {seq:2,timeMs:0,kind:'frame',action:'RECEIVE',bus:'CAN',source:'a',destination:'b',signal:'speed',value:1},
    {seq:3,timeMs:100,kind:'frame',action:'SEND',bus:'CAN',source:'a',destination:'b',signal:'speed',value:2},
    {seq:4,timeMs:100,kind:'frame',action:'DROP',bus:'CAN',source:'a',destination:'b',signal:'speed',value:2}]}});
test('timeline correlates matching frames with explicit candidate basis and command boundaries',()=>{
  const t=buildCausalTimeline(fixture());
  assert.equal(t.droppedVehicleEvents,3);
  const c=inspectCausalChain(t,'vehicle:4');
  assert.equal(c[1].id,'vehicle:3');assert.equal(c[1].basis,'candidate-message-match');
  assert.equal(t.rows.find(r=>r.id==='vehicle:4').position,2);
});
test('bounded retention and unknown references are visible',()=>{
  const t=buildCausalTimeline(fixture(),{limit:2});
  assert.equal(t.rows.length,2);assert.ok(t.omitted>0);
  assert.equal(inspectCausalChain(t,'vehicle:1')[0].status,'OUTSIDE_RETENTION');
  assert.throws(()=>buildCausalTimeline(fixture(),{limit:0}));
});
test('bookmarks validate and return independent copies',()=>{
  const b=new TimelineBookmarks();b.add(2,' fault ');
  assert.equal(b.list()[0].label,'fault');b.list()[0].label='changed';
  assert.equal(b.list()[0].label,'fault');assert.throws(()=>b.add(-1,'bad'));
  b.remove(0);assert.equal(b.list().length,0);
});
test('comparison replays both command boundaries and rejects out of range positions',()=>{
  const m={commands:[{},{}],replay:p=>({view:()=>({vehicle:{speed:p},slots:{},ipc:{},road:'dry'})})};
  assert.deepEqual(compareMissionPositions(m,0,2).differences,[{field:'speed',before:0,after:2}]);
  assert.throws(()=>compareMissionPositions(m,0,3));
});
