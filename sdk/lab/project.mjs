// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {template,validate} from './domain.mjs';
import {createScene} from './scene-model.mjs';
import {validateEnvironmentDocument} from './environment-generator.mjs';

/* Portable project documents keep the admitted version-1 configuration only.
   Captures, reports, assets, undo history and simulation state are session data
   and never travel with a project. Import and export share one UTF-8 byte cap.
   The scene editor document (W1-SCENE) is part of the admitted configuration:
   hierarchy, transforms, layers, metadata and collision declarations persist
   with the project and survive save/reopen. A generated/custom environment
   document (W1-ENV-WORLD, mission §12) also persists with the project: it is
   admitted through the environment validator and travels as configuration. */
export const MAX_PROJECT_BYTES=2000000;
const PROJECT_CONFIGURATION=Object.freeze(['version','name','kind','architecture','parameters','ecus','services','links','packages','scene','environment']);
/* Persistence scope declaration. Single source of truth for what a portable
   project or workspace document carries and which session state it deliberately
   does not. The Studio UI, docs/project-storage.md and the scope tests read this
   declaration instead of restating it (STUDIO-REV-000007). */
export const PROJECT_CONFIGURATION_FIELDS=PROJECT_CONFIGURATION;
const encoder=new TextEncoder();
const size=text=>encoder.encode(text).length;
const clone=value=>JSON.parse(JSON.stringify(value));
function checkSize(text){const bytes=size(text);if(bytes>MAX_PROJECT_BYTES)throw new Error('Project exceeds the 2,000,000-byte UTF-8 limit ('+bytes+' bytes)')}
function configuration(source){
 if(!source||typeof source!=='object'||Array.isArray(source))throw new Error('Project document must be a JSON object');
 const copy=clone(source),document={};
 for(const key of PROJECT_CONFIGURATION_FIELDS)document[key]=copy[key];
 // A document written before the scene editor schema carries no scene; admit
 // the empty default so every persisted project owns one authoritative scene.
 document.scene=copy.scene??createScene();
 // A document written before the environment schema carries no environment;
 // null keeps the project environment-free until one is generated or imported.
 document.environment=copy.environment??null;
 return document;
}
function checked(source){
 const document=configuration(source);
 if(typeof document.name==='string'&&!document.name.trim())throw new Error('Invalid project document: Project name must not be blank');
 try{validate(document)}catch(error){throw new Error('Invalid project document: '+error.message)}
 if(document.environment!==null){
  try{document.environment=validateEnvironmentDocument(document.environment)}
  catch(error){throw new Error('Invalid project document: environment '+error.message)}
 }
 return document;
}
/* Replacement ordering and session identity are deliberately separate. A newer
   replacement request may supersede a slower, older one without touching the
   active session, and the session advances only when a validated, confirmed
   project has actually been installed. Asynchronous reads bind the session
   generation they started in plus a per-input request identity, so a read begun
   before a replacement is dropped, while cancelling or rejecting a replacement
   leaves current-session reads valid. */
/**
 * Session ledger tracks replacement and read identity so that asynchronous
 * reads bind the session generation they started in, and a replacement
 * request may supersede a slower older one without touching the active session.
 * @returns {{ session: Function, beginReplacement: Function, isReplacement: Function, beginRead: Function, isRead: Function, commit: Function }}
 */
export function createSessionLedger(){
 let session=0,replacement=0;const reads=new Map();
 return {
  session:()=>session,
  beginReplacement(){return ++replacement},
  isReplacement(id){return id===replacement},
  beginRead(key){const id=(reads.get(key)??0)+1;reads.set(key,id);return {key,id,generation:session}},
  isRead(read){return read.id===reads.get(read.key)&&read.generation===session},
  commit(){session+=1;return session}
 };
}

/**
 * Create a new portable project document from a template.
 * @param {{ name: string, kind?: string, architecture?: string }} [options]
 * @returns {object} a validated, cloned project document.
 */
export function createProject({name,kind,architecture}={}){
 const title=typeof name==='string'?name.trim():'';
 if(!title||title.length>100)throw new Error('Project name must be 1-100 characters after trimming whitespace');
 let snapshot;
 try{snapshot=template(kind,architecture)}catch(error){throw new Error('Unsupported project kind or architecture')}
 snapshot.name=title;
 return clone(checked(snapshot));
}
/**
 * Genesis Vehicle 01 is a portable, editable six-compute-node architecture.
 * This is configuration, never a native provider session or firmware admission.
 * Export through distributedTopology for the existing per-node build workflow.
 */
export function createGenesisProject({name='Genesis Vehicle 01'}={}){
 const snapshot=createProject({name,kind:'EV',architecture:'zonal'});
 const nodes=[
  ['hpc','Central vehicle computer',0,0],
  ['front-left','Front-left zone',-.75,1.35],
  ['front-right','Front-right zone',.75,1.35],
  ['rear-left','Rear-left zone',-.75,-1.35],
  ['rear-right','Rear-right zone',.75,-1.35],
  ['cabin','Cabin and body zone',0,-.35]
 ];
 snapshot.ecus=nodes.map(([id,label,x,z])=>({id,name:label,xyz:[x,.6,z],cpu:40,cost:120,enabled:true,capabilities:['simulation']}));
 const placement={motion:'hpc',pose:'hpc',drive:'rear-left',steer:'front-left',brake:'front-right',energy:'rear-right'};
 snapshot.services=snapshot.services.map(service=>({...service,ecu:placement[service.id]}));
 const declared=[
  ['front-left-obstacle','Front-left obstacle sensor','obstacle_front_left','m','front-left'],
  ['front-right-obstacle','Front-right obstacle sensor','obstacle_front_right','m','front-right'],
  ['front-left-light','Front-left lighting','headlight_left','ratio','front-left'],
  ['front-right-light','Front-right lighting','headlight_right','ratio','front-right'],
  ['rear-left-wheel','Rear-left wheel speed','wheel_speed_rear_left','m/s','rear-left'],
  ['rear-right-wheel','Rear-right wheel speed','wheel_speed_rear_right','m/s','rear-right'],
  ['rear-left-light','Rear-left lighting','rear_light_left','ratio','rear-left'],
  ['rear-right-light','Rear-right lighting','rear_light_right','ratio','rear-right'],
  ['cabin-climate','Cabin climate','cabin_temperature','degC','cabin'],
  ['cabin-doors','Cabin door status','door_position','ratio','cabin'],
  ['cabin-occupancy','Cabin occupancy','seat_occupancy','ratio','cabin'],
  ['vehicle-health','Vehicle health coordinator','vehicle_health','ratio','hpc']
 ];
 snapshot.services.push(...declared.map(([id,label,signal,unit,ecu])=>({id,name:label,signal,unit,ecu,cpu:1,version:'1.0.0',requires:['motion']})));
 snapshot.links=nodes.slice(1).map(([id])=>({from:'hpc',to:id,kind:'network'}));
 return clone(checked(snapshot));
}

/**
 * Parse and validate a JSON text into a portable project document.
 * @param {string} text — UTF-8 JSON text, at most {@link MAX_PROJECT_BYTES} bytes.
 * @returns {object} validated project document.
 */
export function parseProject(text){
 if(typeof text!=='string')throw new Error('Project document must be JSON text');
 checkSize(text);
 let source;
 try{source=JSON.parse(text)}catch(error){throw new Error('Malformed project JSON: '+error.message)}
 if(!source||typeof source!=='object'||Array.isArray(source))throw new Error('Project document must be a JSON object');
 if(source.version!==1)throw new Error('Unsupported project version: expected 1, received '+JSON.stringify(source.version));
 return checked(source);
}
/**
 * Validate and serialise a project document to JSON text.
 * @param {object} snapshot — project document to serialise.
 * @returns {string} JSON text within {@link MAX_PROJECT_BYTES}.
 */
export function serializeProject(snapshot){
 const document=checked(snapshot);
 const text=JSON.stringify(document,null,2);
 checkSize(text);
 return text;
}

// A portable configuration-only checkpoint. No capture, credentials, scratch,
// runtime authorization, or claim of physical state is included by this schema.
export const ARCHITECTURE_SNAPSHOT_SCHEMA='zarc-studio.architecture-snapshot/1';
export const MAX_ARCHITECTURE_SNAPSHOT_BYTES=2010000;
export function exportArchitectureSnapshot(configuration){
 const document=parseProject(serializeProject(configuration));
 const text=JSON.stringify({schema:ARCHITECTURE_SNAPSHOT_SCHEMA,configuration:document});
 if(size(text)>MAX_ARCHITECTURE_SNAPSHOT_BYTES)throw Error('Architecture snapshot exceeds byte limit');
 return text;
}
export function parseArchitectureSnapshot(text){
 if(typeof text!=='string'||size(text)>MAX_ARCHITECTURE_SNAPSHOT_BYTES)throw Error('Invalid or oversized architecture snapshot');
 const v=JSON.parse(text);
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==2||v.schema!==ARCHITECTURE_SNAPSHOT_SCHEMA||!Object.hasOwn(v,'configuration'))throw Error('Unsupported architecture snapshot');
 return parseProject(serializeProject(v.configuration));
}
export function stageArchitectureRestore(current,imported,projectId){
 if(typeof projectId!=='string'||!projectId)throw Error('Active project identity required');
 const before=serializeProject(current),after=serializeProject(imported);
 const a=parseProject(before),b=parseProject(after);
 if(a.name!==b.name||a.kind!==b.kind)throw Error('Snapshot name and vehicle kind must match the active project');
 if(before===after)throw Error('Snapshot already matches active configuration');
 return Object.freeze({projectId,before,after});
}
export function resolveArchitectureRestore(stage,current,projectId){
 if(!stage||stage.projectId!==projectId||stage.before!==serializeProject(current))throw Error('Architecture snapshot review is stale; import and review again');
 const candidate=parseProject(stage.after);
 stageArchitectureRestore(current,candidate,projectId);
 return candidate;
}

/* Portable, bounded collection of validated configuration snapshots. This is
   a user-exported workspace document, not a native filesystem or live session.
   All mutations validate the complete candidate before publishing any state. */
export const WORKSPACE_SCHEMA='zarc-studio.workspace/1';
export const MAX_WORKSPACE_PROJECTS=8;
export const MAX_WORKSPACE_BYTES=8000000;
/* Exactly the top-level members a workspace document carries. Workspace restore
   admits no other key, so nothing outside this list can travel with a workspace. */
export const WORKSPACE_DOCUMENT_FIELDS=Object.freeze(['schema','active','projects']);
/* Session state the workspace document deliberately does not carry. Every entry
   is a category the running Studio can observe for itself; the optional
   configuration-only recovery and the explicit scratch checkpoint are the only
   browser-storage paths, both opt-in, and neither retains the full list. */
export const WORKSPACE_SESSION_STATE_TRANSIENT=Object.freeze([
 {key:'projectConfiguration',label:'project configuration edits',retained:'export or the native workspace store'},
 {key:'scratchSourceDocuments',label:'local scratch source documents',retained:'explicit download, or the opt-in scratch checkpoint'},
 {key:'projectNotes',label:'project notes',retained:'explicit export, or the opt-in scratch checkpoint'},
 {key:'otherProjectScratch',label:'scratch work held for the other open projects',retained:'nothing; it lives only in this browser tab'},
 {key:'measurementRecordings',label:'measurement recordings opened or installed in this session',retained:'explicit export'},
 {key:'signalCaptures',label:'reference signal captures',retained:'explicit export'},
 {key:'triggerWindows',label:'trigger windows',retained:'explicit export'},
 {key:'calibrationDocuments',label:'calibration edits',retained:'explicit export'},
 {key:'scenarioDefinitions',label:'scenario definitions and assertions',retained:'explicit export'},
 {key:'measurementToolState',label:'measurement tool working selections',retained:'nothing'},
 {key:'requirementsDrafts',label:'local requirement draft changes',retained:'explicit submission to a selected register'},
 {key:'engineeringAnnotations',label:'engineering and safety annotations',retained:'explicit export'},
 {key:'twinWorkingModel',label:'digital twin working edits',retained:'nothing'},
 {key:'viewpoints',label:'saved viewpoints',retained:'nothing'},
 {key:'mediaRecordings',label:'renderer video recordings',retained:'explicit export'},
 {key:'activeOperations',label:'in-progress builds, captures, scenario runs and native operations',retained:'nothing'},
 {key:'presentationLayout',label:'workspace layout and panels',retained:'opt-in layout retention, or a named layout'}
].map(entry=>Object.freeze(entry)));
export const WORKSPACE_TRANSIENT_KEYS=Object.freeze(WORKSPACE_SESSION_STATE_TRANSIENT.map(entry=>entry.key));
/**
 * Map observed session categories onto the declaration, in declaration order.
 * An undeclared key is a wiring fault and fails loudly rather than being shown
 * as though it were a documented category.
 * @param {string[]} activeKeys — keys the running session reports as present or modified.
 * @returns {{keys: string[], labels: string[], message: string}} frozen summary; empty when nothing is at risk.
 */
export function describeUnsavedSessionState(activeKeys){
 if(!Array.isArray(activeKeys))throw new Error('Session state keys must be a list');
 const declared=new Set(WORKSPACE_TRANSIENT_KEYS),unknown=activeKeys.filter(key=>!declared.has(key));
 if(unknown.length)throw new Error('Undeclared session state: '+unknown.join(', '));
 const selected=WORKSPACE_SESSION_STATE_TRANSIENT.filter(entry=>activeKeys.includes(entry.key));
 const keys=Object.freeze(selected.map(entry=>entry.key)),labels=Object.freeze(selected.map(entry=>entry.label));
 return Object.freeze({keys,labels,message:keys.length
  ?'Not retained after restart: '+labels.join(', ')+'. Export or explicitly save each one before closing.'
  :''});
}
/** Plain-language scope statement built from the declaration, for UI and docs. */
export function workspaceScopeStatement(){
 return 'Workspace documents persist { '+WORKSPACE_DOCUMENT_FIELDS.join(', ')+' } with each project limited to the '+PROJECT_CONFIGURATION_FIELDS.length+
  ' admitted configuration fields. They never carry: '+WORKSPACE_SESSION_STATE_TRANSIENT.map(entry=>entry.label).join(', ')+
  '. Optional browser recovery and the scratch checkpoint are configuration-only or explicitly limited, and are off until you enable them.';
}

function workspaceText(projects,active){
 const text=JSON.stringify({schema:WORKSPACE_SCHEMA,active,projects});
 if(size(text)>MAX_WORKSPACE_BYTES)throw Error('Workspace exceeds the 8,000,000-byte UTF-8 limit');
 return text;
}
function workspaceSnapshot(value){
 // Round-trip via the authoritative project admission and per-project byte cap.
 return parseProject(serializeProject(value));
}
function workspaceName(project){return project.name.trim().normalize('NFC').toLowerCase()}
function checkWorkspaceNames(projects){
 const names=new Set();
 for(const project of projects){
  const name=workspaceName(project);
  if(names.has(name))throw Error('Project name conflicts with an existing workspace snapshot');
  names.add(name);
 }
}
export function createProjectWorkspace(){
 let projects=[],active=null;
 function publish(next,index){
  if(next.length>MAX_WORKSPACE_PROJECTS)throw Error('Workspace supports at most eight projects');
  if(next.length===0?index!==null:(!Number.isInteger(index)||index<0||index>=next.length))
   throw Error('Invalid active workspace project');
  checkWorkspaceNames(next);
  workspaceText(next,index);
  projects=next;active=index;
 }
 return Object.freeze({
  list:()=>projects.map((p,index)=>({index,name:p.name,kind:p.kind,architecture:p.architecture})),
  selected:()=>active,
  active:()=>active===null?null:clone(projects[active]),
  add(text){
   if(projects.length>=MAX_WORKSPACE_PROJECTS)throw Error('Workspace supports at most eight projects');
   const next=workspaceSnapshot(parseProject(text));
   publish([...projects,next],projects.length);
   return clone(next);
  },
  replace(text){
   if(active===null)throw Error('No active workspace project to replace');
   const next=workspaceSnapshot(parseProject(text));
   const candidates=projects.map((p,index)=>index===active?next:p);
   publish(candidates,active);
   return clone(next);
  },
  select(index){
   if(!Number.isInteger(index)||index<0||index>=projects.length)throw Error('Invalid workspace project selection');
   active=index;return clone(projects[index]);
  },
  close(){
   if(active===null)return null;
   const next=projects.filter((_,index)=>index!==active);
   publish(next,next.length?Math.min(active,next.length-1):null);
   return active===null?null:clone(projects[active]);
  },
  exportText:()=>workspaceText(projects,active),
  restore(text){
   if(typeof text!=='string')throw Error('Workspace must be JSON text');
   if(size(text)>MAX_WORKSPACE_BYTES)throw Error('Workspace exceeds the 8,000,000-byte UTF-8 limit');
   let source;try{source=JSON.parse(text)}catch{throw Error('Malformed workspace JSON')}
   if(!source||typeof source!=='object'||Array.isArray(source)||
    Object.keys(source).length!==WORKSPACE_DOCUMENT_FIELDS.length||!WORKSPACE_DOCUMENT_FIELDS.every(k=>Object.hasOwn(source,k))||
    source.schema!==WORKSPACE_SCHEMA||!Array.isArray(source.projects))
    throw Error('Unsupported or invalid workspace schema');
   if(source.projects.length>MAX_WORKSPACE_PROJECTS)throw Error('Workspace supports at most eight projects');
   // Do not change any live collection until every entry has passed.
   const next=source.projects.map(workspaceSnapshot);
   publish(next,source.active);
   return active===null?null:clone(projects[active]);
  }
 });
}


/* Optional configuration-only recovery. Storage is supplied by the caller.
   Comparison before writing detects observed changes, not an atomic
   cross-window transaction. Never enable automatically or replace a retained
   copy on enable. Stop retains the last copy; deletion is a separate action. */
export const WORKSPACE_RECOVERY_KEY='zarc-studio.workspace-recovery.v1';
export const MAX_WORKSPACE_RECOVERY_BYTES=2000000;
export function createWorkspaceRecovery(storage){
 let enabled=false,last=null;
 const read=()=>storage.getItem(WORKSPACE_RECOVERY_KEY);
 function checked(text){
  if(typeof text!=='string'||text.length>MAX_WORKSPACE_RECOVERY_BYTES||
     size(text)>MAX_WORKSPACE_RECOVERY_BYTES)throw Error('Recovery exceeds the 2,000,000-byte UTF-8 limit');
  const workspace=createProjectWorkspace();workspace.restore(text);
  const canonical=workspace.exportText();
  if(size(canonical)>MAX_WORKSPACE_RECOVERY_BYTES)throw Error('Recovery exceeds the 2,000,000-byte UTF-8 limit');
  return canonical;
 }
 function stop(){enabled=false;last=null}
 function save(text){
  if(!enabled)throw Error('Workspace recovery is off');
  try{
   const canonical=checked(text);
   if(read()!==last)throw Error('Recovery copy changed; no overwrite');
   if(canonical!==last){storage.setItem(WORKSPACE_RECOVERY_KEY,canonical);last=canonical}
   return canonical;
  }catch(error){stop();throw error}
 }
 return Object.freeze({
  enabled:()=>enabled,
  retained:read,
  enable(text){
   if(enabled)throw Error('Workspace recovery is already enabled');
   if(read()!==null)throw Error('Retained recovery copy must be handled first');
   enabled=true;last=null;return save(text);
  },
  save,stop,
  restore(expected){
   if(enabled)throw Error('Stop recovery before restoring');
   if(expected===null||read()!==expected)throw Error('Recovery copy missing or changed');
   return checked(expected);
  },
  discard(expected){
   if(enabled)throw Error('Stop recovery before deleting');
   if(expected===null||read()!==expected)throw Error('Recovery copy missing or changed');
   storage.removeItem(WORKSPACE_RECOVERY_KEY);
  }
 });
}


/* Selected native P01 export contract, mirrored from ZARC
   engineering.simulation.p01_project and the p01_thermal scenario validator.
   This is a separate fixed native project, never a conversion of synthetic
   ECU/service allocations. The exact upstream checkout must re-admit it. */
export const P01_PROJECT_SCHEMA='zarc.studio-native-vehicle-project/1';
export const P01_SCENARIO_SCHEMA='zarc.p01-demand/1';
export const P01_SUSTAINED_SCHEMA='zarc.p01-sustained-demand/1';
export function createP01NativeProject({name,sourceRevision,scenario=null}={}){
 if(typeof name!=='string'||!/^[ -~]{1,80}$/.test(name)||!name.trim())throw Error('Native project name must contain 1–80 printable ASCII characters');
 if(typeof sourceRevision!=='string'||!/^[a-f0-9]{40}$/.test(sourceRevision))throw Error('Exact lowercase ZARC source commit required');
 let selected=null;
 if(scenario!==null){
  if(!scenario||typeof scenario!=='object'||Array.isArray(scenario)||Object.keys(scenario).length!==2||
   !Object.hasOwn(scenario,'schema')||!Object.hasOwn(scenario,'demands')||
   ![P01_SCENARIO_SCHEMA,P01_SUSTAINED_SCHEMA].includes(scenario.schema))throw Error('Invalid P01 demand scenario');
  const maximum=scenario.schema===P01_SCENARIO_SCHEMA?32:3600;
  if(!Array.isArray(scenario.demands)||scenario.demands.length<1||scenario.demands.length>maximum)
   throw Error('Scenario requires 1–'+maximum+' grants');
  const demands=[];
  for(const row of scenario.demands){
   if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==2||
      !Object.hasOwn(row,'front')||!Object.hasOwn(row,'rear')||
      ![0,1].includes(row.front)||![0,1].includes(row.rear))throw Error('Each grant requires binary front and rear demand');
   demands.push({front:row.front,rear:row.rear});
  }
  selected={schema:scenario.schema,demands};
 }
 const nodes=['front','rear','body','power'].map(role=>({role,provider:'renode',board:'nucleo_h743zi',firmware:'build/p01-network/'+role+'/zephyr/zephyr.elf'}));
 nodes.push({role:'hpc',provider:'qemu',board:'arm64-virt',firmware:'build/p01-hpc/buildroot/images/Image',rootfs:'build/p01-hpc/buildroot/images/rootfs.ext4'});
 return {schema:P01_PROJECT_SCHEMA,name,source_commit:sourceRevision,nodes,networks:[
  {id:'frontbus',protocol:'CAN FD',members:['front','body']},
  {id:'rearbus',protocol:'CAN FD',members:['rear','power']},
  {id:'p01switch',protocol:'Ethernet',members:['front','rear','hpc']}
 ],scenario:selected};
}
// A bounded text input avoids accepting arbitrary JSON fields, provider
// commands or firmware paths. Blank input selects the upstream default case.
export function parseP01DemandSchedule(text){
 if(typeof text!=='string'||text.length>36000)throw Error('Demand schedule exceeds input bound');
 if(!text.trim())return null;
 const lines=text.trim().split(/\r?\n/);
 if(lines.length>3600)throw Error('Scenario supports at most 3600 grants');
 const demands=lines.map((line,index)=>{
  const match=/^\s*([01])\s*,\s*([01])\s*$/.exec(line);
  if(!match)throw Error('Invalid demand at line '+(index+1)+'; expected front,rear (0 or 1)');
  return {front:Number(match[1]),rear:Number(match[2])};
 });
 return {schema:lines.length<=32?P01_SCENARIO_SCHEMA:P01_SUSTAINED_SCHEMA,demands};
}

/* Revision-bound handoff for editors sharing a trusted workspace store.
   The caller supplies the authorized read/save transport; no file or runtime
   authority lives in the portable project model. */
export function createWorkspaceProjectBinding(transport){
 if(!transport||typeof transport.read!=='function'||typeof transport.save!=='function')throw Error('Workspace transport required');
 let binding=null,epoch=0,busy=false;
 const admit=result=>{
  if(result?.state!=='VALID'||typeof result.sha256!=='string'||!/^[a-f0-9]{64}$/.test(result.sha256))throw Error('Valid stored workspace required');
  const workspace=createProjectWorkspace();workspace.restore(JSON.stringify(result.workspace));
  if(!workspace.active())throw Error('Select an active project in the stored workspace first');
  return {sha256:result.sha256,text:workspace.exportText(),index:workspace.selected(),project:workspace.active()};
 };
 return Object.freeze({
  state:()=>binding?{sha256:binding.sha256,index:binding.index,name:binding.project.name}:null,
  invalidate(){epoch++;binding=null},
  async load(){
   if(busy)throw Error('Workspace handoff is busy');
   busy=true;const attempt=++epoch;binding=null;
   try{const next=admit(await transport.read());if(attempt!==epoch)throw Error('Stale workspace load');binding=next;return clone(next.project)}
   finally{busy=false}
  },
  async save(project){
   if(busy||!binding)throw Error('Load the active stored project before saving');
   const previous=binding,attempt=epoch;busy=true;
   try{
    const workspace=createProjectWorkspace();workspace.restore(previous.text);
    if(workspace.selected()!==previous.index)throw Error('Stored project selection differs');
    workspace.replace(serializeProject(project));
    const text=workspace.exportText(),next=admit(await transport.save(previous.sha256,JSON.parse(text)));
    if(attempt!==epoch||next.text!==text||next.index!==previous.index)throw Error('Saved workspace differs from submitted project');
    binding=next;return clone(next.project);
   }catch(error){binding=null;throw error}
   finally{busy=false}
  }
 });
}
