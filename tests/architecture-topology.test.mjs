// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {template,architectures,types} from '../lab/domain.mjs';
import {ArchitectureProject as Project,inspectArchitecture,compareArchitecture} from '../lab/architecture-topology.mjs';
import {inspectArchitecture as inspectShared,compareArchitecture as compareShared,componentDependencyView,filterDeclaredLinks} from '../lab/architecture-model.mjs';
test('architecture inspection supports every built-in topology and is deterministic',()=>{
 for(const a of architectures)for(const k of Object.keys(types)){
  const p=template(k,a),before=JSON.stringify(p),report=inspectArchitecture(p);
  assert.equal(report.ecus.length,p.ecus.length);
  assert.equal(report.services.length,p.services.length);
  assert.equal(report.networkComponents.length,1);
  assert.deepEqual(report.warnings,[]);
  assert.deepEqual(report,inspectArchitecture({...p,ecus:[...p.ecus].reverse(),services:[...p.services].reverse(),links:[...p.links].reverse()}));
  assert.equal(JSON.stringify(p),before);
  for(const e of report.ecus)assert.equal(e.allocatedCpu+e.remainingCpu,e.declaredCpu);
 }
});
test('network declaration and service availability stay separate',()=>{
 const p=new Project(template('EV','distributed'));
 p.disconnect('ecu-0','ecu-1');
 const report=p.architectureReport();
 assert.equal(report.networkComponents.length,2);
 assert.ok(report.warnings.some(w=>w.fromService==='motion'&&w.toService==='drive'));
 assert.ok(report.services.every(s=>s.available));
 p.connect('ecu-0','ecu-1','power');
 assert.equal(p.architectureReport().networkComponents.length,2);
 p.connect('ecu-0','ecu-1');
 assert.equal(p.architectureReport().networkComponents.length,1);
});
test('invalid and duplicate connection edits are atomic, undo and redo work',()=>{
 const p=new Project(),before=p.snapshot();
 /* A declared edge is undirected, so the reversed pair names the same link and is
    refused as a duplicate instead of being stored a second time. */
 for(const fn of [()=>p.connect('ecu-0','ecu-0'),()=>p.connect('ecu-0','unknown'),()=>p.connect('ecu-0','ecu-1','unsupported'),()=>p.connect('ecu-0','ecu-1'),()=>p.connect('ecu-1','ecu-0'),()=>p.disconnect('ecu-1','ecu-1'),()=>p.disconnect('ecu-9','ecu-0')]){
  assert.throws(fn);assert.deepEqual(p.snapshot(),before);
 }
 p.disconnect('ecu-1','ecu-0');assert.equal(p.snapshot().links.length,before.links.length-1);
 assert.ok(p.undo());assert.deepEqual(p.snapshot(),before);
 assert.ok(p.redo());assert.equal(p.snapshot().links.length,before.links.length-1);
});
test('architecture comparison reports allocation, availability and declared link changes',()=>{
 const p=new Project(),before=p.snapshot();
 p.remove('ecu-0');
 const report=p.compareArchitecture(before);
 assert.ok(report.ecus.changed.includes('ecu-0'));
 assert.equal(report.newlyAvailable.length,6);
 assert.equal(report.newlyUnavailable.length,0);
 const forward=compareArchitecture(before,p.snapshot());
 assert.equal(forward.newlyUnavailable.length,6);
 assert.ok(forward.links.changed.length>0);
 assert.equal(p.architectureReport().networkComponents.length,2);
 assert.deepEqual(compareArchitecture(before,before).ecus,{added:[],removed:[],changed:[]});
});
test('architecture comparison preserves duplicate link multiplicity in legacy data',()=>{
 const before=template(),after=structuredClone(before);
 after.links.push({...after.links[0]});
 assert.equal(compareArchitecture(before,after).links.added.length,1);
 assert.equal(compareArchitecture(after,before).links.removed.length,1);
 assert.throws(()=>inspectArchitecture({...before,links:[{from:'missing',to:'ecu-0',kind:'network'}]}));
});


test('legacy topology report and shared analysis agree for supported templates and edits',()=>{
 for(const a of architectures)for(const k of Object.keys(types)){
  const project=new Project(template(k,a)),before=project.snapshot();
  project.remove(before.ecus[0].id);
  const after=project.snapshot();
  for(const snapshot of [before,after]){
   const legacy=inspectArchitecture(snapshot),{layout,...shared}=inspectShared(snapshot);
   assert.ok(layout);assert.equal(Object.hasOwn(legacy,'layout'),false);
   assert.deepEqual(legacy,shared);
  }
  assert.deepEqual(compareArchitecture(before,after),compareShared(before,after));
 }
});
test('disabled shared ECU is not reported as an available same-host network route',()=>{
 const p=new Project(template('EV','centralized'));
 p.remove(p.snapshot().ecus[0].id);
 const report=p.architectureReport();
 assert.ok(report.dependencies.length>0);
 assert.ok(report.dependencies.every(d=>d.network==='endpoint-disabled'));
 assert.ok(report.services.every(s=>!s.available));
 assert.ok(report.warnings.every(w=>w.code==='DISABLED_ENDPOINT'));
});
test('legacy service projection excludes arbitrary extension fields',()=>{
 const p=template();
 p.services[0].extension={unreviewed:true};
 assert.equal(Object.hasOwn(inspectArchitecture(p).services.find(s=>s.id===p.services[0].id),'extension'),false);
 assert.equal(Object.hasOwn(inspectShared(p).services.find(s=>s.id===p.services[0].id),'extension'),true);
});

test('component dependency projection retains directed edges and all declared link kinds',()=>{
 const p=template();p.links.push({from:'ecu-1',to:'ecu-0',kind:'power'});
 const report=inspectShared(p),view=componentDependencyView(report,'ecu-0');
 assert.equal(view.component.id,'ecu-0');assert.equal(view.network.length,2);assert.equal(view.electrical.length,1);
 assert.equal(view.software.length,5);assert.ok(view.software.every(d=>d.fromService==='motion'));
 assert.ok(view.software.some(d=>d.network==='same-host'));assert.ok(view.software.some(d=>d.network==='declared-path'));
 assert.deepEqual(componentDependencyView(report,'ecu-1').software,[{fromService:'motion',toService:'drive',fromEcu:'ecu-0',toEcu:'ecu-1',network:'declared-path'}]);
 assert.deepEqual(filterDeclaredLinks(p.links,'all'),p.links);assert.equal(filterDeclaredLinks(p.links,'network').length,2);assert.equal(filterDeclaredLinks(p.links,'power').length,1);assert.throws(()=>filterDeclaredLinks(p.links,'unknown'),/Unknown declared connection layer/);
});
test('projection preserves disabled and disconnected declarations without treating power as network',()=>{
 const p=template();p.links=p.links.filter(l=>l.to!=='ecu-1');p.links.push({from:'ecu-0',to:'ecu-1',kind:'power'});
 let view=componentDependencyView(inspectShared(p),'ecu-1');assert.equal(view.network.length,0);assert.equal(view.electrical.length,1);assert.equal(view.software[0].network,'no-declared-path');
 p.ecus[1].enabled=false;view=componentDependencyView(inspectShared(p),'ecu-1');assert.equal(view.component.enabled,false);assert.equal(view.electrical[0].endpointsEnabled,false);assert.equal(view.software[0].network,'endpoint-disabled');
});
test('component projections preserve report state and isolate empty or unknown selection',()=>{
 const report=inspectShared(template()),before=JSON.stringify(report);const view=componentDependencyView(report,'ecu-0');view.network[0].from='changed';view.software[0].network='changed';view.component.name='changed';assert.equal(JSON.stringify(report),before);
 assert.deepEqual(componentDependencyView(report,'missing'),{component:null,network:[],electrical:[],software:[]});
 const empty=template();empty.ecus.push({id:'extra',name:'Extra',xyz:[0,0,0],cpu:1,cost:0,enabled:true,capabilities:[]});assert.deepEqual(componentDependencyView(inspectShared(empty),'extra'),{component:{id:'extra',name:'Extra',enabled:true},network:[],electrical:[],software:[]});
});
