/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {runReferenceCampaign} from '../tools/reference-performance.mjs';

test('actual reference provider exercises each of the five architecture templates',()=>{
  const results=runReferenceCampaign({steps:8,warmups:0,repetitions:2});
  assert.deepEqual(results.map(r=>r.name),['distributed','domain','zonal','centralized','hybrid']);
  assert.equal(new Set(results.map(r=>r.projectSha256)).size,5);
  assert.equal(new Set(results.map(r=>r.inputsSha256)).size,1);
  for(const r of results){
    assert.equal(r.steps,8);
    assert.equal(r.deterministic,true);
    assert.equal(r.result,'MEASURED');
    assert.equal(r.acceptance,'NOT RUN');
    assert.equal(r.runs.length,2);
    assert.equal(r.runs[0].framesSha256,r.runs[1].framesSha256);
    assert.equal(r.runs[0].finalSha256,r.runs[1].finalSha256);
    assert.equal(r.runs[0].stepIntervalsMs.length,8);
  }
  for(const steps of [0,1025,1.5])assert.throws(()=>runReferenceCampaign({steps}));
});
