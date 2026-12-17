/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVirtualInterruptSurface,validateInterruptSurface,interruptView,INTERRUPT_KINDS,INTERRUPT_CLASSES} from '../lab/interrupt-visualization.mjs';
import {buildInterruptDebugView} from '../diagnostics/view.mjs';

const surface=()=>{
 const s=createVirtualInterruptSurface({sources:[{id:'tick',kind:'timer',priority:5},{id:'uart',kind:'external',priority:2}]});
 s.record({kind:'enter',sourceId:'tick',timeMs:10,assertionMs:8,context:'thread'});
 s.record({kind:'enter',sourceId:'uart',timeMs:12,assertionMs:11,context:'isr'});
 s.record({kind:'exit',sourceId:'uart',timeMs:20});
 s.record({kind:'exit',sourceId:'tick',timeMs:30});
 return s;
};

test('DBG-021 nested interrupt entry/exit is modelled with latency and depth',()=>{
 const record=surface().export();
 validateInterruptSurface(record);
 assert.equal(record.schema,'zarc-studio.interrupt-surface/1');
 assert.equal(record.origin,'VIRTUAL');
 assert.equal(record.acceptance,'NOT RUN');
 const enters=record.events.filter(e=>e.kind==='enter');
 assert.deepEqual(enters.map(e=>e.nestingDepth),[1,2]);
 const uart=enters.find(e=>e.sourceId==='uart');
 assert.equal(uart.latencyMs,1);
 const tick=enters.find(e=>e.sourceId==='tick');
 assert.equal(tick.latencyMs,2);
 const stats=record.stats.perSource.find(x=>x.sourceId==='tick');
 assert.equal(stats.enterCount,1);
 assert.equal(stats.minLatencyMs,2);
 assert.equal(stats.meanLatencyMs,2);
 assert.equal(record.stats.maxNestingDepth,2);
});

test('DBG-021 interrupt observations are explicitly distinct from fault-injection kinds',()=>{
 const record=surface().export();
 assert.ok(record.classes.includes('distinct-from-fault-injection'));
 assert.match(record.distinction,/fault-injection/);
 const view=buildInterruptDebugView(record);
 assert.equal(view.schema,'zarc-studio.interrupt-debug-view/1');
 assert.equal(view.lanes.length,2);
 assert.equal(view.maxNestingDepth,2);
 assert.match(view.interpretation,/DISTINCT_FROM_FAULT_INJECTION/);
 assert.throws(()=>buildInterruptDebugView({...record,origin:'PHYSICAL'}),/admitted virtual/);
});

test('DBG-021 the interrupt view bounds lanes and keeps latency markers explicit',()=>{
 const record=surface().export();
 const view=interruptView(record,{windowMs:20});
 assert.equal(view.schema,'zarc-studio.interrupt-view/1');
 assert.equal(view.acceptance,'NOT RUN');
 const uart=view.lanes.find(l=>l.sourceId==='uart');
 assert.equal(uart.entryCount,2);
 assert.equal(uart.latency.minMs,1);
 assert.equal(uart.latency.maxMs,1);
 const tick=view.lanes.find(l=>l.sourceId==='tick');
 assert.equal(tick.latency.minMs,2);
 assert.equal(tick.latency.maxMs,2);
 // an entry without an assertion clock keeps latency as an explicit null marker
 const noClock=createVirtualInterruptSurface({sources:[{id:'sw',kind:'software',priority:1}]});
 noClock.record({kind:'enter',sourceId:'sw',timeMs:5,context:'thread'});
 noClock.record({kind:'exit',sourceId:'sw',timeMs:6});
 const noClockView=interruptView(noClock.export());
 assert.equal(noClockView.lanes[0].latency.minMs,null);
 assert.equal(noClockView.lanes[0].latency.samples,0);
 // an entry before the window start is excluded, never interpolated
 assert.ok(view.timeBase.startMs>=0);
 for(const lane of view.lanes)for(const e of lane.entries)assert.ok(e.timeMs>=view.timeBase.startMs);
 const truncated=interruptView(record,{maxEntries:1});
 assert.ok(truncated.lanes.some(l=>l.truncated));
});

test('DBG-021 invalid interrupt sequences are refused with a stated reason',()=>{
 const s=createVirtualInterruptSurface({sources:[{id:'tick',kind:'timer',priority:5}]});
 assert.throws(()=>s.record({kind:'exit',sourceId:'tick',timeMs:1}),/exit without a matching entry/);
 assert.throws(()=>s.record({kind:'enter',sourceId:'nope',timeMs:1,context:'thread'}),/Unknown interrupt source/);
 s.record({kind:'enter',sourceId:'tick',timeMs:10,context:'thread'});
 assert.throws(()=>s.record({kind:'enter',sourceId:'tick',timeMs:9,context:'thread'}),/clock must advance/);
 assert.throws(()=>s.record({kind:'enter',sourceId:'tick',timeMs:11,assertionMs:12,context:'thread'}),/entry precedes the declared assertion/);
 assert.throws(()=>s.record({kind:'enter',sourceId:'tick',timeMs:11,context:'dream'}),/Invalid interrupt context/);
 assert.throws(()=>s.record({kind:'enter',sourceId:'tick',timeMs:11,extra:1}),/Undeclared/);
 assert.throws(()=>s.export(),/unclosed interrupt/);
 // nesting bound: 8 nested enters then a ninth is refused
 const deep=createVirtualInterruptSurface({sources:[{id:'x',kind:'exception',priority:0}]});
 for(let i=0;i<8;i++)deep.record({kind:'enter',sourceId:'x',timeMs:i,context:'isr'});
 assert.throws(()=>deep.record({kind:'enter',sourceId:'x',timeMs:8,context:'isr'}),/nesting depth exceeds/);
 assert.throws(()=>createVirtualInterruptSurface({sources:[{id:'x',kind:'bogus',priority:0}]}),/kind/);
 assert.ok(INTERRUPT_KINDS.includes('exception'));
 assert.ok(INTERRUPT_CLASSES.includes('virtual-interrupt-observation'));
});