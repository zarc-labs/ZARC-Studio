/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Extended read-only consumption of the OAIF 2.0.0 candidate surface (mission
// §26 capability areas), over bytes vendored INSIDE this repository.
//
// LAYOUT STATUS (measured, not assumed): the plan this module replaces named
// idl/, test-vectors/, registry/, metamodel/, candidates/, conformance/,
// specifications/, api/, generators/ and docs/ — every one of those top-level
// directories is absent from the pinned OAIF 2.0.0 review candidate tree
// 69285762bd0720a38ba51d8f2b89a501153d3cf2, so the old plan was zero-entry and
// reported a skip rather than a gap. The plan below names only vendored 2.0.0
// paths, each classified ROOT_PRESENT_AT_PINNED_CANDIDATE by the retired-root
// classifier this module still exports, so a path that moved back onto a deleted
// tree reports BLOCKED_PENDING_APPROVAL instead of silently skipping.
// A skip produced against a checkout that is not at the pinned candidate
// revision is not evidence of anything; upstream_remeasure is NOT_RUN.
//
// HERMETIC BY CONSTRUCTION
// Every artifact path in EXTENDED_CONSUMPTION_AREAS is a Studio-tracked file
// under `examples/oaif-2.0.0/`. Those bytes were vendored from
// zarc-labs/OAIF 932cdee7d47ff94adbf844ca27daca90bb932a30 (state
// FROZEN_REVIEW_CANDIDATE) by tools/oaif200-pin.mjs and are recorded row by row
// in docs/oaif-2.0.0-candidate-pin.json and examples/oaif-2.0.0/index.json.
// This module resolves no directory outside the repository and opens no file
// itself: the plan paths are repository-relative, and the bytes arrive through
// the reader a caller injects.
//
// WHAT WAS REMOVED, AND WHY IT HAD TO GO
// The previous plan named 26 artifacts under `idl/` and `test-vectors/`. OAIF
// 2.0.0 was cut as a clean sheet at the pinned revision and deleted both
// directories, so all 26 paths were zero-entry: every area reported
// `unavailable`/`absent` and no part of the 2.0.0 surface was consumed at all.
// The plan also read those bytes from a sibling `../../OAIF` checkout, which put
// a directory outside the repository on the consumption path and made the
// result depend on the machine running it. Both defects are gone: the plan is
// the vendored 2.0.0 tree, and tests/oaif-deep-consumer.test.mjs proves each
// planned path is a tracked file whose pin row reproduces from its bytes.
//
// HONESTY BOUNDARY (absolute)
// Everything consumed here is a frozen REVIEW CANDIDATE. OAIF governance at the
// pinned revision records normative_admission NOT_APPROVED, consumer_cutover
// NOT_AUTHORIZED and release_authorization NOT_GRANTED; nothing in this module
// admits a contract, establishes semantic equivalence, qualifies hardware or
// makes any conformance, approval or release claim. All output is REVIEW_ONLY /
// NON-NORMATIVE. Projections validate the declared surface (identity, format
// token, closed key sets, bounded shapes, identifier patterns) and project
// bounded review rows; they never reinterpret candidate semantics as Studio
// authority, and no output of this module may be presented as admission,
// cutover, qualification or release readiness.

import {PINNED_OAIF_REVISION} from '../core/oaif-revision.mjs';
import {isStrictPlainObject} from '../core/contracts.mjs';
import {parseControlledYaml} from '../core/oaif200-yaml.mjs';
import {parseStrictJson} from '../core/oaif2-canonical.mjs';

export const DEEP_SCHEMA='studio.oaif200-deep-consumption/2';
export const SOURCE_AUTHORITY='zarc-labs/OAIF';
export const CONTRACT_APPROVAL='PENDING';
export const CANDIDATE_VERSION='2.0.0';
export const CANDIDATE_REVISION=PINNED_OAIF_REVISION;
export const CANDIDATE_STATE='FROZEN_REVIEW_CANDIDATE';
export const CANDIDATE_STATUS='CANDIDATE_NOT_AUTHORIZED';
/** Every planned path lives under this in-repository root. */
export const VENDORED_ROOT='examples/oaif-2.0.0';
/** The record that says what those bytes are supposed to be. */
export const PIN_RECORD='docs/oaif-2.0.0-candidate-pin.json';
export const MAX_ARTIFACT_BYTES=2*1024*1024;
export const MAX_ROWS=4096;

/* Candidate authority reference, kept as literals because the services layer may not import the
   studio layer (architecture/boundaries.json). tests/zarc-oaif-200-reference.test.mjs pins these
   against docs/oaif-2.0.0-candidate-reference.json, which pins them against the OAIF-side digests
   measured from upstream at the frozen candidate revision.

   The classifier below is a guard, not the current state of the plan: the extended plan names only
   bytes vendored under VENDORED_ROOT, and every one of those paths classifies
   ROOT_PRESENT_AT_PINNED_CANDIDATE. The retired 0.1.0 roots (idl/, test-vectors/, …) are absent
   from the pinned candidate tree, so a plan that named one would be classified LAYOUT_RETIRED and
   reported as `skipped` without a read attempt — never as verified coverage. A skip always means
   "not present at the pinned candidate", never "verified". */
export const CANDIDATE_REFERENCE_DOCUMENT='docs/oaif-2.0.0-candidate-reference.json';
export const CONSUMER_CUTOVER='NOT_AUTHORIZED';
export const RETIRED_LAYOUT_DISPOSITION='BLOCKED_PENDING_APPROVAL';
export const OPEN_LAYOUT_DISPOSITION='PINNED_CANDIDATE';
export const LAYOUT_RETIRED='ABSENT_ROOT_AT_PINNED_CANDIDATE';
export const LAYOUT_PINNED='ROOT_PRESENT_AT_PINNED_CANDIDATE';
export const RETIRED_LAYOUT_ROOTS=Object.freeze([
 'api','candidates','conformance','docs','generators','idl','metamodel','registry','specifications','test-vectors',
]);

/** Truthful layout disposition of one planned artifact path at the pinned candidate. */
export function candidateArtifactLayout(candidatePath){
 return typeof candidatePath==='string'&&RETIRED_LAYOUT_ROOTS.includes(candidatePath.split('/')[0])
  ?LAYOUT_RETIRED
  :LAYOUT_PINNED;
}

const plain = isStrictPlainObject;
const refuse=message=>{throw new TypeError('OAIF 2.0.0 candidate artifact refused: '+message);};
const require=(ok,message)=>{if(!ok)refuse(message);};
const identifier=x=>typeof x==='string'&&x.length<=64&&/^[A-Za-z][A-Za-z0-9._-]*$/.test(x);
const semver=x=>typeof x==='string'&&/^\d+\.\d+\.\d+$/.test(x);
const hex64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const boundedText=(x,max)=>typeof x==='string'&&x.length<=max;
const MAX_REASON_TEXT=512;
const boundedReason=value=>typeof value!=='string'||value.length===0?'no reason given by the reader'
 :value.length<=MAX_REASON_TEXT?value:value.slice(0,MAX_REASON_TEXT)+' [reason truncated]';
// A 2.0.0 format token: the interface contract `oaif/2.0.0`, or a named
// candidate document surface such as `oaif.model-plan/2.0.0`.
const formatToken=x=>typeof x==='string'&&x.length<=96&&/^oaif(?:\.[a-z][a-z0-9._-]{0,47})?\/2\.0\.0$/.test(x);
const reverseDomain=x=>typeof x==='string'&&x.length<=240&&/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){2,}$/.test(x);
const nameToken=(x,max=80)=>typeof x==='string'&&x.length>0&&x.length<=max&&/^[A-Za-z][A-Za-z0-9_]*$/.test(x);

/** The exact key set a candidate document may carry: nothing missing, nothing new. */
function keySet(record,required,optional=[]){
 const seen=Object.keys(record);
 require(seen.length<=96,'document key set is unbounded');
 require(required.every(key=>Object.hasOwn(record,key)),'missing required key: '+required.filter(key=>!Object.hasOwn(record,key)).join(','));
 require(seen.every(key=>required.includes(key)||optional.includes(key)),'undeclared key: '+seen.filter(key=>![...required,...optional].includes(key)).join(','));
 return seen;
}
function boundedMapping(value,max,label){
 const keys=plain(value)?Object.keys(value):null;
 require(Array.isArray(keys)&&keys.length>0&&keys.length<=max,label+' must be a non-empty bounded mapping');
 return keys;
}
/** The `{id, version, sha256}` contract identity a plan or binding declares. */
function contractIdentity(record,label){
 require(plain(record)&&Object.keys(record).length===3&&reverseDomain(record.id)&&semver(record.version)&&hex64(record.sha256),label+' contract identity must be id, version and a 64-hex sha256');
}

// --- the interface contract document ---------------------------------------
// One identity row plus one row per declared member: the contract as it
// declares itself, with no type resolution, no validation verdict and no
// equivalence judgement. Semantic validation of these documents is
// core/oaif200-validate.mjs, which this module does not duplicate.
function contractDocumentRows(document){
 require(formatToken(document.format)&&document.format==='oaif/2.0.0','contract format must be oaif/2.0.0: '+String(document.format));
 require(reverseDomain(document.id),'contract id must be a bounded reverse-domain name');
 require(semver(document.version),'contract version must be MAJOR.MINOR.PATCH');
 require(boundedText(document.description,4096)&&document.description.length>0,'contract description must be bounded text');
 keySet(document,['format','id','version','description','members'],['types','profiles','facets']);
 const members=boundedMapping(document.members,256,'members');
 const types=document.types?boundedMapping(document.types,256,'types'):[];
 for(const member of members){
  require(nameToken(member),'member name must be a bounded token');
  const record=document.members[member];
  require(plain(record)&&Object.keys(record).length>0&&Object.keys(record).length<=32,'member must be a bounded mapping');
  for(const key of Object.keys(record))require(nameToken(key),'member key must be a bounded token');
  require(identifier(record.kind),'member kind must be a bounded identifier');
 }
 for(const type of types){
  require(nameToken(type,64),'named type must be a bounded token');
  const record=document.types[type];
  require(plain(record)&&Object.keys(record).length>0&&Object.keys(record).length<=32,'named type must be a bounded mapping');
  for(const key of Object.keys(record))require(nameToken(key),'named type key must be a bounded token');
  require(identifier(record.kind),'named type kind must be a bounded identifier');
 }
 const profiles=document.profiles??[];
 require(Array.isArray(profiles)&&profiles.length<=64&&profiles.every(profile=>identifier(profile)),'profiles must be bounded identifiers');
 const facets=document.facets?boundedMapping(document.facets,32,'facets'):[];
 for(const facet of facets){
  require(nameToken(facet,64),'facet name must be a bounded token');
  require(plain(document.facets[facet]),'facet must be a mapping');
 }
 const rows=[{section:'identity',id:document.id,version:document.version,members:members.length,types:types.length,
  profiles:profiles.slice(),facets:facets.slice()}];
 for(const member of members){
  const record=document.members[member];
  rows.push({section:'member',name:member,kind:record.kind,
   type:nameToken(record.type)?record.type:null,
   unit:boundedText(record.unit,32)?record.unit:null,
   access:identifier(record.access)?record.access:null,
   availability:identifier(record.availability)?record.availability:null,
   declared:Object.keys(record).sort()});
 }
 return rows;
}

// --- model plans and wire plans --------------------------------------------
// Both carry the same declared contract identity and one member, and both end
// their declared scope in REVIEW_ONLY. The scope is asserted, never defaulted:
// a plan that stops declaring itself review-only is refused.
function planRows(document,format,scope){
 require(formatToken(document.format)&&document.format===format,'plan format must be '+format+': '+String(document.format));
 keySet(document,['format','profile','profile_version','contract','member','technology','scope']);
 require(identifier(document.profile),'plan profile must be a bounded identifier');
 require(semver(document.profile_version),'plan profile_version must be MAJOR.MINOR.PATCH');
 contractIdentity(document.contract,'plan');
 require(nameToken(document.member),'plan member must be a bounded token');
 require(boundedText(document.technology,4096)&&document.technology.length>0,'plan technology must be bounded text');
 require(document.scope===scope,'plan scope must be '+scope+': '+String(document.scope));
 return [{section:'plan',format:document.format,profile:document.profile,profile_version:document.profile_version,
  contract_id:document.contract.id,contract_version:document.contract.version,contract_sha256:document.contract.sha256,
  member:document.member,technology:document.technology,scope:document.scope}];
}
const modelPlanRows=document=>planRows(document,'oaif.model-plan/2.0.0','ONE_MEMBER_MODEL_REVIEW_ONLY');
const wirePlanRows=document=>planRows(document,'oaif.wire-plan/2.0.0','ONE_MEMBER_REVIEW_ONLY');

// --- one binding document ---------------------------------------------------
function bindingDocumentRows(document){
 require(formatToken(document.format)&&document.format==='oaif.binding/2.0.0','binding format must be oaif.binding/2.0.0: '+String(document.format));
 keySet(document,['format','id','version','status','contract','technology','technology_version','members']);
 require(reverseDomain(document.id)&&semver(document.version),'binding identity must be a reverse-domain id and MAJOR.MINOR.PATCH');
 // The candidate declares its own review state in the document; a binding that
 // declares anything else is refused rather than relabelled.
 require(document.status==='review_only','binding status must be review_only: '+String(document.status));
 contractIdentity(document.contract,'binding');
 require(boundedText(document.technology,4096)&&document.technology.length>0,'binding technology must be bounded text');
 require(boundedText(document.technology_version,64)&&document.technology_version.length>0,'binding technology_version must be bounded text');
 const members=boundedMapping(document.members,256,'binding members');
 const rows=[{section:'identity',id:document.id,version:document.version,status:document.status,
  contract_id:document.contract.id,contract_sha256:document.contract.sha256,technology:document.technology,members:members.length}];
 for(const member of members){
  require(nameToken(member),'binding member name must be a bounded token');
  const record=document.members[member];
  keySet(record,['target','classification','assumptions','losses','evidence_refs']);
  require(record.target===null||nameToken(record.target),'binding target must be an explicit null or a bounded token');
  require(identifier(record.classification),'binding classification must be a bounded identifier');
  for(const list of [record.assumptions,record.losses,record.evidence_refs]){
   require(Array.isArray(list)&&list.length<=64&&list.every(item=>boundedText(item,512)),'binding claim lists must be bounded text');
  }
  rows.push({section:'member',name:member,target:record.target,classification:record.classification,
   assumptions:record.assumptions.length,losses:record.losses.slice(),evidence_refs:record.evidence_refs.length});
 }
 return rows;
}

// --- the binding register ---------------------------------------------------
function bindingCatalogRows(document){
 require(formatToken(document.format)&&document.format==='oaif.binding-catalog/2.0.0','catalog format must be oaif.binding-catalog/2.0.0: '+String(document.format));
 keySet(document,['format','scope','entries']);
 require(boundedText(document.scope,4096)&&document.scope.length>0,'catalog scope must be bounded text');
 require(Array.isArray(document.entries)&&document.entries.length>0&&document.entries.length<=512,'catalog entries must be a bounded non-empty vector');
 const rows=[{section:'identity',scope_bytes:document.scope.length,entries:document.entries.length}];
 const states=new Set(),layers=new Set(),kinds=new Set();
 for(const entry of document.entries){
  require(plain(entry),'catalog entry must be a mapping');
  keySet(entry,['id','name','layer','regions','reference','state','profile','profile_version','scope','qualification','exercise_kind']);
  // Register ids are technology names, not dotted identifiers: "3GPP-V2X" is
  // valid and starts with a digit, so the bound is a character class.
  require(typeof entry.id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(entry.id)&&boundedText(entry.name,128)&&identifier(entry.layer),'catalog identity required');
  // Regions are human-readable place names ("North America"), not tokens.
  require(Array.isArray(entry.regions)&&entry.regions.length<=32&&entry.regions.every(region=>typeof region==='string'&&/^[A-Za-z][A-Za-z ]{1,31}$/.test(region)),'catalog regions must be bounded place names');
  require(boundedText(entry.reference,512)&&/^https?:\/\/\S+$/.test(entry.reference),'catalog reference must be a bounded absolute URL');
  require(identifier(entry.state),'catalog state must be a bounded identifier');
  // A register row may declare no profile yet: the candidate uses explicit
  // nulls for exactly those rows, and a null may not be coerced into a profile
  // name that upstream never declared.
  const declared=entry.profile!==null||entry.profile_version!==null;
  require(!declared||(identifier(entry.profile)&&semver(entry.profile_version)),'catalog profile identity must be a pair or an explicit null');
  require(boundedText(entry.scope,512)&&boundedText(entry.qualification,1024),'catalog scope and qualification must be bounded text');
  require(entry.exercise_kind===null||['WIRE','MODEL','NATIVE'].includes(entry.exercise_kind),'unknown exercise_kind: '+String(entry.exercise_kind));
  states.add(entry.state);layers.add(entry.layer);kinds.add(String(entry.exercise_kind));
  rows.push({section:'entry',id:entry.id,name:entry.name,layer:entry.layer,state:entry.state,
   exercise_kind:entry.exercise_kind,profile:entry.profile,profile_version:entry.profile_version,
   regions:entry.regions.slice(),reference:entry.reference});
 }
 rows.push({section:'rollup',states:[...states].sort(),layers:layers.size,exercise_kinds:[...kinds].sort()});
 return rows;
}

// --- review value documents -------------------------------------------------
function valueDocumentRows(document){
 require(formatToken(document.format)&&document.format==='oaif.value/2.0.0','value format must be oaif.value/2.0.0: '+String(document.format));
 keySet(document,['format','value'],['type','member']);
 require(Object.hasOwn(document,'type')!==Object.hasOwn(document,'member'),'a value document addresses exactly one of type or member');
 for(const key of ['type','member'])if(Object.hasOwn(document,key))require(nameToken(document[key]),'value '+key+' must be a bounded token');
 const value=document.value;
 return [{section:'value',addressed_by:Object.hasOwn(document,'type')?'type':'member',
  address:document.type??document.member,
  value_shape:Array.isArray(value)?'sequence':plain(value)?'mapping':value===null?'null':typeof value}];
}

// --- the composition document ----------------------------------------------
// Ports and connections are checked against what the same document declares, so
// a dangling reference is a refusal rather than a silently empty review row.
// Nothing here resolves the referenced contracts or judges the composition.
function compositionRows(document){
 require(formatToken(document.format)&&document.format==='oaif.composition/2.0.0','composition format must be oaif.composition/2.0.0: '+String(document.format));
 keySet(document,['format','id','version','description','contracts','components','connections']);
 require(reverseDomain(document.id)&&semver(document.version),'composition identity must be a reverse-domain id and MAJOR.MINOR.PATCH');
 require(boundedText(document.description,4096)&&document.description.length>0,'composition description must be bounded text');
 const contracts=boundedMapping(document.contracts,256,'composition contracts');
 const components=boundedMapping(document.components,256,'composition components');
 require(Array.isArray(document.connections)&&document.connections.length<=1024,'composition connections must be bounded');
 const rows=[{section:'identity',id:document.id,version:document.version,contracts:contracts.length,
  components:components.length,connections:document.connections.length}];
 for(const alias of contracts){
  require(nameToken(alias,64),'contract alias must be a bounded token');
  const record=document.contracts[alias];
  keySet(record,['id','version','sha256']);
  require(reverseDomain(record.id)&&semver(record.version)&&hex64(record.sha256),'composition contract identity required');
  rows.push({section:'contract',alias,id:record.id,version:record.version,sha256:record.sha256});
 }
 for(const component of components){
  require(nameToken(component,64),'component name must be a bounded token');
  const record=document.components[component];
  keySet(record,['provides','requires']);
  for(const ports of [record.provides,record.requires]){
   require(Array.isArray(ports)&&ports.length<=256&&ports.every(alias=>Object.hasOwn(document.contracts,alias)),'component ports must reference declared contracts');
  }
  rows.push({section:'component',name:component,provides:record.provides.slice(),requires:record.requires.slice()});
 }
 for(const connection of document.connections){
  require(plain(connection),'connection must be a mapping');
  keySet(connection,['provider','consumer','contract']);
  require(Object.hasOwn(document.components,connection.provider)&&Object.hasOwn(document.components,connection.consumer),'connection endpoints must be declared components');
  require(Object.hasOwn(document.contracts,connection.contract),'connection contract must be a declared alias');
  rows.push({section:'connection',provider:connection.provider,consumer:connection.consumer,contract:connection.contract});
 }
 return rows;
}

// --- published schema documents and the profiles registry -------------------
// Declared surface only. The candidate's JSON Schema dialect is not interpreted
// here (see docs/oaif-2.0.0-candidate-consumer.md for the blocked keywords);
// reading `$id`, `title`, `properties` and `required` is not evaluation.
function jsonSchemaRows(document){
 require(document.$schema==='https://json-schema.org/draft/2020-12/schema','unexpected schema dialect: '+String(document.$schema));
 // `qualification.schema.json` publishes without an $id, so the identifier is
 // optional; when present it must be the pinned publication URL shape.
 require(!Object.hasOwn(document,'$id')||(boundedText(document.$id,512)&&/^https:\/\/zarc-labs\.github\.io\/OAIF\/schemas\/2\/[A-Za-z0-9._-]+$/.test(document.$id)),'schema $id must be the pinned publication URL');
 require(boundedText(document.title,256)&&document.title.length>0,'schema title must be bounded text');
 require(typeof document.type==='string'&&document.type.length<=32&&document.type.length>0,'schema root type required');
 const seen=Object.keys(document);
 require(seen.length<=32,'schema key set is unbounded');
 require(seen.every(key=>boundedText(key,64)),'schema keyword must be bounded text');
 // Every published candidate schema closes its root object. A widened root is a
 // refusal, not a review row.
 require(document.additionalProperties===false,'a published candidate schema must close its root object');
 require(plain(document.properties)&&Object.keys(document.properties).length<=256,'schema properties must be a bounded mapping');
 require(Array.isArray(document.required)&&document.required.length<=256&&document.required.every(key=>Object.hasOwn(document.properties,key)),'required keys must be declared properties');
 const defs=document.$defs?Object.keys(document.$defs):[];
 require(defs.length<=256,'schema $defs must be bounded');
 return [{section:'schema',id:document.$id??null,title:document.title,type:document.type,keys:seen.slice().sort(),
  properties:Object.keys(document.properties).length,required:document.required.slice(),defs:defs.slice().sort()}];
}
function profilesDocumentRows(document){
 require(document.format==='oaif.profiles/2','profiles format must be oaif.profiles/2: '+String(document.format));
 keySet(document,['format','core','profiles']);
 require(document.core==='implicit','profiles core must be implicit: '+String(document.core));
 const profiles=boundedMapping(document.profiles,64,'profiles registry');
 const rows=[{section:'identity',format:document.format,core:document.core,profiles:profiles.length}];
 for(const profile of profiles){
  require(identifier(profile),'profile name must be a bounded identifier');
  const record=document.profiles[profile];
  keySet(record,['required_facets']);
  require(Array.isArray(record.required_facets)&&record.required_facets.length<=32&&record.required_facets.every(facet=>nameToken(facet)),'required_facets must be bounded tokens');
  rows.push({section:'profile',name:profile,required_facets:record.required_facets.slice()});
 }
 return rows;
}

// --- technology-native model documents -------------------------------------
// The two published native models are JSON. They carry no OAIF format token, so
// each is read through its own technology identity rather than being dressed up
// as an OAIF document.
function asyncApiRows(document){
 keySet(document,['asyncapi','info','channels','operations']);
 require(semver(document.asyncapi),'AsyncAPI version must be MAJOR.MINOR.PATCH: '+String(document.asyncapi));
 require(plain(document.info)&&boundedText(document.info.title,240)&&semver(document.info.version)&&Object.keys(document.info).length===2,'AsyncAPI info identity must be title and version');
 const channels=boundedMapping(document.channels,64,'AsyncAPI channels');
 const operations=boundedMapping(document.operations,64,'AsyncAPI operations');
 const rows=[{section:'identity',asyncapi:document.asyncapi,title:document.info.title,version:document.info.version,
  channels:channels.length,operations:operations.length,contract_title:document.info.title}];
 for(const channel of channels){
  require(nameToken(channel),'channel name must be a bounded token');
  const record=document.channels[channel];
  require(plain(record)&&boundedText(record.address,240)&&record.address.length>0,'channel address must be bounded text');
  const messages=plain(record.messages)?Object.keys(record.messages):[];
  require(messages.length<=64&&messages.every(entry=>nameToken(entry)),'channel messages must be bounded tokens');
  rows.push({section:'channel',name:channel,address:record.address,messages:messages.slice().sort()});
 }
 for(const operation of operations){
  require(nameToken(operation),'operation name must be a bounded token');
  const record=document.operations[operation];
  require(plain(record)&&['send','receive'].includes(record.action),'unknown AsyncAPI action: '+String(record.action));
  rows.push({section:'operation',name:operation,action:record.action,
   channel:typeof record.channel?.$ref==='string'?record.channel.$ref:null,
   messages:Array.isArray(record.messages)?record.messages.length:0});
 }
 return rows;
}
function thingDescriptionRows(document){
 keySet(document,['@context','id','title','securityDefinitions','security','properties']);
 require(boundedText(document['@context'],512)&&/^https:\/\/www\.w3\.org\/2022\/wot\/td\/v[\d.]+$/.test(document['@context']),'unrecognised WoT TD context: '+String(document['@context']));
 require(boundedText(document.id,240)&&/^urn:oaif:[a-z][a-z0-9_.]*$/.test(document.id),'WoT TD identity must be an oaif urn: '+String(document.id));
 require(boundedText(document.title,240)&&document.title.length>0,'WoT TD title must be bounded text');
 const properties=boundedMapping(document.properties,256,'WoT TD properties');
 const definitions=Object.keys(document.securityDefinitions);
 require(definitions.length<=32&&definitions.every(entry=>identifier(entry)),'WoT security definitions must be bounded identifiers');
 require(Array.isArray(document.security)&&document.security.length<=32&&document.security.every(entry=>Object.hasOwn(document.securityDefinitions,entry)),'WoT security must reference declared definitions');
 const rows=[{section:'identity',context:document['@context'],urn:document.id,title:document.title,
  properties:properties.length,security:document.security.slice()}];
 for(const property of properties){
  require(nameToken(property),'WoT property name must be a bounded token');
  const record=document.properties[property];
  require(plain(record)&&identifier(record.type)&&Object.keys(record).length<=16,'WoT property must be a bounded typed mapping');
  rows.push({section:'property',name:property,type:record.type,
   forms:Array.isArray(record.forms)?record.forms.length:0});
 }
 return rows;
}

const PROJECTIONS={
 'contract-document':contractDocumentRows,
 'model-plan':modelPlanRows,
 'wire-plan':wirePlanRows,
 'binding-document':bindingDocumentRows,
 'binding-catalog':bindingCatalogRows,
 'value-document':valueDocumentRows,
 'composition-document':compositionRows,
 'json-schema':jsonSchemaRows,
 'profiles-document':profilesDocumentRows,
 'asyncapi-document':asyncApiRows,
 'wot-document':thingDescriptionRows,
};

const vendored=originPath=>VENDORED_ROOT+'/'+originPath;
const contract=originPath=>({path:vendored(originPath),originPath,projection:'contract-document',
 encoding:originPath.endsWith('.yaml')?'yaml':'json'});

// The §26 capability areas over the vendored 2.0.0 candidate surface. Each note
// states what the area does and does not establish. Every artifact is a file
// this repository tracks; `originPath` is its path at the pinned revision.
export const EXTENDED_CONSUMPTION_AREAS=Object.freeze([
 {area:'core-examples',mission:'S26-02',
  note:'The minimal 2.0.0 interface-contract documents as declared surface: identity, version, member table and the two spellings of one contract. No contract is admitted and no type is resolved.',
  artifacts:Object.freeze([
   contract('examples/temperature.json'),
   contract('examples/temperature.yaml'),
   contract('examples/bindings/observation.yaml'),
  ])},
 {area:'domain-examples',mission:'S26-02',
  note:'The twelve domain-shaped candidate contracts (automotive, robotics, IoT, AI, fleet, simulation, agent, stateful) projected as declared member and facet surfaces. Domains are review scope, not qualification domains.',
  artifacts:Object.freeze([
   'adaptive_provider','agent_catalog','ai_perception','embedded_speed','external_observation','fleet_events',
   'iot_offline','robot_observation','safety_observation','simulator','stateful_config','structured_data',
  ].map(name=>contract('examples/'+name+'.yaml')))},
 {area:'binding-models',mission:'S26-05',
  note:'The eight candidate profile model plans plus the two technology-native model documents they describe. Projected as declared one-member review scopes; no model is generated, compiled or admitted.',
  artifacts:Object.freeze([
   ...['asyncapi_event_u32','dbc_signal_u32','ifex_event_u32','omg_idl_property_u32','vss_sensor_u32','wit_property_u32','wot_property_u32','yang_leaf_u32']
    .map(profile=>({path:vendored('examples/bindings/models/'+profile+'.plan.json'),
     originPath:'examples/bindings/models/'+profile+'.plan.json',projection:'model-plan',encoding:'json'})),
   {path:vendored('examples/bindings/models/asyncapi_event_u32.json'),originPath:'examples/bindings/models/asyncapi_event_u32.json',projection:'asyncapi-document',encoding:'json'},
   {path:vendored('examples/bindings/models/wot_property_u32.json'),originPath:'examples/bindings/models/wot_property_u32.json',projection:'wot-document',encoding:'json'},
  ])},
 {area:'binding-wire-formats',mission:'S26-03',
  note:'The candidate wire plan, one review-only binding document and the binding register. Declared wire, technology and exercise surfaces only: no wire bytes are encoded, no transport is exercised and no interoperability is established.',
  artifacts:Object.freeze([
   {path:vendored('examples/bindings/observation.protobuf.plan.json'),originPath:'examples/bindings/observation.protobuf.plan.json',projection:'wire-plan',encoding:'json'},
   {path:vendored('examples/temperature.binding.json'),originPath:'examples/temperature.binding.json',projection:'binding-document',encoding:'json'},
   {path:vendored('bindings/catalog.json'),originPath:'bindings/catalog.json',projection:'binding-catalog',encoding:'json'},
  ])},
 {area:'values',mission:'S26-05',
  note:'The two review value documents projected as their declared address and value shape. Values are review data; no conversion, canonicalisation result or numeric equivalence is asserted here.',
  artifacts:Object.freeze([
   {path:vendored('examples/values/temperature.json'),originPath:'examples/values/temperature.json',projection:'value-document',encoding:'json'},
   {path:vendored('examples/values/structured.json'),originPath:'examples/values/structured.json',projection:'value-document',encoding:'json'},
  ])},
 {area:'composition',mission:'S26-06',
  note:'The mixed-system composition document projected as declared contract, component and connection surface, with ports and endpoints checked against the same document. Composition is review data: nothing is deployed, integrated or approved.',
  artifacts:Object.freeze([
   {path:vendored('examples/compositions/mixed_system.json'),originPath:'examples/compositions/mixed_system.json',projection:'composition-document',encoding:'json'},
  ])},
 {area:'schemas',mission:'S26-03',
  note:'The eleven published candidate schema documents and the profiles registry, projected as declared key, property and required surfaces. Reading a published schema is not interpreting it: no instance is validated against any schema here.',
  artifacts:Object.freeze([
   ...['baseline','binding-catalog','binding','composition','interface','model-plan','native-plan','qualification','review-payload','value','wire-plan']
    .map(family=>({path:vendored('schemas/'+family+'.schema.json'),originPath:'schemas/'+family+'.schema.json',projection:'json-schema',encoding:'json'})),
   {path:vendored('schemas/profiles.json'),originPath:'schemas/profiles.json',projection:'profiles-document',encoding:'json'},
  ])},
].map(area=>Object.freeze({...area,artifacts:Object.freeze(area.artifacts.map(artifact=>Object.freeze({...artifact,layout:candidateArtifactLayout(artifact.path)})))})));

async function digestOf(bytes){
 if(!globalThis.crypto?.subtle)return null;
 const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
 return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

/**
 * Build the extended read-only consumer over an injected artifact reader.
 * The reader receives a repository-relative path under `VENDORED_ROOT` and
 * returns `{status:'available', text}` or `{status:'unavailable', kind,
 * reason}`; it is never given write authority and this module never opens a
 * file itself. tools/oaif-consumer-source.mjs supplies the vendored-tree
 * reader; nothing on this path resolves a directory outside the repository.
 */
export function createOaifDeepConsumer({read}={}){
 if(typeof read!=='function')throw new TypeError('a read-only artifact reader is required');
 return Object.freeze({
  schema:DEEP_SCHEMA,
  plan:EXTENDED_CONSUMPTION_AREAS,
  async consume(){
   const areas=[];
   for(const area of EXTENDED_CONSUMPTION_AREAS){
    const artifacts=[];
    for(const spec of area.artifacts){
     const layout=spec.layout;
     // An artifact the reader could not deliver is UNAVAILABLE, never silently
     // neutral: `kind` separates "the vendored tree does not carry it" (absent,
     // which after vendoring means a deleted tracked file) from "we could not
     // read it" (unreadable). Neither may satisfy a consumption assertion.
     const unavailable=(reason,kind)=>artifacts.push({path:spec.path,origin_path:spec.originPath,projection:spec.projection,layout,
      status:'unavailable',kind:kind==='absent'?'absent':'unreadable',reason:boundedReason(reason)});
     const reject=reason=>artifacts.push({path:spec.path,origin_path:spec.originPath,projection:spec.projection,layout,
      status:'refused',reason:boundedReason(reason)});
     const skip=reason=>artifacts.push({path:spec.path,origin_path:spec.originPath,projection:spec.projection,layout,
      status:'skipped',reason:boundedReason(reason)});
     // A plan that named a retired 0.1.0 root is SKIPPED without a read attempt,
     // so it can never be silently counted as consumed. No vendored path is
     // retired today; the arm exists so a plan moving back onto a deleted tree
     // reports itself instead of passing.
     if(layout===LAYOUT_RETIRED){
      skip('planned path is on a retired 0.1.0 root absent from the pinned candidate tree: no read attempted');
      continue;
     }
     let result;
     try{result=await read(spec.path);}
     catch(error){result={status:'unavailable',kind:'unreadable',reason:'reader refused '+spec.path+': '+(error instanceof Error?error.message:'unknown error')};}
     if(!plain(result)||result.status!=='available'){
      unavailable(plain(result)&&typeof result.reason==='string'&&result.reason.length?result.reason:'reader returned no reason',plain(result)?result.kind:null);
      continue;
     }
     if(typeof result.text!=='string'){unavailable('reader returned no artifact text','unreadable');continue;}
     const bytes=new TextEncoder().encode(result.text);
     if(bytes.byteLength===0||bytes.byteLength>MAX_ARTIFACT_BYTES){unavailable('artifact is outside the '+MAX_ARTIFACT_BYTES+' byte read bound','unreadable');continue;}
     let document;
     if(spec.encoding==='yaml'){
      try{document=parseControlledYaml(result.text);}
      catch(error){reject('artifact is not admissible controlled YAML: '+(error instanceof Error?error.message:'unknown refusal'));continue;}
     }else{
      // OAIF 2.0.0 core.md:24 is a READ-path clause: the reader refuses duplicate
      // member names, non-integer number tokens, non-canonical integers such as -0,
      // integers past 2^53-1 and documents nested past MAX_DEPTH. Native JSON.parse
      // cannot enforce any of them — a duplicate member is last-write-wins, so the
      // earlier value is silently lost, and it applies no nesting bound at all. The
      // YAML branch above already goes through a controlled reader, so routing the
      // JSON branch through Studio's strict decoder is what makes the two encodings
      // admit the same documents. It also aligns the size bound with the candidate's
      // own 1 MiB limit, which `parseControlledYaml` already enforces.
      try{document=parseStrictJson(result.text);}
      catch(error){reject('artifact is not JSON: '+(error instanceof Error?error.message:'unknown refusal'));continue;}
     }
     let rows;
     try{rows=PROJECTIONS[spec.projection](document,spec.path);}
     catch(error){reject(error instanceof Error?error.message:'projection refused the artifact');continue;}
     artifacts.push({path:spec.path,origin_path:spec.originPath,projection:spec.projection,layout,status:'consumed',
      digest:await digestOf(bytes),bytes:bytes.byteLength,
      row_count:rows.length,truncated:rows.length>MAX_ROWS,rows:rows.slice(0,MAX_ROWS)});
    }
    // An area counts as consumed ONLY when every planned artifact in it was
    // actually projected. Partial coverage is reported as `partial`, which no
    // `areas_consumed == N` assertion can mistake for completion.
    const state=status=>artifacts.filter(artifact=>artifact.status===status).length;
    const consumed=state('consumed');
    // An area whose every planned artifact sits on a retired root reports
    // `skipped`, distinct from `unavailable` (a vendored file we could not get).
    areas.push(Object.freeze({area:area.area,mission:area.mission,note:area.note,
     status:consumed===artifacts.length?'consumed':consumed>0?'partial'
      :state('skipped')===artifacts.length?'skipped':'unavailable',
     reason:consumed===artifacts.length?null:[...new Set(artifacts.filter(artifact=>artifact.status!=='consumed').map(artifact=>artifact.status+': '+artifact.reason))].join(' | '),
     artifacts:Object.freeze(artifacts)}));
   }
   const artifacts=areas.flatMap(area=>area.artifacts);
   const state=status=>artifacts.filter(artifact=>artifact.status===status).length;
   const unavailable=kind=>artifacts.filter(artifact=>artifact.status==='unavailable'&&artifact.kind===kind).length;
   const retired=artifacts.filter(artifact=>artifact.layout===LAYOUT_RETIRED);
   const areas_consumed=areas.filter(area=>area.status==='consumed').length;
   // A skipped artifact is as unprojected as a refused or unavailable one: the
   // gate number counts every artifact this consumer did not actually read.
   const unverified=state('refused')+state('unavailable')+state('skipped');
   return Object.freeze({
    schema:DEEP_SCHEMA,scope:'READ_ONLY_CONSUMPTION',source_authority:SOURCE_AUTHORITY,
    candidate_version:CANDIDATE_VERSION,candidate_revision:CANDIDATE_REVISION,candidate_state:CANDIDATE_STATE,
    status:CANDIDATE_STATUS,vendored_root:VENDORED_ROOT,pin_record:PIN_RECORD,
    contract_approval:CONTRACT_APPROVAL,normative_admission:false,review_only:true,
    acceptance:'NOT RUN',semantic_equivalence:'NOT ESTABLISHED',physical_qualification:'NOT RUN',
    independent_verification:'NOT RUN',conformance:'NOT RUN',
    candidate_reference:Object.freeze({
     document:CANDIDATE_REFERENCE_DOCUMENT,candidate_commit:CANDIDATE_REVISION,
     candidate_version:CANDIDATE_VERSION,candidate_status:CANDIDATE_STATE,
     consumer_cutover:CONSUMER_CUTOVER,normative_admission:'NOT_APPROVED',
    }),
    candidate_layout:Object.freeze({
     disposition:retired.length?RETIRED_LAYOUT_DISPOSITION:OPEN_LAYOUT_DISPOSITION,
     retired_artifacts:retired.length,planned_artifacts:artifacts.length,
     upstream_remeasure:'NOT_RUN',re_plan_approval:'OWNER_DECISION_REQUIRED',
    }),
    areas,totals:Object.freeze({
     areas:areas.length,areas_consumed,
     areas_partial:areas.filter(area=>area.status==='partial').length,
     areas_unavailable:areas.filter(area=>area.status==='unavailable').length,
     areas_skipped:areas.filter(area=>area.status==='skipped').length,
     artifacts:artifacts.length,artifacts_consumed:state('consumed'),
     artifacts_refused:state('refused'),artifacts_unavailable:state('unavailable'),
     artifacts_skipped:state('skipped'),
     artifacts_absent:unavailable('absent'),artifacts_unreadable:unavailable('unreadable'),
     // Everything not projected, under one number a gate can demand be zero.
     unverified_artifacts:unverified,complete:unverified===0&&areas_consumed===areas.length,
     rows:artifacts.reduce((total,artifact)=>total+(artifact.row_count??0),0),
    }),
   });
  },
 });
}
