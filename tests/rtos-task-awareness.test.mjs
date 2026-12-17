/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runVirtualSchedule,validateRtosObservations,rtosObservedEvents,RTOS_STATES,RTOS_TRANSITION_REASONS} from '../lab/rtos-observation.mjs';
import {MeasurementSession} from '../lab/measurement.mjs';
import {buildRtosDebugView} from '../diagnostics/view.mjs';

const identity=Object.freeze({version:1,workspaceId:'ws',projectId:'prj',sessionGeneration:0,sessionId:'dbg-019',providerId:'virtual-rtos',mode:'synthetic'});
const fixture=()=>runVirtualSchedule({
 tasks:[{id:'idle',name:'Idle',priority:10},{id:'ctrl',name:'Control',priority:1},{id:'log',name:'Logger',priority:5}],
 ticks:[{timeMs:0,ready:['idle'],blocked:[]},{timeMs:10,ready:['idle','ctrl'],blocked:[]},{timeMs:20,ready:['ctrl'],blocked:['idle']},{timeMs:30,ready:['ctrl','log'],blocked:[]},{timeMs:40,ready:['log'],blocked:['ctrl']}]});

test('DBG-019 fixed-priority scheduling produces explicit reasoned transitions',()=>{
 const record=fixture();
 assert.equal(record.schema,'zarc-studio.rtos-task-observations/1');
 assert.equal(record.origin,'VIRTUAL');
 assert.equal(record.acceptance,'NOT RUN');
 const reasons=record.observations.map(o=>o.taskId+':'+o.from+'->'+o.to+':'+o.reason);
 assert.ok(reasons.includes('idle:RUNNING->READY:preempted'));
 assert.ok(reasons.includes('idle:READY->BLOCKED:blocked'));
 assert.ok(reasons.includes('ctrl:READY->RUNNING:scheduled'));
 // the running ctrl task stays ready at tick 20, so it is not needlessly switched
 assert.ok(!reasons.some(r=>r.startsWith('ctrl:RUNNING->READY')));
 assert.ok(record.observations.every(o=>RTOS_STATES.includes(o.from)&&RTOS_STATES.includes(o.to)&&RTOS_TRANSITION_REASONS.includes(o.reason)));
 assert.ok(record.observations.every((o,i)=>o.sequence===i));
 for(let i=1;i<record.observations.length;i++)assert.ok(record.observations[i].timeMs>=record.observations[i-1].timeMs);
 validateRtosObservations(record);
});

test('DBG-019 scheduling summary counts context switches and per-task shares honestly',()=>{
 const record=fixture();
 const running=record.observations.filter(o=>o.to==='RUNNING');
 assert.equal(record.summary.contextSwitches,running.length);
 const ctrl=record.summary.perTask.find(t=>t.taskId==='ctrl');
 // one started slice: ctrl keeps running across ticks 20 and 30 without a switch
 assert.equal(ctrl.slices,1);
 assert.ok(ctrl.shareOfTicks>0&&ctrl.shareOfTicks<=1);
 const idle=record.summary.perTask.find(t=>t.taskId==='idle');
 assert.equal(idle.slices,1);
 assert.equal(record.summary.contextSwitches,3);
});

test('DBG-019 task observations integrate into an admitted measurement session as lifecycle task events',()=>{
 const record=fixture();
 const session=new MeasurementSession({identity,provenance:{providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Virtual RTOS scheduling fixture'},catalog:[],capacity:64});
 for(const event of rtosObservedEvents(record,{identity,sourceId:'virtual-rtos.fixture'}))session.append(event);
 const exported=session.export();
 assert.equal(exported.events.length,record.observations.length);
 assert.ok(exported.events.every(e=>e.type==='lifecycle'&&e.payload.kind==='task'&&e.payload.schema==='zarc-studio.observed-event/1'));
 assert.ok(exported.events[0].payload.label.includes('DORMANT -> READY'));
});

test('DBG-019 the debug view surfaces RTOS observations without inventing scheduler behaviour',()=>{
 const view=buildRtosDebugView(fixture());
 assert.equal(view.schema,'zarc-studio.rtos-debug-view/1');
 assert.equal(view.origin,'VIRTUAL');
 assert.equal(view.rows.length,3);
 assert.equal(view.summary.tickCount,5);
 assert.ok(view.rows.every(r=>Array.isArray(r.transitions)&&Array.isArray(r.segments)));
 assert.throws(()=>buildRtosDebugView({...fixture(),origin:'PHYSICAL'}),/admitted virtual RTOS observations/);
 assert.throws(()=>buildRtosDebugView({schema:'other'}),TypeError);
});

test('DBG-019 invalid schedules are refused with a stated reason',()=>{
 const tasks=[{id:'a',name:'A',priority:1}];
 assert.throws(()=>runVirtualSchedule({tasks,ticks:[{timeMs:0,ready:['b'],blocked:[]}]}),/Unknown task id b/);
 assert.throws(()=>runVirtualSchedule({tasks,ticks:[{timeMs:0,ready:[],blocked:[]},{timeMs:0,ready:[],blocked:[]}]}),/clock must advance/);
 assert.throws(()=>runVirtualSchedule({tasks,ticks:[{timeMs:0,ready:['a'],blocked:['a']}]}),/cannot be ready and blocked/);
 assert.throws(()=>runVirtualSchedule({tasks:[{id:'a',name:'A',priority:99}],ticks:[{timeMs:0,ready:[],blocked:[]}]}),/priority/);
 assert.throws(()=>runVirtualSchedule({tasks:[...tasks,{id:'a',name:'A2',priority:2}],ticks:[{timeMs:0,ready:[],blocked:[]}]}),/Duplicate task id/);
 assert.throws(()=>runVirtualSchedule({tasks,ticks:[{timeMs:0,ready:[],blocked:[],extra:1}]}),/closed timeMs/);
 assert.throws(()=>runVirtualSchedule({tasks,ticks:[]}),/tick population/);
 assert.throws(()=>validateRtosObservations({...fixture(),origin:'LIVE'}),/admitted/);
});