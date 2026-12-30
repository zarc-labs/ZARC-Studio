// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {Mission,SCENARIOS} from '../studio/mission.mjs';
import {buildCausalTimeline,compareMissionPositions} from '../studio/causal-timeline.mjs';
test('real mission replay and causal command boundaries remain consistent across configure and recovery',()=>{
  const m=new Mission();
  for(const [type,args] of SCENARIOS.architecture)m.command(type,args);
  for(const [type,args] of SCENARIOS.recovery.slice(1))m.command(type,args);
  const t=buildCausalTimeline(m,{limit:5000});
  assert.ok(t.rows.some(r=>r.kind==='fault'));
  assert.ok(t.rows.some(r=>r.kind==='frame'&&r.links.some(l=>l.basis==='candidate-message-match')));
  assert.deepEqual(compareMissionPositions(m,m.commands.length,m.commands.length).differences,[]);
  for(const r of t.rows)if(r.position!==null)assert.ok(r.position<=m.commands.length);
});
