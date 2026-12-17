/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Key C11 acceptance: one complete virtual experiment from in-repo ECU signal
// generation through recording, exchange and reproducible analysis. Everything
// runs on the offline synthetic reference engine; no live ECU feed exists in
// this repository and none is claimed.
import {test} from 'node:test';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createReferenceSimulation,REFERENCE_DESCRIPTOR} from '../lab/simulation-reference.mjs';
import {createReferenceMeasurement,signalKey,signalSeries,exportMeasurementJSON,importMeasurementJSON,exportMeasurementCSV,importMeasurementCSV,exportTriggerWindowJSON,importTriggerWindowJSON,replayTriggerWindow,playback,measurementStatistics} from '../lab/measurement.mjs';
import {measurementReport,measurementSpectrum,measurementCursor,measurementCadence,filterMeasurement,deriveMeasurement,deriveMeasurementExpression,validateCalibration,editCalibration,compareCalibration,calibrationTable,calibrationGeometry} from '../lab/measurement-analysis.mjs';
import {compareRuns} from '../lab/measurement.mjs';

const baseIdentity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'virtual-experiment',providerId:REFERENCE_DESCRIPTOR.id,mode:'synthetic'};
const STEPS=15,THROTTLE=.6,THRESHOLD=1;
const csvVerify=join(fileURLToPath(new URL('.',import.meta.url)),'..','tools','measurement-csv-verify.py');

// One deterministic virtual experiment run. Returns every admitted artifact of
// the pipeline without asserting on them, so stages stay independently checkable.
function experiment(sessionId,{trigger=true}={}){
 const engine=createReferenceSimulation(undefined,{seed:7});
 const identity={...baseIdentity,sessionId};
 const initial=engine.snapshot();
 const speedKey=signalKey(createReferenceMeasurement(identity,initial).export().catalog.find(d=>d.localId==='speed'));
 const adapter=createReferenceMeasurement(identity,initial,{capacity:1200,...(trigger?{triggerCapture:{trigger:{signalKey:speedKey,operator:'at-or-above',threshold:THRESHOLD},preEvents:8,postEvents:4}}:{})});
 engine.start();
 const frames=[];
 for(let i=0;i<STEPS;i++){const frame=engine.step({throttle:THROTTLE});frames.push(frame);adapter.appendSnapshot(frame);}
 engine.stop();engine.close();
 return {engine,identity,frames,speedKey,adapter,record:adapter.export()};
}

test('complete virtual ECU experiment: signal generation, recording, exchange and reproducible analysis',()=>{
 const run=experiment('virtual-experiment-1');
 const {identity,speedKey,adapter,record}=run;
 // Signal generation stage: every deterministic snapshot was admitted in order.
 assert.equal(record.identity.sessionId,'virtual-experiment-1');
 assert.equal(record.identity.providerId,REFERENCE_DESCRIPTOR.id);
 assert.equal(record.provenance.providerVersion,REFERENCE_DESCRIPTOR.version);
 assert.equal(record.dropped,0);
 const per=record.catalog.length;
 assert.equal(record.events.length,(STEPS+1)*per);
 const speed=signalSeries(record,speedKey);
 assert.equal(speed.points.length,STEPS+1);
 assert.equal(speed.points.at(-1).value,run.frames.at(-1).model.vehicle.speed);

 // Recording stage: strict JSON and canonical CSV exchange round-trips.
 const json=exportMeasurementJSON(record),reimported=importMeasurementJSON(json);
 assert.deepEqual(reimported,record);
 const csv=exportMeasurementCSV(record),fromCsv=importMeasurementCSV(csv);
 assert.deepEqual(fromCsv,record);
 assert.equal(exportMeasurementCSV(fromCsv),csv);

 // Independent Python reader over the exact exchanged bytes.
 const root=mkdtempSync(join(tmpdir(),'zarc-virtual-experiment-'));
 try{
  const jsonPath=join(root,'reference.json'),csvPath=join(root,'record.csv');
  writeFileSync(jsonPath,json);writeFileSync(csvPath,csv);
  const proc=spawnSync(process.platform==='win32'?'python':'python3',[csvVerify,csvPath,jsonPath],{encoding:'utf8'});
  assert.equal(proc.status,0,proc.stderr);
  const result=JSON.parse(proc.stdout);
  assert.equal(result.matched,true);assert.equal(result.events,record.events.length);
 }finally{rmSync(root,{recursive:true,force:true});}

 // Replay stage: the re-imported CSV recording replays identically.
 const player=playback(fromCsv);
 const consumed=[];
 for(let event=player.next();event!==null;event=player.next())consumed.push(event);
 assert.deepEqual(consumed,record.events);
 assert.equal(player.position,record.events.length);

 // Live inspection, cursors, filtering and cadence over the retained recording.
 const monitor=adapter.monitor({clockDomain:'simulation',nowMs:STEPS*100});
 const monitored=monitor.find(row=>signalKey(row.definition)===speedKey);
 assert.equal(monitored.quality,'valid');
 assert.equal(monitored.value,speed.points.at(-1).value);
 const cursor=measurementCursor(record,'simulation',850);
 const cursorSpeed=cursor.signals.find(row=>row.key===speedKey);
 assert.equal(cursorSpeed.timestamp.timeMs,800);
 assert.equal(cursorSpeed.value,speed.points.find(p=>p.timestamp.timeMs===800).value);
 const filtered=filterMeasurement(record,speedKey,{fromMs:300,toMs:800});
 assert.deepEqual(filtered.points.map(p=>p.timestamp.timeMs),[300,400,500,600,700,800]);
 const cadence=measurementCadence(record,speedKey,100);
 assert.equal(cadence.missingPositions,0);
 assert.equal(cadence.retainedSamples,STEPS+1);

 // Statistics and spectrum over the same validated snapshot.
 const stats=measurementStatistics(record,speedKey);
 assert.equal(stats.validSamples,STEPS+1);
 assert.equal(stats.min,0);
 assert.equal(stats.max,Math.max(...speed.points.map(p=>p.value)));
 const spectrum=measurementSpectrum(record,speedKey);
 assert.equal(spectrum.sampleCount,STEPS+1);
 assert.equal(spectrum.sampleRateHz,10);
 assert.equal(spectrum.bins.length,(STEPS+1)/2+1);
 assert.ok(spectrum.bins.every(b=>Number.isFinite(b.amplitude)&&b.amplitude>=0));

 // Derived expressions and series over exact same-clock joins.
 const doubled=deriveMeasurementExpression(record,speedKey,speedKey,{op:'multiply',left:{signal:'A'},right:{constant:2}});
 assert.equal(doubled.points.length,STEPS+1);
 assert.ok(doubled.points.every((p,i)=>p.quality==='valid'&&p.value===2*speed.points[i].value));
 const difference=deriveMeasurement(record,speedKey,speedKey,'subtract');
 assert.ok(difference.points.every(p=>p.quality==='valid'&&p.value===0));

 // Trigger stage: the window selects the exact admitted threshold crossing.
 const window=adapter.triggerWindow();
 assert.equal(window.state,'completed');
 assert.equal(window.identity.sessionId,identity.sessionId);
 const crossing=record.events.find(e=>e.type==='signal'&&e.payload.signalKey===speedKey&&e.payload.value>=THRESHOLD);
 assert.equal(window.triggerSequence,crossing.sequence);
 const trigger=window.events.find(e=>e.sequence===window.triggerSequence);
 assert.equal(trigger.payload.value,crossing.payload.value);
 assert.equal(window.events.length,window.seen-window.omittedBefore);
 assert.ok(record.events.length>window.events.length,'ordinary acquisition is not interrupted');
 const restored=importTriggerWindowJSON(exportTriggerWindowJSON(window));
 assert.deepEqual(restored,window);
 const replay=replayTriggerWindow(restored);
 let replayed=0;
 for(let event=replay.next();event!==null;event=replay.next())replayed++;
 assert.equal(replayed,window.events.length);
 assert.equal(replay.position,window.events.length);
 assert.equal(replay.triggerSequence,window.triggerSequence);

 // Annotation report binds to the exact retained trigger event.
 const report=measurementReport(record,[{id:'note-crossing',sequence:window.triggerSequence,text:'Threshold crossing in the virtual experiment'}]);
 assert.equal(report.retainedEvents,record.events.length);
 assert.equal(report.annotations.length,1);
 assert.deepEqual(report.annotations[0].timestamp,crossing.timestamp);

 // Offline calibration workflow over the same experiment identity space.
 const dataset={schema:'zarc-studio.offline-calibration/1',datasetId:'virtual-experiment-scaling',revision:1,
  parameters:[{id:'speed-scale',unit:'1',min:0,max:2,axes:[{unit:'m/s',points:[0,10,20]}],values:[1,1,1]}]};
 validateCalibration(dataset);
 const edited=editCalibration(dataset,'speed-scale',1,1.25);
 assert.equal(edited.revision,2);
 const diff=compareCalibration(dataset,edited);
 assert.equal(diff.rows.length,1);
 assert.deepEqual(diff.rows[0],{parameterId:'speed-scale',index:1,left:1,right:1.25,unit:'1'});
 const table=calibrationTable(edited,'speed-scale');
 assert.equal(table.rows.length,3);
 assert.equal(table.rows[1].cells[0].value,1.25);
 const geometry=calibrationGeometry(edited,'speed-scale');
 assert.equal(geometry.kind,'curve');
 assert.equal(geometry.points.length,3);

 // Reproducible analysis: every product recomputed from the exchanged CSV
 // recording is byte-identical to the product over the original recording.
 assert.equal(JSON.stringify(measurementStatistics(fromCsv,speedKey)),JSON.stringify(stats));
 assert.equal(JSON.stringify(measurementSpectrum(fromCsv,speedKey)),JSON.stringify(spectrum));
 assert.equal(JSON.stringify(filterMeasurement(fromCsv,speedKey,{fromMs:300,toMs:800})),JSON.stringify(filtered));
 assert.equal(JSON.stringify(deriveMeasurementExpression(fromCsv,speedKey,speedKey,{op:'multiply',left:{signal:'A'},right:{constant:2}})),JSON.stringify(doubled));
 assert.equal(JSON.stringify(measurementCursor(fromCsv,'simulation',850)),JSON.stringify(cursor));
});

test('same-seed second virtual session reproduces identical measurements and compares with zero delta',()=>{
 const a=experiment('virtual-experiment-a',{trigger:false});
 const b=experiment('virtual-experiment-b',{trigger:false});
 assert.deepEqual(a.record.catalog,b.record.catalog);
 assert.deepEqual(a.record.provenance,b.record.provenance);
 assert.deepEqual(b.record.events,a.record.events.map(e=>({...e,identity:b.identity})));
 const comparison=compareRuns(a.record,b.record,a.speedKey,{aligned:true});
 assert.equal(comparison.rows.length,STEPS+1);
 assert.ok(comparison.rows.every(row=>row.delta===0));
 assert.match(comparison.alignment,/caller-declared/);
 assert.throws(()=>compareRuns(a.record,b.record,a.speedKey));
});