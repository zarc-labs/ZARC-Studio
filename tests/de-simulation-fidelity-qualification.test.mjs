// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// S03-03 simulation-fidelity qualification: re-runs the declared criteria
// (lockstep determinism, lockstep clock, seed sensitivity, runtime budget,
// honest fidelity labelling) against tools/simulation-headless.mjs on the
// locked in-repository scenarios. This test qualifies the headless harness
// only; it is not a physical or hardware qualification.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const RUN_BUDGET_MS=5000;

function runScenario(path){
 return execFileSync(process.execPath,['tools/simulation-headless.mjs',path],
  {stdio:['ignore','pipe','pipe'],maxBuffer:16*1024*1024});
}
const sha256=buffer=>createHash('sha256').update(buffer).digest('hex');

test('S03-03 lockstep determinism: three consecutive runs of the locked scenario are byte-identical',()=>{
 const digests=new Set();
 for(let i=0;i<3;i++)digests.add(sha256(runScenario('examples/simulation-scenario.json')));
 assert.equal(digests.size,1);
});

test('S03-03 lockstep clock: every frame holds the 100 ms step with zero dropped or pending time',()=>{
 const doc=JSON.parse(runScenario('examples/simulation-scenario.json').toString('utf8'));
 assert.equal(doc.version,1);
 assert.equal(doc.frames.length,8);
 assert.equal(doc.dropped,0);
 for(const frame of doc.frames){
  assert.equal(frame.clock.stepMs,100);
  assert.equal(frame.clock.droppedMs,0);
  assert.equal(frame.clock.pendingMs,0);
 }
 assert.equal(doc.final.clock.ticks,8);
 assert.equal(doc.final.clock.elapsedMs,800);
});

test('S03-03 seed sensitivity: a different seed yields a different result digest',()=>{
 const dir=mkdtempSync(join(tmpdir(),'s03-03-'));
 try{
  const base=JSON.parse(readFileSync('examples/simulation-scenario.json','utf8'));
  const other=join(dir,'seed-43.json');
  writeFileSync(other,JSON.stringify({...base,seed:43}));
  const a=sha256(runScenario('examples/simulation-scenario.json'));
  const b=sha256(runScenario(other));
  assert.notEqual(a,b);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('S03-03 runtime performance: one locked 8-step replay finishes inside the declared budget',()=>{
 const started=process.hrtime.bigint();
 runScenario('examples/simulation-scenario.json');
 const elapsedMs=Number(process.hrtime.bigint()-started)/1e6;
 assert.ok(elapsedMs<RUN_BUDGET_MS,`replay took ${elapsedMs} ms, budget ${RUN_BUDGET_MS} ms`);
});

test('S03-03 fidelity labelling: the result keeps the honest behavioural-model ceiling',()=>{
 const doc=JSON.parse(runScenario('examples/simulation-scenario.json').toString('utf8'));
 const metadata=doc.frames[0].model.metadata;
 assert.equal(metadata.modelKind,'synthetic-behavioural');
 assert.equal(metadata.sourceKind,'simulated');
 assert.equal(metadata.deterministic,true);
 assert.match(metadata.fidelity,/Educational/);
 assert.ok(metadata.limitations.some(text=>text.includes('Not actual ZARC execution or hardware qualification')));
});

test('S03-03 sweep determinism: two runs of the locked sweep scenario are byte-identical',()=>{
 const a=sha256(runScenario('examples/simulation-sweep.json'));
 const b=sha256(runScenario('examples/simulation-sweep.json'));
 assert.equal(a,b);
});
