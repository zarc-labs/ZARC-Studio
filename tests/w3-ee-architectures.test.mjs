/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §23 tests: the E/E architecture designer computes real rules over
   the validated domain snapshot — attachment, gateway segment bridging,
   switch fan-out, bus-load arithmetic, power feeds and per-style structural
   rules — and projects five views of one authoritative model. Every numeric
   assertion is against the module's own published arithmetic. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEeArchitecture,EE_ELEMENT_KINDS,EE_VIEWS,EE_LOAD_THRESHOLDS} from '../lab/w3-ee-architectures.mjs';
import {template} from '../lab/domain.mjs';

const zonal=()=>template('EV','zonal');
// A two-ECU distributed reference with no declared network links, so each ECU
// is its own segment and every segment structure is fully declared by the test.
const twoEcu=()=>{
 const p=zonal();
 p.architecture='distributed';
 p.ecus=[{id:'e1',name:'left',xyz:[-1,.6,0],cpu:12,cost:10,enabled:true,capabilities:['simulation']},
         {id:'e2',name:'right',xyz:[1,.6,0],cpu:12,cost:10,enabled:true,capabilities:['simulation']}];
 p.services=p.services.filter(s=>s.ecu==='e1'||s.ecu==='e2');
 for(const s of p.services)s.ecu='e1';
 p.links=[];
 return p;
};
const design=(over={})=>createEeArchitecture({snapshot:over.snapshot??zonal(),elements:over.elements??[],connections:over.connections??[],traffic:over.traffic??[]});
const codes=d=>d.warnings.map(w=>w.code);

test('the element taxonomy is frozen and complete',()=>{
 assert.ok(Object.isFrozen(EE_ELEMENT_KINDS));
 assert.deepEqual([...EE_ELEMENT_KINDS],['ecu','central-computer','zonal-controller','domain-controller','gateway','switch','sensor','actuator','power-distribution','bus','software-service']);
 assert.deepEqual([...EE_VIEWS],['logical','physical','network','deployment','functional']);
 assert.deepEqual(EE_LOAD_THRESHOLDS,{high:0.8,exceeded:1.0});
});

test('an invalid domain snapshot is refused before any E/E rule runs',()=>{
 const bad=zonal();bad.ecus=[];
 assert.throws(()=>design({snapshot:bad}),/Duplicate identity|Invalid/);
 assert.throws(()=>createEeArchitecture({}),/snapshot required/i);
});

test('unknown element kinds, duplicate declarations and role collisions are refused',()=>{
 assert.throws(()=>design({elements:[{id:'x',kind:'hybrid-puter'}]}),/Unknown E\/E element kind/);
 assert.throws(()=>design({elements:[{id:'x',kind:'bus',bandwidthBps:1},{id:'x',kind:'bus',bandwidthBps:2}]}),/Duplicate element declaration/);
 assert.throws(()=>design({elements:[{id:'ecu-0',kind:'bus',bandwidthBps:1}]}),/non-onboard kind/);
 assert.throws(()=>design({elements:[{id:'x',kind:'central-computer'}]}),/requires an ECU declaration/);
 assert.throws(()=>design({elements:[{id:'ecu-1',kind:'sensor'}]}),/non-onboard kind/);
});

test('ECU roles are declared or inferred with honest provenance tags',()=>{
 const d=design({elements:[{id:'ecu-0',kind:'zonal-controller',zone:'front'}]});
 const ecu0=d.elements.find(e=>e.id==='ecu-0'),ecu1=d.elements.find(e=>e.id==='ecu-1');
 assert.equal(ecu0.kind,'zonal-controller');assert.equal(ecu0.provenance,'declared');assert.equal(ecu0.zone,'front');
 assert.equal(ecu1.kind,'ecu');assert.equal(ecu1.provenance,'inferred');
});

test('a declared sensor host must be an existing controller',()=>{
 const ok=design({elements:[{id:'s1',kind:'sensor',host:'ecu-0'}]});
 assert.deepEqual(ok.attachments.map(a=>[a.id,a.mode,a.target,a.provenance]),[['s1','declared-host','ecu-0','declared']]);
 assert.throws(()=>design({elements:[{id:'s1',kind:'sensor',host:'nope'}]}),/Unknown attachment host/);
 assert.throws(()=>design({elements:[{id:'s1',kind:'sensor',host:'bus-b'},
  {id:'bus-b',kind:'bus',bandwidthBps:1e6}]}),/must be a controller/);
});

test('attachment falls back to a declared connection and unattached devices warn',()=>{
 const d=design({elements:[{id:'s1',kind:'sensor'},{id:'a1',kind:'actuator'}],
  connections:[{from:'s1',to:'ecu-0',kind:'data'}]});
 assert.equal(d.attachments.find(a=>a.id==='s1').mode,'declared-connection');
 assert.equal(d.attachments.find(a=>a.id==='s1').provenance,'inferred');
 assert.ok(codes(d).includes('UNATTACHED_DEVICE'));
 assert.equal(d.warnings.filter(w=>w.code==='UNATTACHED_DEVICE'&&w.element==='a1').length,1);
});

test('a gateway bridges exactly the segments its neighbours fall into once removed',()=>{
 const d=design({snapshot:twoEcu(),
  elements:[{id:'bus1',kind:'bus',bandwidthBps:1e6},{id:'bus2',kind:'bus',bandwidthBps:1e6},{id:'gw',kind:'gateway'}],
  connections:[{from:'e1',to:'bus1',kind:'data'},{from:'e2',to:'bus2',kind:'data'},
   {from:'gw',to:'bus1',kind:'data'},{from:'gw',to:'bus2',kind:'data'}]});
 const g=d.gatewayBridges.find(x=>x.gateway==='gw');
 assert.equal(g.bridgedSegments,2);
 assert.deepEqual(g.neighbors,['bus1','bus2']);
 assert.equal(g.provenance,'inferred');
 assert.ok(!codes(d).includes('GATEWAY_SINGLE_SEGMENT'));
});

test('a gateway inside a single segment is warned',()=>{
 const d=design({snapshot:twoEcu(),
  elements:[{id:'bus1',kind:'bus',bandwidthBps:1e6},{id:'gw',kind:'gateway'}],
  connections:[{from:'e1',to:'bus1',kind:'data'},{from:'e2',to:'bus1',kind:'data'},{from:'gw',to:'bus1',kind:'data'}]});
 const g=d.gatewayBridges.find(x=>x.gateway==='gw');
 assert.equal(g.bridgedSegments,1);
 assert.ok(codes(d).includes('GATEWAY_SINGLE_SEGMENT'));
});

test('switch fan-out is counted and bounded by the declared port count',()=>{
 const d=design({snapshot:twoEcu(),elements:[{id:'sw',kind:'switch',ports:2}],
  connections:[{from:'sw',to:'e1',kind:'data'},{from:'sw',to:'e2',kind:'data'}]});
 const s=d.switchRules.find(x=>x.switch==='sw');
 assert.equal(s.fanout,2);
 assert.equal(s.oversubscribed,false);
 assert.ok(!codes(d).includes('SWITCH_PORT_OVERSUBSCRIBED'));
 const three=design({snapshot:twoEcu(),elements:[{id:'sw',kind:'switch',ports:2},{id:'b2',kind:'bus',bandwidthBps:1e6}],
  connections:[{from:'sw',to:'e1',kind:'data'},{from:'sw',to:'e2',kind:'data'},{from:'sw',to:'b2',kind:'data'}]});
 assert.equal(three.switchRules[0].oversubscribed,true);
 assert.ok(codes(three).includes('SWITCH_PORT_OVERSUBSCRIBED'));
 assert.throws(()=>design({elements:[{id:'sw',kind:'switch',ports:1}]}),/Invalid switch port count/);
 assert.throws(()=>design({elements:[{id:'sw',kind:'switch',ports:65}]}),/Invalid switch port count/);
});

test('duplicate declared connections to a switch are surfaced once',()=>{
 const d=design({snapshot:twoEcu(),elements:[{id:'sw',kind:'switch',ports:2}],
  connections:[{from:'sw',to:'e1',kind:'data'},{from:'sw',to:'e1',kind:'data'},{from:'e2',to:'e1',kind:'data'}]});
 assert.equal(d.switchRules[0].fanout,1);
 assert.deepEqual(d.switchRules[0].duplicates,[['e1','sw']]);
 assert.equal(d.warnings.filter(w=>w.code==='SWITCH_DUPLICATE_CONNECTION').length,1);
});

test('bus load is the exact declared traffic arithmetic',()=>{
 const d=design({elements:[{id:'bus-b',kind:'bus',bandwidthBps:100000}],
  traffic:[{bus:'bus-b',bytes:100,rateHz:50},{bus:'bus-b',bytes:50,rateHz:80}]});
 const b=d.busLoads[0];
 // (100*8*50 + 50*8*80) / 100000 = (40000+32000)/100000 = 0.72
 assert.equal(b.bitsPerSecond,72000);
 assert.ok(Math.abs(b.utilization-0.72)<1e-12);
 assert.equal(b.status,'ok');
 assert.equal(b.messages,2);
});

test('bus load thresholds are 0.8 high and above 1.0 over',()=>{
 const high=design({elements:[{id:'bus-b',kind:'bus',bandwidthBps:100000}],
  traffic:[{bus:'bus-b',bytes:100,rateHz:100}]});
 assert.equal(high.busLoads[0].utilization,0.8);
 assert.equal(high.busLoads[0].status,'high');
 assert.ok(codes(high).includes('BUS_LOAD_HIGH'));
 const over=design({elements:[{id:'bus-b',kind:'bus',bandwidthBps:100000}],
  traffic:[{bus:'bus-b',bytes:200,rateHz:100}]});
 assert.equal(over.busLoads[0].status,'over');
 assert.ok(codes(over).includes('BUS_LOAD_EXCEEDED'));
 // Exactly 1.0 stays 'high', not 'over' — the published threshold is strict.
 const one=design({elements:[{id:'bus-b',kind:'bus',bandwidthBps:100000}],
  traffic:[{bus:'bus-b',bytes:125,rateHz:100}]});
 assert.equal(one.busLoads[0].status,'high');
});

test('traffic must reference declared buses with bounded frame size and rate',()=>{
 assert.throws(()=>design({traffic:[{bus:'ghost',bytes:1,rateHz:1}]}),/unknown element/);
 assert.throws(()=>design({elements:[{id:'e',kind:'sensor'}],traffic:[{bus:'e',bytes:1,rateHz:1}]}),/must be a bus/);
 assert.throws(()=>design({elements:[{id:'b',kind:'bus',bandwidthBps:1}],traffic:[{bus:'b',bytes:0,rateHz:1}]}),/frame size/);
 assert.throws(()=>design({elements:[{id:'b',kind:'bus',bandwidthBps:1}],traffic:[{bus:'b',bytes:65536,rateHz:1}]}),/frame size/);
 assert.throws(()=>design({elements:[{id:'b',kind:'bus',bandwidthBps:1}],traffic:[{bus:'b',bytes:1,rateHz:0}]}),/rate/);
 assert.throws(()=>design({elements:[{id:'b',kind:'bus'}]}),/declared bandwidth/);
});

test('power feeds compute the shortest declared chain to a source',()=>{
 const d=design({elements:[{id:'pwr',kind:'power-distribution',source:true},{id:'mid',kind:'power-distribution'}],
  connections:[{from:'pwr',to:'mid',kind:'power'},{from:'mid',to:'ecu-0',kind:'power'}]});
 const feed=d.powerFeeds.find(f=>f.consumer==='ecu-0');
 assert.equal(feed.source,'pwr');
 assert.deepEqual(feed.chain,['ecu-0','mid','pwr']);
 const ecu1=d.powerFeeds.find(f=>f.consumer==='ecu-1');
 assert.equal(ecu1.source,null);
 assert.deepEqual(ecu1.chain,null);
 assert.ok(codes(d).includes('NO_POWER_FEED'));
});

test('a device on an unpowered branch is warned',()=>{
 const d=design({elements:[{id:'s1',kind:'sensor',host:'ecu-0'}],connections:[{from:'s1',to:'ecu-0',kind:'data'}]});
 assert.ok(codes(d).includes('NO_POWER_FEED'));
 assert.ok(d.powerFeeds.every(f=>f.consumer!=='s1'||f.source===null));
});

test('distributed style refuses centralized element roles',()=>{
 const d=design({snapshot:template('EV','distributed'),elements:[{id:'ecu-0',kind:'central-computer'}]});
 assert.ok(d.styleViolations.some(v=>v.code==='STYLE_ELEMENT_NOT_ALLOWED'&&v.element==='central-computer'));
 const ok=design({snapshot:template('EV','distributed')});
 assert.deepEqual(ok.styleViolations,[]);
});

test('domain style demands every ECU share a segment with a domain controller',()=>{
 const plainDesign=design({snapshot:template('EV','domain')});
 assert.equal(plainDesign.styleViolations.filter(v=>v.code==='DOMAIN_UNGROUPED_ECU').length,3);
 const grouped=design({snapshot:template('EV','domain'),elements:[{id:'ecu-0',kind:'domain-controller'}]});
 // All ECUs are linked, so declaring one as the domain controller groups them.
 assert.deepEqual(grouped.styleViolations,[]);
 const isolated=twoEcu();
 isolated.architecture='domain';
 const split=design({snapshot:isolated,elements:[{id:'e1',kind:'domain-controller'}]});
 // Unlinked ECUs: e2 stays ungrouped and the controller has no ECU beside it.
 assert.ok(split.styleViolations.some(v=>v.code==='DOMAIN_UNGROUPED_ECU'&&v.element==='e2'));
 assert.ok(split.styleViolations.some(v=>v.code==='DOMAIN_EMPTY_CONTROLLER'&&v.element==='e1'));
});

test('zonal style demands device attachment to a zonal segment or controller',()=>{
 const orphan=design({elements:[{id:'s1',kind:'sensor'},{id:'bus-b',kind:'bus',bandwidthBps:1e6}],
  connections:[{from:'s1',to:'bus-b',kind:'data'}]});
 assert.ok(orphan.styleViolations.some(v=>v.code==='ZONAL_ORPHAN_DEVICE'&&v.element==='s1'));
 const hosted=design({elements:[{id:'s1',kind:'sensor',host:'ecu-0'},{id:'ecu-0',kind:'zonal-controller'}],
  connections:[{from:'s1',to:'ecu-0',kind:'data'}]});
 assert.ok(!hosted.styleViolations.some(v=>v.code==='ZONAL_ORPHAN_DEVICE'));
 // A declared host on a zonal controller satisfies the rule without a segment.
 const declaredOnly=design({elements:[{id:'ecu-0',kind:'zonal-controller'},{id:'s1',kind:'sensor',host:'ecu-0'}]});
 assert.ok(!declaredOnly.styleViolations.some(v=>v.code==='ZONAL_ORPHAN_DEVICE'));
});

test('centralized style demands a hub and hub-reachable ECUs; hybrid demands both roles',()=>{
 const bare=design({snapshot:template('EV','centralized')});
 assert.ok(bare.styleViolations.some(v=>v.code==='CENTRALIZED_MISSING_HUB'));
 const hub=design({snapshot:template('EV','centralized'),elements:[{id:'ecu-0',kind:'central-computer'}]});
 assert.deepEqual(hub.styleViolations,[]);
 const hybridBare=design({snapshot:template('EV','hybrid')});
 assert.ok(hybridBare.styleViolations.some(v=>v.code==='HYBRID_MISSING_ROLE'));
 const hybrid=design({snapshot:template('EV','hybrid'),elements:[{id:'ecu-0',kind:'central-computer'},{id:'ecu-1',kind:'zonal-controller'}]});
 assert.deepEqual(hybrid.styleViolations,[]);
});

test('five views project the same authoritative model without drift',()=>{
 const d=design({elements:[{id:'ecu-0',kind:'zonal-controller'},{id:'s1',kind:'sensor',host:'ecu-0'}],
  connections:[{from:'s1',to:'ecu-0',kind:'data'}]});
 const ids=new Set(d.elements.map(e=>e.id));
 for(const view of EE_VIEWS){
  assert.ok(d.views[view],view+' view missing');
  assert.equal(d.views[view].view,view);
  assert.equal(d.views[view].schema,'zarc-studio.ee-view/1');
 }
 const logicalIds=new Set(d.views.logical.elements.map(e=>e.id));
 assert.deepEqual([...logicalIds].sort(),[...ids].sort());
 const hosts=new Set(d.views.deployment.hosts.map(h=>h.id));
 for(const f of d.views.functional.functions)assert.ok(hosts.has(f.host));
 assert.equal(d.views.functional.functions.every(f=>f.hostKind!==undefined),true);
 assert.deepEqual(d.views.deployment.hosts.map(h=>h.id),['ecu-0','ecu-1','ecu-2']);
 const ecu0=d.views.deployment.hosts.find(h=>h.id==='ecu-0');
 assert.equal(ecu0.remainingCpu,ecu0.declaredCpu-ecu0.allocatedCpu);
});

test('declared software-service elements must reference admitted services',()=>{
 assert.throws(()=>design({elements:[{id:'svc',kind:'software-service',service:'ghost'}]}),/unknown service/);
 const d=design({elements:[{id:'svc',kind:'software-service',service:'motion'}]});
 assert.deepEqual(d.views.functional.declaredServices,[{element:'svc',service:'motion',provenance:'declared'}]);
});

test('no standard conformance is claimed and limitations are declared',()=>{
 const d=design();
 assert.deepEqual(d.conformance,{autosar:'not-claimed',opcua:'not-claimed'});
 assert.ok(d.limitations.length>=4);
 assert.ok(d.limitations.some(l=>/AUTOSAR/.test(l)));
 assert.equal(d.schema,'zarc-studio.ee-architecture/1');
 assert.equal(d.scope,'declared-virtual-design');
});

test('construction is deterministic for identical declarations',()=>{
 const args={snapshot:zonal(),elements:[{id:'ecu-0',kind:'zonal-controller'}],connections:[{from:'ecu-1',to:'ecu-0',kind:'power'}],traffic:[]};
 assert.deepEqual(createEeArchitecture(args),createEeArchitecture(args));
});

test('connection endpoints and kinds are validated',()=>{
 assert.throws(()=>design({connections:[{from:'ghost',to:'ecu-0',kind:'data'}]}),/Invalid connection endpoint/);
 assert.throws(()=>design({connections:[{from:'ecu-0',to:'ecu-0',kind:'data'}]}),/Invalid connection endpoint/);
 assert.throws(()=>design({connections:[{from:'ecu-0',to:'ecu-1',kind:'wireless'}]}),/Unknown connection kind/);
});