// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicit local checkpoint of configuration and source/notes only. */
export const SCRATCH_RECOVERY_KEY='zarc.next.scratch-recovery.v1';
const limit=3000000, size=s=>new TextEncoder().encode(s).length;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
function need(v){if(!v)throw Error('Invalid scratch recovery checkpoint');}
function text(v,max){need(typeof v==='string'&&v.length<=max&&size(v)<=max);return v;}
export function validateScratchCheckpoint(value,inspectWorkspace){
 need(exact(value,['version','workspace','projects'])&&value.version===1&&typeof inspectWorkspace==='function');
 const workspace=text(value.workspace,2000000),count=inspectWorkspace(workspace);
 need(Number.isInteger(count)&&count>=1&&count<=8&&Array.isArray(value.projects)&&value.projects.length===count);
 const projects=Array.from(value.projects,a=>{
  if(a===null)return null;
  need(exact(a,['documents','active','notes','notesDirty'])&&Array.isArray(a.documents)&&a.documents.length>=1&&a.documents.length<=32&&Number.isInteger(a.active)&&a.active>=0&&a.active<a.documents.length&&typeof a.notesDirty==='boolean');
  const documents=Array.from(a.documents,d=>{need(exact(d,['name','text','dirty'])&&typeof d.dirty==='boolean');return {name:text(d.name,400),text:text(d.text,1000000),dirty:d.dirty};});
  return {documents,active:a.active,notes:text(a.notes,1000000),notesDirty:a.notesDirty};
 });
 const result={version:1,workspace,projects};need(size(JSON.stringify(result))<=limit);return result;
}
export function createScratchRecovery(storage,inspectWorkspace){
 let enabled=false,last=null;
 const read=()=>storage.getItem(SCRATCH_RECOVERY_KEY);
 const encode=v=>JSON.stringify(validateScratchCheckpoint(v,inspectWorkspace));
 const decode=raw=>{need(typeof raw==='string'&&raw.length<=limit&&size(raw)<=limit);return validateScratchCheckpoint(JSON.parse(raw),inspectWorkspace);};
 function stop(){enabled=false;last=null;}
 function save(value){if(!enabled)throw Error('Scratch recovery is off');try{const next=encode(value);if(read()!==last)throw Error('Scratch checkpoint changed elsewhere; no overwrite');if(next!==last){storage.setItem(SCRATCH_RECOVERY_KEY,next);if(read()!==next)throw Error('Scratch checkpoint write could not be confirmed; capture stopped');last=next;}}catch(e){stop();throw e;}}
 return Object.freeze({enabled:()=>enabled,retained:read,stop,save,
  enable(value){if(enabled||read()!==null)throw Error('Retained scratch checkpoint must be reviewed or removed first');enabled=true;last=null;save(value);},
  restore(expected){if(enabled||expected===null||read()!==expected)throw Error('Scratch checkpoint changed or recovery is active');const checkpoint=decode(expected);if(read()!==expected)throw Error('Scratch checkpoint changed during review');return checkpoint;},
  discard(expected){if(enabled||expected===null||read()!==expected)throw Error('Scratch checkpoint changed or recovery is active');storage.removeItem(SCRATCH_RECOVERY_KEY);if(read()!==null)throw Error('Scratch checkpoint removal could not be confirmed');}
 });
}

export function summarizeScratchCheckpoint(saved,projects){
 if(!saved||!Array.isArray(saved.projects)||!Array.isArray(projects)||saved.projects.length!==projects.length)throw Error('Checkpoint project summary mismatch');
 return projects.map((p,i)=>{const entry=saved.projects[i];return {name:p.name,kind:p.kind,architecture:p.architecture,documents:entry?.documents.length??0,dirtyDocuments:entry?.documents.filter(d=>d.dirty).length??0,notesCharacters:entry?.notes.length??0,notesDirty:entry?.notesDirty??false};});
}
