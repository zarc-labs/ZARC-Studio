/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Mission S26-10: bounded engineering-model -> OAIF mapping tool tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mapEngineeringModel,MODEL_MAP_SCHEMA,OAIF_CANDIDATE_REFERENCE,LIMITS} from '../tools/oaif-model-map.mjs';
import {DEMO_C_ARCHITECTURE} from '../services/demo-c-campaign.mjs';
import {EXTENDED_CONSUMPTION_AREAS} from '../services/oaif-deep-consumer.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');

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

test('the OAIF reference mirrors the deep-consumer domain-examples area',()=>{
 const area=EXTENDED_CONSUMPTION_AREAS.find(a=>a.area==='domain-examples');
 assert.ok(area,'deep consumer must declare the domain-examples area');
 assert.equal(area.mission,'S26-02');
 assert.equal(OAIF_CANDIDATE_REFERENCE.note,area.note);
 assert.deepEqual([...OAIF_CANDIDATE_REFERENCE.artifacts],area.artifacts.map(a=>({path:a.path,projection:a.projection,layout:a.layout})));
 assert.equal(OAIF_CANDIDATE_REFERENCE.basis,'DESIGN_REFERENCE_ONLY');
 assert.equal(OAIF_CANDIDATE_REFERENCE.approval,'PENDING');
 // The plan sits on vendored 2.0.0 candidate bytes, so the drift guard pins the
 // truthful layout disposition rather than a bare path list: a path that moved back
 // onto a retired root would change this assertion rather than pass silently.
 assert.equal(OAIF_CANDIDATE_REFERENCE.layout_disposition,'PINNED_CANDIDATE');
 assert.equal(OAIF_CANDIDATE_REFERENCE.upstream_remeasure,'NOT_RUN');
 assert.equal(OAIF_CANDIDATE_REFERENCE.candidate_reference.consumer_cutover,'NOT_AUTHORIZED');
 assert.equal(OAIF_CANDIDATE_REFERENCE.candidate_reference.candidate_commit,'932cdee7d47ff94adbf844ca27daca90bb932a30');
 assert.equal(OAIF_CANDIDATE_REFERENCE.candidate_reference.document,'docs/oaif-2.0.0-candidate-reference.json');
 for(const artifact of OAIF_CANDIDATE_REFERENCE.artifacts)assert.equal(artifact.layout,'ROOT_PRESENT_AT_PINNED_CANDIDATE');
 assert.equal(OAIF_CANDIDATE_REFERENCE.layout_disposition,area.artifacts.every(a=>a.layout==='ROOT_PRESENT_AT_PINNED_CANDIDATE')?'PINNED_CANDIDATE':'BLOCKED_PENDING_APPROVAL');
 // The mapped document always carries the reference.
 const doc=mapEngineeringModel({services:DEMO_C_ARCHITECTURE.services});
 assert.equal(doc.oaif_reference,OAIF_CANDIDATE_REFERENCE);
 assert.match(doc.interpretation,/OAIF normative|not normative|no OAIF normative claim/i);
});

test('the reference names the vendored candidate, never the retired 0.1.0 surface',()=>{
 // The 2.0.0 clean sheet deleted idl/ and test-vectors/, so a plan that still
 // named them would describe zero-entry trees and consume nothing.
 for(const artifact of OAIF_CANDIDATE_REFERENCE.artifacts){
  assert.match(artifact.path,/^examples\/oaif-2\.0\.0\//,'reference path must be vendored in this repository');
  assert.doesNotMatch(artifact.path,/^(idl|test-vectors|specifications|conformance|registry|candidates)\//,'retired 0.1.0 tree names must not reappear');
  assert.ok(existsSync(resolve(ROOT,artifact.path)),'referenced artifact must exist: '+artifact.path);
 }
 assert.equal(OAIF_CANDIDATE_REFERENCE.artifacts.length,12);
 for(const area of EXTENDED_CONSUMPTION_AREAS)for(const artifact of area.artifacts){
  assert.doesNotMatch(artifact.path,/(^|\/)(test-vectors|idl)\//,`area ${area.area} still plans a retired surface`);
 }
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