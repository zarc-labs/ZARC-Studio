// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {useEffect,useRef,useState} from "react";
import {requestNativeDevelopment} from "../../ui/runtime-client.mjs";
import {applySemanticRename} from "../../core/semantic-rename.mjs";
import {LocaleText,useInterfaceLanguage} from "./locale";
import {admitDevelopmentSession,admitDevelopmentResult,admitDebugReport,prepareSemanticQuery,pinnedLocations,resolvePinnedLocation,digestSource,semanticActions} from "./development-review.mjs";
import type {SourceDocument} from "./source-workspace";
type Local={documents:SourceDocument[];current:SourceDocument;cursor:()=>number;replace:(next:SourceDocument[])=>void;navigate:(name:string,start:number,end:number)=>void};
type Session=ReturnType<typeof admitDevelopmentSession>;
type Pin={document:string;sourceSha256:string};
type Location=ReturnType<typeof pinnedLocations>[number];
type Report=Record<string,unknown>;
function download(value:unknown){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="zarc-native-development.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function NativeDevelopmentPanel(props:Local){
 const {t}=useInterfaceLanguage(),local=useRef(props);local.current=props;
 const [session,setSession]=useState<Session|null>(null),[busy,setBusy]=useState(false),[action,setAction]=useState(""),[pins,setPins]=useState<Pin[]>([]),[pin,setPin]=useState(""),[rename,setRename]=useState(""),[result,setResult]=useState<Report|null>(null),[proposal,setProposal]=useState<{report:Report;identifier:string}|null>(null),[undo,setUndo]=useState<{before:SourceDocument[];after:SourceDocument[]}|null>(null),[locations,setLocations]=useState<Location[]>([]),[locationIndex,setLocationIndex]=useState("0"),[debugState,setDebugState]=useState(""),[debugReport,setDebugReport]=useState<Report|null>(null),[parameter,setParameter]=useState(""),[status,setStatus]=useState(""),[error,setError]=useState("");
 const input=useRef<HTMLInputElement>(null),secret=useRef(""),active=useRef(false),locked=useRef(false),debug=useRef(""),authority=useRef<Session|null>(null);
 const loopback=["127.0.0.1","localhost","[::1]"].includes(location.hostname)&&["http:","https:"].includes(location.protocol);
 useEffect(()=>{active.current=true;return()=>{active.current=false;const cap=authority.current,token=secret.current;if(cap&&token&&debug.current&&!locked.current){void requestNativeDevelopment(token,"/api/v1/development/debug",{...cap.scope,action:"stop"}).catch(()=>{})}secret.current="";authority.current=null}},[]);
 function check(){if(!active.current)throw Error("Development workspace closed")}
 const snapshot=()=>JSON.stringify(local.current.documents);
 async function task(work:()=>Promise<void>){if(locked.current)return;locked.current=true;setBusy(true);setError("");try{await work()}catch(e){if(active.current)setError(e instanceof Error?e.message:String(e))}finally{locked.current=false;if(active.current)setBusy(false)}}
 function disconnect(){if(busy||debug.current)return;secret.current="";authority.current=null;setSession(null);setPins([]);setPin("");setAction("");setLocations([]);setResult(null);setDebugReport(null);setProposal(null);setUndo(null);setStatus("Disconnected")}
 async function connect(){if(!loopback||session||busy)return;const value=input.current?.value??"";if(input.current)input.current.value="";await task(async()=>{const cap=admitDevelopmentSession(await requestNativeDevelopment(value,"/api/v1/development"));check();secret.current=value;authority.current=cap;setSession(cap);setAction(cap.actions.includes("documents")?"documents":cap.actions[0]);setStatus("Authorized fixed native source · "+cap.scope.projectId)})}
 async function execute(){
  if(!session||!session.actions.includes(action)||debug.current)return;
  await task(async()=>{const before=snapshot(),source=local.current.current,cursor=local.current.cursor(),selectedPin=pins.find(p=>p.document===pin);
   setResult(null);setProposal(null);setLocations([]);
   const query=semanticActions.includes(action)?await prepareSemanticQuery(selectedPin,source,cursor,action,rename.trim()):undefined;
   check();if(before!==snapshot()||(query&&(local.current.current.name!==source.name||local.current.cursor()!==cursor)))throw Error("Source or cursor changed during preparation");
   const v=admitDevelopmentResult(await requestNativeDevelopment(secret.current,"/api/v1/development/run",{...session.scope,action,...(query?{query}:{})}),action,query);
   check();if(before!==snapshot()||(query&&(local.current.current.name!==source.name||local.current.cursor()!==cursor)))throw Error("Source or cursor changed while awaiting host result");
   if(action==="documents"&&v.state==="COMPLETED"){setPins(v.documents);setPin(v.documents[0]?.document??"")}
   if(v.state==="COMPLETED"&&["definition","references","diagnostics"].includes(action)){setLocations(pinnedLocations(v,pins));setLocationIndex("0")}
   if(action==="rename-preview"&&v.state==="COMPLETED"&&v.applied===false&&Array.isArray(v.renamePreview)&&v.renamePreview.length&&v.totalEdits===v.renamePreview.length&&query)setProposal({report:v,identifier:query.newName});
   setResult(v);setStatus(v.state+" · pinned host source · acceptance NOT RUN")
  })
 }
 async function navigate(){const row=locations[Number(locationIndex)];if(!row||debug.current)return;await task(async()=>{const before=snapshot();const resolved=await resolvePinnedLocation(row,local.current.documents);check();if(before!==snapshot())throw Error("Local source changed while resolving location");local.current.navigate(resolved.name,resolved.start,resolved.end);setStatus("Opened exact pinned local copy; host source unchanged")})}
 async function apply(){if(!proposal||debug.current)return;await task(async()=>{const before=structuredClone(local.current.documents),exact=snapshot();const next=await applySemanticRename(before,proposal.report,proposal.identifier,digestSource);check();if(exact!==snapshot())throw Error("Documents changed while validating semantic preview");if(!window.confirm(t("applyReviewedRename","Apply reviewed rename to local copies only?")))return;local.current.replace(next);setUndo({before,after:next});setProposal(null);setStatus("Local copies renamed; host source unchanged")})}
 function restore(){if(!undo||busy||debug.current)return;if(JSON.stringify(undo.after)!==snapshot()){setError("Documents changed after rename; undo refused");return}local.current.replace(undo.before);setUndo(null);setProposal(null);setStatus("Local copies restored")}
 async function debugAction(mode:string,value?:number){
  if(!session?.interactiveDebug||mode==="start"&&debug.current||mode==="stop"&&!debug.current||!["start","stop"].includes(mode)&&debug.current!=="STOPPED")return;
  const cap=session,token=secret.current;
  await task(async()=>{if(mode==="start"){debug.current="UNKNOWN";setDebugState("UNKNOWN")}
   try{const response=await requestNativeDevelopment(token,"/api/v1/development/debug",{...cap.scope,action:mode,...(value===undefined?{}:{parameter:value})});
    if(!active.current){if(mode!=="stop")void requestNativeDevelopment(token,"/api/v1/development/debug",{...cap.scope,action:"stop"}).catch(()=>{});return}
    const v=admitDebugReport(response,mode,mode==="start"?null:debugReport);
    debug.current=v.state==="CLOSED"?"":v.state;setDebugState(debug.current);setDebugReport(v);setStatus(v.state+" · pinned harness · acceptance NOT RUN")
   }catch(e){if(active.current){debug.current="UNKNOWN";setDebugState("UNKNOWN")}throw e}
  })
 }
 function debugParameter(mode:string){const value=Number(parameter);if(!parameter.trim()||!Number.isSafeInteger(value)||value<(mode==="frame"?0:1)||value>(mode==="frame"?15:524288)){setError("Invalid debugger line, breakpoint or stack-frame index");return}void debugAction(mode,value)}
 const stopped=debugState==="STOPPED",semantic=semanticActions.includes(action),unavailable=busy||!!debugState;
 return <section aria-label={t("authorizedNativeDevelopment","Authorized native development")}>
 <h2><LocaleText code="authorizedNativeDevelopment" fallback="Authorized native development"/></h2>
 <p className="note">Same-origin loopback host only. The operator must authorize fixed source and tools independently. No host files are edited. The debugger is a bounded local harness, not a physical ECU or general terminal. Stop it explicitly before leaving a project; host timeout remains authoritative.</p>
 <label><LocaleText code="operatorToken" fallback="Operator token"/><input ref={input} type="password" maxLength={64} autoComplete="off" disabled={!loopback||!!session||busy}/></label>
 <div className="panel-actions"><button disabled={!loopback||!!session||busy} onClick={()=>void connect()}><LocaleText code="connect" fallback="Connect"/></button><button disabled={!session||unavailable} onClick={disconnect}><LocaleText code="disconnect" fallback="Disconnect"/></button></div>
 {session&&<><label>Host action<select value={action} disabled={unavailable} onChange={e=>{setAction(e.target.value);setProposal(null);setLocations([])}}>{session.actions.map((a:string)=><option key={a}>{a}</option>)}</select></label>
 {semantic&&<><label>Pinned source<select value={pin} disabled={unavailable||!pins.length} onChange={e=>setPin(e.target.value)}>{pins.map(p=><option key={p.document}>{p.document}</option>)}</select></label>{action==="rename-preview"&&<label><LocaleText code="renameTarget" fallback="Rename preview target"/><input value={rename} maxLength={64} disabled={unavailable} onChange={e=>setRename(e.target.value)}/></label>}<p className="note">Import the matching source above and put the cursor on the intended symbol before running the native query.</p></>}
 <button disabled={unavailable||semantic&&!pins.length} onClick={()=>void execute()}>Run authorized action</button>
 {locations.length>0&&<><label>Pinned result location<select disabled={unavailable} value={locationIndex} onChange={e=>setLocationIndex(e.target.value)}>{locations.map((r,i)=><option key={i} value={i}>{r.document}:{r.line+1}:{r.character+1}</option>)}</select></label><button disabled={unavailable} onClick={()=>void navigate()}>Navigate to exact local source</button></>}
 <div className="panel-actions"><button disabled={!proposal||unavailable} onClick={()=>void apply()}><LocaleText code="applyReviewedRename" fallback="Apply reviewed rename to local copies"/></button><button disabled={!undo||unavailable||JSON.stringify(undo.after)!==snapshot()} onClick={restore}><LocaleText code="undoLocalRename" fallback="Undo last local rename"/></button></div>
 {result&&<><pre className="wrap-pre" lang="en" dir="ltr">{JSON.stringify(result,null,2)}</pre><button onClick={()=>download(result)}><LocaleText code="exportReviewJson" fallback="Export review JSON"/></button></>}
 {session.interactiveDebug&&<section aria-label={t("interactiveDebugger","Authorized interactive debugger")}><h3><LocaleText code="interactiveDebugger" fallback="Authorized interactive debugger"/></h3><div className="panel-actions"><button disabled={unavailable} onClick={()=>{if(window.confirm("Start the authorized fixed native debugging harness?"))void debugAction("start")}}>Start debugger</button>{["next","step","continue","variables","stack"].map(a=><button key={a} disabled={busy||!stopped} onClick={()=>void debugAction(a)}>{a}</button>)}<button disabled={busy||!debugState} onClick={()=>void debugAction("stop")}>Stop debugger</button></div><label>Line, breakpoint number or stack frame<input type="number" min={0} max={524288} disabled={busy||!stopped} value={parameter} onChange={e=>setParameter(e.target.value)}/></label><div className="panel-actions">{["break","delete","frame"].map(a=><button key={a} disabled={busy||!stopped} onClick={()=>debugParameter(a)}>{a==="break"?"Set breakpoint":a==="delete"?"Delete breakpoint":"Select stack frame"}</button>)}</div>{debugState==="UNKNOWN"&&<p role="alert">Debugger state unconfirmed. Stop before reconnecting; if refused, have the operator close the host.</p>}{debugReport&&<><pre className="wrap-pre" dir="ltr" lang="en">{JSON.stringify(debugReport,null,2)}</pre><button disabled={busy} onClick={()=>download(debugReport)}><LocaleText code="exportReviewJson" fallback="Export debugger report"/></button></>}</section>}
 </>}
 <p role="status">{busy?"…":status}</p>{error&&<p role="alert" lang="en">{error}</p>}
 </section>
}
