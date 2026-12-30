// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {DemonstrationSession,GUIDES,DEMO_VIEWS} from '../studio/demonstration-mode.mjs';

test('all guides execute and export a scoped reproducible result',()=>{
  assert.equal(DEMO_VIEWS.length,5);
  for(const id of Object.keys(GUIDES)){
    const s=new DemonstrationSession();s.select(id);
    for(let i=0;i<GUIDES[id].steps.length;i++)s.next();
    const evidence=s.export();
    assert.equal(evidence.origin,'SYNTHETIC_BEHAVIOURAL');
    assert.equal(evidence.completedSteps,GUIDES[id].steps.length);
    assert.ok(evidence.results.length&&evidence.results.every(r=>r.status==='PASS'),JSON.stringify(evidence.results));
    assert.deepEqual(s.view().state,s.mission.replay().view());
    const n=s.mission.commands.length;s.next();assert.equal(s.mission.commands.length,n);
  }
});
test('timeline inspection leaves active session unchanged and reset clears evidence',()=>{
  const s=new DemonstrationSession();s.next();s.next();
  const before=s.export();assert.equal(s.view(0).state.vehicle.mode,'OFF');
  assert.deepEqual(s.export(),before);
  s.select('ota');assert.equal(s.position,0);assert.equal(s.export().mission.commands.length,0);
  assert.throws(()=>s.select('unknown'));
});
