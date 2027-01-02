// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useState,useRef} from "react";
import {sourceLanguage,sourceSymbols,formatSourceWhitespace,lineChange,sourceCompletions,conflictMarkers} from "../../core/source-workbench.mjs";
import {validateSourceDocuments,stageSourceReplacement,commitSourceReplacement,findInSourceWorkspace,type SourceDocument} from "./source-workspace";
import {LocaleText,useInterfaceLanguage} from "./locale";
import {NativeDevelopmentPanel} from "./native-development-panel";
type Preview=ReturnType<typeof stageSourceReplacement>;
function download(name:string,text:string){const url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function SourceWorkspacePanel(){
 const {t}=useInterfaceLanguage(),[documents,setDocuments]=useState<SourceDocument[]>([{name:"example.c",text:""}]),[selected,setSelected]=useState("example.c"),[newName,setNewName]=useState(""),[query,setQuery]=useState(""),[replacement,setReplacement]=useState(""),[preview,setPreview]=useState<Preview|null>(null),[lastEdit,setLastEdit]=useState<{before:SourceDocument[];after:SourceDocument[]}|null>(null),[output,setOutput]=useState<unknown>(null),[error,setError]=useState(""),[status,setStatus]=useState("");
 const file=useRef<HTMLInputElement>(null),editor=useRef<HTMLTextAreaElement>(null),generation=useRef(0);
 const current=documents.find(d=>d.name===selected)??documents[0];
 function run(action:()=>void){try{action();setError("")}catch(e){setError(String(e))}}
 function update(next:SourceDocument[],active=selected){const admitted=validateSourceDocuments(next);setDocuments(admitted);setSelected(admitted.find(d=>d.name===active)?.name??admitted[0].name);generation.current++}
 function edit(text:string){run(()=>update(documents.map(d=>d.name===current.name?{...d,text}:d)))}
 function add(){run(()=>{const name=newName.trim().normalize("NFC");update([...documents,{name,text:""}],name);setNewName("")})}
 async function read(files:File[]){
  const attempt=++generation.current;
  try{
   if(files.length+documents.length>128||files.reduce((sum,f)=>sum+f.size,0)>2_000_000)throw Error("Source import exceeds local limits");
   const additions=await Promise.all(files.map(async f=>({name:f.name,text:new TextDecoder("utf-8",{fatal:true}).decode(await f.arrayBuffer())})));
   if(attempt!==generation.current)throw Error("Source workspace changed during import; retry explicitly");
   update([...documents,...additions],additions[0]?.name);setError("");setStatus(t("candidateSourceImported","Source documents imported"));
  }catch(e){if(attempt===generation.current)setError(String(e))}
 }
 const stale=preview!==null&&(preview.length!==documents.length||preview.some((p,i)=>p.name!==documents[i].name||p.before!==documents[i].text));
 const canUndo=lastEdit!==null&&JSON.stringify(documents)===JSON.stringify(lastEdit.after);
 const previewCount=preview?.reduce((sum,p)=>sum+p.count,0)??0;
 return <section className="panel" aria-label={t("candidateSourceTitle","Local source workbench")}>
 <h2><LocaleText code="candidateSourceTitle" fallback="Local source workbench"/></h2>
 <p className="note"><LocaleText code="candidateSourceScope" fallback="Local scratch documents only. Export work explicitly."/></p>
 <div className="sim-controls"><label><LocaleText code="sourceDocumentName" fallback="Source document name"/><select value={current.name} onChange={e=>setSelected(e.target.value)}>{documents.map(d=><option key={d.name}>{d.name}</option>)}</select></label><label><LocaleText code="candidateNewSource" fallback="New source filename"/><input maxLength={255} value={newName} onChange={e=>setNewName(e.target.value)}/></label></div>
 <div className="panel-actions"><button disabled={!newName.trim()} onClick={add}><LocaleText code="candidateAddSource" fallback="Add scratch document"/></button><input ref={file} type="file" multiple hidden onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value="";if(files.length)void read(files)}}/><button onClick={()=>file.current?.click()}><LocaleText code="openSource" fallback="Open source"/></button><button disabled={documents.length===1} onClick={()=>{if(window.confirm(t("candidateSourceRemove","Remove this local scratch document?")))run(()=>update(documents.filter(d=>d.name!==current.name)))}}><LocaleText code="remove" fallback="Remove"/></button><button onClick={()=>download(current.name,current.text)}><LocaleText code="exportSource" fallback="Export source"/></button></div>
 <textarea dir="ltr" spellCheck={false} ref={editor} className="source-editor" aria-label={t("candidateScratchSource","Scratch source")} value={current.text} onChange={e=>edit(e.target.value)}/>
 <p className="note">{sourceLanguage(current.name)} · {new TextEncoder().encode(current.text).length} B</p>
 <div className="sim-controls"><label><LocaleText code="findText" fallback="Literal search"/><input value={query} onChange={e=>{setQuery(e.target.value);setPreview(null)}} maxLength={4096}/></label><label><LocaleText code="replaceWith" fallback="Replacement text"/><input value={replacement} onChange={e=>{setReplacement(e.target.value);setPreview(null)}} maxLength={4096}/></label></div>
 <div className="panel-actions"><button disabled={!query} onClick={()=>run(()=>setOutput(findInSourceWorkspace(documents,query)))}><LocaleText code="searchAllDocuments" fallback="Find occurrences"/></button><button disabled={!query} onClick={()=>run(()=>{setPreview(stageSourceReplacement(documents,query,replacement));setOutput(null)})}><LocaleText code="previewReplacement" fallback="Preview workspace replacement"/></button>
 <button onClick={()=>run(()=>setOutput(sourceSymbols(current.text,sourceLanguage(current.name))))}><LocaleText code="refreshOutline" fallback="Lexical outline"/></button><button onClick={()=>run(()=>setOutput(sourceCompletions(current.text,sourceLanguage(current.name),query)))}><LocaleText code="candidateCompletions" fallback="Lexical completions"/></button><button onClick={()=>run(()=>setOutput(conflictMarkers(current.text)))}><LocaleText code="candidateConflicts" fallback="Find conflict markers"/></button><button onClick={()=>run(()=>{edit(formatSourceWhitespace(current.text));setStatus(t("candidateWhitespace","Trailing whitespace normalized"))})}><LocaleText code="candidateFormat" fallback="Format whitespace"/></button></div>
 {preview&&<section aria-label={t("previewReplacement","Preview workspace replacement")}><p>{previewCount} · {stale?t("candidateStalePreview","Workspace changed; preview again"):t("candidatePreviewReady","Replacement preview ready")}</p>
 <table><thead><tr><th><LocaleText code="sourceDocumentName" fallback="Source document name"/></th><th><LocaleText code="candidateMatches" fallback="Matches"/></th></tr></thead><tbody>{preview.filter(p=>p.count>0).map(p=><tr key={p.name}><td>{p.name}</td><td>{p.count}</td></tr>)}</tbody></table>
 <details><summary><LocaleText code="candidateReviewChanges" fallback="Review line changes"/></summary>{preview.filter(p=>p.count>0).map(p=><div key={p.name}><h3>{p.name}</h3><pre className="wrap-pre" dir="ltr">{(()=>{try{const diff=lineChange(p.before,p.after);return JSON.stringify({startLine:diff.startLine,removed:diff.removed.slice(0,40),added:diff.added.slice(0,40),truncated:diff.removed.length>40||diff.added.length>40},null,2).slice(0,16000)}catch{return "Line preview unavailable; exact staged text retained."}})()}</pre></div>)}</details>
 <button disabled={stale||previewCount===0} onClick={()=>{if(window.confirm(t("candidateApplyReplacementConfirm","Apply the reviewed replacement to these local scratch documents?")))run(()=>{const next=commitSourceReplacement(documents,preview);setLastEdit({before:structuredClone(documents),after:next});update(next);setPreview(null);setStatus(t("candidateReplacementApplied","Replacement applied"))})}}><LocaleText code="applyPreview" fallback="Apply reviewed replacement"/></button><button onClick={()=>setPreview(null)}><LocaleText code="cancel" fallback="Cancel"/></button></section>}
 <button disabled={!canUndo} onClick={()=>run(()=>{if(lastEdit&&canUndo){update(lastEdit.before);setLastEdit(null);setPreview(null);setStatus(t("candidateReplacementUndone","Replacement undone"))}})}><LocaleText code="undoLastEdit" fallback="Undo last edit"/></button><p role="status">{status}</p>{error&&<p role="alert" lang="en">{error}</p>}{output!==null&&<pre className="wrap-pre" dir="ltr">{JSON.stringify(output,null,2)}</pre>}
 <NativeDevelopmentPanel documents={documents} current={current} cursor={()=>editor.current?.selectionStart??0} replace={next=>update(next)} navigate={(name,start,end)=>{setSelected(name);requestAnimationFrame(()=>{editor.current?.focus();editor.current?.setSelectionRange(start,end)})}}/>
 </section>
}
