/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Mission S26-10: bounded engineering-model -> OAIF mapping tool tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mapEngineeringModel,MODEL_MAP_SCHEMA,OAIF_D05_REFERENCE,LIMITS} from '../tools/oaif-model-map.mjs';
import {DEMO_C_ARCHITECTURE} from '../services/demo-c-campaign.mjs';
import {EXTENDED_CONSUMPTION_AREAS} from '../services/oaif-deep-consumer.mjs';

test('the Demo C engineering model maps onto sdv bindings with honest labels',()=>{
 const doc=mapEngineeringModel({services:DEMO_C_ARCHITECTURE.services,namespace:'demo-c',clockDomain:'demo-c.clock',
  units:{speed:'km-per-h','body-status':'1'},ranges:{speed:{min:0,max:300},'body-status':{min:0,max:3}}});
 assert.equal(doc.schema,MODEL_MAP_SCHEMA);
 assert.equal(doc.basis,'SIMULATED_ENGINEERING_MAPPING');
 assert.equal(doc.acceptance,'NOT RUN');
 assert.equal(doc.counts.services,3);
 // Two typed publications/events project as bindings; the request method
 // stays a reference row; nothing is silently dropped.
 const mapped=doc.mappings.filter(m=>m.status==='MAPPED');
 assert.deepEqual(mapped.map(m=>m.member).sort(),['zarc.demo-c.body-status','zarc.demo-c.speed','zarc.demo-c.speed-alert']);
 const requestRow=doc.mappings.find(m=>m.surface==='request');
 assert.equal(requestRow.member,'get-speed');
 assert.equal(requestRow.status,'REFERENCE_ONLY');
 assert.equal(requestRow.bindingId,null);
 assert.equal(doc.counts.mapped_bindings,3);
 assert.equal(doc.counts.reference_only,1);
 assert.equal(doc.counts.unmapped_members,0);
 // Bindings resolve through the admitted machinery, typed and bounded.
 const speed=doc.bindings.bindings.find(b=>b.signal.localId==='speed');
 assert.equal(speed.kind,'virtual-sensor');
 assert.equal(speed.widget,null);
 assert.equal(doc.bindings.bindings.length,3);
});

test('unprojectible members are reported as unmapped, never silently dropped',()=>{
 const doc=mapEngineeringModel({services:[{id:'svc.obs',
  publications:[{topic:'zarc.obs.payload',type:'observation'},{topic:'zarc.obs.count',type:'integer'}],
  requests:[],events:[]}]});
 const unmapped=doc.mappings.find(m=>m.status==='UNMAPPED');
 assert.equal(unmapped.member,'zarc.obs.payload');
 assert.match(unmapped.reason,/no bounded sdv signal projection/);
 assert.equal(doc.counts.unmapped_members,1);
 assert.equal(doc.counts.mapped_bindings,1);
 // The mapped integer sibling is unaffected.
 assert.equal(doc.mappings.find(m=>m.member==='zarc.obs.count').status,'MAPPED');
});

test('the OAIF reference mirrors the deep-consumer service-contract-vectors area',()=>{
 const area=EXTENDED_CONSUMPTION_AREAS.find(a=>a.area==='service-contract-vectors');
 assert.ok(area,'deep consumer must declare the service-contract-vectors area');
 assert.equal(area.mission,'S26-10');
 assert.equal(OAIF_D05_REFERENCE.note,area.note);
 assert.deepEqual([...OAIF_D05_REFERENCE.artifacts],area.artifacts.map(a=>({path:a.path,projection:a.projection,layout:a.layout})));
 assert.equal(OAIF_D05_REFERENCE.basis,'DESIGN_REFERENCE_ONLY');
 assert.equal(OAIF_D05_REFERENCE.approval,'PENDING');
 // Both reference paths are retired at the pinned OAIF 2.0.0 candidate, so the
 // drift guard also pins the truthful layout disposition rather than a bare path list.
 assert.equal(OAIF_D05_REFERENCE.layout_disposition,'BLOCKED_PENDING_APPROVAL');
 assert.equal(OAIF_D05_REFERENCE.upstream_remeasure,'NOT_RUN');
 assert.equal(OAIF_D05_REFERENCE.candidate_reference.consumer_cutover,'NOT_AUTHORIZED');
 assert.equal(OAIF_D05_REFERENCE.candidate_reference.candidate_commit,'932cdee7d47ff94adbf844ca27daca90bb932a30');
 for(const artifact of OAIF_D05_REFERENCE.artifacts)assert.equal(artifact.layout,'ABSENT_ROOT_AT_PINNED_CANDIDATE');
 assert.equal(OAIF_D05_REFERENCE.layout_disposition,area.artifacts.every(a=>a.layout==='ABSENT_ROOT_AT_PINNED_CANDIDATE')?'BLOCKED_PENDING_APPROVAL':'PINNED_CANDIDATE');
 // The mapped document always carries the reference.
 const doc=mapEngineeringModel({services:DEMO_C_ARCHITECTURE.services});
 assert.equal(doc.oaif_reference,OAIF_D05_REFERENCE);
 assert.match(doc.interpretation,/OAIF drafts|OAIF normative|not normative/i);
});

test('the mapping tool refuses malformed, duplicate and oversized inputs',()=>{
 const good=[{id:'svc.a',publications:[{topic:'zarc.a.value',type:'number'}],requests:[],events:[]}];
 assert.throws(()=>mapEngineeringModel({}),/services bound violated/);
 assert.throws(()=>mapEngineeringModel({services:[]}),/services bound violated/);
 const many=Array.from({length:LIMITS.services+1},(_,i)=>({id:'svc.'+i,publications:[],requests:[],events:[]}));
 many[0].publications=[{topic:'zarc.a.value',type:'number'}];
 assert.throws(()=>mapEngineeringModel({services:many}),/services bound violated/);
 const heavy=Array.from({length:9},(_,s)=>({id:'svc.'+s,
  publications:Array.from({length:15},(_,i)=>({topic:'zarc.'+s+'.t'+i,type:'integer'})),requests:[],events:[]}));
 assert.throws(()=>mapEngineeringModel({services:heavy}),/mapping member bound violated/);
 const dup=[{id:'svc.a',publications:[],requests:[],events:[]},{id:'svc.a',publications:[{topic:'zarc.a.value',type:'integer'}],requests:[],events:[]}];
 assert.throws(()=>mapEngineeringModel({services:dup}),/duplicate service identity/);
 const clash=[{id:'svc.a',publications:[{topic:'zarc.a.value',type:'integer'},{topic:'zarc.a.value',type:'integer'}],requests:[],events:[]}];
 const doc=mapEngineeringModel({services:clash});
 assert.equal(doc.counts.unmapped_members,1);
 assert.match(doc.mappings.find(m=>m.status==='UNMAPPED').reason,/duplicate signal identity/);
 assert.throws(()=>mapEngineeringModel({services:good,namespace:'bad namespace!'}),/invalid mapping namespace/);
 assert.throws(()=>mapEngineeringModel({services:good,clockDomain:'-clock'}),/invalid mapping clock domain/);
 const noDot=mapEngineeringModel({services:[{id:'svc.a',publications:[{topic:'nodots',type:'integer'}],requests:[],events:[]}]});
 assert.equal(noDot.counts.unmapped_members,1);
 assert.match(noDot.mappings[0].reason,/dotted identifier/);
 assert.throws(()=>mapEngineeringModel({services:good,ranges:{value:{min:5,max:1}}}),/finite and ordered/);
});