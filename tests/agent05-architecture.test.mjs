// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Project,template,types,architectures} from '../lab/domain.mjs';
import {inspectArchitecture,compareArchitecture,editConnection,buildVariantMatrix,hardwareInspection,portableTopology} from '../lab/architecture-model.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {createVehicleGeometry} from '../lab/vehicle-geometry.mjs';

test('topology and allocation deterministic for every supported vehicle and architecture',()=>{
 for(const kind of Object.keys(types))for(const architecture of architectures){
  const p=template(kind,architecture),before=structuredClone(p),a=inspectArchitecture(p);
  assert.deepEqual(p,before);assert.equal(a.networkComponents.length,1);assert.equal(a.warnings.length,0);
  assert.equal(a.services.length,6);
  assert.equal(new Set(a.layout.nodes.map(n=>JSON.stringify([n.x,n.y]))).size,p.ecus.length);
  for(const e of a.ecus)assert.equal(e.allocatedCpu+e.remainingCpu,e.declaredCpu);
  assert.deepEqual(a,inspectArchitecture({...p,ecus:[...p.ecus].reverse(),services:[...p.services].reverse(),links:[...p.links].reverse()}));
 }
});
test('network declaration warnings do not claim measured connectivity or change service availability',()=>{
 const p=new Project(template('EV','distributed'));
 editConnection(p,{action:'remove',from:'ecu-1',to:'ecu-0'});
 let report=inspectArchitecture(p.snapshot());
 assert.equal(report.networkComponents.length,2);assert.ok(report.warnings.some(w=>w.code==='NO_DECLARED_NETWORK_PATH'));
 assert.ok(report.services.every(s=>s.available));
 editConnection(p,{action:'add',from:'ecu-0',to:'ecu-1',kind:'power'});
 assert.equal(inspectArchitecture(p.snapshot()).networkComponents.length,2);
 editConnection(p,{action:'add',from:'ecu-0',to:'ecu-1'});
 assert.equal(inspectArchitecture(p.snapshot()).networkComponents.length,1);
});
test('invalid link edits atomic, duplicate reversed network edge refused; undo redo',()=>{
 const p=new Project(),before=p.snapshot();
 for(const options of [{action:'add',from:'ecu-1',to:'ecu-0'},{action:'add',from:'ecu-0',to:'missing'},{action:'add',from:'ecu-0',to:'ecu-0'},{action:'add',from:'ecu-0',to:'ecu-1',kind:'bad'},{action:'remove',from:'ecu-1',to:'ecu-2'}]){
  assert.throws(()=>editConnection(p,options));assert.deepEqual(p.snapshot(),before);
 }
 editConnection(p,{action:'remove',from:'ecu-0',to:'ecu-1'});
 assert.ok(p.undo());assert.deepEqual(p.snapshot(),before);assert.ok(p.redo());assert.equal(p.snapshot().links.length,before.links.length-1);
});
test('comparison reports transitive removal, restoration and duplicate legacy links',()=>{
 const p=new Project(),before=p.snapshot();p.remove('ecu-0');const after=p.snapshot();
 const diff=compareArchitecture(before,after);assert.equal(diff.newlyUnavailable.length,6);
 assert.ok(diff.ecus.changed.includes('ecu-0'));assert.ok(diff.links.changed.length);
 assert.ok(inspectArchitecture(after).warnings.some(w=>w.code==='DISABLED_ENDPOINT'));
 assert.equal(compareArchitecture(after,before).newlyAvailable.length,6);
 const duplicate=structuredClone(before);duplicate.links.push({...duplicate.links[0]});
 assert.equal(compareArchitecture(before,duplicate).links.added.length,1);
 assert.equal(compareArchitecture(duplicate,before).links.removed.length,1);
});
test('variant matrix has all five candidates with explicit illustrative costs',()=>{
 for(const k of Object.keys(types)){
  const rows=buildVariantMatrix(k);assert.equal(rows.length,5);assert.equal(rows.find(r=>r.architecture==='centralized').ecus,1);
  assert.equal(rows.find(r=>r.architecture==='distributed').ecus,6);assert.ok(rows.every(r=>r.allocatedCpu===11));
 }
 assert.throws(()=>buildVariantMatrix('unsupported'));
});
test('all four authored vehicle geometries expose bounded real mesh components',()=>{
 for(const k of Object.keys(types)){
  const mesh=createVehicleGeometry(k,{detail:'low'});
  assert.equal(mesh.kind,k);assert.equal(mesh.units,'m');assert.ok(mesh.components.length>0);
  assert.ok(mesh.components.every(c=>c.positions.length===c.normals.length&&c.indices.length%3===0));
 }
});
test('hardware inspection reads actual synthetic provider output and refuses non-synthetic provenance',()=>{
 const engine=createReferenceSimulation(new Project());
 try{
  const initial=hardwareInspection(engine.snapshot().model);
  assert.equal(initial.timestampMs,0);assert.ok(initial.components.length>0);
  engine.start();const next=hardwareInspection(engine.step({throttle:.4,switch:1,pwm:2000}).model);
  assert.equal(next.timestampMs,100);assert.ok(next.signals.every(s=>s.sourceKind==='simulated'&&s.timestampMs===100));
  assert.ok(next.connections.length>0);assert.ok(next.limitations.length>0);
  assert.throws(()=>hardwareInspection({metadata:{sourceKind:'physical'}}));
 }finally{engine.close()}
});

test('declared peripheral connections and signals are observed without inferring physical timing',()=>{
 const hardware={ports:[{id:'pwm-out',ecu:'ecu-0',kind:'pwm',direction:'output',initial:0},{id:'pwm-in',ecu:'ecu-1',kind:'pwm',direction:'input',initial:0}],connections:[{id:'pwm-link',from:'pwm-out',to:'pwm-in'}]};
 const engine=createReferenceSimulation(new Project(),{hardware});
 try{
  const result=hardwareInspection(engine.singleStep({ports:{'pwm-out':3000}}).model);
  assert.ok(result.connections.some(c=>c.id==='pwm-link'&&c.kind==='peripheral'&&c.status==='available'));
  assert.ok(result.signals.some(s=>s.id==='peripheral.pwm-in'&&s.value===0&&s.quality==='valid'));
  const next=hardwareInspection(engine.singleStep({}).model);
  assert.ok(next.signals.some(s=>s.id==='peripheral.pwm-in'&&s.value===3000&&s.quality==='valid'));
  assert.throws(()=>engine.singleStep({ports:{'pwm-in':1234}}));
 }finally{engine.close()}
});

test('native portable topology export is deterministic across all declared architectures',()=>{
 const commit='a'.repeat(40);
 for(const kind of Object.keys(types))for(const architecture of architectures){
  const p=template(kind,architecture),value=portableTopology(p,commit);
  assert.equal(value.schema,'zarc.studio-portable-topology/1');assert.equal(value.source_commit,commit);
  assert.equal(value.services.length,6);assert.equal(value.nodes.length,p.ecus.length);
  assert.deepEqual(value,portableTopology({...p,ecus:[...p.ecus].reverse(),services:[...p.services].reverse(),links:[...p.links].reverse().map(l=>({...l,from:l.to,to:l.from}))},commit));
 }
 const p=template('EV','distributed');assert.throws(()=>portableTopology(p,'main'));
 p.links.push({...p.links[0],from:p.links[0].to,to:p.links[0].from});assert.throws(()=>portableTopology(p,commit));
});
