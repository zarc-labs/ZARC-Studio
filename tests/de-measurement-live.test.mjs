/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §30 live acquisition: deterministic virtual observation steps are
   retained in a MeasurementSession without inventing time, units or quality. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLiveAcquisition,LIVE_ACQUISITION_FEED,signalKey,signalSeries} from '../lab/measurement.mjs';
import {createVirtualDiagnosticEnvironment} from '../diagnostics/injection.mjs';

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'live-1',providerId:'synthetic-fixture',mode:'synthetic'};
const origin={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic virtual plant; not physical measurement'};
const plant=()=>createVirtualDiagnosticEnvironment({environmentId:'virtual-plant',
 ecus:[{id:'ecu-1',label:'Front'},{id:'ecu-2',label:'Rear'}],
 channels:[{id:'speed',ecuId:'ecu-1',unit:'m/s',nominal:10,tolerance:.5,dtcCode:'P0100'},{id:'brake',ecuId:'ecu-2',unit:'1',nominal:0,tolerance:.1,dtcCode:'P0200'}]});
const channels={speed:{ecuId:'ecu-1',unit:'m/s'},brake:{ecuId:'ecu-2',unit:'1'}};

test('live acquisition retains deterministic steps with the source quality and declared units',()=>{
 assert.deepEqual(LIVE_ACQUISITION_FEED,['deterministic-step']);
 const environment=plant();
 const acquisition=createLiveAcquisition({identity,provenance:origin,environment,channels});
 const first=acquisition.step({timeMs:0});
 assert.equal(first.schema,'zarc-studio.live-acquisition-step/1');
 assert.equal(first.feed,'deterministic-step');
 assert.equal(first.informationClass,'SIMULATED');
 assert.equal(first.appended,2);
 assert.equal(first.acceptance,'NOT RUN');
 const record=acquisition.export();
 assert.equal(record.identity.sessionId,identity.sessionId);
 assert.equal(record.provenance.origin,origin.origin);
 assert.equal(record.catalog.length,2);
 assert.deepEqual(record.catalog.map(d=>[d.namespace,d.localId,d.sourceId,d.unit,d.clockDomain]),
  [['zarc.virtual-environment','speed','ecu-1','m/s','simulation'],['zarc.virtual-environment','brake','ecu-2','1','simulation']]);
 const speed=record.catalog[0];
 assert.deepEqual(signalSeries(record,signalKey(speed)).points,[{sequence:0,timestamp:{clockDomain:'simulation',timeMs:0},quality:'valid',value:10}]);
 // A declared virtual fault changes the observed quality, never the admission.
 environment.injectFault({faultId:'dropout',kind:'sensor-dropout',target:'speed',timeMs:50,severity:1});
 const second=acquisition.step({timeMs:100});
 assert.equal(second.timeMs,100);
 assert.equal(second.step,2);
 const after=acquisition.export();
 const speedPoints=signalSeries(after,signalKey(speed)).points;
 assert.equal(speedPoints.at(-1).quality,'disconnected');
 assert.equal(speedPoints.at(-1).value,null);
 assert.equal(signalSeries(after,signalKey(after.catalog[1])).points.at(-1).quality,'valid');
 const monitored=acquisition.monitor({clockDomain:'simulation',nowMs:100});
 assert.equal(monitored.find(row=>row.definition.localId==='speed').quality,'disconnected');
 assert.equal(monitored.find(row=>row.definition.localId==='brake').value,0);
 const summary=acquisition.summary();
 assert.equal(summary.steps,2);
 assert.equal(summary.lastTimeMs,100);
 assert.equal(summary.informationClass,'SIMULATED');
 assert.equal(summary.feed,'deterministic-step');
 assert.match(summary.note,/not physical measurement/);
 assert.equal(acquisition.limitations.length,3);
 assert.equal(acquisition.feed,'deterministic-step');
});

test('live acquisition refuses inferred clocks, missing units and incomplete observation sets',()=>{
 const environment=plant();
 const acquisition=createLiveAcquisition({identity,provenance:origin,environment,channels});
 acquisition.step({timeMs:0});
 assert.throws(()=>acquisition.step({timeMs:0}),/clock must advance/);
 assert.throws(()=>acquisition.step({timeMs:-1}),/Explicit caller-declared clock/);
 assert.throws(()=>acquisition.step(),/Explicit caller-declared clock/);
 assert.throws(()=>createLiveAcquisition({identity,provenance:origin,environment}),/declared channel inventory/);
 assert.throws(()=>createLiveAcquisition({identity,provenance:origin,environment,channels:{speed:{ecuId:'ecu-1',unit:'m/s'}}}),/required for brake/);
 assert.throws(()=>createLiveAcquisition({identity,provenance:origin,environment,channels:{...channels,speed:{ecuId:'ecu-1',unit:'m/s'},brake:{ecuId:'ecu-2',unit:'1'},extra:{ecuId:'ecu-1',unit:'1'}}}),/Undeclared channel supplied/);
 assert.throws(()=>createLiveAcquisition({identity,provenance:origin,environment:{step:()=>({})},channels}),/deterministic step source/);
 assert.throws(()=>createLiveAcquisition({identity,provenance:origin,environment:{step:()=>({observations:[]}),definedState:()=>[]},channels}),/Invalid virtual channel inventory/);
 // A source that reports a clock other than the declared step time is refused.
 const lying={definedState:()=>[{channelId:'speed',ecuId:'ecu-1'},{channelId:'brake',ecuId:'ecu-2'}],
  step:()=>({observations:[{channelId:'speed',ecuId:'ecu-1',timeMs:5,value:1,quality:'valid'},{channelId:'brake',ecuId:'ecu-2',timeMs:5,value:0,quality:'valid'}]})};
 assert.throws(()=>createLiveAcquisition({identity,provenance:origin,environment:lying,channels}).step({timeMs:10}),/does not match the declared step time/);
 // A partial observation set is refused, never partially retained.
 const partial={definedState:()=>[{channelId:'speed',ecuId:'ecu-1'},{channelId:'brake',ecuId:'ecu-2'}],
  step:()=>({observations:[{channelId:'speed',ecuId:'ecu-1',timeMs:0,value:1,quality:'valid'}]})};
 assert.throws(()=>createLiveAcquisition({identity,provenance:origin,environment:partial,channels}).step({timeMs:0}),/every declared channel/);
 // A quality without a value, or a value without a quality, is refused.
 const mismatched={definedState:()=>[{channelId:'speed',ecuId:'ecu-1'}],
  step:()=>({observations:[{channelId:'speed',ecuId:'ecu-1',timeMs:0,value:3,quality:'disconnected'}]})};
 assert.throws(()=>createLiveAcquisition({identity,provenance:origin,environment:mismatched,channels:{speed:{ecuId:'ecu-1',unit:'m/s'}}}).step({timeMs:0}),/value and quality disagree/);
});

test('live acquisition honours the retained-session capacity and reports loss',()=>{
 const acquisition=createLiveAcquisition({identity,provenance:origin,environment:plant(),channels,capacity:2});
 acquisition.step({timeMs:0});
 acquisition.step({timeMs:100});
 const record=acquisition.export();
 assert.equal(record.capacity,2);
 assert.ok(record.dropped>0);
 assert.equal(record.events.length,2);
 assert.ok(acquisition.summary().dropped>0);
 assert.ok(acquisition.summary().droppedSignals>0);
});