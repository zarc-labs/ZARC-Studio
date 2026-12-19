/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Extended read-only consumption of the OAIF draft interface surface for the
// Studio integration deepening work (mission §26). The base consumer
// (studio/oaif-consumer.mjs) covers the six plan section 7.3 areas; this
// module adds the §26 capability areas over artifacts the OAIF repository
// published at the time the plan was written (main f91799e17e).
//
// LAYOUT STATUS (measured, not assumed): none of the top-level directories this
// plan reads — idl/, test-vectors/, registry/, metamodel/, candidates/,
// conformance/, specifications/, api/, generators/, docs/ — exists in the pinned
// OAIF 2.0.0 review candidate tree 69285762bd0720a38ba51d8f2b89a501153d3cf2.
// Every artifact below is therefore ABSENT_ROOT_AT_PINNED_CANDIDATE and the
// extended surface is BLOCKED_PENDING_APPROVAL until an owner admits a 2.0.0
// re-plan. A skip produced against a checkout that is not at the pinned
// candidate revision is not evidence of anything; upstream_remeasure is NOT_RUN.
//
// HONESTY BOUNDARY (absolute): every OAIF artifact consumed here is a DRAFT
// review artifact with contract approval PENDING. Nothing in this module
// admits a contract, establishes semantic equivalence, qualifies hardware or
// makes any conformance claim: all output is REVIEW_ONLY / NON-NORMATIVE
// (mission §26: unapproved OAIF draft definitions are not normative
// requirements). Projections validate the declared surface (identity, status,
// bounded shapes, identifier patterns) and project bounded review rows; they
// never reinterpret draft semantics as Studio authority.

export const DEEP_SCHEMA='studio.oaif-draft-deep-consumption/1';
export const SOURCE_AUTHORITY='zarc-labs/OAIF';
export const CONTRACT_APPROVAL='PENDING';
export const MAX_ARTIFACT_BYTES=2*1024*1024;
export const MAX_ROWS=4096;

/* Candidate authority reference, kept as literals because the services layer may not import the
   studio layer (architecture/boundaries.json). tests/zarc-oaif-200-reference.test.mjs pins these
   against docs/oaif-2.0.0-candidate-reference.json, which pins them against the OAIF-side digests
   measured from upstream at the frozen candidate revision.

   Every path planned below sits under a top-level OAIF directory that is absent from the pinned
   2.0.0 candidate tree, so a skip here means "not present at the pinned candidate", never
   "verified". The extended plan therefore reports BLOCKED_PENDING_APPROVAL, not coverage. */
export const CANDIDATE_REFERENCE_DOCUMENT='docs/oaif-2.0.0-candidate-reference.json';
export const PINNED_CANDIDATE_COMMIT='932cdee7d47ff94adbf844ca27daca90bb932a30';
export const PINNED_CANDIDATE_VERSION='2.0.0';
export const CANDIDATE_STATUS='FROZEN_REVIEW_CANDIDATE';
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

const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const refuse=message=>{throw new TypeError('OAIF draft artifact refused: '+message);};
const require=(ok,message)=>{if(!ok)refuse(message);};
const identifier=x=>typeof x==='string'&&x.length<=64&&/^[A-Za-z][A-Za-z0-9._-]*$/.test(x);
const contractId=x=>typeof x==='string'&&x.length<=64&&/^[A-Za-z][A-Za-z0-9._-]*\/[A-Za-z0-9._-]*$/.test(x);
const semver=x=>typeof x==='string'&&/^\d+\.\d+\.\d+$/.test(x);
const hex64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const hex40=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const boundedText=(x,max)=>typeof x==='string'&&x.length<=max;
const uint=x=>Number.isSafeInteger(x)&&x>=0;

function reviewDocument(document,{format=null,contract=null}={}){
 require(plain(document),'document must be a JSON object');
 require(document.status==='REVIEW_ONLY','document status must be REVIEW_ONLY');
 if(format!==null)require(document.format===format,'document format must be '+format);
 if(contract!==null)require(document.contract===contract,'document contract must be '+contract);
 return document;
}
function vectorList(document,key,max=256){
 const list=document[key];
 require(Array.isArray(list)&&list.length<=max,key+' must be a bounded vector list');
 return list;
}
function vectorId(vector){
 require(plain(vector),'vector must be an object');
 require(identifier(vector.id),'vector id must be a bounded identifier');
 return vector.id;
}

// --- §26 semantic models: the OAIF IDL review models -----------------------
function idlSemanticModelRows(document,path){
 reviewDocument(document);
 require(boundedText(document.format,96)&&/^oaif\.[a-z0-9.-]+\/[0-9]+$/.test(document.format),'idl format identity required');
 const declared={};
 for(const [key,value] of Object.entries(document)){
  if(Array.isArray(value))declared[key]=value.length;
 }
 return [{path,format:document.format,contract:typeof document.contract==='string'?document.contract:null,
  revision:typeof document.revision==='string'?document.revision:null,
  normative_admission:document.normative_admission===false,
  keys:Object.keys(document).sort(),declared_arrays:declared}];
}

// --- §26 data-type management ----------------------------------------------
function portableTypeVectorRows(document){
 reviewDocument(document,{format:'oaif.portable-type-vectors/1'});
 return vectorList(document,'vectors').map(vector=>{
  const id=vectorId(vector);
  require(identifier(vector.type),'portable type identity required');
  require(typeof vector.expected==='boolean','expected must be a boolean');
  return {id,type:vector.type,expected:vector.expected};
 });
}
function structuredTypeVectorRows(document){
 reviewDocument(document,{format:'oaif.structured-type-vectors/1'});
 const rows=vectorList(document,'values').map(vector=>{
  const id=vectorId(vector);
  require(identifier(vector.type),'structured type identity required');
  require(typeof vector.expected==='boolean','expected must be a boolean');
  return {id,type:vector.type,expected:vector.expected};
 });
 const serialization=vectorList(document,'serialization',64);
 const rejected=vectorList(document,'rejected',64);
 for(const vector of serialization){vectorId(vector);require(boundedText(vector.canonical,8192),'canonical serialization must be bounded text');}
 for(const vector of rejected){vectorId(vector);require(boundedText(vector.raw,8192),'rejected raw payload must be bounded text');}
 rows.push({section:'serialization',count:serialization.length});
 rows.push({section:'rejected',count:rejected.length});
 return rows;
}
const NUMERIC_OPERATIONS=new Set(['scale','q16']);
const NUMERIC_STATUSES=new Set(['OK','INVALID','OVERFLOW']);
function numericScalingVectorRows(document){
 reviewDocument(document,{contract:'draft.oaif.numeric-scaling/1'});
 require(document.revision==='1.0.0','numeric revision must be 1.0.0');
 return vectorList(document,'vectors').map(vector=>{
  const id=vectorId(vector);
  require(NUMERIC_OPERATIONS.has(vector.operation),'unknown numeric operation: '+String(vector.operation));
  require(Array.isArray(vector.args)&&vector.args.length<=8,'numeric args must be bounded');
  require(NUMERIC_STATUSES.has(vector.status),'unknown numeric status: '+String(vector.status));
  require(vector.status==='OK'?typeof vector.value==='number':true,'OK numeric vectors carry a value');
  return {id,operation:vector.operation,status:vector.status,value:typeof vector.value==='number'?vector.value:null};
 });
}
function binary32VectorRows(document){
 reviewDocument(document,{contract:'draft.oaif.binary32-conversion/1'});
 require(document.revision==='1.0.0','binary32 revision must be 1.0.0');
 return vectorList(document,'vectors').map(vector=>{
  const id=vectorId(vector);
  require(Number.isSafeInteger(vector.bits),'binary32 bits must be an integer');
  require(vector.status==='OK'?vector.bits>=0&&vector.bits<=4294967295:true,'OK binary32 bits must be a bounded unsigned integer');
  require(NUMERIC_STATUSES.has(vector.status),'unknown binary32 status: '+String(vector.status));
  return {id,bits:vector.bits,status:vector.status};
 });
}

// --- §26 contract validation ------------------------------------------------
function envelopeJsonVectorRows(document){
 reviewDocument(document,{contract:'draft.oaif.envelope-json/1'});
 require(document.revision==='1.0.0','envelope-json revision must be 1.0.0');
 const rows=vectorList(document,'vectors',64).map(vector=>{
  const id=vectorId(vector);
  require(plain(vector.record)&&contractId(vector.record.contract),'envelope record with a contract id required');
  require(boundedText(vector.canonical,16384),'canonical envelope must be bounded text');
  return {id,record_contract:vector.record.contract,canonical_bytes:vector.canonical.length};
 });
 const rejected=document.rejected;
 require(Array.isArray(rejected)&&rejected.length<=64&&rejected.every(item=>boundedText(item,16384)),'rejected envelope list bound violated');
 rows.push({section:'rejected',count:rejected.length});
 return rows;
}
function epochStreamVectorRows(document){
 reviewDocument(document,{contract:'draft.oaif.observation-stream/1'});
 require(document.normative_admission===false,'epoch stream must declare no normative admission');
 return vectorList(document,'vectors').map(vector=>{
  const id=vectorId(vector);
  require(plain(vector.expected)&&boundedText(vector.expected.status,64),'expected status required');
  // Accepted vectors declare an expected record count; refused vectors declare
  // the refusal outcome instead (the real draft publishes both kinds).
  require(vector.expected.status==='ACCEPTED'?uint(vector.expected.record_count):boundedText(vector.expected.outcome,64),'accepted vectors carry a record count; refused vectors carry an outcome');
  require(plain(vector.document)&&contractId(vector.document.contract),'stream document required');
  require(Array.isArray(vector.document.records)&&vector.document.records.length<=MAX_ROWS,'stream records bound violated');
  return {id,expected_status:vector.expected.status,expected_record_count:uint(vector.expected.record_count)?vector.expected.record_count:null,
   expected_outcome:boundedText(vector.expected.outcome,64)?vector.expected.outcome:null,
   document_contract:vector.document.contract,document_producer:typeof vector.document.producer==='string'?vector.document.producer:null,
   document_stream:typeof vector.document.stream==='string'?vector.document.stream:null,records:vector.document.records.length};
 });
}
function observationProvenanceVectorRows(document){
 reviewDocument(document,{contract:'draft.oaif.observation-envelope-extension/1'});
 require(document.normative_admission===false,'provenance extension must declare no normative admission');
 return vectorList(document,'vectors').map(vector=>{
  const id=vectorId(vector);
  require(plain(vector.expected)&&boundedText(vector.expected.status,64),'expected status required');
  require(plain(vector.record)&&contractId(vector.record.contract),'provenance record required');
  return {id,expected_status:vector.expected.status,record_contract:vector.record.contract,
   record_producer:typeof vector.record.producer==='string'?vector.record.producer:null};
 });
}

// --- §26 version negotiation -------------------------------------------------
function negotiationVectorRows(document){
 reviewDocument(document,{format:'oaif.d06-negotiation-vectors/1'});
 require(document.normative_admission===false,'negotiation vectors must declare no normative admission');
 const rows=[];
 for(const vector of vectorList(document,'negotiation_vectors',64)){
  const id=vectorId(vector);
  require(plain(vector.provider?.profile)&&identifier(vector.provider.profile.id)&&semver(vector.provider.profile.revision),'provider profile required');
  require(plain(vector.consumer?.profile)&&identifier(vector.consumer.profile.id)&&semver(vector.consumer.profile.revision),'consumer profile required');
  require(plain(vector.expected)&&boundedText(vector.expected.status,64),'expected status required');
  // Acceptance vectors declare selected capabilities and a closure; refusal
  // vectors declare only the refusal status and details (real draft shape).
  require(Array.isArray(vector.expected.selected??[])&&Array.isArray(vector.expected.closure??[]),'expected selection and closure surfaces must be arrays');
  rows.push({section:'negotiation',id,provider:vector.provider.profile.id+'@'+vector.provider.profile.revision,
   consumer:vector.consumer.profile.id+'@'+vector.consumer.profile.revision,expected_status:vector.expected.status,
   selected:Array.isArray(vector.expected.selected)?vector.expected.selected.length:null,
   closure:Array.isArray(vector.expected.closure)?vector.expected.closure.length:null});
 }
 for(const vector of vectorList(document,'selection_vectors',64)){
  const id=vectorId(vector);
  require(plain(vector.profile)&&identifier(vector.profile.id)&&semver(vector.profile.revision),'selection profile required');
  require(Array.isArray(vector.requested)&&vector.requested.length<=64,'requested features bound violated');
  require(plain(vector.expected)&&boundedText(vector.expected.status,64),'expected status required');
  rows.push({section:'selection',id,profile:vector.profile.id+'@'+vector.profile.revision,requested:vector.requested.length,
   expected_status:vector.expected.status,selected:Array.isArray(vector.expected.selected)?vector.expected.selected.length:null});
 }
 for(const vector of vectorList(document,'composition_vectors',64)){
  const id=vectorId(vector);
  require(Array.isArray(vector.refs)&&vector.refs.length<=64&&vector.refs.every(ref=>plain(ref)&&identifier(ref.id)&&semver(ref.revision)),'composition refs required');
  require(plain(vector.expected)&&boundedText(vector.expected.status,64)&&Array.isArray(vector.expected.closure??[]),'expected closure surface required');
  rows.push({section:'composition',id,refs:vector.refs.length,expected_status:vector.expected.status,closure:Array.isArray(vector.expected.closure)?vector.expected.closure.length:null});
 }
 return rows;
}
function negotiatedAdmissionVectorRows(document){
 reviewDocument(document,{contract:'draft.oaif.negotiated-admission/1'});
 require(document.revision==='1.0.0','negotiated admission revision must be 1.0.0');
 require(hex64(document.digest),'negotiated admission digest required');
 return vectorList(document,'vectors',64).map(vector=>{
  const id=vectorId(vector);
  for(const side of [vector.left,vector.right]){
   require(plain(side)&&contractId(side.contract)&&Array.isArray(side.revisions)&&side.revisions.length<=64,'admission side required');
   for(const revision of side.revisions){
    require(semver(revision.revision)&&hex64(revision.digest),'admission revision identity required');
    require(Array.isArray(revision.representations)&&Array.isArray(revision.offered)&&Array.isArray(revision.required),'admission revision surface required');
   }
  }
  require(boundedText(vector.expected,64),'expected disposition required');
  return {id,left_contract:vector.left.contract,left_revisions:vector.left.revisions.length,
   right_contract:vector.right.contract,right_revisions:vector.right.revisions.length,expected:vector.expected};
 });
}

// --- §26 compatibility analysis ----------------------------------------------
function dependencyVectorRows(document){
 reviewDocument(document,{format:'oaif.dependency-vectors/1'});
 return vectorList(document,'vectors').map(vector=>{
  const id=vectorId(vector);
  require(Array.isArray(vector.roots)&&vector.roots.length<=64,'dependency roots bound violated');
  require(plain(vector.expected)&&boundedText(vector.expected.status,64),'expected status required');
  // Dependency selection vectors declare a selection; comparison vectors carry
  // left/right revision surfaces instead (the real draft publishes both).
  const selection=Array.isArray(vector.expected.selection)?vector.expected.selection:null;
  require(selection===null||selection.length<=MAX_ROWS,'expected selection bound violated');
  return {id,expected_status:vector.expected.status,roots:vector.roots.length,selection:selection?selection.length:null,
   comparison_surface:plain(vector.left)||plain(vector.right)?'left-right':'selection-only'};
 });
}
function floatingPointVectorRows(document){
 reviewDocument(document,{format:'oaif.floating-point-vectors/1'});
 return vectorList(document,'vectors').map(vector=>{
  const id=vectorId(vector);
  require(boundedText(vector.operation,64),'operation required');
  require(Array.isArray(vector.args)&&vector.args.length<=8,'args bound violated');
  require(plain(vector.expected)&&boundedText(vector.expected.status,64),'expected status required');
  return {id,operation:vector.operation,expected_status:vector.expected.status,
   expected_kind:typeof vector.expected.kind==='string'?vector.expected.kind:null};
 });
}
function physicalQuantityVectorRows(document){
 reviewDocument(document,{format:'oaif.physical-quantity-vectors/1'});
 return vectorList(document,'vectors').map(vector=>{
  const id=vectorId(vector);
  require(plain(vector.input)&&boundedText(vector.input.source,64)&&boundedText(vector.input.target,64),'quantity input required');
  require(boundedText(vector.input.availability,32),'quantity availability required');
  require(plain(vector.expected)&&boundedText(vector.expected.status,64),'expected status required');
  return {id,source:vector.input.source,target:vector.input.target,availability:vector.input.availability,
   expected_status:vector.expected.status};
 });
}
function semanticIntegrationVectorRows(document){
 reviewDocument(document,{format:'oaif.semantic-integration-vectors/1'});
 return vectorList(document,'vectors',64).map(vector=>{
  const id=vectorId(vector);
  require(plain(vector.quantity)&&boundedText(vector.quantity.source,64)&&boundedText(vector.quantity.target,64),'quantity mapping required');
  require(boundedText(vector.quantity.availability,32),'quantity availability required');
  require(plain(vector.expected)&&boundedText(vector.expected.quantity_status??'',64),'expected quantity status required');
  return {id,source:vector.quantity.source,target:vector.quantity.target,availability:vector.quantity.availability,
   format:typeof vector.format==='string'?vector.format:null,rounding:typeof vector.rounding==='string'?vector.rounding:null,
   expected_quantity_status:vector.expected.quantity_status??null};
 });
}

// --- OAIF D05 service-contract vectors (design reference for the Studio
// session typed-communication surface; REVIEW_ONLY, never an admission) ------
function governedCommunicationRows(document){
 reviewDocument(document,{contract:'draft.oaif.d05-governed-communication/1'});
 require(document.revision==='1.0.0','d05 governed communication revision must be 1.0.0');
 require(hex40(document.source_commit),'d05 source commit required');
 require(boundedText(document.description,1024),'d05 description required');
 const rows=[];
 for(const vector of vectorList(document,'compatibility',64)){
  const id=vectorId(vector);
  for(const side of [vector.left,vector.right])require(plain(side)&&identifier(side.id)&&semver(side.revision),'compatibility side required');
  require(boundedText(vector.expected,64),'compatibility expectation required');
  rows.push({section:'compatibility',id,left:vector.left.id+'@'+vector.left.revision,right:vector.right.id+'@'+vector.right.revision,expected:vector.expected});
 }
 for(const channel of vectorList(document,'channels',64)){
  const id=vectorId(channel);
  require(plain(channel.contract)&&identifier(channel.contract.id)&&semver(channel.contract.revision),'channel contract required');
  require(['request-response','pubsub'].includes(channel.mode),'unknown channel mode: '+String(channel.mode));
  const steps=vectorList(channel,'steps',512);
  const outcomes=new Set();
  for(const step of steps){
   require(plain(step.call)&&boundedText(step.call.method,64)&&plain(step.expected)&&boundedText(step.expected.status,64),'channel step required');
   outcomes.add(step.expected.status);
  }
  rows.push({section:'channel',id,mode:channel.mode,steps:steps.length,expected_outcomes:[...outcomes].sort()});
 }
 return rows;
}
function serviceDiscoveryRows(document){
 reviewDocument(document,{contract:'draft.oaif.d05-service-discovery/1'});
 require(document.revision==='1.0.0','d05 service discovery revision must be 1.0.0');
 require(hex40(document.source_commit),'d05 discovery source commit required');
 const rows=[];
 const sections={registrations:'registrations',discovery:'discovery',resolution:'resolution'};
 for(const [section,key] of Object.entries(sections)){
  for(const vector of vectorList(document,key,64)){
   const id=vectorId(vector);
   require(plain(vector.expected)&&boundedText(vector.expected.status,64),'discovery expectation required');
   if(section==='registrations')require(plain(vector.row)&&boundedText(vector.row.service,64),'registration row required');
   if(section==='discovery')require(plain(vector.query)&&boundedText(vector.query.service,64),'discovery query required');
   if(section==='resolution')require(Array.isArray(vector.rows)&&vector.rows.length<=64&&plain(vector.target),'resolution surface required');
   rows.push({section,id,expected_status:vector.expected.status});
  }
 }
 return rows;
}

const PROJECTIONS={
 'idl-semantic-model':idlSemanticModelRows,
 'portable-type-vectors':portableTypeVectorRows,
 'structured-type-vectors':structuredTypeVectorRows,
 'numeric-scaling-vectors':numericScalingVectorRows,
 'binary32-vectors':binary32VectorRows,
 'envelope-json-vectors':envelopeJsonVectorRows,
 'epoch-stream-vectors':epochStreamVectorRows,
 'observation-provenance-vectors':observationProvenanceVectorRows,
 'negotiation-vectors':negotiationVectorRows,
 'negotiated-admission-vectors':negotiatedAdmissionVectorRows,
 'dependency-vectors':dependencyVectorRows,
 'floating-point-vectors':floatingPointVectorRows,
 'physical-quantity-vectors':physicalQuantityVectorRows,
 'semantic-integration-vectors':semanticIntegrationVectorRows,
 'd05-governed-communication':governedCommunicationRows,
 'd05-service-discovery':serviceDiscoveryRows,
};

const IDL_MODELS=Object.freeze([
 'draft-capability-model-v1','draft-common-outcome-model-v1','draft-dependency-model-v1',
 'draft-floating-point-model-v1','draft-namespace-model-v1','draft-observation-envelope-v1',
 'draft-observation-provenance-v1','draft-physical-quantity-model-v1','draft-portable-type-model-v1',
 'draft-portable-type-model-v2','draft-versioning-policy-v1',
].map(name=>Object.freeze({path:'idl/'+name+'.json',projection:'idl-semantic-model'})));

// The §26 capability areas over OAIF draft artifacts that genuinely exist.
// Each note states what the area does and does not establish.
export const EXTENDED_CONSUMPTION_AREAS=Object.freeze([
 {area:'semantic-models',mission:'S26-02',
  note:'The eleven OAIF IDL review models as declared surface only: format identity, declared arrays and review status. No semantic model is admitted or executed.',
  artifacts:Object.freeze(IDL_MODELS)},
 {area:'data-type-management',mission:'S26-05',
  note:'Portable-type, structured-type, numeric-scaling and binary32 draft vectors projected as bounded review rows. Draft vector expectations are review data, not executed conversions.',
  artifacts:Object.freeze([
   {path:'test-vectors/draft-portable-type-model-v1.json',projection:'portable-type-vectors'},
   {path:'test-vectors/draft-structured-type-model-v2.json',projection:'structured-type-vectors'},
   {path:'test-vectors/draft-numeric-v1.json',projection:'numeric-scaling-vectors'},
   {path:'test-vectors/draft-binary32-v1.json',projection:'binary32-vectors'},
  ])},
 {area:'contract-validation',mission:'S26-03',
  note:'Envelope-JSON representation vectors, epoch-stream vectors and observation-provenance extension vectors projected as declared review surface. No schema is evaluated or admitted.',
  artifacts:Object.freeze([
   {path:'test-vectors/draft-envelope-json-v1.json',projection:'envelope-json-vectors'},
   {path:'test-vectors/d04-epoch-stream-v1.json',projection:'epoch-stream-vectors'},
   {path:'test-vectors/d04-observation-provenance-v1.json',projection:'observation-provenance-vectors'},
  ])},
 {area:'version-negotiation',mission:'S26-06',
  note:'D06 negotiation/selection/composition vectors and negotiated-admission vectors projected as review rows. Studio-side revision comparison (compatibility.mjs) is Studio logic, never an OAIF admission.',
  artifacts:Object.freeze([
   {path:'test-vectors/d06-negotiation-vectors-v1.json',projection:'negotiation-vectors'},
   {path:'test-vectors/draft-negotiated-admission-v1.json',projection:'negotiated-admission-vectors'},
  ])},
 {area:'compatibility-analysis',mission:'S26-07',
  note:'Dependency, floating-point and physical-quantity draft vectors projected as bounded review rows. Compatibility dispositions remain OAIF review data; no compatibility is established here.',
  artifacts:Object.freeze([
   {path:'test-vectors/draft-dependency-model-v1.json',projection:'dependency-vectors'},
   {path:'test-vectors/draft-floating-point-model-v1.json',projection:'floating-point-vectors'},
   {path:'test-vectors/draft-physical-quantity-model-v1.json',projection:'physical-quantity-vectors'},
  ])},
 {area:'service-contract-vectors',mission:'S26-10',
  note:'OAIF D05 governed-communication and service-discovery draft vectors projected as review rows. These inform the Studio session typed-communication surface as a design reference only; OAIF drafts are not normative.',
  artifacts:Object.freeze([
   {path:'test-vectors/d05-service-lifecycle-v1.json',projection:'d05-governed-communication'},
   {path:'test-vectors/d05-discovery-refusals-v1.json',projection:'d05-service-discovery'},
  ])},
 {area:'semantic-integration',mission:'S26-02',
  note:'Semantic-integration draft vectors (quantity mapping across formats and rounding) projected as declared review surface. No semantic equivalence is established.',
  artifacts:Object.freeze([
   {path:'test-vectors/draft-semantic-integration-v1.json',projection:'semantic-integration-vectors'},
  ])},
].map(area=>Object.freeze({...area,artifacts:Object.freeze(area.artifacts.map(artifact=>Object.freeze({...artifact,layout:candidateArtifactLayout(artifact.path)})))})));

async function digestOf(bytes){
 if(!globalThis.crypto?.subtle)return null;
 const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
 return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

/**
 * Build the extended read-only consumer over an injected artifact reader.
 * The reader receives a repository-relative OAIF artifact path and returns
 * `{status:'available', text}` or `{status:'unavailable', reason}`; it is
 * never given write authority and this module never opens a file itself.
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
     let result;
     try{result=await read(spec.path);}
     catch(error){result={status:'unavailable',reason:'reader refused '+spec.path+': '+(error instanceof Error?error.message:'unknown error')};}
     const layout=candidateArtifactLayout(spec.path);
     const skip=reason=>artifacts.push({path:spec.path,projection:spec.projection,layout,status:'skipped',reason});
     const reject=reason=>artifacts.push({path:spec.path,projection:spec.projection,layout,status:'refused',reason});
     if(!plain(result)||result.status!=='available'){
      skip(plain(result)&&typeof result.reason==='string'&&result.reason.length<=512?result.reason:'reader returned no reason');
      continue;
     }
     if(typeof result.text!=='string'){skip('reader returned no artifact text');continue;}
     const bytes=new TextEncoder().encode(result.text);
     if(bytes.byteLength===0||bytes.byteLength>MAX_ARTIFACT_BYTES){skip('artifact is outside the '+MAX_ARTIFACT_BYTES+' byte read bound');continue;}
     let document;
     try{document=JSON.parse(result.text);}catch{reject('artifact is not JSON');continue;}
     let rows;
     try{rows=PROJECTIONS[spec.projection](document,spec.path);}
     catch(error){reject(error instanceof Error?error.message:'projection refused the artifact');continue;}
     artifacts.push({path:spec.path,projection:spec.projection,layout,status:'consumed',digest:await digestOf(bytes),
      row_count:rows.length,truncated:rows.length>MAX_ROWS,rows:rows.slice(0,MAX_ROWS)});
    }
    const consumed=artifacts.filter(artifact=>artifact.status==='consumed').length;
    areas.push(Object.freeze({area:area.area,mission:area.mission,note:area.note,
     status:consumed>0?'consumed':'skipped',
     reason:consumed>0?null:[...new Set(artifacts.map(artifact=>artifact.reason))].join(' | '),
     artifacts:Object.freeze(artifacts)}));
   }
   const artifacts=areas.flatMap(area=>area.artifacts);
   const retired=artifacts.filter(artifact=>artifact.layout===LAYOUT_RETIRED);
   return Object.freeze({
    schema:DEEP_SCHEMA,scope:'READ_ONLY_CONSUMPTION',source_authority:SOURCE_AUTHORITY,
    contract_approval:CONTRACT_APPROVAL,normative_admission:false,review_only:true,
    acceptance:'NOT RUN',semantic_equivalence:'NOT ESTABLISHED',physical_qualification:'NOT RUN',
    independent_verification:'NOT RUN',conformance:'NOT RUN',
    candidate_reference:Object.freeze({
     document:CANDIDATE_REFERENCE_DOCUMENT,candidate_commit:PINNED_CANDIDATE_COMMIT,
     candidate_version:PINNED_CANDIDATE_VERSION,candidate_status:CANDIDATE_STATUS,
     consumer_cutover:CONSUMER_CUTOVER,normative_admission:'NOT_APPROVED',
    }),
    candidate_layout:Object.freeze({
     disposition:retired.length?RETIRED_LAYOUT_DISPOSITION:OPEN_LAYOUT_DISPOSITION,
     retired_artifacts:retired.length,planned_artifacts:artifacts.length,
     upstream_remeasure:'NOT_RUN',re_plan_approval:'OWNER_DECISION_REQUIRED',
    }),
    areas,totals:Object.freeze({
     areas:areas.length,areas_consumed:areas.filter(area=>area.status==='consumed').length,
     areas_skipped:areas.filter(area=>area.status==='skipped').length,
     artifacts:artifacts.length,artifacts_consumed:artifacts.filter(artifact=>artifact.status==='consumed').length,
     artifacts_skipped:artifacts.filter(artifact=>artifact.status==='skipped').length,
     artifacts_refused:artifacts.filter(artifact=>artifact.status==='refused').length,
     rows:artifacts.reduce((total,artifact)=>total+(artifact.row_count??0),0),
    }),
   });
  },
 });
}