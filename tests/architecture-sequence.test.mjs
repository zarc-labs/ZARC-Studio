/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* AST-014 tests: sequence diagrams are deterministic projections of retained
   measurement traces. Participants, messages and lifelines come from
   eventTimeline rows (communication events become sender/receiver messages,
   lifecycle events become self observations, signal samples are excluded);
   compareRuns rows project as co-temporal sample correlation with honest
   limitations. Unsupported sources are refused. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MeasurementSession,signalKey,eventTimeline,compareRuns} from '../lab/measurement.mjs';
import {sequenceDiagram,comparisonSequenceDiagram,renderSequenceText,renderSequenceMermaid,renderSequenceSvg} from '../lab/architecture-sequence.mjs';

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
const origin={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic test fixture; no native execution'};
const speed={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-1',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:10};
const session=overrides=>new MeasurementSession({identity,provenance:origin,catalog:[speed],capacity:8,...overrides});
const signal=(seq,time,value,identityOverride=identity)=>({version:1,identity:identityOverride,sequence:seq,timestamp:{clockDomain:'simulation',timeMs:time},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(speed),quality:'valid',value}});
const communication=(seq,time)=>({version:1,identity,sequence:seq,timestamp:{clockDomain:'simulation',timeMs:time},type:'diagnostic',payload:{schema:'zarc-studio.observed-event/1',kind:'communication',sourceId:'ecu-1',eventId:'msg-'+seq,quality:'valid',sender:'ecu-1',receiver:'ecu-2',channel:'virtual-link',label:'Frame '+seq}});
const task=(seq,time)=>({version:1,identity,sequence:seq,timestamp:{clockDomain:'simulation',timeMs:time},type:'lifecycle',payload:{schema:'zarc-studio.observed-event/1',kind:'task',sourceId:'ecu-1',eventId:'task-'+seq,quality:'valid',sender:null,receiver:null,channel:null,label:'Task '+seq}});
const trace=()=>{const s=session();s.append(signal(0,0,5));s.append(communication(1,10));s.append(task(2,20));return s.export()};

test('eventTimeline rows project participants, messages and lifelines deterministically',()=>{
 const rows=eventTimeline(trace(),'simulation');
 const diagram=sequenceDiagram(rows);
 assert.equal(diagram.schema,'zarc-studio.sequence-diagram/1');
 assert.equal(diagram.source,'event-timeline');
 assert.equal(diagram.clockDomain,'simulation');
 assert.deepEqual(diagram.participants.map(p=>p.id),['ecu-1','ecu-2']);
 assert.equal(diagram.messages.length,2);
 assert.equal(diagram.ignoredSignals,1);
 assert.deepEqual(diagram.messages[0],{id:'m:1',from:'ecu-1',to:'ecu-2',channel:'virtual-link',label:'Frame 1',timeMs:10,sequence:1,kind:'communication'});
 assert.equal(diagram.messages[1].to,null);
 assert.equal(diagram.messages[1].kind,'self');
 assert.deepEqual(sequenceDiagram(rows),diagram);
});

test('the kind filter admits only the requested observed event kind',()=>{
 const rows=eventTimeline(trace(),'simulation');
 const diagram=sequenceDiagram(rows,{kind:'communication'});
 assert.equal(diagram.messages.length,1);
 assert.equal(diagram.messages[0].kind,'communication');
 assert.equal(sequenceDiagram(rows,{kind:'task'}).messages.length,1);
 assert.equal(sequenceDiagram(rows,{kind:'task'}).messages[0].kind,'self');
});

test('compareRuns rows project as two lifelines with co-temporal sample correlation',()=>{
 const a=session(),b=session({identity:{...identity,sessionId:'run-2'}});
 a.append(signal(0,0,5));b.append(signal(0,0,7,{...identity,sessionId:'run-2'}));
 const comparison=compareRuns(a.export(),b.export(),signalKey(speed),{aligned:true});
 const diagram=comparisonSequenceDiagram(comparison);
 assert.equal(diagram.source,'comparison-run');
 assert.deepEqual(diagram.participants.map(p=>p.label),['run-1','run-2']);
 assert.equal(diagram.messages.length,1);
 assert.equal(diagram.messages[0].from,'left-run');
 assert.equal(diagram.messages[0].to,'right-run');
 assert.ok(diagram.messages[0].label.includes('delta=2'));
 assert.ok(diagram.limitations.some(l=>l.includes('co-temporal signal samples')));
 assert.deepEqual(comparisonSequenceDiagram(comparison),diagram);
});

test('all three projections are deterministic and well formed',()=>{
 const diagram=sequenceDiagram(eventTimeline(trace(),'simulation'));
 const text=renderSequenceText(diagram),mermaid=renderSequenceMermaid(diagram),svg=renderSequenceSvg(diagram);
 assert.equal(text,renderSequenceText(sequenceDiagram(eventTimeline(trace(),'simulation'))));
 assert.equal(mermaid,renderSequenceMermaid(sequenceDiagram(eventTimeline(trace(),'simulation'))));
 assert.equal(svg,renderSequenceSvg(sequenceDiagram(eventTimeline(trace(),'simulation'))));
 assert.ok(text.startsWith('sequence diagram (source: event-timeline, clock: simulation)'));
 assert.ok(mermaid.startsWith('sequenceDiagram'));
 assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
 assert.ok(svg.endsWith('</svg>'));
});

test('unsupported timeline rows, mixed clocks, invalid filters and non-diagrams are refused',()=>{
 assert.throws(()=>sequenceDiagram(null),/eventTimeline row array/);
 assert.throws(()=>sequenceDiagram([{}]),/Invalid eventTimeline row/);
 assert.throws(()=>sequenceDiagram([{event:{version:1,timestamp:{clockDomain:'simulation',timeMs:0},type:'nope',payload:{}},provenance:{}}]),/Invalid retained event envelope/);
 const rows=eventTimeline(trace(),'simulation');
 assert.throws(()=>sequenceDiagram([...rows,{event:{...rows[0].event,timestamp:{clockDomain:'other',timeMs:1}},provenance:{}}]),/Mixed clock domains/);
 assert.throws(()=>sequenceDiagram(rows,{kind:'nope'}),/Invalid timeline filter/);
 for(const render of [renderSequenceText,renderSequenceMermaid,renderSequenceSvg]){
  assert.throws(()=>render(null),/Not a sequence diagram/);
  assert.throws(()=>render({schema:'x'}),/Not a sequence diagram/);
 }
 assert.throws(()=>comparisonSequenceDiagram(null),/Unsupported comparison source/);
 assert.throws(()=>comparisonSequenceDiagram({left:{identity:{sessionId:'a'}},right:{identity:{sessionId:'b'}},rows:[{timeMs:'x'}]}),/Invalid comparison row/);
});