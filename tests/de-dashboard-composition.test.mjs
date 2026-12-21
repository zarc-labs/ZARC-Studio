// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S03-16 user-composed dashboard qualification: declarative panel compositions
   bound to declared measurement signal sources, over the shipped instrument
   view layer. Simulated recordings only; no browser pixel rendering is
   claimed here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {MeasurementSession,signalKey} from '../lab/measurement.mjs';
import {DASHBOARD_SCHEMA,DASHBOARD_LIMITS,composeDashboard,dashboardPlan,renderDashboard} from '../lab/instruments.mjs';

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'dash-1',providerId:'synthetic-fixture',mode:'synthetic'};
const origin={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic dashboard fixture; not physical measurement'};
const speed={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-1',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:10};
const steering={...speed,localId:'steering',sourceId:'ecu-2',min:-1,max:1};
const ready={...speed,localId:'ready',type:'boolean',unit:'1',min:null,max:null,staleAfterMs:null};
const keyOf=definition=>signalKey(definition);

function recording(){
 const session=new MeasurementSession({identity,provenance:origin,catalog:[speed,steering,ready],capacity:32});
 for(let i=0;i<6;i++){
  session.append({version:1,identity,sequence:i*3,timestamp:{clockDomain:'simulation',timeMs:i*100},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyOf(speed),quality:'valid',value:i*2}});
  session.append({version:1,identity,sequence:i*3+1,timestamp:{clockDomain:'simulation',timeMs:i*100},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyOf(steering),quality:'valid',value:i%2?0.5:-0.5}});
  session.append({version:1,identity,sequence:i*3+2,timestamp:{clockDomain:'simulation',timeMs:i*100},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyOf(ready),quality:'valid',value:i%2===0}});
 }
 return session.export();
}

const composition=()=>({version:1,name:'Bench dashboard',panels:[
 {id:'panel-axes',title:'Speed and steering',view:'multi-axis',source:{clockDomain:'simulation',keys:[keyOf(speed),keyOf(steering)]}},
 {id:'panel-gauge',title:'Speed gauge',view:'gauge',source:{clockDomain:'simulation',key:keyOf(speed)},options:{nowMs:500}},
 {id:'panel-digital',title:'Ready lane',view:'digital',source:{clockDomain:'simulation',keys:[keyOf(ready)]}}
]});

class Element{
 constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.textContent='';}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=items;}
 setAttribute(k,v){this.attributes[k]=v;}
}
const document={createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),createDocumentFragment:()=>new Element('fragment')};

test('D1 a user-composed dashboard plans and renders over the declared catalog',()=>{
 const record=recording();
 const doc=composeDashboard(composition());
 assert.equal(doc.schema,DASHBOARD_SCHEMA);
 assert.equal(doc.panels.length,3);
 const plan=dashboardPlan(composition(),record);
 assert.equal(plan.boundCount,3);
 assert.equal(plan.panels[0].status,'bound');
 assert.match(plan.panels[0].summary,/2 axes/);
 assert.match(plan.panels[1].summary,/speed/);
 const root=new Element('root');root.ownerDocument=document;
 const result=renderDashboard(root,record,composition());
 assert.equal(result.panelCount,3);
 assert.equal(result.boundCount,3);
 const out=JSON.stringify(root);
 assert.match(out,/Bench dashboard/);
 assert.match(out,/Speed and steering/);
 assert.match(out,/Speed gauge/);
 assert.match(out,/Ready lane/);
 assert.doesNotMatch(out,/<script/);
});

test('D2 panels bound to undeclared sources are reported unbound, never invented',()=>{
 const record=recording();
 const ghost=JSON.stringify(['zarc',1,'ghost','ecu-9','simulation']);
 const bad={version:1,name:'Ghost dashboard',panels:[{id:'panel-ghost',title:'Ghost',view:'numeric',source:{clockDomain:'simulation',keys:[ghost]},options:{nowMs:0}}]};
 const plan=dashboardPlan(bad,record);
 assert.equal(plan.boundCount,0);
 assert.equal(plan.panels[0].status,'unbound');
 assert.match(plan.panels[0].reason,/not in the recording catalog/);
 const root=new Element('root');root.ownerDocument=document;
 renderDashboard(root,record,bad);
 assert.match(JSON.stringify(root),/unbound/);
});

test('D3 compositions outside the admitted shape are refused',()=>{
 const record=recording();
 assert.throws(()=>composeDashboard(null),/Invalid dashboard composition/);
 assert.throws(()=>composeDashboard({version:2,name:'x',panels:[]}),/version/);
 assert.throws(()=>composeDashboard({version:1,name:'',panels:[]}),/name/);
 assert.throws(()=>composeDashboard({version:1,name:'x',panels:[]}),/panels/);
 const many={version:1,name:'many',panels:Array.from({length:DASHBOARD_LIMITS.maxPanels+1},(_,i)=>({id:'p'+i,title:'P'+i,view:'numeric',source:{clockDomain:'simulation',keys:[keyOf(speed)]},options:{nowMs:0}}))};
 assert.throws(()=>composeDashboard(many),/panels/);
 const dup={version:1,name:'dup',panels:[
  {id:'same',title:'A',view:'numeric',source:{clockDomain:'simulation',keys:[keyOf(speed)]},options:{nowMs:0}},
  {id:'same',title:'B',view:'numeric',source:{clockDomain:'simulation',keys:[keyOf(speed)]},options:{nowMs:0}}]};
 assert.throws(()=>composeDashboard(dup),/Duplicate/);
 const badView={version:1,name:'v',panels:[{id:'p',title:'T',view:'hologram',source:{clockDomain:'simulation',keys:[keyOf(speed)]}}]};
 assert.throws(()=>composeDashboard(badView),/Unknown dashboard panel view/);
 const gaugeKeys={version:1,name:'g',panels:[{id:'p',title:'T',view:'gauge',source:{clockDomain:'simulation',keys:[keyOf(speed)]}}]};
 assert.throws(()=>composeDashboard(gaugeKeys),/refuse a keys array/);
 const badOption={version:1,name:'o',panels:[{id:'p',title:'T',view:'gauge',source:{clockDomain:'simulation',key:keyOf(speed)},options:{windowMs:10}}]};
 assert.throws(()=>composeDashboard(badOption),/Unsupported panel option/);
 const badClock={version:1,name:'c',panels:[{id:'p',title:'T',view:'numeric',source:{clockDomain:'not a domain!',keys:[keyOf(speed)]},options:{nowMs:0}}]};
 assert.throws(()=>composeDashboard(badClock),/clock domain/);
 assert.throws(()=>dashboardPlan(composition(),null),/measurement recording/);
 assert.ok(record);
});

test('D4 planning is deterministic across repeated calls',()=>{
 const record=recording();
 const first=dashboardPlan(composition(),record);
 const second=dashboardPlan(composition(),record);
 assert.equal(first.panelCount,second.panelCount);
 assert.equal(first.boundCount,second.boundCount);
 assert.deepEqual(first.panels.map(p=>[p.id,p.status,p.summary]),second.panels.map(p=>[p.id,p.status,p.summary]));
});
