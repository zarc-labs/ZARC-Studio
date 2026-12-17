// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {Project,ReferenceProvider,Recorder,template,validate,availability,samples,architectures,types,ecu} from '../lab/domain.mjs';
import {importVendorCapture} from '../lab/vendor.mjs';
const fixture=n=>JSON.parse(readFileSync(new URL(`../examples/${n}.json`,import.meta.url)));
const vendor=fixture('lab-vendor');
const pkg=id=>({...vendor,id,signals:[{id:'wheelSpeed',unit:'km/h',schemaVersion:2,type:'number'}]});
test('declared ECU types can be added, repositioned and rehosted without editing core',()=>{
 const p=new Project();
 p.install(vendor);
 const installed=p.snapshot().packages[0];
 assert.equal(installed.license,'Synthetic example');
 assert.equal(installed.protocol,'Fictional proprietary format (metadata only)');
 const type=p.snapshot().packages[0].ecuTypes[0];
 const e=ecu('zone-9',type.name,0,1,type.cpu);e.cost=type.cost;
 p.add(e);p.reposition('zone-9',[2,1.4,-1]);
 const before=p.snapshot();
 p.assign('energy','zone-9');
 const after=p.snapshot();
 assert.equal(validate(after),true);
 assert.deepEqual(after.ecus.find(x=>x.id==='zone-9').xyz,[2,1.4,-1]);
 assert.equal(after.services.find(s=>s.id==='energy').ecu,'zone-9');
 assert.ok(p.undo());assert.deepEqual(p.snapshot(),before);
});
test('the five architectures differ in graph semantics and all four kinds validate',()=>{
 const counts=Object.fromEntries(architectures.map(a=>[a,template('EV',a).ecus.length]));
 assert.deepEqual(counts,{distributed:6,domain:3,zonal:3,centralized:1,hybrid:3});
 for(const a of architectures)for(const k of Object.keys(types)){const p=template(k,a);assert.equal(validate(p),true);assert.equal(p.services.length,6)}
 assert.equal(template('EV','centralized').links.length,0);
 assert.equal(template('EV','distributed').links.length,5);
});
test('two vendor packages may use the same local signal name with independent identity',()=>{
 const alpha=vendor,beta=pkg('fictional.supplier.thermal');
 const p=new Project();p.install(alpha);p.install(beta);
 const capture=values=>({version:1,packageId:'fictional.supplier.thermal',packageVersion:'1.0.0',clockDomain:'fictional.thermal',frames:[{timestampMs:0,values}]});
 const r=importVendorCapture(p.snapshot().packages,capture({wheelSpeed:4.2}));
 const [sample]=r.at(0);
 assert.equal(sample.id,'fictional.supplier.thermal/v2/wheelSpeed');
 assert.equal(sample.originalId,'wheelSpeed');
 assert.equal(sample.unit,'km/h');
 assert.equal(sample.schemaVersion,2);
 const own=importVendorCapture(p.snapshot().packages,{...fixture('lab-vendor-recording'),packageId:'fictional.supplier',packageVersion:'1.0.0'});
 assert.equal(own.at(1)[0].id,'fictional.supplier/v1/wheelSpeed');
 assert.equal(own.at(1)[0].unit,'rad/s');
});
test('samples missing timestamp, clock domain, source kind or quality are rejected',()=>{
 const base={id:'speed',source:'ecu-0',unit:'m/s',timestampMs:0,clockDomain:'simulation',sourceKind:'simulated',quality:'valid',value:0};
 for(const key of ['timestampMs','clockDomain','sourceKind','quality']){
  const sample={...base};delete sample[key];
  assert.throws(()=>new Recorder().add([sample]),undefined,key);
 }
 assert.throws(()=>new Recorder().add([{...base,clockDomain:''}]));
 assert.throws(()=>new Recorder().add([{...base,quality:'guessed'}]));
});
test('a removed source yields unavailable with no fabricated value',()=>{
 const p=new Project();
 assert.equal(samples(p.snapshot(),new ReferenceProvider().state).find(s=>s.id==='acceleration').quality,'valid');
 const removed=p.remove('ecu-1');
 assert.deepEqual(removed.signals,['acceleration']);
 const after=samples(p.snapshot(),new ReferenceProvider().state);
 for(const s of after.filter(s=>s.quality!=='valid'))assert.equal(s.value,null);
 const accel=after.find(s=>s.id==='acceleration');
 assert.equal(accel.quality,'unavailable');
 assert.equal(accel.value,null);
 assert.equal(availability(p.snapshot()).drive,false);
 assert.equal(availability(p.snapshot()).motion,true);
});
test('the recorder bounds a stressed queue and reports every drop',()=>{
 const p=new Project(),r=new Recorder(1200),f=samples(p.snapshot(),new ReferenceProvider().state);
 for(let i=0;i<1300;i++)r.add(f);
 const out=r.export();
 assert.equal(out.frames.length,1200);
 assert.equal(out.dropped,100);
 assert.equal(Recorder.import(out).export().dropped,100);
});
test('recording round trip preserves order, identity, clock and provenance',()=>{
 const p=new Project(),r=new Recorder(),inputs=Array.from({length:12},()=>({throttle:.3,brake:0,steering:.1}));
 const provider=new ReferenceProvider();provider.reset();
 for(const input of inputs)r.add(samples(p.snapshot(),provider.step(p.snapshot(),input)));
 const original=r.export(),out=Recorder.import(original).export();
 assert.deepEqual(out,original);
 assert.deepEqual(out.frames.flat().map(s=>s.timestampMs),original.frames.flat().map(s=>s.timestampMs));
 for(const sample of out.frames.flat()){
  assert.ok(sample.id&&sample.source&&sample.unit&&sample.clockDomain&&sample.sourceKind&&sample.quality);
 }
 assert.equal(out.frames[0][0].timestampMs,100);
 assert.equal(out.frames.at(-1)[0].timestampMs,1200);
});
test('reference dynamics match hand-computed analytic values',()=>{
 const s=new ReferenceProvider(),p=template();
 const a=s.step(p,{throttle:.5,brake:0,steering:0});
 assert.ok(Math.abs(a.acceleration-2.05)<1e-12);
 assert.ok(Math.abs(a.speed-.205)<1e-12);
 assert.ok(Math.abs(a.position-.0205)<1e-12);
 // Positive mechanical traction work: force [N] times discrete travel [m] / J per kWh.
 assert.ok(Math.abs(a.energy-(1850*2.05*.0205/3600000))<1e-12);
 const b=new ReferenceProvider().step(p,{throttle:.5,brake:0,steering:.5});
 // From rest the only terms are traction and steering; drag and rolling resistance act once moving.
 assert.ok(Math.abs(b.speed-.205)<1e-12);
 assert.ok(Math.abs(b.heading-.5*.205*.006)<1e-12);
 const moving=new ReferenceProvider();moving.step(p,{throttle:.5,brake:0,steering:0});
 const c=moving.step(p,{throttle:0,brake:0,steering:0});
 const rolling=-.1-.008*p.parameters.drag*Math.pow(.205,2);
 assert.ok(Math.abs(c.acceleration-rolling)<1e-12);
 assert.ok(Math.abs(c.speed-(.205+rolling*.1))<1e-12);
 assert.equal(c.energy,a.energy);
 const d=new ReferenceProvider().step(p,{throttle:0,brake:.7,steering:0});
 assert.equal(d.speed,0);
 assert.equal(d.acceleration,0);
 assert.equal(d.energy,0);
 const e=new ReferenceProvider().step(p,{throttle:.5,brake:0,steering:0,friction:.3});
 assert.ok(Math.abs(e.acceleration-.615)<1e-12);
 assert.ok(Math.abs(e.energy-(1850*.615*.00615/3600000))<1e-12);
});
test('manifest fields required by the published schema are enforced',()=>{
 const p=new Project(),ok={...vendor};
 assert.equal(p.snapshot().packages.length,0);
 p.install(ok);
 for(const mutate of [
  m=>{delete m.dependencies},
  m=>{delete m.capabilities},
  m=>{m.dependencies=['other.pkg']},
  m=>{m.capabilities=['executable']},
  m=>{m.capabilities=[]},
  m=>{m.permissions=['network']},
  m=>{m.id='Vendor.Upper'},
  m=>{m.id='nodots'},
  m=>{m.version='1.0'},
  m=>{m.version='1.0.0-beta'},
  m=>{m.unexpected=true},
 ]){
  const copy=JSON.parse(JSON.stringify(ok));mutate(copy);
  assert.throws(()=>new Project().install(copy));
 }
});
test('incompatible reassignment is rejected and a compatible host is accepted',()=>{
 const p=new Project();
 assert.throws(()=>p.assign('drive','ecu-9'),/Unavailable target/);
 p.add({...ecu('ui','No simulation',0,0,20),capabilities:['ui']});
 const withUi=p.snapshot();
 assert.throws(()=>p.assign('drive','ui'),/Incompatible service host/);
 assert.deepEqual(p.snapshot(),withUi);
 p.add(ecu('tiny','Tiny',0,0,0));
 const withTiny=p.snapshot();
 assert.throws(()=>p.assign('drive','tiny'),/CPU budget exceeded/);
 assert.deepEqual(p.snapshot(),withTiny);
 p.remove('ecu-2');
 assert.throws(()=>p.assign('steer','ecu-2'),/Unavailable target/);
 p.restore('ecu-2');
 p.add(ecu('big','Big',1,1,20));
 const added=p.snapshot();
 p.assign('drive','big');
 assert.equal(validate(p.snapshot()),true);
 assert.equal(p.snapshot().services.find(s=>s.id==='drive').ecu,'big');
 assert.ok(p.undo());
 assert.deepEqual(p.snapshot(),added);
});
test('declared links and service dependencies are inspectable per component',()=>{
 const p=new Project(template('EV','distributed')),s=p.snapshot();
 assert.equal(s.links.length,5);
 assert.ok(s.links.every(l=>l.kind==='network'));
 assert.ok(s.links.every(l=>s.ecus.some(e=>e.id===l.from)&&s.ecus.some(e=>e.id===l.to)));
 assert.ok(s.services.filter(x=>x.id!=='motion').every(x=>x.requires.includes('motion')));
 assert.equal(p.compare().declaredLinks,5);
 const dangling=p.snapshot();dangling.links.push({from:'ecu-0',to:'missing',kind:'network'});
 assert.throws(()=>new Project(dangling));
 const power=p.snapshot();power.links[0].kind='power';
 const admitted=new Project(power);
 assert.equal(admitted.compare().declaredLinks,5);
 assert.equal(validate(admitted.snapshot()),true);
});
test('project snapshots round trip through JSON and reject unsupported versions',()=>{
 const p=new Project();
 p.install(vendor);
 p.assign('drive','ecu-2');
 const snapshot=p.snapshot(),back=new Project(JSON.parse(JSON.stringify(snapshot)));
 assert.deepEqual(back.snapshot(),snapshot);
 assert.throws(()=>new Project({...snapshot,version:2}));
 const noParameters={...snapshot};delete noParameters.parameters;
 assert.throws(()=>new Project(noParameters));
 assert.throws(()=>new Project({...snapshot,ecus:[]}));
 assert.throws(()=>new Project({...snapshot,kind:'Truck'}));
});
test('service fixtures expose identity, interface, deployment, dependency and resource metadata',()=>{
 const p=new Project(),s=p.snapshot(),av=availability(s);
 for(const sv of s.services){
  assert.ok(sv.id&&sv.name&&sv.signal&&sv.unit&&sv.version&&Array.isArray(sv.requires));
  assert.ok(s.ecus.some(e=>e.id===sv.ecu));
  assert.ok(Number.isFinite(sv.cpu));
  assert.equal(typeof av[sv.id],'boolean');
 }
 const c=p.compare();
 assert.deepEqual(c,{activeECUs:3,configuredECUs:3,declaredCpu:60,estimatedCost:360,declaredLinks:2,unavailableServices:0});
 p.remove('ecu-2');
 assert.equal(p.compare().unavailableServices,2);
});
test('removing a virtual ECU exposes placement and unavailable functions',()=>{
 const p=new Project(),before=p.snapshot();
 assert.deepEqual(p.preview('ecu-2').services.sort(),['brake','steer']);
 p.remove('ecu-2');
 const s=p.snapshot(),av=availability(s);
 assert.equal(av.steer,false);assert.equal(av.brake,false);assert.equal(av.drive,true);
 assert.equal(s.services.find(x=>x.id==='steer').ecu,'ecu-2');
 const emitted=samples(s,new ReferenceProvider().state);
 assert.equal(emitted.find(x=>x.id==='steering').quality,'unavailable');
 assert.equal(emitted.find(x=>x.id==='acceleration').quality,'valid');
 assert.ok(p.undo());
 assert.deepEqual(p.snapshot(),before);
});
test('lab modules load no executable or remote code path',()=>{
 const files=readdirSync('lab').filter(f=>f.endsWith('.mjs'));
 assert.ok(files.length>=5);
 for(const file of files){
  const text=readFileSync(`lab/${file}`,'utf8');
  assert.doesNotMatch(text,/(^|[^.\w])eval\s*\(/,file);
  assert.doesNotMatch(text,/new\s+Function\s*\(/,file);
  assert.doesNotMatch(text,/(^|[^.\w])import\s*\(\s*['"`]|await\s+import\s*\(/,file);
  // Quoted data labels (e.g. the §27 protocol registry names 'WebSocket') are not code
  // paths; executable forms — new X(, globalThis.X, bare aliasing — still match.
  assert.doesNotMatch(text,/\bfetch\s*\(|(?<![`'"])(XMLHttpRequest|EventSource)/,file);
  // WS2 admission: demo-comms-ws.mjs is the single admitted executable WebSocket
  // client; connectDemoWsClient hard-refuses every URL that is not
  // ws://127.0.0.1: (loopback-only), so it is never a remote code path. Every
  // other lab module stays refused.
  if(file==='demo-comms-ws.mjs'){
   assert.match(text,/ws:\/\/127\.0\.0\.1:/,file);
  } else {
   assert.doesNotMatch(text,/(?<![`'"])WebSocket/,file);
  }
 }
});
test('published extension signal limit matches the lab admission boundary',()=>{
 const schema=JSON.parse(readFileSync(new URL('../schemas/extension.schema.json',import.meta.url)));
 const limit=schema.properties.signals.maxItems;
 assert.equal(limit,128);
 const signals=Array.from({length:limit+1},(_,i)=>({id:'signal'+i,unit:'m/s',schemaVersion:1,type:'number'}));
 const p=new Project();
 p.install({...vendor,signals:signals.slice(0,limit)});
 assert.equal(p.snapshot().packages[0].signals.length,limit);
 const before=p.snapshot();
 assert.throws(()=>p.install({...vendor,id:'fictional.boundary',signals}),/Invalid declarative package/);
 assert.deepEqual(p.snapshot(),before);
});
