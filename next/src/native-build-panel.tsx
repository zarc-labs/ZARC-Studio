// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {createNativeBuild} from "./native-build";
import {LocaleText,useInterfaceLanguage} from "./locale";
function download(value:unknown){
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="zarc-stored-build-observation.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function NativeBuildPanel(){
 const [controller]=useState(createNativeBuild),state=useSyncExternalStore(controller.subscribe,controller.getState),token=useRef<HTMLInputElement>(null);
 const {t}=useInterfaceLanguage();
 const loopback=["127.0.0.1","localhost","[::1]"].includes(location.hostname)&&["http:","https:"].includes(location.protocol);
 useEffect(()=>()=>controller.close(),[controller]);
 function connect(){if(!loopback)return;const secret=token.current?.value??"";if(token.current)token.current.value="";void controller.connect(secret)}
 return <section className="panel" aria-label={t("exactStoredBuild","Exact stored project build")}><h2><LocaleText code="exactStoredBuild" fallback="Exact stored project build"/></h2>
 <p className="note"><LocaleText code="candidateBuildScope" fallback="Builds the reviewed host-stored configuration only. Unsaved editor changes are not submitted. Host authorization is required."/></p>
 <label><LocaleText code="operatorToken" fallback="Operator token"/><input ref={token} type="password" maxLength={64} autoComplete="off" disabled={!loopback||state.connected||state.busy}/></label>
 <div className="panel-actions"><button disabled={!loopback||state.connected||state.busy} onClick={connect}><LocaleText code="connect" fallback="Connect"/></button><button disabled={!state.connected||state.busy} onClick={()=>controller.disconnect()}><LocaleText code="disconnect" fallback="Disconnect"/></button><button disabled={!state.connected||state.busy} onClick={()=>void controller.refresh()}><LocaleText code="refreshStatus" fallback="Refresh status"/></button></div>
 <p role="status">{state.busy?"…":!state.connected?t("notConnected","Not connected."):!state.reviewed?t("servicesBuildUnconfirmed","Build status unconfirmed. Refresh before starting or cancelling; no automatic retry."):state.job?.state??t("servicesNoBuild","No current build reported by the host.")}</p>
 {state.error&&<p role="alert" lang="en">{state.error}</p>}
 {state.context&&<><pre className="wrap-pre" lang="en">{JSON.stringify(state.context,null,2)}</pre>{!state.context.projectBuild&&<p><LocaleText code="servicesLocalGrantOnly" fallback="Local storage grant only; build execution is not authorized."/></p>}</>}
 <div className="panel-actions"><button disabled={!controller.canStart()} onClick={()=>{if(window.confirm(t("candidateBuildConfirm","Start a native build of the exact reviewed stored configuration?")))void controller.start()}}><LocaleText code="candidateStartStoredBuild" fallback="Build stored revision"/></button><button disabled={!controller.canCancel()} onClick={()=>{if(window.confirm(t("confirmCancelBuild","Request cancellation of the current native build?")))void controller.cancel()}}><LocaleText code="cancelBuild" fallback="Cancel build"/></button><button disabled={!state.connected||state.busy} onClick={()=>void controller.history()}><LocaleText code="retainedBuildHistory" fallback="Retained build history"/></button></div>
 {state.job&&<pre className="wrap-pre" lang="en">{JSON.stringify(state.job,null,2)}</pre>}
 {state.history.length>0&&<pre className="wrap-pre" lang="en">{JSON.stringify(state.history,null,2)}</pre>}
 <button disabled={!state.reviewed||!state.context} onClick={()=>download({scope:"HOST_STORED_BUILD_OBSERVATION",context:state.context,job:state.job,history:state.history,acceptance:"NOT RUN"})}><LocaleText code="exportReviewJson" fallback="Export review JSON"/></button>
 </section>
}
