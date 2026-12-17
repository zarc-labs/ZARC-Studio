/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createThreadTimeline,rtosThreadTimeline,systemViewThreadTimeline,threadVisualizationView,THREAD_VIEW_STATES} from '../lab/thread-visualization.mjs';
import {runVirtualSchedule} from '../lab/rtos-observation.mjs';
import {ingestSystemViewStyleStream} from '../lab/systemview-interop.mjs';

const rtosRecord=()=>runVirtualSchedule({
 tasks:[{id:'a',name:'A',priority:1},{id:'b',name:'B',priority:2}],
 ticks:[{timeMs:0,ready:['a'],blocked:[]},{timeMs:5,ready:['b'],blocked:[]},{timeMs:10,ready:['a','b'],blocked:[]}]});
const streamLines=[
 {schema:'zarc.systemview-style-stream/1',origin:'SYNTHETIC',datasetId:'ds1',clockDomain:'sv.tick'},
 {k:'task-create',id:'ctl',name:'Ctl',priority:1,t:0},
 {k:'task-create',id:'bg',name:'Bg',priority:5,t:0},
 {k:'task-ready',id:'ctl',t:1},
 {k:'task-run',id:'ctl',t:2},
 {k:'task-run',id:'bg',t:5},
 {k:'task-block',id:'ctl',t:6},
 {k:'task-exit',id:'bg',t:7}];

test('DBG-020 an RTOS timeline projects into bounded thread lanes',()=>{
 const timeline=rtosThreadTimeline(rtosRecord());
 assert.equal(timeline.schema,'zarc-studio.thread-timeline/1');
 assert.equal(timeline.origin,'VIRTUAL');
 const view=threadVisualizationView(timeline,{windowMs:10});
 assert.equal(view.schema,'zarc-studio.thread-view/1');
 assert.equal(view.view,'thread');
 assert.equal(view.acceptance,'NOT RUN');
 assert.equal(view.lanes.length,2);
 const laneA=view.lanes.find(l=>l.taskId==='a');
 assert.ok(laneA.segments.some(s=>s.state==='RUNNING'));
 assert.equal(laneA.truncated,false);
 assert.equal(view.timeBase.spanMs,10);
});

test('DBG-020 open segments stay open and out-of-window segments are excluded, never invented',()=>{
 const timeline=rtosThreadTimeline(rtosRecord());
 const open=timeline.segments.filter(s=>s.endMs===null);
 assert.ok(open.length>=1);
 const view=threadVisualizationView(timeline,{windowMs:5,anchorMs:10});
 for(const lane of view.lanes)for(const s of lane.segments)assert.ok(s.startMs>=5);
 const anchored=view.lanes.map(l=>l.segments.length);
 assert.ok(anchored.every(n=>n>=0));
});

test('DBG-020 truncation is visible when a lane exceeds the per-lane bound',()=>{
 const segments=[];
 const tasks=[{id:'a',name:'A'},{id:'b',name:'B'}];
 for(let i=0;i<20;i++)segments.push({taskId:'a',state:'READY',startMs:i,endMs:i+1});
 const timeline=createThreadTimeline({clockDomain:'test',tasks,segments});
 const view=threadVisualizationView(timeline,{maxSegments:5});
 const lane=view.lanes.find(l=>l.taskId==='a');
 assert.equal(lane.truncated,true);
 assert.equal(lane.drawnCount,5);
 assert.equal(lane.segmentCount,20);
 assert.equal(view.lanes.find(l=>l.taskId==='b').segmentCount,0);
});

test('DBG-020 a SystemView-style stream projects through the documented derivation',()=>{
 const ingest=ingestSystemViewStyleStream(streamLines.map(l=>JSON.stringify(l)).join('\n'));
 const timeline=systemViewThreadTimeline(ingest);
 assert.equal(timeline.schema,'zarc-studio.thread-timeline/1');
 const ctl=timeline.segments.filter(s=>s.taskId==='ctl');
 assert.deepEqual(ctl.map(s=>s.state),['READY','RUNNING','BLOCKED']);
 assert.equal(ctl.at(-1).endMs,null);
 const view=threadVisualizationView(timeline);
 assert.equal(view.lanes.length,2);
 // the run of bg implicitly closed ctl's RUNNING segment
 const running=ctl.find(s=>s.state==='RUNNING');
 assert.equal(running.endMs,5);
});

test('DBG-021-free negatives: invalid thread inputs are refused with a stated reason',()=>{
 assert.throws(()=>createThreadTimeline({clockDomain:'c',tasks:[],segments:[{taskId:'a',state:'READY',startMs:0,endMs:null}]}),/task population/);
 assert.throws(()=>createThreadTimeline({clockDomain:'c',tasks:[{id:'a',name:'A'}],segments:[{taskId:'z',state:'READY',startMs:0,endMs:null}]}),/Unknown task reference/);
 assert.throws(()=>createThreadTimeline({clockDomain:'c',tasks:[{id:'a',name:'A'}],segments:[{taskId:'a',state:'PAUSED',startMs:0,endMs:null}]}),/segment state/);
 assert.throws(()=>createThreadTimeline({clockDomain:'c',tasks:[{id:'a',name:'A'}],segments:[{taskId:'a',state:'READY',startMs:5,endMs:1}]}),/segment clock/);
 assert.throws(()=>createThreadTimeline({clockDomain:'c',tasks:[{id:'a',name:'A'}],segments:[{taskId:'a',state:'READY',startMs:0,endMs:5},{taskId:'a',state:'RUNNING',startMs:4,endMs:null}]}),/overlap or move backwards/);
 assert.throws(()=>threadVisualizationView({schema:'x'},{}),/Invalid thread timeline/);
 assert.throws(()=>threadVisualizationView(rtosThreadTimeline(rtosRecord()),{windowMs:0}),/windowMs/);
 assert.throws(()=>threadVisualizationView(rtosThreadTimeline(rtosRecord()),{maxSegments:0}),/maxSegments/);
 assert.ok(THREAD_VIEW_STATES.includes('RUNNING'));
});