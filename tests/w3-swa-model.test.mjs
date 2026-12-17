/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §24 tests: the software-architecture designer validates a bounded
   declarative document — data types, interfaces, ports and satisfaction,
   dependency DAGs, state machines, lifecycle tables, fixed-period scheduling
   arithmetic, resource budgets, deployment cross-checks against the domain
   snapshot CPU budget, declarative discovery and bounded endpoints. Numeric
   assertions use the module's own published arithmetic. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSoftwareArchitecture,SWA_PRIMITIVES,SWA_ENDPOINT_KINDS,SWA_DISCOVERY_MECHANISMS,
 SWA_LIMITS,SWA_SCHEDULING_THRESHOLDS} from '../lab/w3-swa-model.mjs';
import {template} from '../lab/domain.mjs';

const baseDoc=()=>({
 name:'reference sw architecture',
 dataTypes:[{id:'t.speed',kind:'primitive',type:'float32'},{id:'t.vec',kind:'struct',fields:[{name:'x',type:'t.speed'},{name:'y',type:'t.speed'}]}],
 interfaces:[{id:'i.motion',methods:[{name:'setSpeed',in:['t.speed'],out:null}],properties:[{name:'speed',type:'t.speed',access:'read'}],
  events:[{name:'fault',payload:'t.vec'}],signals:[{name:'speedSig',type:'t.speed',rateHz:100}]}],
 components:[{id:'c.driver',role:'component',provided:['i.motion'],required:[],dependsOn:[]}],
 applications:[{id:'a.app',components:['c.driver'],requires:[]}],
 executionContexts:[{id:'ctx.main',policy:'fixed-period'}],
 scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:2}],
 deployment:[{contextId:'ctx.main',hostId:'ecu-0'}]
});
const build=(over={},snapshot=template('EV','zonal'))=>createSoftwareArchitecture({...baseDoc(),...over},snapshot);
const codes=r=>r.warnings.map(w=>w.code);

test('bounded contract constants are frozen and complete',()=>{
 assert.ok(Object.isFrozen(SWA_PRIMITIVES)&&Object.isFrozen(SWA_ENDPOINT_KINDS)&&Object.isFrozen(SWA_DISCOVERY_MECHANISMS));
 assert.deepEqual([...SWA_PRIMITIVES],['boolean','integer','float32','float64','string']);
 assert.deepEqual([...SWA_ENDPOINT_KINDS],['ipc','shared-memory','loopback','file']);
 assert.deepEqual([...SWA_DISCOVERY_MECHANISMS],['static-config','declared-manifest']);
 assert.deepEqual(SWA_SCHEDULING_THRESHOLDS,{high:0.8,exceeded:1.0});
 assert.equal(SWA_LIMITS.maxTypeDepth,4);
});

test('a malformed document or invalid domain snapshot is refused',()=>{
 assert.throws(()=>createSoftwareArchitecture(null),/Invalid software architecture document/);
 assert.throws(()=>createSoftwareArchitecture({name:'x',dataTypes:'no'}),/Invalid document section/);
 assert.throws(()=>build({}, {version:9}),/Invalid project/);
});

test('data types validate primitives, enums, arrays and structs',()=>{
 const base=baseDoc().dataTypes;
 const ok=build({dataTypes:base.concat([{id:'t.b',kind:'primitive',type:'boolean'},{id:'t.e',kind:'enum',values:['a','b']},
  {id:'t.arr',kind:'array',element:'t.b'},{id:'t.s',kind:'struct',fields:[{name:'f',type:'t.arr'}]}])});
 assert.equal(ok.dataTypes.length,6);
 assert.throws(()=>build({dataTypes:base.concat([{id:'t.x',kind:'primitive',type:'uint128'}])}),/Unknown primitive/);
 assert.throws(()=>build({dataTypes:base.concat([{id:'t.x',kind:'enum',values:['a','a']}])}),/Invalid enum/);
 assert.throws(()=>build({dataTypes:base.concat([{id:'t.x',kind:'array',element:'t.ghost'}])}),/must resolve/);
 assert.throws(()=>build({dataTypes:base.concat([{id:'t.x',kind:'struct',fields:[{name:'f',type:'t.ghost'}]}])}),/must resolve|Invalid struct/);
 assert.throws(()=>build({dataTypes:base.concat([{id:'t.x',kind:'matrix'}])}),/Unknown data type kind/);
 // Forward references are admitted: the whole type table resolves first.
 assert.equal(build({dataTypes:base.concat([{id:'t.f',kind:'array',element:'t.later'},{id:'t.later',kind:'primitive',type:'boolean'}])}).dataTypes.length,4);
});

test('data type nesting is bounded and cycles are refused',()=>{
 const base=baseDoc().dataTypes;
 const chain=n=>{const rows=base.concat([{id:'t0',kind:'primitive',type:'boolean'}]);
  for(let i=1;i<=n;i++)rows.push({id:'t'+i,kind:'array',element:'t'+(i-1)});return rows};
 assert.equal(build({dataTypes:chain(SWA_LIMITS.maxTypeDepth-1)}).dataTypes.length,base.length+SWA_LIMITS.maxTypeDepth);
 assert.throws(()=>build({dataTypes:chain(SWA_LIMITS.maxTypeDepth)}),/bounded depth/);
 // A self-referencing type cannot outrun the depth bound.
 assert.throws(()=>build({dataTypes:base.concat([{id:'t.c',kind:'array',element:'t.c'}])}),/bounded depth/);
});

test('interface members validate their names, types and bounds',()=>{
 const ok=build();
 assert.equal(ok.interfaces[0].signals[0].rateHz,100);
 assert.throws(()=>build({interfaces:[{id:'i.x',methods:[{name:'m',in:['t.ghost'],out:null}],properties:[],events:[],signals:[]}]}),/Invalid interface method/);
 assert.throws(()=>build({interfaces:[{id:'i.x',methods:[],properties:[{name:'p',type:'t.speed',access:'write'}],events:[],signals:[]}]}),/Invalid interface property/);
 assert.throws(()=>build({interfaces:[{id:'i.x',methods:[],properties:[],events:[{name:'e',payload:42}],signals:[]}]}),/Invalid interface event/);
 assert.throws(()=>build({interfaces:[{id:'i.x',methods:[],properties:[],events:[],signals:[{name:'s',type:'t.speed',rateHz:0}]}]}),/Invalid interface signal/);
});

test('component roles, ports and dependencies resolve or are refused',()=>{
 const ok=build();
 assert.deepEqual(ok.services,[]);
 assert.throws(()=>build({components:[{id:'c.x',role:'driver',provided:[],required:[],dependsOn:[]}]}),/Unknown component role/);
 assert.throws(()=>build({components:[{id:'c.x',role:'component',provided:['i.ghost'],required:[],dependsOn:[]}]}),/unknown interface/);
 assert.throws(()=>build({components:[{id:'c.x',role:'component',provided:['i.motion','i.motion'],required:[],dependsOn:[]}]}),/Duplicate provided port/);
 assert.throws(()=>build({components:[{id:'c.x',role:'component',provided:[],required:[{interface:'i.ghost'}],dependsOn:[]}]}),/unknown interface/);
 assert.throws(()=>build({components:[{id:'c.x',role:'component',provided:[],required:[],dependsOn:['c.x']}]}),/without self-reference/);
 assert.throws(()=>build({components:[{id:'c.x',role:'component',provided:[],required:[],dependsOn:['c.ghost']}]}),/without self-reference/);
});

test('a required port is satisfied exactly when some component provides it',()=>{
 const unsatisfied=build();
 const withReq=build({components:[{id:'c.driver',role:'component',provided:['i.motion'],required:[{interface:'i.motion'}],dependsOn:[]}]});
 assert.deepEqual(withReq.portSatisfaction,[{component:'c.driver',interface:'i.motion',satisfied:true,provider:'c.driver'}]);
 assert.ok(!codes(withReq).includes('UNSATISFIED_PORT'));
 const missing=build({components:[
  {id:'c.driver',role:'component',provided:['i.motion'],required:[{interface:'i.motion'}],dependsOn:[]},
  {id:'c.diag',role:'service',provided:[],required:[{interface:'i.diag'}],dependsOn:[]}],
  interfaces:baseDoc().interfaces.concat([{id:'i.diag',methods:[],properties:[],events:[],signals:[]}])});
 assert.deepEqual(missing.portSatisfaction.map(p=>[p.component,p.satisfied]),[['c.diag',false],['c.driver',true]]);
 assert.ok(codes(missing).includes('UNSATISFIED_PORT'));
});

test('services are components with role service and appear in the service list',()=>{
 const r=build({components:baseDoc().components.concat([{id:'c.diag',role:'service',provided:['i.motion'],required:[],dependsOn:[]}])});
 assert.deepEqual(r.services,['c.diag']);
});

test('application grouping and the dependency DAG are validated',()=>{
 const ok=build({applications:[{id:'a.app',components:['c.driver'],requires:[]}]});
 assert.equal(ok.applications.length,1);
 assert.throws(()=>build({applications:[{id:'a.app',components:['c.ghost'],requires:[]}]}),/unknown component/);
 assert.throws(()=>build({applications:[{id:'a.app',components:['c.driver'],requires:['a.app']}]}),/without self-reference/);
 assert.throws(()=>build({applications:[{id:'a.x',components:['c.driver'],requires:['a.y']},{id:'a.y',components:['c.driver'],requires:['a.x']}]}),/Application dependency cycle/);
 assert.throws(()=>build({applications:[],components:[{id:'c.a',role:'component',provided:[],required:[],dependsOn:['c.b']},{id:'c.b',role:'component',provided:[],required:[],dependsOn:['c.a']}]}),/Component dependency cycle/);
});

test('state machines validate states, events and the initial state',()=>{
 const ok=build({stateMachines:[{id:'sm1',componentId:'c.driver',initial:'idle',states:['idle','run'],events:['go','stop'],
  transitions:[{from:'idle',event:'go',to:'run'},{from:'run',event:'stop',to:'idle'}]}]});
 assert.equal(ok.stateMachines.length,1);
 assert.ok(!codes(ok).some(c=>c.startsWith('UNREACHABLE')));
 assert.throws(()=>build({stateMachines:[{id:'sm1',componentId:'c.ghost',initial:'idle',states:['idle'],events:['go'],transitions:[]}]}),/unknown component/);
 assert.throws(()=>build({stateMachines:[{id:'sm1',componentId:'c.driver',initial:'boot',states:['idle'],events:['go'],transitions:[]}]}),/Initial state/);
 assert.throws(()=>build({stateMachines:[{id:'sm1',componentId:'c.driver',initial:'idle',states:['idle'],events:['go'],transitions:[{from:'idle',event:'go',to:'ghost'}]}]}),/Invalid transition/);
});

test('a state machine with two transitions on one state and event is refused',()=>{
 assert.throws(()=>build({stateMachines:[{id:'sm1',componentId:'c.driver',initial:'idle',states:['idle','run','halt'],events:['go'],
  transitions:[{from:'idle',event:'go',to:'run'},{from:'idle',event:'go',to:'halt'}]}]}),/Non-deterministic/);
});

test('unreachable states are reported, not silently dropped',()=>{
 const r=build({stateMachines:[{id:'sm1',componentId:'c.driver',initial:'idle',states:['idle','run','orphan'],events:['go'],
  transitions:[{from:'idle',event:'go',to:'run'}]}]});
 assert.deepEqual(r.warnings.filter(w=>w.code==='UNREACHABLE_STATE').map(w=>w.state),['orphan']);
});

test('the lifecycle transition table validates and reports unreachable states',()=>{
 const ok=build({lifecycle:{states:['init','run','stop'],initial:'init',transitions:[{from:'init',to:'run',trigger:'start'},{from:'run',to:'stop',trigger:'halt'}]}});
 assert.equal(ok.lifecycle.transitions.length,2);
 assert.throws(()=>build({lifecycle:{states:['init'],initial:'idle',transitions:[]}}),/initial state/);
 assert.throws(()=>build({lifecycle:{states:['init'],initial:'init',transitions:[{from:'init',to:'ghost',trigger:'go'}]}}),/Invalid lifecycle transition/);
 assert.throws(()=>build({lifecycle:{states:['init'],initial:'init',transitions:[{from:'init',to:'init',trigger:7}]}}),/Invalid lifecycle transition/);
 const orphan=build({lifecycle:{states:['init','run','ghostState'],initial:'init',transitions:[{from:'init',to:'run',trigger:'start'}]}});
 assert.ok(orphan.warnings.some(w=>w.code==='UNREACHABLE_LIFECYCLE_STATE'&&w.state==='ghostState'));
});

test('only fixed-period execution contexts are admitted',()=>{
 assert.throws(()=>build({executionContexts:[{id:'ctx.x',policy:'event'}]}),/fixed-period/);
 assert.throws(()=>build({executionContexts:[{id:'ctx.x',policy:'fixed-period'},{id:'ctx.x',policy:'fixed-period'}]}),/duplicate identity/);
});

test('scheduling tasks validate period and budget bounds',()=>{
 assert.throws(()=>build({scheduling:[{id:'task.a',contextId:'ctx.ghost',periodMs:10,budgetMs:2}]}),/unknown or duplicate identity/);
 assert.throws(()=>build({scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:0,budgetMs:2}]}),/Invalid fixed-period task/);
 assert.throws(()=>build({scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:11}]}),/Invalid fixed-period task/);
 assert.throws(()=>build({scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:2},{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:2}]}),/unknown or duplicate identity/);
});

test('utilization is the exact declared-budget heuristic and labelled as such',()=>{
 const r=build({scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:2},{id:'task.b',contextId:'ctx.main',periodMs:20,budgetMs:8}]});
 const row=r.schedulingRows.find(x=>x.contextId==='ctx.main');
 // 2/10 + 8/20 = 0.2 + 0.4 = 0.6
 assert.ok(Math.abs(row.utilization-0.6)<1e-12);
 assert.equal(row.status,'ok');
 assert.match(row.method,/heuristic/);
 assert.match(row.method,/not a schedulability proof/);
 assert.equal(row.provenance,'inferred');
});

test('scheduling thresholds warn at 0.8 and exceed above 1.0',()=>{
 const high=build({scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:8}]});
 assert.equal(high.schedulingRows[0].status,'high');
 assert.ok(codes(high).includes('SCHEDULING_BUDGET_HIGH'));
 const over=build({scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:8},{id:'task.b',contextId:'ctx.main',periodMs:10,budgetMs:3}]});
 assert.equal(over.schedulingRows[0].status,'over');
 assert.ok(codes(over).includes('SCHEDULING_BUDGET_EXCEEDED'));
 // Exactly 1.0 stays 'high' — the published threshold is strict.
 const one=build({scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:10}]});
 assert.equal(one.schedulingRows[0].status,'high');
});

test('resource allocations validate and cross-check the summed task budgets',()=>{
 const ok=build({resources:[{contextId:'ctx.main',cpuUnits:12,memoryUnits:64}]});
 assert.equal(ok.resources.length,1);
 assert.ok(!codes(ok).includes('RESOURCE_BUDGET_EXCEEDED'));
 const tight=build({scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:2},{id:'task.b',contextId:'ctx.main',periodMs:10,budgetMs:3}],
  resources:[{contextId:'ctx.main',cpuUnits:4,memoryUnits:64}]});
 assert.ok(codes(tight).includes('RESOURCE_BUDGET_EXCEEDED'));
 assert.throws(()=>build({resources:[{contextId:'ctx.main',cpuUnits:0,memoryUnits:64}]}),/Invalid resource allocation/);
 assert.throws(()=>build({resources:[{contextId:'ctx.ghost',cpuUnits:4,memoryUnits:64}]}),/Invalid or duplicate resource allocation/);
 assert.throws(()=>build({resources:[{contextId:'ctx.main',cpuUnits:4,memoryUnits:64},{contextId:'ctx.main',cpuUnits:4,memoryUnits:64}]}),/duplicate/);
});

test('deployment mappings cross-check against the domain snapshot CPU budget',()=>{
 const r=build({executionContexts:[{id:'ctx.main',policy:'fixed-period'},{id:'ctx.extra',policy:'fixed-period'}],
  resources:[{contextId:'ctx.main',cpuUnits:15,memoryUnits:32},{contextId:'ctx.extra',cpuUnits:5,memoryUnits:16}],
  deployment:[{contextId:'ctx.main',hostId:'ecu-0'},{contextId:'ctx.extra',hostId:'ecu-0'}]});
 // 15 + 5 = 20 budget units against the template ECU cpu budget of 20: ok.
 assert.ok(!codes(r).includes('DEPLOYMENT_CPU_EXCEEDED'));
 const over=build({executionContexts:[{id:'ctx.main',policy:'fixed-period'},{id:'ctx.extra',policy:'fixed-period'}],
  resources:[{contextId:'ctx.main',cpuUnits:15,memoryUnits:32},{contextId:'ctx.extra',cpuUnits:9,memoryUnits:16}],
  deployment:[{contextId:'ctx.main',hostId:'ecu-0'},{contextId:'ctx.extra',hostId:'ecu-0'}]});
 assert.ok(over.warnings.some(w=>w.code==='DEPLOYMENT_CPU_EXCEEDED'&&w.host==='ecu-0'&&w.allocatedCpuUnits===24&&w.declaredCpu===20));
 assert.throws(()=>build({deployment:[{contextId:'ctx.main',hostId:'ghost-ecu'}]}),/not an ECU of the domain snapshot/);
});

test('an undeployed context is reported and no-snapshot deployments stay unverified',()=>{
 const r=build({executionContexts:[{id:'ctx.main',policy:'fixed-period'},{id:'ctx.idle',policy:'fixed-period'}],
  deployment:[{contextId:'ctx.main',hostId:'ecu-0'}]});
 assert.ok(r.warnings.some(w=>w.code==='CONTEXT_UNDEPLOYED'&&w.context==='ctx.idle'));
 const loose=build({deployment:[{contextId:'ctx.main',hostId:'any-host'}]},null);
 assert.equal(loose.deployment[0].provenance,'unverified');
});

test('service discovery is declarative and always pending-runtime',()=>{
 const r=build({components:baseDoc().components.concat([{id:'c.diag',role:'service',provided:['i.motion'],required:[],dependsOn:[]}]),
  serviceDiscovery:[{serviceId:'c.diag',mechanism:'static-config'},{serviceId:'c.diag',mechanism:'declared-manifest'}]});
 assert.deepEqual(r.serviceDiscovery.map(d=>d.status),['pending-runtime','pending-runtime']);
 assert.ok(r.limitations.some(l=>/no runtime discovery/.test(l)));
 assert.throws(()=>build({serviceDiscovery:[{serviceId:'c.driver',mechanism:'broker'}]}),/Unknown discovery mechanism/);
 const unknown=build({serviceDiscovery:[{serviceId:'c.ghost',mechanism:'static-config'}]});
 assert.ok(codes(unknown).includes('DISCOVERY_UNKNOWN_SERVICE'));
});

test('communication endpoints are bounded, unique and bound to services',()=>{
 const withService=build({components:baseDoc().components.concat([{id:'c.diag',role:'service',provided:[],required:[],dependsOn:[]}]),
  endpoints:[{id:'ep1',kind:'ipc',address:'ipc:diag',serviceId:'c.diag'}]});
 assert.deepEqual(withService.endpoints[0],{id:'ep1',kind:'ipc',address:'ipc:diag',serviceId:'c.diag',provenance:'declared'});
 assert.throws(()=>build({endpoints:[{id:'ep1',kind:'carrier-pigeon',address:'x',serviceId:'c.driver'}]}),/Unknown endpoint kind/);
 assert.throws(()=>build({endpoints:[{id:'ep1',kind:'ipc',address:'a',serviceId:'c.driver'},{id:'ep2',kind:'ipc',address:'a',serviceId:'c.driver'}]}),/Duplicate endpoint address/);
 assert.throws(()=>build({endpoints:[{id:'ep1',kind:'ipc',address:'a',serviceId:'c.driver'},{id:'ep1',kind:'file',address:'b',serviceId:'c.driver'}]}),/Duplicate endpoint identity/);
 assert.throws(()=>build({endpoints:[{id:'ep1',kind:'ipc',address:'a'.repeat(SWA_LIMITS.maxAddressLength+1),serviceId:'c.driver'}]}),/Invalid endpoint address/);
 const unknown=build({endpoints:[{id:'ep1',kind:'ipc',address:'a',serviceId:'c.driver'}]});
 assert.ok(codes(unknown).includes('ENDPOINT_UNKNOWN_SERVICE'));
});

test('conformance is a bounded declaration and OAIF use is pending',()=>{
 const r=build();
 assert.deepEqual(r.conformance,{zarc:'bounded-declared-subset',oaif:'pending-not-implemented'});
 assert.ok(r.limitations.some(l=>/OAIF/.test(l)));
 assert.equal(r.schema,'zarc-studio.sw-architecture/1');
 assert.equal(r.scope,'declarative-sw-architecture');
});

test('construction is deterministic for an identical document',()=>{
 const doc=baseDoc();
 const snapshot=template('EV','zonal');
 assert.deepEqual(createSoftwareArchitecture(doc,snapshot),createSoftwareArchitecture(doc,snapshot));
});