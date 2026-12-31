// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {createProjectWorkspace,createWorkspaceRecovery} from "../../lab/project.mjs";

// UI-facing adapter over the admitted configuration-only recovery contract.
// No background retention is enabled by construction, and raw bytes are never
// replaced or removed without the retained domain's exact-copy guard.
export function createWorkbenchRecovery(storage){
 const recovery=createWorkspaceRecovery(storage);
 function verified(text){
  try{
   if(recovery.retained()!==text)throw Error("Recovery write could not be confirmed; retention stopped");
   return text;
  }catch(error){recovery.stop();throw error}
 }
 function review(){
  const raw=recovery.retained();
  if(raw===null)return null;
  try{
   const canonical=recovery.restore(raw),workspace=createProjectWorkspace();
   if(!workspace.restore(canonical))throw Error("Recovery has no active project");
   return {raw,projects:workspace.list(),active:workspace.selected(),error:null};
  }catch(error){
   return {raw,projects:[],active:null,error:String(error)};
  }
 }
 return Object.freeze({
  enabled:recovery.enabled,
  review,
  enable(text){return verified(recovery.enable(text))},
  save(text){return verified(recovery.save(text))},
  stop:recovery.stop,
  restore(reviewed){
   if(!reviewed||reviewed.error)throw Error("Review a valid recovery copy first");
   const text=recovery.restore(reviewed.raw);
   const workspace=createProjectWorkspace();
   if(!workspace.restore(text))throw Error("Recovery has no active project");
   return text;
  },
  discard(reviewed){
   if(!reviewed)throw Error("Review the retained recovery copy first");
   recovery.discard(reviewed.raw);
   if(recovery.retained()!==null)throw Error("Recovery removal could not be confirmed");
  }
 });
}
