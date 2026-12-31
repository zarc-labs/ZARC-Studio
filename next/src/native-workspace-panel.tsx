// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useEffect,useRef,useState} from "react";
import {createNativeWorkspaceReview,type NativeReview} from "./native-workspace";
import {LocaleText,useInterfaceLanguage} from "./locale";
import type {Workbench} from "./domain";

export function NativeWorkspacePanel({model,transaction,onRestore}:{model:Workbench;transaction:(action:()=>unknown,message:string)=>void;onRestore:()=>void}){
 const {t}=useInterfaceLanguage();
 const bridge=(globalThis as typeof globalThis&{zarcNativeWorkspace?:Parameters<typeof createNativeWorkspaceReview>[0]}).zarcNativeWorkspace;
 const client=useRef<ReturnType<typeof createNativeWorkspaceReview>|null>(null),generation=useRef(0);
 const [review,setReview]=useState<NativeReview|null>(null),[busy,setBusy]=useState(false),[status,setStatus]=useState(""),[error,setError]=useState("");
 useEffect(()=>()=>{generation.current++;client.current?.close();client.current=null},[]);
 const admitted=Boolean(bridge&&["read","revision","save","restore","selectionRead","selectionPublish"].every(k=>typeof bridge[k as keyof typeof bridge]==="function"));
 async function run(action:(c:ReturnType<typeof createNativeWorkspaceReview>,stillCurrent:()=>boolean)=>Promise<void>){
  if(busy||!bridge)return;const epoch=++generation.current;setBusy(true);setError("");setStatus("");
  const stillCurrent=()=>generation.current===epoch;
  try{const c=client.current??(client.current=createNativeWorkspaceReview(bridge));await action(c,stillCurrent)}catch(e){if(stillCurrent()){setReview(null);setError(String(e))}}finally{if(stillCurrent())setBusy(false)}
 }
 async function read(){await run(async(c,current)=>{const next=await c.read();if(current()){setReview(next);setStatus("Native storage revision inspected")}})}
 async function apply(){if(!review||!review.text)return;if(!window.confirm(t("candidateNativeRestoreConfirm","Replace all open configurations with the reviewed native workspace? Export asset manifests and other session data first.")))return;
  const basis=model.exportWorkspace(),expected=review;
  await run(async(c,current)=>{const checked=await c.check(expected);if(!current())return;if(model.exportWorkspace()!==basis)throw Error("Current workspace changed during native review");transaction(()=>{model.importWorkspace(checked.text!);onRestore()},"Native workspace configuration restored");setStatus("Reviewed native configuration applied")});
 }
 async function save(){if(!review||review.state==="CORRUPT")return;
  if(!window.confirm(t("candidateNativeSaveConfirm","Save all open configuration documents to the reviewed native storage revision? Assets and session data are not included.")))return;
  const text=model.exportWorkspace(),expected=review;
  await run(async(c,current)=>{const result=await c.save(expected,text);if(!current())return;setReview(result.review);setStatus("Native configuration read-back confirmed · "+(result.durability??"durability not reported")+(model.exportWorkspace()!==text?" · local configuration has since changed":""))});
 }
 return <section className="panel" aria-label="Trusted native workspace"><h2><LocaleText code="trustedNativeWorkspace" fallback="Trusted native workspace"/></h2>
 {!admitted?<p role="status"><LocaleText code="candidateNativeUnavailable" fallback="Native storage bridge unavailable in this browser. Portable workspace export and recovery remain available."/></p>:<><p className="note"><LocaleText code="candidateNativeScope" fallback="Configuration-only storage. Read and review before applying or saving; no automatic native writes."/></p><div className="panel-actions"><button disabled={busy} onClick={read}><LocaleText code="candidateNativeRead" fallback="Inspect native workspace"/></button><button disabled={busy||review?.state!=="VALID"} onClick={apply}><LocaleText code="candidateNativeApply" fallback="Apply reviewed native workspace"/></button><button disabled={busy||!review||review.state==="CORRUPT"} onClick={save}><LocaleText code="saveStoredProject" fallback="Save stored project"/></button></div>{review&&<><p>{review.state} · {review.sha256??"—"}</p><ul>{review.projects.map(p=><li key={p.index}>{p.name} · {p.kind} · {p.architecture}{p.index===review.active?" · active":""}</li>)}</ul></>}</>}
 {busy&&<p role="status"><LocaleText code="candidateNativeBusy" fallback="Native storage request in progress"/></p>}{status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}</section>;
}
