/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Agent 12: actual synthetic engine -> checkpoint -> measurement -> offline exchange.
// No native execution, hardware or physical timing claim.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createReferenceSimulation,REFERENCE_DESCRIPTOR} from '../../lab/simulation-reference.mjs';
import {createReferenceMeasurement,signalKey,exportMeasurementJSON,importMeasurementJSON,importMeasurementCSV} from '../../lab/measurement.mjs';

const cli=fileURLToPath(new URL('../../tools/measurement-inspect.mjs',import.meta.url));
function run(...args){
 const output=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:15000,maxBuffer:16_000_000});
 assert.ifError(output.error);
 assert.equal(output.status,0,output.stderr);
 return output.stdout;
}
test('checkpoint continuation flows through typed measurement and real offline exchange with retained loss',()=>{
 const config={seed:123,hardware:{ports:[{id:'pwm-test',ecu:'ecu-0',kind:'pwm',direction:'output',initial:0}]}};
 const engine=createReferenceSimulation(undefined,config);
 const resumed=createReferenceSimulation(undefined,config);
 const dir=mkdtempSync(join(tmpdir(),'zarc-agent12-'));
 try{
  const identity={version:1,workspaceId:'integration',projectId:'virtual-lab',sessionGeneration:1,sessionId:'synthetic-run',providerId:REFERENCE_DESCRIPTOR.id,mode:'synthetic'};
  const initial=engine.snapshot();
  const count=initial.model.projectSamples.length+initial.model.hardwareSamples.length+initial.model.peripheralSamples.length;
  assert.ok(count>0);
  const adapter=createReferenceMeasurement(identity,initial,{capacity:count*2});
  engine.start();
  adapter.appendSnapshot(engine.step({ports:{'pwm-test':1000}}));
  engine.pause();
  const checkpoint=JSON.parse(JSON.stringify(engine.checkpoint()));
  assert.deepEqual(resumed.restore(checkpoint),engine.snapshot());
  engine.resume();resumed.resume();
  const expected=engine.step({ports:{'pwm-test':2000}});
  const actual=resumed.step({ports:{'pwm-test':2000}});
  assert.deepEqual(actual,expected);
  adapter.appendSnapshot(actual);
  adapter.appendSnapshot(resumed.step({ports:{'pwm-test':3000}}));
  const record=adapter.export();
  assert.equal(record.identity.mode,'synthetic');
  assert.equal(record.provenance.providerVersion,REFERENCE_DESCRIPTOR.version);
  assert.equal(record.provenance.sourceRevision,null);
  assert.equal(record.provenance.artifactSha256,null);
  assert.equal(record.events.length,count*2);
  assert.equal(record.dropped,count*2);
  assert.deepEqual([...new Set(record.events.map(e=>e.timestamp.timeMs))],[200,300]);
  const def=record.catalog.find(d=>d.localId==='peripheral.pwm-test');
  assert.ok(def);
  assert.equal(def.sourceId,'ecu-0');assert.equal(def.max,10000);
  const key=signalKey(def);
  const json=join(dir,'record.json'),csv=join(dir,'record.csv');
  writeFileSync(json,exportMeasurementJSON(record));
  const summary=JSON.parse(run('summary',json));
  assert.deepEqual(summary.identity,record.identity);
  assert.deepEqual(summary.provenance,record.provenance);
  assert.equal(summary.dropped,count*2);
  assert.equal(summary.firstSequence,count*2);
  assert.equal(summary.lastSequence,count*4-1);
  assert.deepEqual(summary.clocks,[{clockDomain:'simulation',firstTimeMs:200,lastTimeMs:300,count:count*2}]);
  assert.match(summary.interpretation,/not live execution/);
  const series=JSON.parse(run('series',json,key));
  assert.deepEqual(series.points.map(p=>p.value),[2000,3000]);
  assert.deepEqual(series.points.map(p=>p.timestamp.timeMs),[200,300]);
  const converted=run('convert',json,'csv');
  assert.deepEqual(importMeasurementCSV(converted),record);
  writeFileSync(csv,converted);
  assert.deepEqual(importMeasurementJSON(run('convert',csv,'json')),record);
  const before=adapter.export();
  resumed.stop();resumed.reset();
  assert.throws(()=>adapter.appendSnapshot(resumed.snapshot()));
  assert.deepEqual(adapter.export(),before);
 }finally{
  engine.close();resumed.close();rmSync(dir,{recursive:true,force:true});
 }
});
