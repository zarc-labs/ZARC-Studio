// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {createAdaptiveQuality,createFrameIntervalWindow} from '../lab/renderer.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Project,ReferenceProvider,Recorder,template,validate,availability,samples,scenario,architectures,types,ecu} from '../lab/domain.mjs';

test('twenty valid vehicle architecture fixtures',()=>{
 for(const a of architectures)for(const k of Object.keys(types))assert.ok(validate(template(k,a)));
});

test('transitive removal, no preview mutation, reversible transaction',()=>{
 const p=new Project(),before=p.snapshot();
 assert.equal(p.preview('ecu-0').services.length,6);
 assert.deepEqual(p.snapshot(),before);
 p.remove('ecu-0');
 assert.ok(Object.values(availability(p.snapshot())).every(x=>!x));
 assert.ok(p.undo());
 assert.deepEqual(p.snapshot(),before);
 assert.ok(p.redo());
 assert.equal(p.compare().unavailableServices,6);
});

test('incompatible placement leaves project unchanged',()=>{
 const p=new Project();
 p.add(ecu('small','Small',0,0,0));
 const before=p.snapshot();
 assert.throws(()=>p.assign('drive','small'));
 assert.deepEqual(p.snapshot(),before);
});

test('valid reassignment and service version',()=>{
 const p=new Project();
 p.add(ecu('new','New',1,1));
 p.assign('drive','new');
 p.updateService('drive','2.0.0');
 assert.equal(p.snapshot().services.find(s=>s.id==='drive').ecu,'new');
 assert.equal(p.snapshot().services.find(s=>s.id==='drive').version,'2.0.0');
});

test('deterministic scenario and provenance',()=>{
 const p=new Project();
 const inputs=Array.from({length:20},()=>({throttle:.4,brake:0,steering:.2}));
 const a=scenario(p,inputs);
 assert.deepEqual(a,scenario(p,inputs));
 assert.equal(a.final.timeMs,2000);
 assert.equal(a.record.frames[0][0].sourceKind,'simulated');
});

test('bounded recording and round trip',()=>{
 const p=new Project();
 const r=new Recorder(1),f=samples(p.snapshot(),new ReferenceProvider().state);
 r.add(f);
 r.add(f);
 assert.equal(r.dropped,1);
 assert.deepEqual(Recorder.import(r.export()).export(),r.export());
});

test('invalid input does not advance provider time',()=>{
 const s=new ReferenceProvider();
 assert.throws(()=>s.step(template(),{throttle:2,brake:0,steering:0}));
 assert.equal(s.state.timeMs,0);
});

test('vendor namespace packages and rejection',()=>{
 const p=new Project();
 const a={apiVersion:1,id:'vendor.alpha',version:'1.0.0',permissions:[],dependencies:[],capabilities:['signal-definitions'],signals:[{id:'rpm',unit:'rpm',type:'number',schemaVersion:1}]};
 p.install(a);
 p.install({...a,id:'vendor.beta'});
 assert.equal(p.snapshot().packages.length,2);
 assert.throws(()=>p.install({...a,id:'vendor.gamma',permissions:['network']}));
 p.uninstall(a.id);
 assert.equal(p.snapshot().packages[0].id,'vendor.beta');
});

test('PRJ-008 service prerequisites must be distinct and edits are transactional',()=>{
 const p=new Project(),before=p.snapshot();
 const setRequires=requires=>p.edit(d=>{d.services.find(s=>s.id==='pose').requires=requires});
 setRequires(['motion','drive']);
 const updated=p.snapshot();
 assert.deepEqual(updated.services.find(s=>s.id==='pose').requires,['motion','drive']);
 for(const requires of [['motion','motion'],['drive','drive'],['missing'],['pose']]){
  assert.throws(()=>setRequires(requires),requires[0]===requires[1]?/Duplicate service prerequisite/:/Invalid service/);
  assert.deepEqual(p.snapshot(),updated);
 }
 assert.equal(p.undo(),true);
 assert.deepEqual(p.snapshot(),before);
 assert.equal(p.redo(),true);
 assert.deepEqual(p.snapshot(),updated);
});
test('project rejects cyclic dependencies',()=>{
 const p=template();
 p.services[0].requires=['drive'];
 assert.throws(()=>new Project(p));
});

test('invalid recording quality rejected',()=>{
 const r=new Recorder();
 assert.throws(()=>r.add([{id:'speed',source:'ecu',unit:'m/s',timestampMs:0,clockDomain:'simulation',sourceKind:'simulated',quality:'valid',value:null}]));
});

test('adaptive rendering starts from local hints, degrades with hysteresis and restores effects',()=>{
 const low=createAdaptiveQuality({hardwareConcurrency:2,deviceMemory:2,webGLVersion:2});
 assert.equal(low.settings().tier,2);assert.equal(low.sample(30).tier,2);assert.equal(low.sample(30).tier,3);
 assert.equal(low.settings().flowLimit,0);
 for(let i=0;i<4;i++)assert.equal(low.sample(60).tier,3);
 assert.equal(low.sample(60).tier,2);
 for(let i=0;i<10;i++)low.sample(60);
 assert.equal(low.settings().tier,0);assert.equal(low.settings().bloom,true);assert.equal(low.settings().dynamicShadows,true);
 assert.equal(low.setMode('low').scaling,2);for(let i=0;i<10;i++)low.sample(60);assert.equal(low.settings().tier,2);
 assert.equal(low.setMode('high').tier,0);for(let i=0;i<10;i++)low.sample(20);assert.equal(low.settings().tier,0);
 assert.equal(createAdaptiveQuality({hardwareConcurrency:16,deviceMemory:16,softwareRendererHint:true}).settings().tier,2);
 assert.equal(createAdaptiveQuality({hardwareConcurrency:16,deviceMemory:16}).settings().tier,0);
 assert.equal(createAdaptiveQuality({hardwareConcurrency:NaN,deviceMemory:Infinity}).hints.hardwareConcurrency,null);
});
test('recent visible frame intervals are bounded and use nearest-rank percentiles',()=>{
 const window=createFrameIntervalWindow(4);
 assert.equal(window.stats().p95Ms,null);
 for(const ms of [10,20,30,40,50])window.push(ms);
 assert.deepEqual(window.stats(),{samples:4,p50Ms:30,p95Ms:50,p99Ms:50,scope:'RECENT_VISIBLE_FRAME_INTERVALS'});
 for(const v of [0,-1,Infinity,NaN,'20'])assert.throws(()=>window.push(v));
 window.reset();assert.equal(window.stats().samples,0);
 assert.throws(()=>createFrameIntervalWindow(1025));
});
