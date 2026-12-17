/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-17: scale-bound performance test over architecture validation.
   The maximum admitted model (domain ceilings: 128 ECUs, 256 services, 512
   links) must validate deterministically inside a generous declared budget.
   Timings are host observations, never hardware qualification. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildMaxScaleSnapshot,runArchScaleBenchmark,SCALE_BOUND} from '../tools/de-arch-scale-benchmark.mjs';
import {inspectArchitecture} from '../lab/architecture-model.mjs';

test('the maximum admitted architecture validates at the declared scale bound',()=>{
  const snapshot=buildMaxScaleSnapshot();
  assert.equal(snapshot.ecus.length,SCALE_BOUND.ecus);
  assert.equal(snapshot.services.length,SCALE_BOUND.services);
  assert.equal(snapshot.links.length,SCALE_BOUND.links);
  const report=inspectArchitecture(snapshot);
  assert.equal(report.ecus.length,SCALE_BOUND.ecus);
  assert.equal(report.services.length,SCALE_BOUND.services);
  // Every service resolves to an admitted host; availability is total here.
  assert.ok(report.services.every(s=>s.available===true));
  assert.equal(JSON.stringify(inspectArchitecture(snapshot)),JSON.stringify(report));
});

test('scale-bound inspection stays inside the declared budget on this host',()=>{
  const report=runArchScaleBenchmark({repetitions:3,declaredBudgetMs:5000});
  assert.equal(report.basis,'measured-in-this-environment');
  assert.equal(report.deterministic,true);
  assert.equal(report.budget.status,'WITHIN');
  assert.ok(report.inspectionMs.medianMs>=0);
  assert.equal(report.model.ecus,SCALE_BOUND.ecus);
  assert.match(report.caveat,/not a hardware/);
});

test('benchmark bounds refuse invalid configurations',()=>{
  assert.throws(()=>runArchScaleBenchmark({repetitions:0}),/Invalid repetition/);
  assert.throws(()=>runArchScaleBenchmark({repetitions:21}),/Invalid repetition/);
  assert.throws(()=>runArchScaleBenchmark({declaredBudgetMs:0}),/Invalid declared budget/);
});