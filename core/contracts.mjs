// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Shared contracts, protocol version 1.

   This module owns the shapes a desktop host, a workspace service, the
   professional shell and the CLI exchange: commands, resources, operations,
   providers, panels, selections and diagnostics, plus the native
   request/response envelope and the payload of every admitted method.

   Rules that keep the boundary honest:

   * Every shape is closed. An unknown field is rejected instead of carried,
     because a field a consumer ignores is a field it silently misreads.
   * A value is bounded before it is trusted: finite numbers only, bounded
     keys, strings, arrays, nesting and nodes. Prototype-pollution keys are
     refused outright.
   * A file grant is opaque and it is issued, never requested with a path. A
     selection call carries no argument, the host opens its own dialog, and the
     grant comes back in the result; only that grant can be replayed.
   * Availability is presentation. A disabled command must state a reason, and
     no role, panel or provider label is ever treated as authorization.
   * The size budget is charged in UTF-8 encoded bytes, because JavaScript's
     string length counts UTF-16 code units and would otherwise let multibyte
     text carry three times the payload it appears to.
   * A save carries a portable document the contract can admit, names the
     revision it replaces, and reports how much history the host retained.
     Retention is bounded, so a project history cannot grow without a limit.
   * A provider states what it refuses as well as what it offers: an
     unsupported capability carries its reason instead of silence.
   * Perspectives and restored sessions are versioned at every level, and a
     document written by another schema version is refused rather than half
     applied.
   * A subscription can be ended explicitly, and the host confirms the removal
     it performed; the renderer is never told about a removal it did not get.
   * A cancellation outcome never claims success for an operation that has
     already finished or that was declared non-cancellable, and an accepted
     request is not reported as an already cancelled operation.
*/
import {CODES,codeOf,fail,isStudioError} from './errors.mjs';

export const PROTOCOL_VERSION=1;
export const CONTRACT_VERSION=1;
export const DOCUMENT_VERSION=1;
export const PERSPECTIVE_VERSION=1;

/* Budgets are deliberately generous for real documents and small enough that
   a malformed or hostile message is refused before it is walked. */
export const LIMITS=Object.freeze({
 ID:96,LABEL:200,MESSAGE:2048,TEXT:4096,KEY:64,
 DEPTH:8,KEYS:64,ARRAY:512,NODES:4096,
 PAYLOAD_BYTES:2000000,DIAGNOSTICS:100,CAPABILITIES:64,
 HISTORY:32,PROJECT_NAME:100});

export const OPERATION_STATUS=Object.freeze(['queued','running','succeeded','failed','cancelled']);
export const FINAL_OPERATION_STATUS=Object.freeze(['succeeded','failed','cancelled']);
export const CANCELLATION_REASONS=Object.freeze(['cancellation-requested','operation-finished','not-cancellable']);
export const SEVERITIES=Object.freeze(['error','warning','info','hint']);
export const PROVIDER_HEALTH=Object.freeze(['ok','degraded','unavailable','unknown']);
export const PROVIDER_PROTOCOL_STATES=Object.freeze(['compatible','incompatible','absent','invalid']);
export const AUTHORIZATION_STATES=Object.freeze(['not-requested','granted','denied']);
export const PANEL_REGIONS=Object.freeze(['left','center','right','bottom','floating']);
export const ENTITY_TYPES=Object.freeze(['none','ecu','bus','signal','package','anchor','resource']);
export const RESOURCE_TYPES=Object.freeze(['project','workspace','document','asset','recording','report','evidence']);
export const WORKSPACE_ROLES=Object.freeze(['explorer','student','engineer','developer','oem','executive']);
export const EXPORT_FORMATS=Object.freeze(['portable-v1']);
export const ERROR_CODES=Object.freeze(Object.values(CODES));

/* The twelve methods are the whole native surface. A new method is a contract
   change, so it is added here and nowhere else. */
export const IPC=Object.freeze({
 CHOOSE_PROJECT:'chooseProject',
 CHOOSE_WORKSPACE:'chooseWorkspace',
 READ_GRANTED_PROJECT:'readGrantedProject',
 SAVE_PROJECT:'saveProject',
 EXPORT_PROJECT:'exportProject',
 LIST_RESOURCES:'listResources',
 READ_RESOURCE:'readResource',
 PROVIDER_CAPABILITIES:'providerCapabilities',
 START_OPERATION:'startOperation',
 CANCEL_OPERATION:'cancelOperation',
 SUBSCRIBE_OPERATION:'subscribeOperation',
 UNSUBSCRIBE_OPERATION:'unsubscribeOperation',
});
export const IPC_METHODS=Object.freeze(Object.values(IPC));

/* The published payload contract: which keys each method carries, which of them
   are optional, what the method is for, and what a successful result carries.
   Types are enforced by `validatePayload` and `validateResult`, which read this
   table, so the table and the code cannot drift.

   A renderer never needs a grant to ask the host for a file: chooseProject and
   chooseWorkspace take no argument at all, the host opens its own dialog, and
   the grant it issues comes back in the result. Only a held grant is replayed
   (readGrantedProject), and saving is authorised by the host's current project
   state plus expectedRevision. No method accepts a path. */
export const PAYLOAD_SCHEMAS=Object.freeze({
 chooseProject:Object.freeze({
  required:Object.freeze([]),optional:Object.freeze([]),
  summary:'Ask the host to run its own project dialog; the renderer supplies no grant and no path.',
  result:Object.freeze({required:Object.freeze(['grant','projectId']),optional:Object.freeze([]),
   summary:'The opaque grant the host issued and the project it authorises.'})}),
 chooseWorkspace:Object.freeze({
  required:Object.freeze([]),optional:Object.freeze([]),
  summary:'Ask the host to run its own workspace dialog; the renderer supplies no grant and no path.',
  result:Object.freeze({required:Object.freeze(['grant','workspaceId']),optional:Object.freeze([]),
   summary:'The opaque grant the host issued and the workspace it authorises.'})}),
 readGrantedProject:Object.freeze({
  required:Object.freeze(['grant']),optional:Object.freeze([]),
  summary:'Read the project the host already authorised for this grant, without naming its location.',
  result:Object.freeze({required:Object.freeze(['project','revision']),optional:Object.freeze([]),
   summary:'The portable document and the revision it was read at.'})}),
 saveProject:Object.freeze({
  required:Object.freeze(['document']),optional:Object.freeze([]),
  summary:'Save a validated portable document to the current project; the host authorises by its own state and the request expectedRevision.',
  result:Object.freeze({required:Object.freeze(['revision','historyRetained']),optional:Object.freeze([]),
   summary:'The revision the document was stored as, and how many revisions of this project the host still retains.'})}),
 exportProject:Object.freeze({
  required:Object.freeze([]),optional:Object.freeze(['format']),
  summary:'Ask the host to run its own destination dialog for the active project; no destination path is accepted.',
  result:Object.freeze({required:Object.freeze(['name','revision','format']),optional:Object.freeze([]),
   summary:'The file name the host wrote, its revision and the format used.'})}),
 listResources:Object.freeze({
  required:Object.freeze([]),optional:Object.freeze(['type']),
  summary:'List the resources of the addressed project, optionally by type.',
  result:Object.freeze({required:Object.freeze(['resources']),optional:Object.freeze([]),
   summary:'The resources of the addressed project.'})}),
 readResource:Object.freeze({
  required:Object.freeze(['resourceId']),optional:Object.freeze([]),
  summary:'Read one resource of the addressed project.',
  result:Object.freeze({required:Object.freeze(['resource']),optional:Object.freeze([]),
   summary:'The resource and its revision.'})}),
 providerCapabilities:Object.freeze({
  required:Object.freeze(['providerId']),optional:Object.freeze([]),
  summary:'Describe a provider: version, capabilities, authorization state and health.',
  result:Object.freeze({required:Object.freeze(['provider']),optional:Object.freeze([]),
   summary:'The provider record, including whether access is granted.'})}),
 startOperation:Object.freeze({
  required:Object.freeze(['kind']),optional:Object.freeze(['input']),
  summary:'Start a long-running operation and return its identity, progress and cancellability.',
  result:Object.freeze({required:Object.freeze(['operation']),optional:Object.freeze([]),
   summary:'The operation as accepted, with an honest cancellable flag.'})}),
 cancelOperation:Object.freeze({
  required:Object.freeze(['operationId']),optional:Object.freeze([]),
  summary:'Request cancellation of an operation; the renderer states nothing about the outcome.',
  result:Object.freeze({required:Object.freeze(['operation','outcome']),optional:Object.freeze([]),
   summary:'The operation after the request and the host outcome, which may refuse.'})}),
 subscribeOperation:Object.freeze({
  required:Object.freeze(['operationId']),optional:Object.freeze([]),
  summary:'Subscribe to operation updates and return a subscription identifier.',
  result:Object.freeze({required:Object.freeze(['subscription']),optional:Object.freeze([]),
   summary:'The identifier the host will use for pushed updates.'})}),
 unsubscribeOperation:Object.freeze({
  required:Object.freeze(['subscription']),optional:Object.freeze([]),
  summary:'End one subscription so the host stops pushing updates for it.',
  result:Object.freeze({required:Object.freeze(['subscription','removed']),optional:Object.freeze([]),
   summary:'The subscription that no longer receives updates, and the host confirmation that it removed it.'})}),
});

const ID_PATTERN=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const GRANT_PATTERN=/^[A-Za-z0-9][A-Za-z0-9._~+-]{7,127}$/;
const SEMVER_PATTERN=/^\d+\.\d+\.\d+$/;
const SHORTCUT_PATTERN=/^[A-Za-z0-9+ -]{1,40}$/;
const CODE_PATTERN=/^[A-Za-z][A-Za-z0-9._-]{1,63}$/;
const FORBIDDEN_KEYS=new Set(['__proto__','constructor','prototype']);
const ROLE_LABELS=Object.freeze({
 explorer:'Explorer',student:'Student',engineer:'Engineer',
 developer:'Developer',oem:'OEM',executive:'Executive'});

export function isPlainObject(value){
 if(value===null||typeof value!=='object'||Array.isArray(value))return false;
 const prototype=Object.getPrototypeOf(value);
 return prototype===Object.prototype||prototype===null;
}

/* The strict sibling of `isPlainObject`, and the single home of that rule.

   `isPlainObject` is the wire-shape rule: an object that arrived through a
   parser may legitimately have a null prototype, so both `Object.prototype`
   and `null` count as data. The strict rule below is what the canonical
   parsers and the document validators in `core/`, `services/`, `lab/` and
   `studio/` actually want: only an object whose prototype is exactly
   `Object.prototype` is data, and a null-prototype object is refused as
   foreign input. The two rules are different on purpose; every consumer picks
   one by name instead of restating the predicate locally.

   Before this existed the strict form was written out by hand 36 times across
   those trees, which left room for a 37th variant to disagree silently. */
export function isStrictPlainObject(value){
 if(value===null||typeof value!=='object'||Array.isArray(value))return false;
 return Object.getPrototypeOf(value)===Object.prototype;
}

const has=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);

/* The encoded length of one string, counted in UTF-8 bytes from its code
   points. `String#length` counts UTF-16 code units, so it charges CJK text one
   byte per character where the encoded form takes three; the budget must charge
   what a transport will actually carry. */
export function encodedBytes(value){
 let bytes=0;
 for(const character of value){
  const point=character.codePointAt(0);
  bytes+=point<0x80?1:point<0x800?2:point<0x10000?3:4;
 }
 return bytes;
}

function walk(value,path,budget,depth){
 budget.nodes+=1;
 if(budget.nodes>LIMITS.NODES)fail(CODES.LIMIT_EXCEEDED,path+' exceeds the '+LIMITS.NODES+'-node limit');
 if(depth>LIMITS.DEPTH)fail(CODES.LIMIT_EXCEEDED,path+' exceeds the '+LIMITS.DEPTH+'-level nesting limit');
 if(value===null){budget.bytes+=4;return}
 const kind=typeof value;
 if(kind==='string'){
  if(value.length>LIMITS.TEXT)fail(CODES.LIMIT_EXCEEDED,path+' exceeds the '+LIMITS.TEXT+'-character string limit');
  budget.bytes+=encodedBytes(value)+2;
  return;
 }
 if(kind==='boolean'){budget.bytes+=5;return}
 if(kind==='number'){
  if(!Number.isFinite(value))fail(CODES.INVALID_INPUT,path+' must be a finite number');
  budget.bytes+=24;
  return;
 }
 if(kind!=='object')fail(CODES.INVALID_INPUT,path+' must be JSON data, not '+kind);
 if(Array.isArray(value)){
  if(value.length>LIMITS.ARRAY)fail(CODES.LIMIT_EXCEEDED,path+' exceeds the '+LIMITS.ARRAY+'-item array limit');
  for(let index=0;index<value.length;index+=1)walk(value[index],path+'['+index+']',budget,depth+1);
  return;
 }
 if(!isPlainObject(value))fail(CODES.INVALID_INPUT,path+' must be a plain object');
 const keys=Object.keys(value);
 if(keys.length>LIMITS.KEYS)fail(CODES.LIMIT_EXCEEDED,path+' exceeds the '+LIMITS.KEYS+'-key object limit');
 for(const key of keys){
  if(FORBIDDEN_KEYS.has(key))fail(CODES.INVALID_INPUT,path+' must not carry the key '+key);
  if(key.length>LIMITS.KEY)fail(CODES.LIMIT_EXCEEDED,path+' has a key longer than '+LIMITS.KEY+' characters');
  budget.bytes+=encodedBytes(key)+4;
  walk(value[key],path+'.'+key,budget,depth+1);
 }
}

/* Structural and size validation for any value that claims to be JSON. The
   byte budget is an honest upper bound on the encoded form, charged in UTF-8
   bytes rather than in JavaScript string length, not a promise about a
   particular serialiser. */
export function validateBoundedJson(value,path='value'){
 const budget={nodes:0,bytes:0};
 walk(value,path,budget,0);
 if(budget.bytes>LIMITS.PAYLOAD_BYTES){
  fail(CODES.LIMIT_EXCEEDED,path+' exceeds the '+LIMITS.PAYLOAD_BYTES+'-byte limit ('+budget.bytes+' bytes)');
 }
 return value;
}

/* The save policy, stated once for every consumer. It is a rule, not advice:
   the host validates before it writes, it writes only the revision the caller
   says it is replacing, it stages so a failure leaves the old revision intact,
   and it keeps a bounded history rather than an unbounded one. */
export const SAVE_POLICY=Object.freeze({
 validation:'The host validates the portable document before it writes; a document it refuses is never stored, and no partial write replaces the current revision.',
 conflict:'A save is authorised only when expectedRevision equals the revision the host holds; a stale or ahead revision is a conflict, never a silent overwrite of newer work.',
 durability:'A save is staged and then installed, so a failure leaves the previous revision readable instead of a truncated one.',
 history:'The host retains at most '+LIMITS.HISTORY+' revisions of one project; older revisions are dropped, and the result states how many it retained.',
});

/* One revision comparison decides a save. A renderer that read revision 4 may
   replace 4; it may not replace 5 on the host's behalf. */
export function assertSaveable(expectedRevision,currentRevision,path='request'){
 integer(expectedRevision,path+'.expectedRevision');
 integer(currentRevision,'currentRevision');
 if(expectedRevision!==currentRevision){
  fail(CODES.CONFLICT,path+'.expectedRevision '+expectedRevision+' is not the current revision '+currentRevision+'; the host does not overwrite another revision');
 }
 return expectedRevision;
}

/* The top-level admission set of a portable project document. It mirrors the
   configuration keys the portable document contract keeps, so a document
   cannot arrive with a field the host would silently drop, and the deep domain
   rules stay with the portable document validator the host runs before it
   writes instead of becoming a second, competing schema. */
export const DOCUMENT_FIELDS=Object.freeze(
 ['version','name','kind','architecture','parameters','ecus','services','links','packages']);

export function validateDocument(value,path='document'){
 shape(value,path,DOCUMENT_FIELDS,[]);
 if(value.version!==DOCUMENT_VERSION){
  fail(CODES.UNSUPPORTED_VERSION,path+'.version '+JSON.stringify(value.version)+' is not project document version '+DOCUMENT_VERSION);
 }
 text(value.name,path+'.name',LIMITS.PROJECT_NAME);
 text(value.kind,path+'.kind',LIMITS.KEY);
 text(value.architecture,path+'.architecture',LIMITS.KEY);
 if(!isPlainObject(value.parameters))fail(CODES.INVALID_INPUT,path+'.parameters must be a plain object');
 for(const key of Object.keys(value.parameters)){
  if(!Number.isFinite(value.parameters[key]))fail(CODES.INVALID_INPUT,path+'.parameters.'+key+' must be a finite number');
 }
 for(const field of ['ecus','services','links','packages']){
  const items=value[field];
  if(!Array.isArray(items))fail(CODES.INVALID_INPUT,path+'.'+field+' must be a list');
  if(items.length>LIMITS.ARRAY)fail(CODES.LIMIT_EXCEEDED,path+'.'+field+' exceeds the '+LIMITS.ARRAY+'-item limit');
  for(let index=0;index<items.length;index+=1){
   if(!isPlainObject(items[index]))fail(CODES.INVALID_INPUT,path+'.'+field+'['+index+'] must be a plain object');
  }
 }
 return value;
}

function text(value,path,limit){
 if(typeof value!=='string')fail(CODES.INVALID_INPUT,path+' must be a string');
 if(!value.trim())fail(CODES.INVALID_INPUT,path+' must not be blank');
 if(value.length>limit)fail(CODES.LIMIT_EXCEEDED,path+' exceeds the '+limit+'-character limit');
 return value;
}

function identifier(value,path){
 if(typeof value!=='string'||!ID_PATTERN.test(value)){
  fail(CODES.INVALID_INPUT,path+' must be an identifier of letters, digits, dot, colon, underscore or hyphen');
 }
 return value;
}

function nullableIdentifier(value,path){
 if(value===null)return null;
 return identifier(value,path);
}

function integer(value,path,minimum=0){
 if(!Number.isInteger(value)||value<minimum)fail(CODES.INVALID_INPUT,path+' must be an integer of at least '+minimum);
 return value;
}

function boolean(value,path){
 if(typeof value!=='boolean')fail(CODES.INVALID_INPUT,path+' must be a boolean');
 return value;
}

function choice(value,allowed,path,code){
 if(!allowed.includes(value))fail(code||CODES.INVALID_INPUT,path+' must be one of '+allowed.join(', '));
 return value;
}

/* A result may name a file the host wrote, but never a location: a separator,
   a drive letter or a parent reference makes it a path and is refused. */
function fileName(value,path){
 text(value,path,255);
 if(value.includes('/')||value.includes('\\')||value.includes(':')||value==='..'){
  fail(CODES.INVALID_INPUT,path+' must be a file name, not a path');
 }
 return value;
}

function shape(value,path,required,optional){
 const allowed=required.concat(optional||[]);
 if(!isPlainObject(value))fail(CODES.INVALID_INPUT,path+' must be a plain object');
 const admitted=new Set(allowed);
 for(const key of Object.keys(value)){
  if(!admitted.has(key))fail(CODES.INVALID_INPUT,path+' carries an unknown field '+key);
 }
 for(const key of required){
  if(!has(value,key))fail(CODES.INVALID_INPUT,path+' is missing the field '+key);
 }
 return value;
}

/* A grant is an opaque host-issued token. Path separators, drive letters and
   URI schemes are excluded by construction, so a grant cannot double as a
   filesystem address. */
export function validateGrant(value,path='grant'){
 if(typeof value!=='string'||!GRANT_PATTERN.test(value)){
  fail(CODES.INVALID_INPUT,path+' must be an opaque grant the host issued after a dialog');
 }
 return value;
}

export function validateCommand(value,path='command'){
 shape(value,path,['id','label','availability','checked','shortcut']);
 identifier(value.id,path+'.id');
 text(value.label,path+'.label',LIMITS.LABEL);
 const availability=shape(value.availability,path+'.availability',['enabled','reason']);
 boolean(availability.enabled,path+'.availability.enabled');
 if(availability.enabled){
  if(availability.reason!==null)fail(CODES.INVALID_INPUT,path+'.availability.reason must be null when the command is enabled');
 }else{
  text(availability.reason,path+'.availability.reason',LIMITS.LABEL);
 }
 boolean(value.checked,path+'.checked');
 if(value.shortcut!==null){
  if(typeof value.shortcut!=='string'||!SHORTCUT_PATTERN.test(value.shortcut)){
   fail(CODES.INVALID_INPUT,path+'.shortcut must be null or a shortcut such as Ctrl+Shift+P');
  }
 }
 return value;
}

export function validateResource(value,path='resource'){
 shape(value,path,['id','workspaceId','projectId','type','revision','dirty']);
 identifier(value.id,path+'.id');
 identifier(value.workspaceId,path+'.workspaceId');
 nullableIdentifier(value.projectId,path+'.projectId');
 choice(value.type,RESOURCE_TYPES,path+'.type');
 integer(value.revision,path+'.revision');
 boolean(value.dirty,path+'.dirty');
 return value;
}

export function validateDiagnostic(value,path='diagnostic'){
 shape(value,path,['severity','code','message','resourceId','location','providerId','operationId']);
 choice(value.severity,SEVERITIES,path+'.severity');
 if(typeof value.code!=='string'||!CODE_PATTERN.test(value.code))fail(CODES.INVALID_INPUT,path+'.code must be a diagnostic code');
 text(value.message,path+'.message',LIMITS.MESSAGE);
 nullableIdentifier(value.resourceId,path+'.resourceId');
 nullableIdentifier(value.providerId,path+'.providerId');
 nullableIdentifier(value.operationId,path+'.operationId');
 if(value.location!==null){
  shape(value.location,path+'.location',['path'],['line','column']);
  text(value.location.path,path+'.location.path',LIMITS.TEXT);
  if(has(value.location,'line'))integer(value.location.line,path+'.location.line',1);
  if(has(value.location,'column'))integer(value.location.column,path+'.location.column',1);
 }
 return value;
}

export function validateOperation(value,path='operation'){
 shape(value,path,['id','workspaceId','projectId','sessionGeneration','sequence','status','progress','cancellable','diagnostics']);
 identifier(value.id,path+'.id');
 identifier(value.workspaceId,path+'.workspaceId');
 identifier(value.projectId,path+'.projectId');
 integer(value.sessionGeneration,path+'.sessionGeneration');
 integer(value.sequence,path+'.sequence');
 choice(value.status,OPERATION_STATUS,path+'.status');
 boolean(value.cancellable,path+'.cancellable');
 if(value.progress!==null){
  shape(value.progress,path+'.progress',['completed','total']);
  integer(value.progress.completed,path+'.progress.completed');
  integer(value.progress.total,path+'.progress.total');
  if(value.progress.completed>value.progress.total)fail(CODES.INVALID_INPUT,path+'.progress.completed exceeds progress.total');
  if(value.status==='succeeded'&&value.progress.completed!==value.progress.total){
   fail(CODES.INVALID_INPUT,path+' reports success before the work is complete');
  }
 }
 if(!Array.isArray(value.diagnostics))fail(CODES.INVALID_INPUT,path+'.diagnostics must be a list');
 if(value.diagnostics.length>LIMITS.DIAGNOSTICS){
  fail(CODES.LIMIT_EXCEEDED,path+'.diagnostics exceeds the '+LIMITS.DIAGNOSTICS+'-item limit');
 }
 for(let index=0;index<value.diagnostics.length;index+=1){
  validateDiagnostic(value.diagnostics[index],path+'.diagnostics['+index+']');
 }
 if(FINAL_OPERATION_STATUS.includes(value.status)&&value.cancellable){
  fail(CODES.INVALID_INPUT,path+' cannot stay cancellable after it has finished');
 }
 return value;
}

export function validateProvider(value,path='provider'){
 shape(value,path,['id','version','capabilities','unsupported','authorization','health'],['protocol']);
 identifier(value.id,path+'.id');
 /* A provider version is the version the provider stated. When nothing was
    advertised, or the advertisement could not be used, the descriptor carries
    null and an explicit protocol state rather than a version the host invented. */
 let protocol=null;
 if(has(value,'protocol')){
  protocol=shape(value.protocol,path+'.protocol',['state','version','reason']);
  choice(protocol.state,PROVIDER_PROTOCOL_STATES,path+'.protocol.state');
  if(protocol.version!==null&&(typeof protocol.version!=='string'||!SEMVER_PATTERN.test(protocol.version))){
   fail(CODES.INVALID_INPUT,path+'.protocol.version must be a major.minor.patch version or null');
  }
  text(protocol.reason,path+'.protocol.reason',LIMITS.MESSAGE);
  if(protocol.state==='compatible'){
   if(protocol.version===null)fail(CODES.INVALID_INPUT,path+'.protocol.version is required when compatible');
   if(value.version!==protocol.version)fail(CODES.INVALID_INPUT,path+'.version does not echo the negotiated protocol version');
  }else if(value.version!==null){
   fail(CODES.INVALID_INPUT,path+'.version must be null unless the provider protocol is compatible');
  }
 }else if(typeof value.version!=='string'||!SEMVER_PATTERN.test(value.version)){
  fail(CODES.INVALID_INPUT,path+'.version must be a major.minor.patch version');
 }
 if(!Array.isArray(value.capabilities))fail(CODES.INVALID_INPUT,path+'.capabilities must be a list');
 if(protocol!==null&&protocol.state!=='compatible'&&value.capabilities.length>0){
  fail(CODES.INVALID_INPUT,path+'.capabilities must be empty while the provider protocol is '+protocol.state);
 }
 if(value.capabilities.length>LIMITS.CAPABILITIES){
  fail(CODES.LIMIT_EXCEEDED,path+'.capabilities exceeds the '+LIMITS.CAPABILITIES+'-item limit');
 }
 for(let index=0;index<value.capabilities.length;index+=1){
  identifier(value.capabilities[index],path+'.capabilities['+index+']');
 }
 if(new Set(value.capabilities).size!==value.capabilities.length){
  fail(CODES.INVALID_INPUT,path+'.capabilities repeats a capability');
 }
 /* A provider states what it refuses. An unsupported capability without a
  reason is silence, and silence reads as support to whoever depends on it. */
 if(!Array.isArray(value.unsupported))fail(CODES.INVALID_INPUT,path+'.unsupported must be a list');
 if(value.unsupported.length>LIMITS.CAPABILITIES){
  fail(CODES.LIMIT_EXCEEDED,path+'.unsupported exceeds the '+LIMITS.CAPABILITIES+'-item limit');
 }
 const refused=new Set();
 for(let index=0;index<value.unsupported.length;index+=1){
  const entry=shape(value.unsupported[index],path+'.unsupported['+index+']',['capability','reason']);
  identifier(entry.capability,path+'.unsupported['+index+'].capability');
  text(entry.reason,path+'.unsupported['+index+'].reason',LIMITS.MESSAGE);
  if(value.capabilities.includes(entry.capability)){
   fail(CODES.INVALID_INPUT,path+' both offers and refuses the capability '+entry.capability);
  }
  if(refused.has(entry.capability))fail(CODES.INVALID_INPUT,path+'.unsupported repeats the capability '+entry.capability);
  refused.add(entry.capability);
 }
 const authorization=shape(value.authorization,path+'.authorization',['state','grantId']);
 choice(authorization.state,AUTHORIZATION_STATES,path+'.authorization.state');
 if(authorization.state==='granted'){
  validateGrant(authorization.grantId,path+'.authorization.grantId');
 }else if(authorization.grantId!==null){
  fail(CODES.INVALID_INPUT,path+'.authorization.grantId must be null unless access is granted');
 }
 choice(value.health,PROVIDER_HEALTH,path+'.health');
 return value;
}

export function validatePanel(value,path='panel'){
 shape(value,path,['id','version','layout']);
 identifier(value.id,path+'.id');
 integer(value.version,path+'.version');
 const layout=shape(value.layout,path+'.layout',['region','order','visible']);
 choice(layout.region,PANEL_REGIONS,path+'.layout.region');
 integer(layout.order,path+'.layout.order');
 boolean(layout.visible,path+'.layout.visible');
 return value;
}

export function validateSelection(value,path='selection'){
 shape(value,path,['workspaceId','projectId','entityId','entityType']);
 identifier(value.workspaceId,path+'.workspaceId');
 identifier(value.projectId,path+'.projectId');
 nullableIdentifier(value.entityId,path+'.entityId');
 choice(value.entityType,ENTITY_TYPES,path+'.entityType');
 if(value.entityType==='none'&&value.entityId!==null){
  fail(CODES.INVALID_INPUT,path+' must not name an entity while the type is none');
 }
 if(value.entityType!=='none'&&value.entityId===null){
  fail(CODES.INVALID_INPUT,path+' must name an entity of type '+value.entityType);
 }
 return value;
}

/* A saved perspective is versioned: its schema version is part of the document,
   so a perspective written by another version can be refused instead of being
   read with the wrong meanings. Panels are reused whole, so a perspective
   cannot introduce a layout field a panel validator would reject. */
export function validatePerspective(value,path='perspective'){
 shape(value,path,['id','name','schemaVersion','panels'],['activePanelId']);
 identifier(value.id,path+'.id');
 text(value.name,path+'.name',LIMITS.LABEL);
 if(value.schemaVersion!==PERSPECTIVE_VERSION){
  fail(CODES.UNSUPPORTED_VERSION,path+'.schemaVersion '+String(value.schemaVersion)+' is not perspective schema version '+PERSPECTIVE_VERSION);
 }
 if(!Array.isArray(value.panels))fail(CODES.INVALID_INPUT,path+'.panels must be a list');
 if(value.panels.length>LIMITS.KEYS)fail(CODES.LIMIT_EXCEEDED,path+'.panels exceeds the '+LIMITS.KEYS+'-panel limit');
 const held=new Set();
 for(let index=0;index<value.panels.length;index+=1){
  const panel=validatePanel(value.panels[index],path+'.panels['+index+']');
  if(held.has(panel.id))fail(CODES.INVALID_INPUT,path+'.panels repeats the panel '+panel.id);
  held.add(panel.id);
 }
 if(has(value,'activePanelId')&&value.activePanelId!==null){
  identifier(value.activePanelId,path+'.activePanelId');
  if(!held.has(value.activePanelId))fail(CODES.INVALID_INPUT,path+'.activePanelId names a panel the perspective does not hold');
 }
 return value;
}

/* A restored session is versioned at every level it contains: the restore
   schema, the perspective and the panels inside it. Each is checked, so a
   document from another version is refused whole instead of half applied. */
export function validateSessionRestore(value,path='restore'){
 shape(value,path,['schemaVersion','workspaceId','projectId','sessionGeneration','perspective'],['selection']);
 if(value.schemaVersion!==CONTRACT_VERSION){
  fail(CODES.UNSUPPORTED_VERSION,path+'.schemaVersion '+String(value.schemaVersion)+' is not restore schema version '+CONTRACT_VERSION);
 }
 identifier(value.workspaceId,path+'.workspaceId');
 nullableIdentifier(value.projectId,path+'.projectId');
 integer(value.sessionGeneration,path+'.sessionGeneration');
 validatePerspective(value.perspective,path+'.perspective');
 if(has(value,'selection')&&value.selection!==null){
  if(value.projectId===null)fail(CODES.INVALID_INPUT,path+'.selection needs a project to address');
  validateSelection(value.selection,path+'.selection');
  if(value.selection.workspaceId!==value.workspaceId)fail(CODES.INVALID_INPUT,path+'.selection addresses another workspace');
  if(value.selection.projectId!==value.projectId)fail(CODES.INVALID_INPUT,path+'.selection addresses another project');
 }
 return value;
}

export function validateRequest(value,path='request'){
 shape(value,path,['protocolVersion','requestId','workspaceId','projectId','sessionGeneration','payload'],['expectedRevision']);
 if(value.protocolVersion!==PROTOCOL_VERSION){
  fail(CODES.UNSUPPORTED_VERSION,path+'.protocolVersion '+String(value.protocolVersion)+' is not protocol version '+PROTOCOL_VERSION);
 }
 identifier(value.requestId,path+'.requestId');
 nullableIdentifier(value.workspaceId,path+'.workspaceId');
 nullableIdentifier(value.projectId,path+'.projectId');
 integer(value.sessionGeneration,path+'.sessionGeneration');
 if(has(value,'expectedRevision'))integer(value.expectedRevision,path+'.expectedRevision');
 validateBoundedJson(value.payload,path+'.payload');
 return value;
}

export function validatePayload(method,payload,path='payload'){
 const schema=has(PAYLOAD_SCHEMAS,method)?PAYLOAD_SCHEMAS[method]:null;
 if(!schema)fail(CODES.UNKNOWN_IDENTIFIER,path+' names an unknown method '+String(method));
 validateBoundedJson(payload,path);
 shape(payload,path,schema.required,schema.optional);
 switch(method){
  case IPC.CHOOSE_PROJECT:
  case IPC.CHOOSE_WORKSPACE:
   break;
  case IPC.READ_GRANTED_PROJECT:
   validateGrant(payload.grant,path+'.grant');
   break;
  case IPC.SAVE_PROJECT:
   validateDocument(payload.document,path+'.document');
   break;
  case IPC.EXPORT_PROJECT:
   if(has(payload,'format'))choice(payload.format,EXPORT_FORMATS,path+'.format');
   break;
  case IPC.LIST_RESOURCES:
   if(has(payload,'type'))choice(payload.type,RESOURCE_TYPES,path+'.type');
   break;
  case IPC.READ_RESOURCE:
   identifier(payload.resourceId,path+'.resourceId');
   break;
  case IPC.CANCEL_OPERATION:
  case IPC.SUBSCRIBE_OPERATION:
   identifier(payload.operationId,path+'.operationId');
   break;
  case IPC.UNSUBSCRIBE_OPERATION:
   identifier(payload.subscription,path+'.subscription');
   break;
  case IPC.PROVIDER_CAPABILITIES:
   identifier(payload.providerId,path+'.providerId');
   break;
  case IPC.START_OPERATION:
   identifier(payload.kind,path+'.kind');
   if(has(payload,'input')&&payload.input!==null){
    if(!isPlainObject(payload.input))fail(CODES.INVALID_INPUT,path+'.input must be null or a plain object');
   }
   break;
  default:
   fail(CODES.UNKNOWN_IDENTIFIER,path+' names an unknown method '+String(method));
 }
 return payload;
}

/* The envelope itself carries no method name, so the frame does. That keeps a
   request byte-identical across transports while still being closed. */
export function validateInvocation(value,path='invocation'){
 shape(value,path,['method','request']);
 choice(value.method,IPC_METHODS,path+'.method',CODES.UNKNOWN_IDENTIFIER);
 validateRequest(value.request,path+'.request');
 validatePayload(value.method,value.request.payload,path+'.request.payload');
 if(value.method===IPC.SAVE_PROJECT&&!has(value.request,'expectedRevision')){
  fail(CODES.INVALID_INPUT,path+' must carry expectedRevision when saving a project');
 }
 return value;
}

/* A successful result is as closed as a request. Cancellation returns both the
   operation and the host outcome, so a renderer cannot report a cancel the
   host refused. */
export function validateResult(method,data,path='result'){
 const schema=has(PAYLOAD_SCHEMAS,method)?PAYLOAD_SCHEMAS[method]:null;
 if(!schema)fail(CODES.UNKNOWN_IDENTIFIER,path+' names an unknown method '+String(method));
 validateBoundedJson(data,path);
 shape(data,path,schema.result.required,schema.result.optional);
 switch(method){
  case IPC.CHOOSE_PROJECT:
   validateGrant(data.grant,path+'.grant');
   identifier(data.projectId,path+'.projectId');
   break;
  case IPC.CHOOSE_WORKSPACE:
   validateGrant(data.grant,path+'.grant');
   identifier(data.workspaceId,path+'.workspaceId');
   break;
  case IPC.READ_GRANTED_PROJECT:
   if(!isPlainObject(data.project))fail(CODES.INVALID_INPUT,path+'.project must be a plain object');
   integer(data.revision,path+'.revision');
   break;
  case IPC.SAVE_PROJECT:
   integer(data.revision,path+'.revision');
   integer(data.historyRetained,path+'.historyRetained',1);
   if(data.historyRetained>LIMITS.HISTORY){
    fail(CODES.INVALID_INPUT,path+'.historyRetained exceeds the '+LIMITS.HISTORY+'-revision history bound');
   }
   break;
  case IPC.EXPORT_PROJECT:
   fileName(data.name,path+'.name');
   integer(data.revision,path+'.revision');
   choice(data.format,EXPORT_FORMATS,path+'.format');
   break;
  case IPC.LIST_RESOURCES:
   if(!Array.isArray(data.resources))fail(CODES.INVALID_INPUT,path+'.resources must be a list');
   if(data.resources.length>LIMITS.ARRAY)fail(CODES.LIMIT_EXCEEDED,path+'.resources exceeds the '+LIMITS.ARRAY+'-item limit');
   for(let index=0;index<data.resources.length;index+=1){
    validateResource(data.resources[index],path+'.resources['+index+']');
   }
   break;
  case IPC.READ_RESOURCE:
   validateResource(data.resource,path+'.resource');
   break;
  case IPC.PROVIDER_CAPABILITIES:
   validateProvider(data.provider,path+'.provider');
   break;
  case IPC.START_OPERATION:
   validateOperation(data.operation,path+'.operation');
   break;
  case IPC.CANCEL_OPERATION:
   validateOperation(data.operation,path+'.operation');
   shape(data.outcome,path+'.outcome',['cancelled','reason','status']);
   boolean(data.outcome.cancelled,path+'.outcome.cancelled');
   choice(data.outcome.reason,CANCELLATION_REASONS,path+'.outcome.reason');
   choice(data.outcome.status,OPERATION_STATUS,path+'.outcome.status');
   /* Four consistency rules, so an outcome cannot describe a different
    operation than the one beside it, cannot claim a cancellation the
    operation does not show, and cannot call a request achieved. */
   if(data.outcome.status!==data.operation.status){
    fail(CODES.INVALID_INPUT,path+'.outcome.status does not echo the operation status');
   }
   const cancelledState=data.operation.status==='cancelled';
   if(data.outcome.cancelled!==cancelledState){
    fail(CODES.INVALID_INPUT,data.outcome.cancelled
     ?path+' reports a cancellation the operation does not show'
     :path+' reports an uncancelled outcome for an operation already cancelled');
   }
   if(data.outcome.reason==='operation-finished'&&!FINAL_OPERATION_STATUS.includes(data.operation.status)){
    fail(CODES.INVALID_INPUT,path+'.outcome claims the operation finished while it is '+data.operation.status);
   }
   if(data.outcome.reason==='cancellation-requested'&&FINAL_OPERATION_STATUS.includes(data.operation.status)&&!cancelledState){
    fail(CODES.INVALID_INPUT,path+'.outcome reports an accepted cancellation for an operation that already finished as '+data.operation.status);
   }
   if(data.outcome.reason==='not-cancellable'&&(data.operation.cancellable||FINAL_OPERATION_STATUS.includes(data.operation.status))){
    fail(CODES.INVALID_INPUT,path+'.outcome claims a non-cancellable request while the operation is '+data.operation.status);
   }
   break;
  case IPC.SUBSCRIBE_OPERATION:
   identifier(data.subscription,path+'.subscription');
   break;
  case IPC.UNSUBSCRIBE_OPERATION:
   identifier(data.subscription,path+'.subscription');
   if(data.removed!==true){
    fail(CODES.INVALID_INPUT,path+'.removed must be true: a host that cannot end the subscription answers with an error, not a success that keeps pushing');
   }
   break;
  default:
   fail(CODES.UNKNOWN_IDENTIFIER,path+' names an unknown method '+String(method));
 }
 return data;
}

export function okResult(method,request,data){
 validateResult(method,data);
 return okResponse(request,data);
}

function clone(value){
 if(Array.isArray(value))return value.map(clone);
 if(value!==null&&typeof value==='object'){
  const copy={};
  for(const key of Object.keys(value))copy[key]=clone(value[key]);
  return copy;
 }
 return value;
}

function deepFreeze(value){
 if(value!==null&&typeof value==='object'){
  for(const key of Object.keys(value))deepFreeze(value[key]);
  Object.freeze(value);
 }
 return value;
}

const frozen=value=>deepFreeze(clone(value));

export function createCommand(command){
 validateCommand(command);
 return frozen(command);
}

export function createResource(resource){
 validateResource(resource);
 return frozen(resource);
}

export function createOperation(operation){
 validateOperation(operation);
 return frozen(operation);
}

export function createProvider(provider){
 validateProvider(provider);
 return frozen(provider);
}

export function createPanel(panel){
 validatePanel(panel);
 return frozen(panel);
}

export function createSelection(selection){
 validateSelection(selection);
 return frozen(selection);
}

export function createDiagnostic(diagnostic){
 validateDiagnostic(diagnostic);
 return frozen(diagnostic);
}

export function createPerspective(perspective){
 validatePerspective(perspective);
 return frozen(perspective);
}

/* A restore returns a frozen copy only after every version inside it was
   admitted, so an older or newer document never reaches a renderer half
   applied. */
export function restoreSession(restore){
 validateSessionRestore(restore);
 return frozen(restore);
}

/* An operation update may repeat identity, but it may not rewrite it, and the
   sequence advances by exactly one so a consumer can drop a stale update. */
export function advanceOperation(previous,changes){
 validateOperation(previous,'operation');
 if(!isPlainObject(changes))fail(CODES.INVALID_INPUT,'operation changes must be a plain object');
 for(const key of ['id','workspaceId','projectId','sessionGeneration']){
  if(has(changes,key)&&changes[key]!==previous[key]){
   fail(CODES.CONFLICT,'operation '+key+' cannot change between updates');
  }
 }
 /* A terminal status is final. An operation that succeeded may not be walked
  back to running, so no consumer can show progress after completion. */
 if(FINAL_OPERATION_STATUS.includes(previous.status)&&has(changes,'status')&&changes.status!==previous.status){
  fail(CODES.CONFLICT,'operation is '+previous.status+' and cannot return to '+String(changes.status));
 }
 const next={};
 for(const key of Object.keys(previous))next[key]=previous[key];
 for(const key of Object.keys(changes))next[key]=changes[key];
 next.sequence=previous.sequence+1;
 return createOperation(next);
}

// Bounded, single-use operation coordinator. The adapter owns real work
// and process isolation. A request to cancel is not a cancellation verdict;
// a deadline is failure, and late settlement only clears the cleanup flag.
// The dedicated sustained native profile permits a four-hour operator deadline.
// Host routing retains the 1800-second limit for all other profiles.
export const MAX_OPERATION_TIMEOUT_MS=14410000;
export function createOperationRunner(initial,adapter,{timeoutMs=120000,maxSubscribers=64}={}){
 let operation=createOperation(initial);
 if(operation.status!=='queued'||operation.sequence!==0)fail(CODES.INVALID_INPUT,'Runner requires a new queued operation');
 if(!adapter||typeof adapter.run!=='function'||typeof adapter.cancel!=='function')fail(CODES.INVALID_INPUT,'Adapter run and cancel functions required');
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>MAX_OPERATION_TIMEOUT_MS)fail(CODES.INVALID_INPUT,'Invalid operation timeout');
 if(!Number.isSafeInteger(maxSubscribers)||maxSubscribers<1||maxSubscribers>LIMITS.CAPABILITIES)fail(CODES.INVALID_INPUT,'Invalid subscriber limit');
 let timer=null,settled=true,cancelRequested=false,deadline=false,resolveCompletion=null;
 const listeners=new Set();
 const observe=()=>Object.freeze({operation,cleanupPending:!settled,cancelRequested});
 function publish(){
  const snapshot=observe();
  for(const listener of [...listeners]){try{listener(snapshot)}catch{/* observers cannot alter work */}}
 }
 function diagnostic(code,message){
  return createDiagnostic({severity:'error',code,message,resourceId:null,location:null,providerId:null,operationId:operation.id});
 }
 function failure(code,message){
  return {status:'failed',diagnostics:[...operation.diagnostics.slice(-(LIMITS.DIAGNOSTICS-1)),diagnostic(code,message)]};
 }
 function finish(changes){
  operation=advanceOperation(operation,{...changes,cancellable:false});
  if(timer!==null){clearTimeout(timer);timer=null}
  const complete=resolveCompletion;resolveCompletion=null;
  publish();complete?.(observe());
 }
 function reportProgress(progress){
  if(operation.status!=='running')return false;
  if(operation.progress!==null&&progress!==null&&
   (progress.total!==operation.progress.total||progress.completed<operation.progress.completed)){
   fail(CODES.CONFLICT,'Operation progress must not regress or change its declared total');
  }
  if(operation.progress!==null&&progress===null)fail(CODES.CONFLICT,'Known operation progress cannot become unknown');
  operation=advanceOperation(operation,{progress});publish();return true;
 }
 function settle(result,failed=false){
  settled=true;
  if(deadline){publish();return}
  if(failed){finish(failure('operation.adapter-failed','Adapter execution failed'));return}
  try{
   shape(result,'adapter result',['status'],['progress','diagnostics']);
   choice(result.status,FINAL_OPERATION_STATUS,'adapter result.status');
   const changes={status:result.status};
   if(has(result,'progress')){
    if(operation.progress!==null&&(result.progress===null||result.progress.total!==operation.progress.total||result.progress.completed<operation.progress.completed))fail(CODES.CONFLICT,'Terminal progress regressed');
    changes.progress=result.progress;
   }
   if(has(result,'diagnostics'))changes.diagnostics=result.diagnostics;
   finish(changes);
  }catch{finish(failure('operation.invalid-result','Adapter returned an invalid terminal result'))}
 }
 function requestAdapterCancellation(){
  if(cancelRequested)return true;
  if(adapter.cancel()!==true)return false;
  cancelRequested=true;return true;
 }
 function start(){
  if(operation.status!=='queued')fail(CODES.CONFLICT,'Operation is single-use');
  operation=advanceOperation(operation,{status:'running'});settled=false;
  const completion=new Promise(resolve=>{resolveCompletion=resolve});
  timer=setTimeout(()=>{
   deadline=true;
   // Mandatory cleanup request is separate from user-facing cancellability.
   // The adapter may refuse; cleanup remains pending until it settles.
   try{requestAdapterCancellation()}catch{/* failure and pending cleanup remain visible */}
   finish(failure('operation.timeout','Operation exceeded its deadline; cleanup may still be pending'));
  },timeoutMs);
  try{
   const pending=adapter.run({reportProgress});
   publish();
   Promise.resolve(pending).then(result=>settle(result),()=>settle(null,true));
  }catch{settle(null,true)}
  return completion;
 }
 function requestCancel(){
  const outcome=cancellationOutcome(operation);
  if(outcome.reason!=='cancellation-requested')return outcome;
  if(operation.status==='queued'){
   cancelRequested=true;finish({status:'cancelled'});return cancellationOutcome(operation);
  }
  if(!requestAdapterCancellation())fail(CODES.CONFLICT,'Adapter refused cancellation');
  publish();return cancellationOutcome(operation);
 }
 function subscribe(listener){
  if(typeof listener!=='function')fail(CODES.INVALID_INPUT,'Operation listener must be a function');
  if(!listeners.has(listener)&&listeners.size>=maxSubscribers)fail(CODES.LIMIT_EXCEEDED,'Operation subscriber limit exceeded');
  listeners.add(listener);return()=>listeners.delete(listener);
 }
 return Object.freeze({observe,start,requestCancel,subscribe});
}

// Composition registry contains presentation metadata only. Trusted modules
// retain their own renderers and domain logic; requirements are negotiated,
// never inferred from a perspective label or granted by this registry.
export function createPerspectiveCatalog(entries){
 if(!Array.isArray(entries)||entries.length>LIMITS.CAPABILITIES)fail(CODES.INVALID_INPUT,'Invalid perspective catalog');
 const byId=new Map();
 function capabilityList(value,path){
  if(!Array.isArray(value)||value.length>LIMITS.CAPABILITIES)fail(CODES.INVALID_INPUT,path+' must be a bounded list');
  for(const item of value)identifier(item,path);
  if(new Set(value).size!==value.length)fail(CODES.CONFLICT,path+' contains duplicates');
  return value;
 }
 for(const entry of entries){
  shape(entry,'perspective entry',['perspective','owner','requires']);
  validatePerspective(entry.perspective);identifier(entry.owner,'perspective owner');
  capabilityList(entry.requires,'perspective capabilities');
  if(byId.has(entry.perspective.id))fail(CODES.CONFLICT,'Duplicate perspective '+entry.perspective.id);
  byId.set(entry.perspective.id,frozen(entry));
 }
 function list(capabilities){
  const available=new Set(capabilityList(capabilities,'available capabilities'));
  return Object.freeze([...byId.values()].map(entry=>{
   const missing=entry.requires.filter(capability=>!available.has(capability));
   return frozen({...entry,availability:{enabled:missing.length===0,reason:missing.length?'Missing capabilities: '+missing.join(', '):null}});
  }));
 }
 function select(id,capabilities){
  identifier(id,'perspective id');
  const entry=list(capabilities).find(item=>item.perspective.id===id);
  if(!entry)fail(CODES.UNKNOWN_IDENTIFIER,'Unknown perspective '+id);
  if(!entry.availability.enabled)fail(CODES.CONFLICT,entry.availability.reason);
  return entry.perspective;
 }
 return Object.freeze({list,select});
}

export function createRequest(method,fields){
 if(!IPC_METHODS.includes(method)){
  fail(CODES.UNKNOWN_IDENTIFIER,'method '+String(method)+' is not an admitted native method');
 }
 const input=fields||{};
 validatePayload(method,input.payload);
 const request={
  protocolVersion:PROTOCOL_VERSION,
  requestId:input.requestId,
  workspaceId:input.workspaceId===undefined?null:input.workspaceId,
  projectId:input.projectId===undefined?null:input.projectId,
  sessionGeneration:input.sessionGeneration===undefined?0:input.sessionGeneration,
  payload:input.payload,
 };
 if(input.expectedRevision!==undefined)request.expectedRevision=input.expectedRevision;
 validateRequest(request);
 if(method===IPC.SAVE_PROJECT&&request.expectedRevision===undefined){
  fail(CODES.INVALID_INPUT,'saveProject requires expectedRevision');
 }
 return frozen(request);
}

export function okResponse(request,data){
 validateRequest(request);
 const response={
  protocolVersion:PROTOCOL_VERSION,
  requestId:request.requestId,
  workspaceId:request.workspaceId,
  projectId:request.projectId,
  sessionGeneration:request.sessionGeneration,
  ok:true,
  data:data===undefined?null:data,
 };
 validateResponse(response);
 return frozen(response);
}

/* The error is either a StudioError, any other Error, or an already resolved
   {code,message} descriptor such as the one errorFromCaught builds below. A
   catalogued code always survives, so a resolved code is never flattened to
   internal; a blank or missing message falls back to a stable sentence instead
   of reaching the response validator as text. */
export function errorResponse(request,error){
 validateRequest(request);
 const record=error!==null&&typeof error==='object';
 const code=isStudioError(error)?error.code:record&&ERROR_CODES.includes(error.code)?error.code:CODES.INTERNAL;
 const raw=record?error.message:String(error??'Operation failed');
 const message=typeof raw==='string'&&raw.trim()?raw.slice(0,LIMITS.MESSAGE):'Operation failed';
 const body={
  protocolVersion:PROTOCOL_VERSION,
  requestId:request.requestId,
  workspaceId:request.workspaceId,
  projectId:request.projectId,
  sessionGeneration:request.sessionGeneration,
  ok:false,
  error:{code,message},
 };
 if(record&&error.details!==undefined&&error.details!==null)body.error.details=error.details;
 validateResponse(body);
 return frozen(body);
}

/* A caught failure becomes a response with the stable code of the failure.
   Only the message is carried, and only up to the documented limit. The
   descriptor shape is deliberate: errorResponse preserves a catalogued code. */
export function errorFromCaught(request,caught){
 const message=caught instanceof Error&&typeof caught.message==='string'&&caught.message.trim()
  ?caught.message.slice(0,LIMITS.MESSAGE)
  :'Operation failed';
 return errorResponse(request,{code:codeOf(caught),message});
}

export function validateResponse(value,path='response'){
 shape(value,path,['protocolVersion','requestId','workspaceId','projectId','sessionGeneration','ok'],['data','error']);
 if(value.protocolVersion!==PROTOCOL_VERSION){
  fail(CODES.UNSUPPORTED_VERSION,path+'.protocolVersion '+String(value.protocolVersion)+' is not protocol version '+PROTOCOL_VERSION);
 }
 identifier(value.requestId,path+'.requestId');
 nullableIdentifier(value.workspaceId,path+'.workspaceId');
 nullableIdentifier(value.projectId,path+'.projectId');
 integer(value.sessionGeneration,path+'.sessionGeneration');
 boolean(value.ok,path+'.ok');
 if(value.ok){
  if(!has(value,'data'))fail(CODES.INVALID_INPUT,path+' reports success without data');
  if(has(value,'error'))fail(CODES.INVALID_INPUT,path+' reports success and an error together');
  validateBoundedJson(value.data,path+'.data');
  return value;
 }
 if(has(value,'data'))fail(CODES.INVALID_INPUT,path+' reports failure and still carries data');
 const error=shape(value.error,path+'.error',['code','message'],['details']);
 choice(error.code,ERROR_CODES,path+'.error.code');
 text(error.message,path+'.error.message',LIMITS.MESSAGE);
 if(has(error,'details')&&error.details!==null)validateBoundedJson(error.details,path+'.error.details');
 return value;
}

/* A response is only usable if it echoes the identity it answers. */
export function assertEcho(request,response){
 validateRequest(request);
 validateResponse(response);
 if(response.protocolVersion!==request.protocolVersion){
  fail(CODES.CONFLICT,'response protocolVersion does not echo the request');
 }
 for(const key of ['requestId','workspaceId','projectId','sessionGeneration']){
  if(response[key]!==request[key])fail(CODES.CONFLICT,'response '+key+' does not echo the request');
 }
 return response;
}

/* Cancellation is reported as a request, never as an achieved state. An
   accepted request leaves the operation running until the host reports it
   cancelled, and only an operation the host really cancelled says so. */
export function cancellationOutcome(operation,path='operation'){
 validateOperation(operation,path);
 if(FINAL_OPERATION_STATUS.includes(operation.status)){
  return Object.freeze({cancelled:operation.status==='cancelled',reason:'operation-finished',status:operation.status});
 }
 if(!operation.cancellable){
  return Object.freeze({cancelled:false,reason:'not-cancellable',status:operation.status});
 }
 return Object.freeze({cancelled:false,reason:'cancellation-requested',status:operation.status});
}

/* Workspace roles describe who is looking at the project, not what they may
   do. Authorization stays with the host and its grants. */
export function rolePresentation(role){
 choice(role,WORKSPACE_ROLES,'role');
 return Object.freeze({
  role,
  label:ROLE_LABELS[role],
  note:'Presentation only: authorization is decided by the host from a grant, never from this label.',
 });
}

// Versioned execution routing and event contracts. Provider identity and
// mode identify a requested source, not proof of actual execution.
export const EXECUTION_VERSION=1;
export const EXECUTION_MODES=Object.freeze(['synthetic','recorded','native-host','emulated']);
export const EXECUTION_STATES=Object.freeze(['ready','running','paused','stopped','completed','failed','cancelled']);
export const EXECUTION_ACTIONS=Object.freeze(['run','pause','stop','reset','step','observe']);
export const EXECUTION_EVENT_TYPES=Object.freeze(['lifecycle','signal','diagnostic','evidence','command']);
const executionCapabilities=Object.freeze({run:['run','run-batch'],pause:['pause'],stop:['stop','cancel'],reset:['reset'],step:['step'],observe:['observe']});
function executionVersion(value,path){
 if(value!==EXECUTION_VERSION)fail(CODES.UNSUPPORTED_VERSION,path+' must be execution version '+EXECUTION_VERSION);
}
function safeCounter(value,path){
 integer(value,path);
 if(!Number.isSafeInteger(value))fail(CODES.LIMIT_EXCEEDED,path+' exceeds the safe integer range');
}
export function createExecutionIdentity(value){
 shape(value,'identity',['version','workspaceId','projectId','sessionGeneration','sessionId','providerId','mode']);
 executionVersion(value.version,'identity.version');
 for(const field of ['workspaceId','projectId','sessionId','providerId'])identifier(value[field],'identity.'+field);
 safeCounter(value.sessionGeneration,'identity.sessionGeneration');
 choice(value.mode,EXECUTION_MODES,'identity.mode');
 return frozen(value);
}
export function createExecutionProvider(value){
 shape(value,'executionProvider',['version','mode','descriptor']);
 executionVersion(value.version,'executionProvider.version');
 choice(value.mode,EXECUTION_MODES,'executionProvider.mode');
 validateProvider(value.descriptor);
 return frozen(value);
}
// Exact selection: no fallback to another mode or provider.
export function selectExecutionProvider(identity,providers){
 const selected=createExecutionIdentity(identity);
 if(!Array.isArray(providers)||providers.length>LIMITS.CAPABILITIES)fail(CODES.INVALID_INPUT,'Invalid provider registry');
 const matches=providers.map(createExecutionProvider).filter(p=>p.descriptor.id===selected.providerId);
 if(matches.length!==1)fail(CODES.CONFLICT,'Requested provider is absent or ambiguous: '+selected.providerId);
 if(matches[0].mode!==selected.mode)fail(CODES.CONFLICT,'Requested execution mode does not match provider');
 return matches[0];
}
export function executionAvailability(identity,provider,action,state){
 const selected=selectExecutionProvider(identity,[provider]);
 choice(action,EXECUTION_ACTIONS,'action');
 choice(state,EXECUTION_STATES,'state');
 const descriptor=selected.descriptor;
 const deny=reason=>Object.freeze({enabled:false,reason,capability:null});
 if(descriptor.health==='unavailable')return deny('Provider is unavailable');
 if(descriptor.authorization.state==='denied')return deny('Provider authorization denied');
 if((selected.mode==='native-host'||selected.mode==='emulated')&&descriptor.authorization.state!=='granted')return deny('Host authorization required');
 const permitted={run:['ready','paused','stopped'],pause:['running'],stop:['running','paused'],reset:['ready','paused','stopped','completed','failed','cancelled'],step:['ready','paused','stopped'],observe:EXECUTION_STATES};
 if(!permitted[action].includes(state))return deny('Operation unavailable while '+state);
 // Batch/import are not resume or arbitrary interactive control.
 const candidates=action==='run'&&state!=='ready'?['run']:
  action==='run'&&selected.mode==='recorded'?['import-recorded','run']:executionCapabilities[action];
 const capability=candidates.find(c=>descriptor.capabilities.includes(c));
 if(!capability){
  const refusal=descriptor.unsupported.find(x=>candidates.includes(x.capability));
  return deny(refusal?.reason??'Provider does not advertise '+action);
 }
 return Object.freeze({enabled:true,reason:null,capability});
}
// Routing input, not authorization. The host resolves a trusted allowlist
// profile and checks its own active project, grant and capabilities.
export function createExecutionRequest(value){
 shape(value,'executionRequest',['version','identity','profileId','action']);
 executionVersion(value.version,'executionRequest.version');
 createExecutionIdentity(value.identity);
 identifier(value.profileId,'executionRequest.profileId');
 choice(value.action,EXECUTION_ACTIONS,'executionRequest.action');
 return frozen(value);
}
export function createExecutionEvent(value){
 shape(value,'executionEvent',['version','identity','sequence','timestamp','type','payload']);
 executionVersion(value.version,'executionEvent.version');
 createExecutionIdentity(value.identity);
 safeCounter(value.sequence,'executionEvent.sequence');
 shape(value.timestamp,'executionEvent.timestamp',['clockDomain','timeMs']);
 identifier(value.timestamp.clockDomain,'executionEvent.timestamp.clockDomain');
 safeCounter(value.timestamp.timeMs,'executionEvent.timestamp.timeMs');
 choice(value.type,EXECUTION_EVENT_TYPES,'executionEvent.type');
 validateBoundedJson(value.payload,'executionEvent.payload');
 return frozen(value);
}
// Sequence starts at zero per session. Time is monotonic per named clock
// domain; different clock domains are not directly comparable.
export function createExecutionCursor(identity){
 const expected=createExecutionIdentity(identity);
 let next=0;
 const clocks=new Map();
 return Object.freeze({
  accept(value){
   const event=createExecutionEvent(value);
   for(const field of Object.keys(expected)){
    if(event.identity[field]!==expected[field])fail(CODES.CONFLICT,'Execution event identity mismatch: '+field);
   }
   if(event.sequence!==next)fail(CODES.CONFLICT,'Expected execution sequence '+next);
   const domain=event.timestamp.clockDomain,time=event.timestamp.timeMs;
   if(clocks.has(domain)&&time<clocks.get(domain))fail(CODES.CONFLICT,'Execution clock moved backwards: '+domain);
   if(!clocks.has(domain)&&clocks.size>=LIMITS.CAPABILITIES)fail(CODES.LIMIT_EXCEEDED,'Too many execution clock domains');
   if(next===Number.MAX_SAFE_INTEGER)fail(CODES.LIMIT_EXCEEDED,'Execution sequence exhausted');
   clocks.set(domain,time);next+=1;
   return event;
  },
  get nextSequence(){return next}
 });
}

/* Scoped host metrics from the sustained native recorder, never ECU/GPU use. */
export function validateSustainedHostUsage(value){
 const exact=(v,keys)=>isPlainObject(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 if(!exact(value,['scope','peak_rss_scope','ecu_resources','gpu_resources','supervisor','reaped_children'])||
  value.scope!=='LINUX_HOST_SUPERVISOR_AND_REAPED_CHILDREN'||value.peak_rss_scope!=='PROCESS_LIFETIME_HIGH_WATER_NOT_AGGREGATE'||
  value.ecu_resources!=='NOT MEASURED'||value.gpu_resources!=='NOT MEASURED')fail(CODES.INVALID_INPUT,'Invalid sustained host resource scope');
 for(const k of ['supervisor','reaped_children']){
  const v=value[k];
  if(!exact(v,['user_s','system_s','peak_rss_kib','major_faults','minor_faults'])||
   !['user_s','system_s'].every(n=>typeof v[n]==='number'&&Number.isFinite(v[n])&&v[n]>=0)||
   !['peak_rss_kib','major_faults','minor_faults'].every(n=>Number.isSafeInteger(v[n])&&v[n]>=0))fail(CODES.INVALID_INPUT,'Invalid sustained host resource counters');
 }
 return value;
}

/* Producer-side monotonic evidence. Scope is not physical timing or a verdict. */
export function validateGrantHostTiming(value,count,wallWindow){
 const keys=['scope','clock','grants','elapsed_ns','max_grant_interval_ns','sha256','physical_timing'];
 if(!isPlainObject(value)||Object.keys(value).length!==keys.length||!keys.every(k=>Object.hasOwn(value,k))||
  value.scope!=='AFTER_ECU_READY_TO_FINAL_COMMITTED_GRANT'||value.clock!=='HOST_MONOTONIC_NS'||
  !Number.isSafeInteger(count)||count<1||count>3600||value.grants!==count||
  !Number.isSafeInteger(value.elapsed_ns)||value.elapsed_ns<count||value.elapsed_ns>14400e9||
  !Number.isSafeInteger(value.max_grant_interval_ns)||value.max_grant_interval_ns<Math.ceil(value.elapsed_ns/count)||value.max_grant_interval_ns>value.elapsed_ns||
  typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)||value.physical_timing!=='NOT ASSERTED')
  fail(CODES.INVALID_INPUT,'Invalid producer grant host timing');
 if(wallWindow!==undefined&&wallWindow!==(count===3600?(value.elapsed_ns>=3600e9?'PASS_SCOPED':'INSUFFICIENT_DURATION'):'NOT RUN'))
  fail(CODES.INVALID_INPUT,'Invalid one-hour wall-clock window');
 return value;
}

/* Provisional build checkpoints never grant execution or recovery authority. */
export function validateProjectBuildProgress(value,sourceRevision,topologySha256,mode,expectedIds=null){
 const reject=()=>{throw Error('Invalid project build checkpoint')};
 const closed=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._/-]{0,95}$/.test(v);
 const modes={HOST_COMPOSITION:[3,'GENERATED_NOT_BUILT'],ZEPHYR_BUILD:[4,'BUILT_NOT_EXECUTED'],PER_ECU_RENODE:[5,'EMULATED_PASS_SCOPED']};
 if(!closed(value,['schema','source_commit','topology_sha256','sequence','mode','total_nodes','phase','current_node','completed','acceptance'])||
  value.schema!=='zarc.distributed-build-progress/1'||! /^[a-f0-9]{40}$/.test(sourceRevision)||! /^[a-f0-9]{64}$/.test(topologySha256)||
  value.source_commit!==sourceRevision||value.topology_sha256!==topologySha256||value.mode!==mode||!Object.hasOwn(modes,mode)||value.acceptance!=='NOT RUN')reject();
 const n=value.total_nodes,c=value.completed,[steps,firmware]=modes[mode];
 if(!Number.isSafeInteger(n)||n<1||n>128||!Array.isArray(c)||c.length>n||
  c.some((v,i)=>!closed(v,['id','firmware','start'])||!id(v.id)||v.firmware!==firmware||!['READY','UNAVAILABLE','EMPTY'].includes(v.start)||(i>0&&c[i-1].id>=v.id)))reject();
 if(expectedIds!==null&&(!Array.isArray(expectedIds)||expectedIds.length!==n||expectedIds.some((v,i)=>!id(v)||(i>0&&expectedIds[i-1]>=v))||c.some((v,i)=>v.id!==expectedIds[i])))reject();
 let seq;
 if(value.phase==='PREPARING'){if(c.length||value.current_node!==null)reject();seq=1}
 else if(value.phase==='NODE_COMPLETED'){if(!c.length||value.current_node!==null)reject();seq=1+c.length*steps}
 else if(value.phase==='VERIFYING'){if(c.length!==n||value.current_node!==null)reject();seq=2+n*steps}
 else{
  const offset={GENERATING:1,HOST_VALIDATED:2,FIRMWARE_BUILT:3,TARGET_EMULATED:4}[value.phase];
  if(!Number.isSafeInteger(offset)||offset>=steps||c.length>=n||!id(value.current_node)||(c.length&&c.at(-1).id>=value.current_node)||(expectedIds!==null&&value.current_node!==expectedIds[c.length]))reject();
  seq=1+c.length*steps+offset;
 }
 if(value.sequence!==seq)reject();
 return value;
}

/* Scoped host batch counters. CPU time / wall window is an average host
   core-equivalent ratio, never a per-core, ECU or scheduler measurement. */
export function validateNativeBatchHostUsage(value){
 const counts=['user_us','system_us','minor_faults','major_faults','voluntary_switches','involuntary_switches'];
 const keys=['schema','scope','clock','elapsed_ns',...counts,'acceptance'];
 if(!isPlainObject(value)||Object.keys(value).length!==keys.length||!keys.every(k=>Object.hasOwn(value,k))||
  value.schema!=='zarc-studio.native-batch-host-usage/1'||value.scope!=='LINUX_REAPED_CHILDREN_DURING_SINGLE_NATIVE_INVOCATION'||
  value.clock!=='HOST_MONOTONIC_NS'||value.acceptance!=='NOT RUN'||!Number.isSafeInteger(value.elapsed_ns)||
  value.elapsed_ns<=0||value.elapsed_ns>1810e9||!counts.every(k=>Number.isSafeInteger(value[k])&&value[k]>=0))
  fail(CODES.INVALID_INPUT,'Invalid native batch host resource counters');
 return value;
}

// Fixed reference campaign projection. Logical fixture values are not
// physical thermal/speed measurements. Local datagrams are not wire frames.
const referenceNetworks=Object.freeze(['front-left','front-right','rear-left','rear-right','backbone']);
const referenceExact=(v,keys)=>isPlainObject(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const referenceInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const referenceName=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v);
const referenceDigest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const referenceNeed=(ok,msg)=>{if(!ok)fail(CODES.INVALID_INPUT,msg);};
export function validateReferenceHostFrame(value,index,socket){
 const keys=['sequence','logical_ms','clockBasis','fixtureFaults','fixtureTemperature','fixtureGatewayHealth','fixtureSpeed','fixtureSoc','localHopCounts'];
 referenceNeed(referenceExact(value,keys)&&referenceInt(index,0,23)&&value.sequence===index&&value.logical_ms===(index+1)*100&&
  value.clockBasis==='reference-graph-logical-step'&&referenceInt(value.fixtureFaults,0,3)&&referenceInt(value.fixtureTemperature,-1000000,1000000)&&
  referenceInt(value.fixtureGatewayHealth,0,1)&&referenceInt(value.fixtureSpeed,0,4000)&&referenceInt(value.fixtureSoc,0,1000),'Invalid reference fixture frame');
 referenceNeed(socket?referenceExact(value.localHopCounts,referenceNetworks)&&referenceNetworks.every(k=>referenceInt(value.localHopCounts[k],0,512)):value.localHopCounts===null,'Invalid reference local hop counts');
 return value;
}
export function projectReferenceHostFrames(profile,observations){
 const socket=profile==='host-socket';
 referenceNeed(socket||profile==='host-vehicle','Invalid reference host profile');
 const frames=observations?.frames;
 referenceNeed(Array.isArray(frames)&&frames.length===24,'Incomplete reference host frame inventory');
 const rows=frames.map((f,i)=>{
  referenceNeed(f?.sequence===i&&f.start_ms===i*100&&f.end_ms===(i+1)*100&&f.quality==='FUNCTIONAL_MODEL_OUTPUT'&&f.reverse_authority===false&&isPlainObject(f.inputs)&&isPlainObject(f.outputs),'Invalid reference graph frame');
  return validateReferenceHostFrame({sequence:i,logical_ms:f.end_ms,clockBasis:'reference-graph-logical-step',
   fixtureFaults:f.outputs.diagnostic?.faults,fixtureTemperature:f.outputs.thermal?.temp,fixtureGatewayHealth:f.outputs.gateway?.health,
   fixtureSpeed:f.outputs.observer?.speed,fixtureSoc:f.outputs.observer?.soc,
   localHopCounts:socket?Object.fromEntries(referenceNetworks.map(n=>[n,0])):null},i,socket);
 });
 if(!socket){referenceNeed(observations.delivery===null||observations.delivery===undefined,'Unexpected delivery on host-only profile');return rows;}
 const d=observations.delivery;
 referenceNeed(referenceExact(d,['connection_deliveries','hop_deliveries','records_sha256','records'])&&referenceDigest(d.records_sha256)&&
  referenceInt(d.connection_deliveries,24,24*512)&&referenceInt(d.hop_deliveries,d.connection_deliveries,4096)&&
  Array.isArray(d.records)&&d.records.length===d.hop_deliveries,'Invalid local delivery inventory');
 const steps=Array.from({length:24},()=>new Map());
 for(const r of d.records){
  referenceNeed(referenceExact(r,['sequence','connection','route','network','hop','value','datagram_sha256'])&&referenceInt(r.sequence,0,23)&&
   Array.isArray(r.connection)&&r.connection.length===4&&r.connection.every(referenceName)&&referenceName(r.route)&&referenceNetworks.includes(r.network)&&
   referenceInt(r.hop,0,1)&&referenceInt(r.value,-1000000,1000000)&&referenceDigest(r.datagram_sha256),'Invalid local delivery record');
  const [a,out,b,inp]=r.connection;
  referenceNeed(r.route===a+'-to-'+b&&Object.hasOwn(frames[r.sequence].inputs,b)&&Object.hasOwn(frames[r.sequence].inputs[b],inp)&&
   frames[r.sequence].inputs[b][inp]===r.value,'Local delivery differs from admitted input');
  const k=JSON.stringify(r.connection),map=steps[r.sequence],entry=map.get(k)??{route:r.route,value:r.value,hops:[]};
  referenceNeed(entry.route===r.route&&entry.value===r.value&&entry.hops.length===r.hop&&!entry.hops.includes(r.network),'Invalid local route hop sequence');
  entry.hops.push(r.network);map.set(k,entry);rows[r.sequence].localHopCounts[r.network]++;
 }
 const routeSignature=m=>JSON.stringify([...m].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,v.route,v.hops]));
 referenceNeed(steps[0].size>0&&steps.every(m=>routeSignature(m)===routeSignature(steps[0]))&&
  steps.reduce((sum,m)=>sum+m.size,0)===d.connection_deliveries,'Incomplete or changing local delivery inventory');
 return rows.map((r,i)=>validateReferenceHostFrame(r,i,true));
}
