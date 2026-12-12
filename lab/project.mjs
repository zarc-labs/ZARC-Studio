import {template,validate} from './domain.mjs';

/* Portable project documents keep the admitted version-1 configuration only.
   Captures, reports, assets, undo history and simulation state are session data
   and never travel with a project. Import and export share one UTF-8 byte cap. */
export const MAX_PROJECT_BYTES=2000000;
const FIELDS=['version','name','kind','architecture','parameters','ecus','services','links','packages'];
const encoder=new TextEncoder();
const size=text=>encoder.encode(text).length;
const clone=value=>JSON.parse(JSON.stringify(value));
function checkSize(text){const bytes=size(text);if(bytes>MAX_PROJECT_BYTES)throw new Error('Project exceeds the 2,000,000-byte UTF-8 limit ('+bytes+' bytes)')}
function configuration(source){
 if(!source||typeof source!=='object'||Array.isArray(source))throw new Error('Project document must be a JSON object');
 const copy=clone(source),document={};
 for(const key of FIELDS)document[key]=copy[key];
 return document;
}
function checked(source){
 const document=configuration(source);
 try{validate(document)}catch(error){throw new Error('Invalid project document: '+error.message)}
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

/* Portable, bounded collection of validated configuration snapshots. This is
   a user-exported workspace document, not a native filesystem or live session.
   All mutations validate the complete candidate before publishing any state. */
export const WORKSPACE_SCHEMA='zarc-studio.workspace/1';
export const MAX_WORKSPACE_PROJECTS=8;
export const MAX_WORKSPACE_BYTES=8000000;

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
    Object.keys(source).length!==3||!['schema','active','projects'].every(k=>Object.hasOwn(source,k))||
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
