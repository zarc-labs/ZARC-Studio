// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useState,useRef,useEffect} from "react";
import {createBindingSet,BINDING_KINDS,WIDGET_TYPES} from "../../lab/sdv-bindings.mjs";
import {signalKey} from "../../lab/measurement.mjs";
import {cockpitObservations,exportCockpit,importCockpit,rebuildBindings,type Catalog} from "./sdv-cockpit";
import {LocaleText,useInterfaceLanguage} from "./locale";
type Events=Parameters<typeof cockpitObservations>[2];
type SetType=ReturnType<typeof createBindingSet>;
function download(text:string,name="zarc-sdv-cockpit.json"){const url=URL.createObjectURL(new Blob([text],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function SdvCockpitPanel({catalog,events}:{catalog:Catalog;events:Events}){
 const {t}=useInterfaceLanguage(),[bindings,setBindings]=useState<SetType>(()=>createBindingSet(catalog)),[id,setId]=useState(""),[label,setLabel]=useState(""),[kind,setKind]=useState("cockpit-widget"),[widget,setWidget]=useState("readout"),[key,setKey]=useState<string>(catalog[0]?signalKey(catalog[0]):""),[editing,setEditing]=useState<string|null>(null),[error,setError]=useState(""),[status,setStatus]=useState("");
 const file=useRef<HTMLInputElement>(null),epoch=useRef(0);
 useEffect(()=>()=>{epoch.current++},[]);
 const rows=cockpitObservations(catalog,bindings,events);
 const definition=catalog.find(d=>signalKey(d)===key);
 function clear(){setEditing(null);setId("");setLabel("")}
 function apply(){
  try{
   if(!definition)throw Error("Select an admitted signal");
   if(!editing&&bindings.bindings().some(b=>b.id===id))throw Error("Duplicate binding identifier");
   const {namespace,schemaVersion,localId,sourceId,clockDomain}=definition;
   const next=rebuildBindings(catalog,bindings.bindings(),{replace:{id,kind,label,signal:{namespace,schemaVersion,localId,sourceId,clockDomain},widget:kind==="cockpit-widget"?{type:widget,label}:null}});
   setBindings(next);clear();setError("");setStatus(t("candidateCockpitSaved","Binding applied"));epoch.current++;
  }catch(e){setError(String(e))}
 }
 async function read(f:File){const attempt=++epoch.current;try{if(f.size>2_000_000)throw Error("Cockpit layout exceeds local size limit");const next=importCockpit(await f.text(),catalog);if(attempt!==epoch.current)return;if(!window.confirm(t("candidateCockpitReplace","Replace current cockpit bindings with the validated imported layout?")))return;setBindings(next);clear();setError("");setStatus(t("candidateCockpitImported","Cockpit layout imported"))}catch(e){if(attempt===epoch.current)setError(String(e))}}
 return <section aria-label={t("candidateCockpitTitle","Declared SDV signal bindings")}>
 <h2><LocaleText code="candidateCockpitTitle" fallback="Declared SDV signal bindings"/></h2>
 <p className="note"><LocaleText code="candidateCockpitScope" fallback="Read-only virtual cockpit over retained samples. No output or physical actuation. Imported layouts must match the loaded signal definitions."/></p>
 <div className="sim-controls">
 <label><LocaleText code="candidateBindingId" fallback="Binding identifier"/><input value={id} disabled={editing!==null} maxLength={64} onChange={e=>setId(e.target.value)}/></label>
 <label><LocaleText code="candidateBindingLabel" fallback="Binding label"/><input value={label} maxLength={64} onChange={e=>setLabel(e.target.value)}/></label>
 <label><LocaleText code="signal" fallback="Signal"/><select aria-label={t("signal","Signal")} value={key} onChange={e=>setKey(e.target.value)}>{catalog.map(d=><option key={signalKey(d)} value={signalKey(d)}>{d.localId} · {d.sourceId} · {d.clockDomain}</option>)}</select></label>
 <label><LocaleText code="kind" fallback="Kind"/><select aria-label={t("kind","Kind")} value={kind} onChange={e=>setKind(e.target.value)}>{BINDING_KINDS.map(k=><option key={k} value={k}>{t(({ "virtual-sensor":"candidateVirtualSensor",actuator:"candidateActuator","cockpit-widget":"candidateCockpitWidget"} as Record<string,string>)[k],k)}</option>)}</select></label>
 {kind==="cockpit-widget"&&<label><LocaleText code="candidateWidget" fallback="Widget"/><select aria-label={t("candidateWidget","Widget")} value={widget} onChange={e=>setWidget(e.target.value)}>{WIDGET_TYPES.map(w=><option key={w} value={w}>{t(({gauge:"viewGauge",readout:"candidateReadout",switch:"logicalSwitch",indicator:"candidateIndicator"} as Record<string,string>)[w],w)}</option>)}</select></label>}
 </div>
 <div className="panel-actions"><button disabled={!definition||!id.trim()||!label.trim()} onClick={apply}>{editing?t("candidateApply","Apply"):t("candidateBindingCreate","Create declared binding")}</button>{editing&&<button onClick={clear}><LocaleText code="cancel" fallback="Cancel"/></button>}<input type="file" accept=".json,application/json" hidden ref={file} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void read(f)}}/><button onClick={()=>file.current?.click()}><LocaleText code="candidateCockpitImport" fallback="Import cockpit layout"/></button><button onClick={()=>download(exportCockpit(catalog,bindings))}><LocaleText code="candidateCockpitExport" fallback="Export cockpit layout"/></button><button onClick={()=>download(JSON.stringify(bindings.snapshot(),null,2),"sdv-bindings.json")}><LocaleText code="candidateBindingExport" fallback="Export bindings"/></button></div>
 <p role="status">{status}</p>{error&&<p role="alert" lang="en">{error}</p>}
 <div className="cockpit-grid">{rows.map(row=>{
  const b=row.binding,known=row.result.state==="known",value=known?String(row.result.value):t("unavailable","Unavailable");
  return <article className="cockpit-widget" key={b.id}><h3>{b.label}</h3><p className="note">{b.kind} · {b.widget?.type??"—"}</p><p className="cockpit-value">{value} {known?row.definition?.unit:""}</p>
  {b.widget?.type==="gauge"&&row.gauge&&known&&<meter aria-label={b.label} min={row.gauge.min} max={row.gauge.max} value={row.gauge.value}/>}
  <p>{row.quality} · {row.timeMs===null?"—":row.timeMs+" ms"} · {row.definition?.clockDomain}</p>
  <div className="panel-actions"><button aria-label={t("candidateEdit","Edit")+" "+b.label} onClick={()=>{setEditing(b.id);setId(b.id);setLabel(b.label);setKind(b.kind);setWidget(b.widget?.type??"readout");setKey(b.signalKey)}}><LocaleText code="candidateEdit" fallback="Edit"/></button><button aria-label={t("remove","Remove")+" "+b.label} onClick={()=>{setBindings(rebuildBindings(catalog,bindings.bindings(),{remove:b.id}));epoch.current++;if(editing===b.id)clear()}}><LocaleText code="remove" fallback="Remove"/></button></div></article>
 })}</div>
 </section>
}
