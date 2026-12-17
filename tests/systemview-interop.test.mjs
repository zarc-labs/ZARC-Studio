/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ingestSystemViewStyleStream,systemViewThreadTimeline,systemViewInterruptSurface,SYSTEMVIEW_BOUNDARY,SYSTEMVIEW_STREAM_SCHEMA} from '../lab/systemview-interop.mjs';
import {validateInterruptSurface} from '../lab/interrupt-visualization.mjs';

const header={schema:SYSTEMVIEW_STREAM_SCHEMA,origin:'SYNTHETIC',datasetId:'dbg-026',clockDomain:'sv.tick'};
const lines=[
 {k:'task-create',id:'ctl',name:'Ctl',priority:1,t:0},
 {k:'task-create',id:'bg',name:'Bg',priority:5,t:0},
 {k:'task-ready',id:'ctl',t:1},
 {k:'task-run',id:'ctl',t:2},
 {k:'irq-enter',irq:'tim',t:3,context:'thread'},
 {k:'irq-enter',irq:'uart',t:4,context:'isr'},
 {k:'irq-exit',irq:'uart',t:5},
 {k:'irq-exit',irq:'tim',t:6},
 {k:'task-block',id:'ctl',t:7},
 {k:'task-run',id:'bg',t:8},
 {k:'task-exit',id:'bg',t:9}];
const stream=extra=>[header,...(extra??lines)].map(l=>JSON.stringify(l)).join('\n');

test('DBG-026 a documented synthetic SystemView-style stream ingests with honest counts',()=>{
 const ingest=ingestSystemViewStyleStream(stream());
 assert.equal(ingest.schema,'zarc-studio.systemview-ingest/1');
 assert.equal(ingest.origin,'SYNTHETIC');
 assert.equal(ingest.datasetId,'dbg-026');
 assert.equal(ingest.stats.eventCount,lines.length);
 assert.equal(ingest.stats.taskCount,2);
 assert.equal(ingest.stats.maxNestingDepth,2);
 assert.equal(ingest.stats.eventsByKind['irq-enter'],2);
 assert.equal(ingest.interpretation,'FORMAT_INGESTION_AND_PROJECTION_ONLY');
 assert.equal(ingest.acceptance,'NOT RUN');
});

test('DBG-026 the interoperability boundary is stated and never claims SEGGER conformance',()=>{
 assert.equal(SYSTEMVIEW_BOUNDARY.interoperability,'format-ingestion-and-projection-only');
 assert.equal(SYSTEMVIEW_BOUNDARY.seggerBinaryFormat,'NOT READ');
 assert.equal(SYSTEMVIEW_BOUNDARY.seggerHardware,'NOT PRESENT');
 assert.equal(SYSTEMVIEW_BOUNDARY.certifiedFormatClaim,'NONE');
 const ingest=ingestSystemViewStyleStream(stream());
 assert.equal(ingest.boundary.certifiedFormatClaim,'NONE');
 assert.match(ingest.boundary.statement,/no SEGGER conformance/);
});

test('DBG-026 ingested streams project into thread timelines and interrupt surfaces',()=>{
 const ingest=ingestSystemViewStyleStream(stream());
 const timeline=systemViewThreadTimeline(ingest);
 assert.deepEqual(timeline.segments.filter(s=>s.taskId==='ctl').map(s=>s.state),['READY','RUNNING','BLOCKED']);
 const interrupts=systemViewInterruptSurface(ingest);
 validateInterruptSurface(interrupts);
 assert.equal(interrupts.events.length,4);
 assert.equal(interrupts.stats.maxNestingDepth,2);
 assert.equal(interrupts.sources.length,2);
 const projected=interrupts.stats.perSource.find(s=>s.sourceId==='tim');
 assert.equal(projected.latencySamples,0);
 assert.equal(projected.meanLatencyMs,null);
 assert.match(projected.meanMethod,/no admitted assertion clock/);
 const empty=systemViewInterruptSurface(ingestSystemViewStyleStream(stream([{k:'task-create',id:'x',name:'X',priority:1,t:0}])));
 assert.equal(empty.sources.length,0);
 assert.equal(empty.events.length,0);
});

test('DBG-026 malformed, unbalanced or unadmitted streams are refused with a stated reason',()=>{
 assert.throws(()=>ingestSystemViewStyleStream(''),/Invalid or oversized/);
 assert.throws(()=>ingestSystemViewStyleStream([JSON.stringify(header),'not json'].join('\n')),/not valid JSON/);
 assert.throws(()=>ingestSystemViewStyleStream([JSON.stringify({...header,origin:'LIVE'}),JSON.stringify(lines[0])].join('\n')),/synthetic/);
 assert.throws(()=>ingestSystemViewStyleStream([JSON.stringify({...header,schema:'segger.systemview/1'}),JSON.stringify(lines[0])].join('\n')),/schema/);
 assert.throws(()=>ingestSystemViewStyleStream(stream([{k:'task-ready',id:'ghost',t:1}])),/Unknown task reference/);
 assert.throws(()=>ingestSystemViewStyleStream(stream([{k:'irq-exit',irq:'tim',t:1}])),/exit without a matching entry/);
 assert.throws(()=>ingestSystemViewStyleStream(stream([{k:'irq-enter',irq:'a',t:1,context:'thread'},{k:'irq-exit',irq:'b',t:2}])),/last-in first-out/);
 assert.throws(()=>ingestSystemViewStyleStream(stream([{k:'task-create',id:'ctl',name:'Ctl',priority:1,t:0},{k:'task-create',id:'bg',name:'Bg',priority:5,t:0},{k:'task-run',id:'ctl',t:1},{k:'task-run',id:'bg',t:0}])),/clock moved backwards/);
 assert.throws(()=>ingestSystemViewStyleStream(stream([{k:'task-create',id:'ctl',name:'Ctl',priority:1,t:0},{k:'task-create',id:'bg',name:'Bg',priority:5,t:0},{k:'task-block',id:'ctl',t:1},{k:'task-run',id:'ctl',t:2}])),/Blocked task/);
 assert.throws(()=>ingestSystemViewStyleStream(stream([{k:'task-create',id:'bg',name:'Bg',priority:5,t:0},{k:'task-exit',id:'bg',t:1},{k:'task-run',id:'bg',t:2}])),/Exited task/);
 assert.throws(()=>ingestSystemViewStyleStream(stream([{k:'task-create',id:'ctl',name:'Ctl',priority:1,t:0,extra:1}])),/undeclared or missing/);
 assert.throws(()=>ingestSystemViewStyleStream(stream([{k:'task-run',id:'ctl',t:1},{k:'task-exit',id:'bg',t:2}])),/Unknown task reference/);
 const deep=[header,{k:'irq-enter',irq:'x',t:0,context:'thread'}];
 for(let i=1;i<9;i++)deep.push({k:'irq-enter',irq:'x',t:i,context:'isr'});
 assert.throws(()=>ingestSystemViewStyleStream(deep.map(l=>JSON.stringify(l)).join('\n')),/nesting depth exceeds/);
});