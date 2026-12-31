// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useState,useRef} from "react";
import {createLayoutStore,parseLayout,exportLayout,type Layout} from "./workspace-layout";
import {LocaleText,useInterfaceLanguage} from "./locale";
type Named=ReturnType<ReturnType<typeof createLayoutStore>["list"]>;
function download(text:string){const url=URL.createObjectURL(new Blob([text],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="zarc-workspace-layout.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function WorkspaceLayoutPanel({current,onRestore}:{current:Layout;onRestore:(layout:Layout)=>void}){
 const {t}=useInterfaceLanguage(),[store]=useState(()=>createLayoutStore({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)})),[initial]=useState(()=>{try{return {rows:store.list(),error:""}}catch(e){return {rows:[] as Named,error:String(e)}}}),[rows,setRows]=useState(initial.rows),[name,setName]=useState(""),[selected,setSelected]=useState(""),[error,setError]=useState(initial.error),[status,setStatus]=useState("");
 const file=useRef<HTMLInputElement>(null);
 function action(fn:()=>void){try{fn();setError("")}catch(e){setError(String(e))}}
 const chosen=rows.find(r=>r.name===selected);
 async function read(f:File){try{if(f.size>20_000)throw Error("Layout file exceeds local size limit");const layout=parseLayout(await f.text());if(window.confirm(t("candidateLayoutConfirm","Apply this validated workspace layout? Project data and recordings are unchanged."))){onRestore(layout);setError("");setStatus(t("candidateLayoutApplied","Workspace layout applied"))}}catch(e){setError(String(e))}}
 return <section aria-label={t("namedLayouts","Named workspace layouts")}><h2><LocaleText code="namedLayouts" fallback="Named workspace layouts"/></h2>
 <p className="note"><LocaleText code="candidateLayoutScope" fallback="Only workspace arrangement and display preferences are saved. No projects, credentials, source or recordings."/></p>
 <div className="sim-controls"><label><LocaleText code="layoutName" fallback="Layout name"/><input maxLength={64} value={name} onChange={e=>setName(e.target.value)}/></label>
 <label><LocaleText code="savedLayout" fallback="Saved layout"/><select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">—</option>{rows.map(r=><option key={r.name}>{r.name}</option>)}</select></label></div>
 <div className="panel-actions"><button disabled={!name.trim()} onClick={()=>action(()=>{setRows(store.save(name,current));setSelected(name.trim().normalize("NFC"));setName("");setStatus(t("candidateLayoutSaved","Workspace layout saved"))})}><LocaleText code="saveLayout" fallback="Save layout"/></button>
 <button disabled={!chosen} onClick={()=>action(()=>{if(chosen){onRestore(chosen.layout);setStatus(t("candidateLayoutApplied","Workspace layout applied"))}})}><LocaleText code="restore" fallback="Restore"/></button>
 <button disabled={!chosen} onClick={()=>action(()=>{if(chosen&&window.confirm(t("candidateLayoutRemove","Remove this saved layout?"))){setRows(store.remove(chosen.name));setSelected("");setStatus(t("candidateLayoutRemoved","Saved layout removed"))}})}><LocaleText code="remove" fallback="Remove"/></button>
 <input hidden ref={file} type="file" accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void read(f)}}/><button onClick={()=>file.current?.click()}><LocaleText code="importLayout" fallback="Import layout"/></button><button onClick={()=>action(()=>download(exportLayout(current)))}><LocaleText code="exportCurrentLayout" fallback="Export current layout"/></button></div>
 <p role="status">{status}</p>{error&&<p role="alert" lang="en">{error}</p>}</section>
}
