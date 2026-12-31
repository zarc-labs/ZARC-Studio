// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useState} from "react";
import {LocaleText,useInterfaceLanguage} from "./locale";
import {workspaceScopeStatement} from "../../lab/project.mjs";
import {createWorkbenchRecovery} from "./workspace-recovery.mjs";
import type {Workbench} from "./domain";

export type Recovery=ReturnType<typeof createWorkbenchRecovery>;
type Review=ReturnType<Recovery["review"]>;

export function WorkspaceRecoveryPanel({model,recovery,status,onStatus,onRestore}:{model:Workbench;recovery:Recovery;status:string;onStatus:(text:string)=>void;onRestore:(restore:()=>string)=>void}){
 const {t}=useInterfaceLanguage();
 const [review,setReview]=useState<Review>(null);
 function action(fn:()=>void){try{fn()}catch(error){onStatus(String(error))}}
 const enabled=recovery.enabled();
 return <section className="panel"><h2><LocaleText code="optionalRecovery" fallback="Optional configuration recovery"/></h2>
  <p className="note"><LocaleText code="helpRecovery" fallback="Off by default. Local browser storage retains configurations only; no tokens, source code, observations or native sessions."/> (2 MB maximum).</p>
  <details><summary>What is retained?</summary><p>{workspaceScopeStatement()}</p></details>
  <p role="status">{status|| (enabled?"Configuration retention enabled":"Configuration retention off")}</p>
  <div className="panel-actions">
   <button disabled={enabled} onClick={()=>action(()=>{if(!window.confirm(t("confirmRecovery","Retain open configurations in local browser storage?")))return;recovery.enable(model.exportWorkspace());setReview(null);onStatus("Configuration retention enabled")})}><LocaleText code="enableRecovery" fallback="Enable recovery"/></button>
   <button disabled={!enabled} onClick={()=>{recovery.stop();setReview(null);onStatus("Retention stopped; last copy kept")}}><LocaleText code="stopRecovery" fallback="Stop recovery"/></button>
   <button disabled={enabled} onClick={()=>action(()=>{const next=recovery.review();setReview(next);onStatus(next?"Retained copy inspected":"No retained recovery copy")})}>Inspect retained copy</button>
  </div>
  {review&&!enabled&&<div>
   {review.error?<p role="alert">{review.error}. The stored bytes have not been changed.</p>:<ul>{review.projects.map(project=><li key={project.index}>{project.name} · {project.kind} · {project.architecture}{project.index===review.active?" (active)":""}</li>)}</ul>}
   <div className="panel-actions">
    <button disabled={Boolean(review.error)} onClick={()=>{if(window.confirm("Replace the current workspace with this configuration-only recovery copy? Export any session data you need first."))onRestore(()=>{const text=recovery.restore(review);setReview(null);return text})}}><LocaleText code="restoreRetainedCopy" fallback="Restore retained copy"/></button>
    <button onClick={()=>action(()=>{if(!window.confirm(t("confirmDeleteRecovery","Delete the retained local configuration copy?")))return;recovery.discard(review);setReview(null);onStatus("Retained copy removed")})}><LocaleText code="discardRetainedCopy" fallback="Discard retained copy"/></button>
   </div>
  </div>}
 </section>
}
