/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildTraceTimeline} from '../diagnostics/view.mjs';

const fixture=()=>({schema:'zarc-studio.synthetic-diagnostics/1',origin:'SYNTHETIC',datasetId:'trace-test',ecus:[{id:'ecu-1',label:'ECU One',state:'AVAILABLE'},{id:'ecu-2',label:'ECU Two',state:'AVAILABLE'}],definitions:[{code:'fault-1',label:'Test fault'}],faults:[{id:'f1',ecu:'ecu-1',code:'fault-1',state:'ACTIVE',freezeFrame:[{name:'temp',value:100,unit:'C'}]}],messages:[{sequence:0,timeMs:10,ecu:'ecu-1',label:'Message 1'},{sequence:1,timeMs:20,ecu:'ecu-1',label:'Message 2'},{sequence:2,timeMs:30,ecu:'ecu-2',label:'Message 3'}]});

test('trace timeline builds chronological event sequence from messages and faults',()=>{
 const timeline=buildTraceTimeline(fixture());
 assert.equal(timeline.schema,'zarc-studio.trace-timeline/1');
 assert.equal(timeline.origin,'SYNTHETIC');
 assert.equal(timeline.datasetId,'trace-test');
 assert.equal(timeline.acceptance,'NOT RUN');
 assert.ok(timeline.events.length>=3);
 assert.equal(timeline.events[0].timeMs,10);
 assert.ok(timeline.events[1].timeMs>=timeline.events[0].timeMs);
 assert.ok(timeline.events[2].timeMs>=timeline.events[1].timeMs);
});

test('trace timeline separates timestamped communication from untimed faults',()=>{
 const timeline=buildTraceTimeline(fixture());
 const commEvents=timeline.events.filter(e=>e.type==='communication');
 const faultEvents=timeline.untimedFaults;
 assert.ok(commEvents.length>=3);
 assert.equal(faultEvents.length,1);
 assert.equal(timeline.events.filter(e=>e.type==='fault').length,0);
 assert.equal(faultEvents[0].timeMs,null);
 assert.equal(faultEvents[0].timestampStatus,'UNAVAILABLE');
 assert.equal(commEvents[0].type,'communication');
 assert.equal(faultEvents[0].type,'fault');
 assert.equal(faultEvents[0].faultId,'f1');
 assert.equal(faultEvents[0].state,'ACTIVE');
});

test('trace timeline rejects invalid datasets',()=>{
 const invalid={...fixture(),origin:'LIVE'};
 assert.throws(()=>buildTraceTimeline(invalid),/Only synthetic datasets/);
 const invalid2=fixture();
 delete invalid2.messages;
 assert.throws(()=>buildTraceTimeline(invalid2),TypeError);
});

test('trace timeline preserves event order and does not fabricate timestamps',()=>{
 const timeline=buildTraceTimeline(fixture());
 for(let i=1;i<timeline.events.length;i++){
  assert.ok(timeline.events[i].timeMs>=timeline.events[i-1].timeMs,'Events must be chronologically ordered');
 }
 assert.ok(timeline.events.every(e=>typeof e.timeMs==='number'),'All events must have numeric timestamps');
});
import {inspectCausalTrace} from '../diagnostics/view.mjs';
test('causal trace follows explicit cross-clock parents without comparing unrelated clocks',()=>{
 const rows=[{id:'receive',source:'body',clockDomain:'b',timeMs:1,parents:['send']},
 {id:'send',source:'gateway',clockDomain:'a',timeMs:100,parents:[]}];
 assert.deepEqual(inspectCausalTrace(rows,'receive').ancestors,['send','receive']);
 assert.throws(()=>inspectCausalTrace([{...rows[1],parents:['receive']},rows[0]]));
 assert.throws(()=>inspectCausalTrace([{...rows[0],parents:['missing']},rows[1]]));
});
