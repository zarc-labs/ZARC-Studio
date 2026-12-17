// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createBindingSet,BINDING_KINDS,WIDGET_TYPES,LIMITS} from '../lab/sdv-bindings.mjs';

const speed={namespace:'lab.motion',schemaVersion:1,localId:'speed',sourceId:'motion-service',clockDomain:'simulation'};
const throttle={namespace:'lab.drive',schemaVersion:1,localId:'throttle-command',sourceId:'drive-service',clockDomain:'simulation'};
const definitions=[
 {namespace:'lab.motion',schemaVersion:1,localId:'speed',sourceId:'motion-service',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:200},
 {namespace:'lab.drive',schemaVersion:1,localId:'throttle-command',sourceId:'drive-service',clockDomain:'simulation',type:'number',unit:'ratio',min:0,max:1,staleAfterMs:null}
];
const widget={type:'gauge',label:'Speed gauge'};

test('declares the closed binding kinds and widget types',()=>{
 assert.deepEqual(BINDING_KINDS,['virtual-sensor','actuator','cockpit-widget']);
 assert.deepEqual(WIDGET_TYPES,['gauge','readout','switch','indicator']);
 assert.ok(LIMITS.bindings>0);
});

test('binds virtual sensors, actuators and cockpit widgets to declared signals',()=>{
 const set=createBindingSet(definitions);
 const sensor=set.bind({id:'b-speed',kind:'virtual-sensor',label:'Speed sense',signal:speed,widget:null});
 const actuator=set.bind({id:'b-throttle',kind:'actuator',label:'Throttle command',signal:throttle,widget:null});
 const gauge=set.bind({id:'b-gauge',kind:'cockpit-widget',label:'Cockpit speed',signal:speed,widget});
 assert.equal(sensor.kind,'virtual-sensor');
 assert.equal(sensor.signalKey,JSON.stringify(['lab.motion',1,'speed','motion-service','simulation']));
 assert.equal(actuator.id,'b-throttle');
 assert.equal(gauge.widget.type,'gauge');
 assert.equal(gauge.widget.label,'Speed gauge');
 assert.equal(set.bindings().length,3);
 assert.equal(set.definitions().length,2);
 assert.throws(()=>Object.freeze(sensor.widget).type='readout',Error);
});

test('refuses bindings to unknown signals',()=>{
 const set=createBindingSet(definitions);
 assert.throws(()=>set.bind({id:'b1',kind:'virtual-sensor',label:'x',signal:{...speed,localId:'nope'},widget:null}),/unknown signal/i);
 assert.throws(()=>set.bind({id:'b2',kind:'actuator',label:'x',signal:{namespace:'other',schemaVersion:1,localId:'speed',sourceId:'motion-service',clockDomain:'simulation'},widget:null}),/unknown signal/i);
 assert.throws(()=>set.bind({id:'b3',kind:'cockpit-widget',label:'x',signal:{namespace:'lab.motion',schemaVersion:1,localId:'speed',sourceId:'motion-service'},widget}),/signal reference/i);
});

test('refuses invalid binding declarations',()=>{
 const set=createBindingSet(definitions);
 assert.throws(()=>set.bind({id:'b1',kind:'display',label:'x',signal:speed,widget:null}),/unknown binding kind/i);
 assert.throws(()=>set.bind({id:'b1',kind:'virtual-sensor',label:'',signal:speed,widget:null}),/label/i);
 assert.throws(()=>set.bind({id:'b1',kind:'virtual-sensor',label:'x',signal:speed,widget}),/only cockpit widgets/i);
 assert.throws(()=>set.bind({id:'b1',kind:'cockpit-widget',label:'x',signal:speed,widget:null}),/widget descriptor/i);
 assert.throws(()=>set.bind({id:'b1',kind:'cockpit-widget',label:'x',signal:speed,widget:{type:'meter',label:'x'}}),/unknown widget type/i);
 assert.throws(()=>set.bind({id:'b1',kind:'cockpit-widget',label:'x',signal:speed,widget:{type:'gauge',label:'x',action:'run'}}),/widget descriptor/i);
 assert.throws(()=>set.bind({id:'bad id',kind:'virtual-sensor',label:'x',signal:speed,widget:null}),/identity/i);
 set.bind({id:'b1',kind:'virtual-sensor',label:'x',signal:speed,widget:null});
 assert.throws(()=>set.bind({id:'b1',kind:'actuator',label:'y',signal:throttle,widget:null}),/duplicate/i);
 assert.throws(()=>createBindingSet([{...definitions[0],localId:'dup'},{...definitions[0],localId:'dup'}]),/duplicate/i);
});

test('resolves valid in-range samples to a known state',()=>{
 const set=createBindingSet(definitions);
 set.bind({id:'b-gauge',kind:'cockpit-widget',label:'Cockpit speed',signal:speed,widget});
 const state=set.resolve('b-gauge',{value:42.5,quality:'valid'});
 assert.equal(state.state,'known');
 assert.equal(state.value,42.5);
 assert.equal(state.bindingId,'b-gauge');
});

test('invalid, stale or missing samples produce an unknown state',()=>{
 const set=createBindingSet(definitions);
 set.bind({id:'b-gauge',kind:'cockpit-widget',label:'Cockpit speed',signal:speed,widget});
 for(const sample of [null,undefined,{value:42.5,quality:'stale'},{value:42.5,quality:'unavailable'},{value:120,quality:'valid'},{value:-1,quality:'valid'},{value:'fast',quality:'valid'}]){
  const state=set.resolve('b-gauge',sample);
  assert.equal(state.state,'unknown');
  assert.equal(state.value,null);
 }
 assert.throws(()=>set.resolve('b-gauge',{value:1}),/sample/i);
 assert.throws(()=>set.resolve('missing',{value:1,quality:'valid'}),/unknown binding/i);
});

test('snapshots and returned records never alias internal state',()=>{
 const set=createBindingSet(definitions);
 set.bind({id:'b-gauge',kind:'cockpit-widget',label:'Cockpit speed',signal:speed,widget});
 const snapshot=set.snapshot();
 snapshot.bindings[0].label='tampered';
 const listed=set.bindings();
 listed[0].signal.localId='tampered';
 const single=set.binding('b-gauge');
 single.widget.type='readout';
 assert.equal(set.binding('b-gauge').widget.type,'gauge');
 assert.equal(set.snapshot().bindings[0].label,'Cockpit speed');
 assert.equal(set.binding('b-gauge').signal.localId,'speed');
 assert.equal(set.snapshot().schema,'zarc.studio.sdv-bindings/1');
});

test('enforces the binding limit deterministically',()=>{
 const defs=Array.from({length:LIMITS.bindings+1},(_,i)=>({namespace:'lab.limit',schemaVersion:1,localId:'s'+i,sourceId:'limit-service',clockDomain:'simulation',type:'number',unit:'count',min:null,max:null,staleAfterMs:null}));
 const set=createBindingSet(defs);
 for(let i=0;i<LIMITS.bindings;i++)set.bind({id:'b'+i,kind:'virtual-sensor',label:'s'+i,signal:{namespace:'lab.limit',schemaVersion:1,localId:'s'+i,sourceId:'limit-service',clockDomain:'simulation'},widget:null});
 assert.throws(()=>set.bind({id:'overflow',kind:'virtual-sensor',label:'overflow',signal:{namespace:'lab.limit',schemaVersion:1,localId:'s0',sourceId:'limit-service',clockDomain:'simulation'},widget:null}),/limit/i);
});