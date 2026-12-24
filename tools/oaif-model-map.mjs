/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded engineering-model -> OAIF mapping tool (mission S26-10).
// Projects the typed service surfaces of a declared engineering model
// (publications, requests, events) onto two targets:
//   1. the sdv-bindings runtime signal machinery (the same
//      createBindingSet machinery the Demo C campaign uses for runtime
//      interfaces), producing deterministic signal definitions and
//      declarative bindings; and
//   2. the OAIF 2.0.0 candidate domain contract examples vendored under
//      examples/oaif-2.0.0/ and consumed by services/oaif-deep-consumer.mjs,
//      referenced as a design reference only.
// Declarative descriptors only: no runtime IO, no firmware, no OAIF
// normative claim and no physical or qualification claim. Candidate contract
// approval remains PENDING; every emitted document reads NOT RUN.
import {PINNED_OAIF_REVISION} from '../core/oaif-revision.mjs';
import {createBindingSet} from '../lab/sdv-bindings.mjs';
import {isStrictPlainObject} from '../core/contracts.mjs';

const copy=x=>JSON.parse(JSON.stringify(x));
const plain=isStrictPlainObject;
const fail=m=>{throw new TypeError(m)};
const ok=(c,m)=>{if(!c)fail(m)};
const ident=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v);
const txt=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max;
const domain=x=>txt(x,96)&&/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(x);
const finite=x=>typeof x==='number'&&Number.isFinite(x);

export const MODEL_MAP_SCHEMA='zarc-studio.oaif-model-map/1';
// Mirrors the 'domain-examples' extended consumption area of
// services/oaif-deep-consumer.mjs; kept as literals so the tooling layer
// needs no services import. The test suite guards the two against drift.
//
// LAYOUT STATUS: the plan was retargeted from the retired 0.1.0 design reference
// (test-vectors/d05-*.json, both zero-entry at the pinned candidate tree
// 69285762bd0720a38ba51d8f2b89a501153d3cf2) onto the vendored 2.0.0 candidate
// examples under examples/oaif-2.0.0/. Every planned path below therefore resolves
// ROOT_PRESENT_AT_PINNED_CANDIDATE; the retired-root classifier is kept so a plan
// can never silently move back onto a deleted tree without saying so. The Studio
// projection is Studio logic and depends on no OAIF byte being authoritative.
export const CANDIDATE_REFERENCE_DOCUMENT='docs/oaif-2.0.0-candidate-reference.json';
export const PINNED_CANDIDATE_COMMIT=PINNED_OAIF_REVISION;
export const CANDIDATE_STATUS='FROZEN_REVIEW_CANDIDATE';
export const CONSUMER_CUTOVER='NOT_AUTHORIZED';
export const RETIRED_LAYOUT_DISPOSITION='BLOCKED_PENDING_APPROVAL';
export const OPEN_LAYOUT_DISPOSITION='PINNED_CANDIDATE';
export const LAYOUT_RETIRED='ABSENT_ROOT_AT_PINNED_CANDIDATE';
export const LAYOUT_PINNED='ROOT_PRESENT_AT_PINNED_CANDIDATE';
export const RETIRED_LAYOUT_ROOTS=Object.freeze([
 'api','candidates','conformance','docs','generators','idl','metamodel','registry','specifications','test-vectors',
]);
/** Truthful layout disposition of one planned OAIF artifact path at the pinned candidate. */
export function candidateArtifactLayout(candidatePath){
 return typeof candidatePath==='string'&&RETIRED_LAYOUT_ROOTS.includes(candidatePath.split('/')[0])
  ?LAYOUT_RETIRED
  :LAYOUT_PINNED;
}
const DOMAIN_EXAMPLE_ARTIFACTS=Object.freeze([
  'adaptive_provider','agent_catalog','ai_perception','embedded_speed','external_observation','fleet_events',
  'iot_offline','robot_observation','safety_observation','simulator','stateful_config','structured_data',
 ].map(name=>{
  const path='examples/oaif-2.0.0/examples/'+name+'.yaml';
  return Object.freeze({path,projection:'contract-document',layout:candidateArtifactLayout(path)});
 }));
export const OAIF_CANDIDATE_REFERENCE=Object.freeze({
 area:'domain-examples',
 mission:'S26-02',
 basis:'DESIGN_REFERENCE_ONLY',
 approval:'PENDING',
 note:'The twelve domain-shaped candidate contracts (automotive, robotics, IoT, AI, fleet, simulation, agent, stateful) projected as declared member and facet surfaces. Domains are review scope, not qualification domains.',
 artifacts:DOMAIN_EXAMPLE_ARTIFACTS,
 candidate_reference:Object.freeze({
  document:CANDIDATE_REFERENCE_DOCUMENT,candidate_commit:PINNED_CANDIDATE_COMMIT,
  candidate_status:CANDIDATE_STATUS,consumer_cutover:CONSUMER_CUTOVER,
 }),
 layout_disposition:DOMAIN_EXAMPLE_ARTIFACTS.every(a=>a.layout===LAYOUT_PINNED)
  ?OPEN_LAYOUT_DISPOSITION:RETIRED_LAYOUT_DISPOSITION,
 upstream_remeasure:'NOT_RUN',
});

export const LIMITS=Object.freeze({services:32,members:128});
const SIGNAL_TYPES=Object.freeze(['integer','number','boolean','string']);
const INTERPRETATION='Deterministic projection of declared engineering-model service surfaces onto the sdv-bindings runtime signal machinery, annotated with OAIF 2.0.0 frozen-review-candidate design references. Declarative descriptors only: no runtime IO, no firmware, no OAIF normative claim, no physical or certification claim.';

function topicLocalId(topic){
 ok(ident(topic)&&topic.includes('.'),'publication/event topic must be a dotted identifier: '+String(topic));
 const localId=topic.slice(topic.lastIndexOf('.')+1);
 ok(ident(localId),'topic tail is not a valid signal local identity: '+topic);
 return localId;
}

// services: array of {id, publications:[{topic,type}], requests:[{method}],
// events:[{topic,type}]} — the typed-interface shape the Demo C
// architecture already declares (services/demo-c-campaign.mjs).
export function mapEngineeringModel(raw={}){
 ok(plain(raw),'mapping input must be a declaration object');
 const services=raw.services;
 ok(Array.isArray(services)&&services.length>0&&services.length<=LIMITS.services,'services bound violated');
 const namespace=raw.namespace===undefined?'studio-model':raw.namespace;
 const clockDomain=raw.clockDomain===undefined?'studio-model.clock':raw.clockDomain;
 const units=raw.units===undefined?{}:raw.units;
 const ranges=raw.ranges===undefined?{}:raw.ranges;
 ok(txt(namespace,96)&&/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(namespace),'invalid mapping namespace');
 ok(domain(clockDomain),'invalid mapping clock domain');
 ok(plain(units)&&plain(ranges),'units/ranges must be plain objects');
 const ids=new Set();
 let memberCount=0;
 for(const service of services){
  ok(plain(service)&&ident(service.id),'service identity required: '+String(service?.id));
  ok(!ids.has(service.id),'duplicate service identity: '+service.id);
  ids.add(service.id);
  for(const surface of ['publications','requests','events']){
   ok(Array.isArray(service[surface])&&service[surface].length<=16,'service '+surface+' bound violated');
  }
  for(const publication of service.publications)ok(typeof publication?.topic==='string'&&typeof publication?.type==='string','publication declaration required');
  for(const request of service.requests)ok(typeof request?.method==='string','request declaration required');
  for(const event of service.events)ok(typeof event?.topic==='string'&&typeof event?.type==='string','event declaration required');
  memberCount+=service.publications.length+service.requests.length+service.events.length;
 }
 ok(memberCount<=LIMITS.members,'mapping member bound violated');

 const definitions=[];
 const identities=new Set();
 const mappings=[];
 const unmapped=[];
 let bindingCount=0;

 const project=(service,surface,member)=>{
  const row={service:service.id,surface,member:surface==='request'?member.method:member.topic,type:member.type,status:'UNMAPPED',reason:null,signalKey:null,bindingId:null};
  if(surface==='request'){
   // Request methods are RPC surfaces on the session contract, not
   // one-shot signals; they are mapped as reference rows only.
   row.status='REFERENCE_ONLY';
   row.reason='request methods map to the session request/response surface, not to sdv signal bindings';
   mappings.push(row);
   return;
  }
  const type=member.type;
  if(!SIGNAL_TYPES.includes(type)){
   row.reason='type "'+type+'" has no bounded sdv signal projection in this tool';
   mappings.push(row);unmapped.push(row);
   return;
  }
  let localId;
  try{localId=topicLocalId(member.topic);}catch(err){
   row.reason=err.message;
   mappings.push(row);unmapped.push(row);
   return;
  }
  const identity=JSON.stringify([namespace,1,localId,service.id,clockDomain]);
  if(identities.has(identity)){
   row.reason='duplicate signal identity '+identity;
   mappings.push(row);unmapped.push(row);
   return;
  }
  const range=ranges[localId];
  if(range!==undefined)ok(plain(range)&&('min'in range)&&('max'in range),'invalid declared range for '+localId);
  const definition={
   namespace,schemaVersion:1,localId,sourceId:service.id,clockDomain,type,
   unit:typeof units[localId]==='string'&&units[localId].length>0&&units[localId].length<=100?units[localId]:'1',
   min:range===undefined?null:range.min,
   max:range===undefined?null:range.max,
   staleAfterMs:null,
  };
  if(['number','integer'].includes(type)&&range!==undefined){
   ok(finite(definition.min)&&finite(definition.max)&&definition.min<=definition.max,'declared range must be finite and ordered for '+localId);
  }
  try{
   createBindingSet([...definitions,definition]);
  }catch(err){
   row.reason='signal definition refused: '+err.message;
   mappings.push(row);unmapped.push(row);
   return;
  }
  identities.add(identity);
  row.definitionIndex=definitions.length;
  row.bindingId='map-'+surface.slice(0,4)+'-'+service.id+'-'+localId;
  definitions.push(definition);
  mappings.push(row);
 };

 for(const service of services){
  for(const publication of service.publications)project(service,'publication',publication);
  for(const request of service.requests)project(service,'request',request);
  for(const event of service.events)project(service,'event',event);
 }

 // Bindings are admitted once the full definition set is known: the
 // binding catalog snapshots the admitted signal definitions.
 const bindings=createBindingSet(definitions);
 for(const row of mappings){
  if(row.bindingId===null)continue;
  const definition=definitions[row.definitionIndex];
  try{
   const record=bindings.bind({id:row.bindingId,kind:'virtual-sensor',
    label:'Mapped '+row.surface+' '+row.service+'.'+definition.localId,
    signal:{namespace:definition.namespace,schemaVersion:definition.schemaVersion,localId:definition.localId,sourceId:definition.sourceId,clockDomain:definition.clockDomain},widget:null});
   row.status='MAPPED';
   row.signalKey=record.signalKey;
   bindingCount+=1;
  }catch(err){
   row.reason='binding refused: '+err.message;
   unmapped.push(row);
  }
 }

 return Object.freeze({
  schema:MODEL_MAP_SCHEMA,
  basis:'SIMULATED_ENGINEERING_MAPPING',
  interpretation:INTERPRETATION,
  acceptance:'NOT RUN',
  oaif_reference:OAIF_CANDIDATE_REFERENCE,
  counts:Object.freeze({
   services:services.length,
   members:memberCount,
   mapped_bindings:bindingCount,
   reference_only:mappings.filter(m=>m.status==='REFERENCE_ONLY').length,
   unmapped_members:unmapped.length,
  }),
  mappings:Object.freeze(copy(mappings).map(m=>Object.freeze(m))),
  bindings:bindings.snapshot(),
 });
}

// CLI: node tools/oaif-model-map.mjs <services.json>
// The JSON file holds either the services array directly or an object
// with a `services` array (the typed-interface shape of a declared
// architecture document). No OAIF content is fetched or read here.
if(process.argv[1]&&process.argv[1].replace(/\\/g,'/').endsWith('tools/oaif-model-map.mjs')){
 const {readFileSync}=await import('node:fs');
 const [file]=process.argv.slice(2);
 if(!file)throw Error('usage: node tools/oaif-model-map.mjs <services.json>');
 const document=JSON.parse(readFileSync(file,'utf8'));
 const input=Array.isArray(document)?{services:document}:document;
 console.log(JSON.stringify(mapEngineeringModel(input),null,2));
}