/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {projectContextIdentity,sameProjectContext} from './project-context.mjs';

// Compose existing authorized storage and build operations. No filesystem,
// command, runtime authority, retry, or rollback is introduced here.
export async function saveAndStartProjectBuild({submitted,binding,snapshot,save,context,status,start,digest}){
 const need=(ok,message)=>{if(!ok)throw Error(message)};
 const modes=['HOST_COMPOSITION','PER_ECU_RENODE'];
 const sameBinding=(a,b)=>a&&b&&a.sha256===b.sha256&&a.index===b.index&&a.name===b.name;
 // A binding accessor may return a live mutable object; retain scalar values across awaits.
 const captureBinding=()=>{const v=binding();return v?Object.freeze({sha256:v.sha256,index:v.index,name:v.name}):null};
 let stage='PREFLIGHT';
 try{
  need(typeof submitted==='string'&&submitted.length>0&&[binding,snapshot,save,context,status,start,digest].every(f=>typeof f==='function'),'Invalid save/build request');
  const project=JSON.parse(submitted);
  need(project!==null&&typeof project==='object'&&!Array.isArray(project),'Invalid project JSON object');
  const initial=captureBinding();need(initial,'Load a saved project before building');
  const unchanged=expected=>need(sameBinding(binding(),expected)&&snapshot()===submitted,'Workspace binding or editor changed');
  unchanged(initial);
  const before=await context(),identity=projectContextIdentity(before);
  const buildMode=before.projectBuildMode;
  need(before.projectBuild===true&&modes.includes(buildMode),'Native project build unavailable');
  need(identity.workspaceSha256===initial.sha256&&identity.projectIndex===initial.index&&identity.name===initial.name,'Stored project changed; reload before saving');
  const active=await status();
  need(active===null||['COMPLETED','FAILED','CANCELLED'].includes(active.state),'A project build is active or its state is unknown');
  const projectSha256=await digest(submitted);
  need(typeof projectSha256==='string'&&/^[a-f0-9]{64}$/.test(projectSha256),'Project digest unavailable');
  unchanged(initial);
  stage='SAVE_REQUESTED';
  await save(project);
  stage='SAVED';
  const saved=captureBinding();need(saved&&saved.index===initial.index,'Saved binding unavailable or selection changed');
  unchanged(saved);
  const after=await context(),selected=projectContextIdentity(after);
  need(after.projectBuild===true&&after.projectBuildMode===buildMode&&selected.sourceRevision===identity.sourceRevision,'Build host configuration changed after save');
  need(selected.workspaceSha256===saved.sha256&&selected.projectIndex===saved.index&&selected.name===saved.name&&selected.projectSha256===projectSha256,'Saved project identity differs from submitted configuration');
  unchanged(saved);
  stage='START_REQUESTED';
  const job=await start({workspaceSha256:selected.workspaceSha256,projectSha256:selected.projectSha256,projectIndex:selected.projectIndex});
  need(job&&sameProjectContext(job.context,selected),'Build response does not match the saved revision');
  return job;
 }catch(error){
  const prefix={PREFLIGHT:'No save or build requested',SAVE_REQUESTED:'Save outcome unconfirmed; no build requested',SAVED:'Project saved; no build requested',START_REQUESTED:'Project saved; build outcome unconfirmed; inspect status before retrying'}[stage];
  throw Error(prefix+' · '+error.message);
 }
}
