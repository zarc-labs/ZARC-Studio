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

test('project rejects cyclic dependencies',()=>{
 const p=template();
 p.services[0].requires=['drive'];
 assert.throws(()=>new Project(p));
});

test('invalid recording quality rejected',()=>{
 const r=new Recorder();
 assert.throws(()=>r.add([{id:'speed',source:'ecu',unit:'m/s',timestampMs:0,clockDomain:'simulation',sourceKind:'simulated',quality:'valid',value:null}]));
});
