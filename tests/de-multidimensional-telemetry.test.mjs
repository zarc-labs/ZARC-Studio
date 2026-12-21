/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {multidimensionalTelemetryView,TELEMETRY_VIEW_LIMITS} from '../lab/measurement-analysis.mjs';
import {MeasurementSession,signalKey} from '../lab/measurement.mjs';

/* S03-17 declared criteria T1-T6 (lab/measurement-analysis.mjs header).
   Synthetic fixtures only; no native execution, no physical measurement claim. */

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic test fixture; no native execution'};

function fixtureSession(){
 const sim={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-engine',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:200,staleAfterMs:50};
 const torque={...sim,localId:'torque',sourceId:'ecu-engine',unit:'Nm',min:0,max:400};
 const temp={...sim,localId:'coolant',sourceId:'ecu-coolant',clockDomain:'logical',unit:'K',min:200,max:400};
 const s=new MeasurementSession({identity,provenance,catalog:[sim,torque,temp],capacity:64});
 let seq=0;
 for(let i=0;i<8;i++){
  for(const [d,v,q] of [[sim,[10,20,30,40,50,60,70,80][i],'valid'],[torque,[5,6,7,8,9,10,11,12][i],'valid']]){
   s.append({version:1,identity,sequence:seq++,timestamp:{clockDomain:d.clockDomain,timeMs:i*10},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:q,value:v}});
  }
 }
 // One invalid sample on the simulation-domain speed signal after the sweep,
 // with no torque sample at that time (a missing position, never interpolated).
 s.append({version:1,identity,sequence:seq++,timestamp:{clockDomain:'simulation',timeMs:80},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(sim),quality:'invalid',value:null}});
 for(let i=0;i<4;i++)s.append({version:1,identity,sequence:seq++,timestamp:{clockDomain:'logical',timeMs:100+i*25},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(temp),quality:'valid',value:300+i}});
 return {session:s,sim,torque,temp,keys:[signalKey(sim),signalKey(torque),signalKey(temp)]};
}

test('T1/T2/T3 group declared dimensions into domain-local aligned grid panels',()=>{
 const {session,keys}=fixtureSession();
 const view=multidimensionalTelemetryView(session.export(),{dimensions:[keys[0],keys[1],keys[2]]});
 assert.equal(view.schema,'zarc-studio.multidimensional-telemetry/1');
 assert.equal(view.panels.length,2,'One panel per declared clock domain');
 const sim=view.panels.find(p=>p.clockDomain==='simulation');
 assert.equal(sim.gridCount,9,'Shared domain-local grid over retained simulation times');
 assert.equal(sim.truncated,false);
 const row0=sim.rows[0];
 assert.equal(row0.timeMs,0);
 assert.equal(row0.samples.length,2);
 assert.equal(row0.samples[0].signalKey,keys[0]);
 assert.equal(row0.samples[0].value,10);
 assert.equal(row0.samples[1].signalKey,keys[1]);
 assert.equal(row0.samples[1].value,5);
 const logical=view.panels.find(p=>p.clockDomain==='logical');
 assert.equal(logical.gridCount,4);
 assert.equal(logical.rows[0].timeMs,100,'Timestamps stay domain-local');
 assert.deepEqual(view.latest.map(l=>[l.latest.quality,l.latest.value]),[['invalid',null],['valid',12],['valid',303]],'Latest retained observation per dimension keeps its own quality');
 assert.ok(view.interpretation.includes('no synchronization between domains is inferred'));
});

test('T4 invalid samples stay explicit quality markers and are never interpolated',()=>{
 const {session,keys}=fixtureSession();
 const view=multidimensionalTelemetryView(session.export(),{dimensions:[keys[0],keys[1]]});
 const row=view.panels[0].rows.find(r=>r.timeMs===80);
 assert.ok(row,'Retained invalid sample keeps its grid position');
 assert.equal(row.samples[0].quality,'invalid');
 assert.equal(row.samples[0].value,null,'Invalid value is null, never interpolated');
 assert.equal(row.samples[1],null,'Absent dimension at a grid position stays an explicit null slot');
});

test('T5 bounded lookback window and grid truncation flags',()=>{
 const {session,keys}=fixtureSession();
 const windowed=multidimensionalTelemetryView(session.export(),{dimensions:[keys[0]],windowMs:25});
 assert.equal(windowed.windowMs,25);
 assert.equal(windowed.lookbackFloorMs,56,'Window is a bounded lookback from the latest retained time');
 assert.equal(windowed.panels[0].gridCount,3);
 // Force truncation with a synthetic dense recording.
 const dense={...identity};
 const catalog=[{namespace:'zarc',schemaVersion:1,localId:'x',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'V',min:0,max:1,staleAfterMs:null}];
 const s=new MeasurementSession({identity:dense,provenance,catalog,capacity:4096});
 for(let i=0;i<300;i++)s.append({version:1,identity:dense,sequence:i,timestamp:{clockDomain:'simulation',timeMs:i},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(catalog[0]),quality:'valid',value:i/300}});
 const rec=s.export();
 const v=multidimensionalTelemetryView(rec,{dimensions:[signalKey(catalog[0])]});
 assert.equal(v.panels[0].truncated,true);
 assert.equal(v.panels[0].gridCount,300);
 assert.equal(v.panels[0].rows.length,TELEMETRY_VIEW_LIMITS.maxGridPoints);
 assert.equal(v.panels[0].rows[0].timeMs,300-TELEMETRY_VIEW_LIMITS.maxGridPoints,'Most recent retained positions kept');
 assert.equal(v.panels[0].rows.at(-1).timeMs,299);
});

test('T1/T6 refusals and identity/provenance preservation, deterministic output',()=>{
 const {session,keys}=fixtureSession();
 assert.throws(()=>multidimensionalTelemetryView(session.export(),{dimensions:[]}),/Select 1 to 8/);
 assert.throws(()=>multidimensionalTelemetryView(session.export(),{dimensions:[keys[0],keys[0]]}),/unique/);
 assert.throws(()=>multidimensionalTelemetryView(session.export(),{dimensions:['not-a-signal']}),/not found|unknown|Unknown|no signal/i);
 assert.throws(()=>multidimensionalTelemetryView(session.export(),{dimensions:[keys[0]],windowMs:0}),/window/i);
 assert.throws(()=>multidimensionalTelemetryView(session.export(),{dimensions:[keys[0],keys[1],keys[2],'k4','k5','k6','k7','k8','k9']}),/Select 1 to 8/);
 const a=multidimensionalTelemetryView(session.export(),{dimensions:keys});
 const b=multidimensionalTelemetryView(session.export(),{dimensions:keys});
 assert.deepEqual(a,b,'Deterministic view output');
 assert.deepEqual(a.identity,identity);
 assert.deepEqual(a.provenance,provenance);
});
