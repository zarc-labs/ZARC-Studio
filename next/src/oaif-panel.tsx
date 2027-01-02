// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {useEffect,useRef,useState} from "react";
import type {Snapshot} from "./domain";
import {useInterfaceLanguage} from "./locale";
import {OAIF_RELEASE,OAIF_FAMILIES,oaifScaffold,oaifDraftBytes,readOaifFile,createOaifReviewSession,
 declarationPage,historicalPage,inspectHistoricalOaif,createProjectAssociation} from "./oaif-workflow.mjs";
type Result=Awaited<ReturnType<typeof import("./oaif-workflow.mjs").inspectOaifDeclaration>>;
type Historical=Awaited<ReturnType<typeof inspectHistoricalOaif>>;
type Association=Awaited<ReturnType<typeof createProjectAssociation>>;
function download(name:string,blob:Blob){const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function Paginator({page,pages,count,onPage}:{page:number;pages:number;count:number;onPage:(page:number)=>void}){
 const {t}=useInterfaceLanguage();
 return <div className="panel-actions"><button disabled={page===0} onClick={()=>onPage(page-1)}>{t("previous","Previous")}</button><span role="status">{page+1}/{pages} · {count} {t("rows","rows")}</span><button disabled={page+1>=pages} onClick={()=>onPage(page+1)}>{t("next","Next")}</button></div>
}
export function OaifPanel({snapshot}:{snapshot:Snapshot}){
 const {t}=useInterfaceLanguage(),[session]=useState(createOaifReviewSession),generation=useRef(0);
 const [mode,setMode]=useState<"pinned"|"draft">("pinned"),[source,setSource]=useState<File|null>(null),[pin,setPin]=useState(""),[library,setLibrary]=useState<File|null>(null),[timing,setTiming]=useState<File|null>(null);
 const [family,setFamily]=useState("semantic-library"),[draft,setDraft]=useState(()=>oaifScaffold("semantic-library"));
 const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[filter,setFilter]=useState(""),[page,setPage]=useState(0);
 const [kind,setKind]=useState<"ecu"|"service">("ecu"),[entity,setEntity]=useState(""),[rationale,setRationale]=useState(""),[association,setAssociation]=useState<Association|null>(null),[associationBasis,setAssociationBasis]=useState("");
 const file=useRef<HTMLInputElement>(null),libraryFile=useRef<HTMLInputElement>(null),timingFile=useRef<HTMLInputElement>(null);
 const [historyFile,setHistoryFile]=useState<File|null>(null),[historyPin,setHistoryPin]=useState(""),[history,setHistory]=useState<Historical|null>(null),[historyError,setHistoryError]=useState(""),[historyBusy,setHistoryBusy]=useState(false),[historyFilter,setHistoryFilter]=useState(""),[historyPage,setHistoryPage]=useState(0),historyGeneration=useRef(0);
 const projectBasis=JSON.stringify(snapshot),projectBasisRef=useRef(projectBasis),associationGeneration=useRef(0);
 projectBasisRef.current=projectBasis;
 useEffect(()=>()=>{generation.current++;historyGeneration.current++;associationGeneration.current++;session.clear()},[session]);
 const definition=OAIF_FAMILIES.find(item=>item.key===family)!;
 const collection=kind==="ecu"?snapshot.ecus:snapshot.services;
 const activeEntity=collection.some(item=>item.id===entity)?entity:collection[0]?.id??"";
 const visible=result?declarationPage(result.document,filter,page):null;
 const historical=history?historicalPage(history,historyFilter,historyPage):null;
 const validAssociation=association&&associationBasis===projectBasis;
 function reset(){generation.current++;associationGeneration.current++;session.clear();setResult(null);setBusy(false);setError("");setFilter("");setPage(0);setAssociation(null)}
 function resetHistorical(){historyGeneration.current++;setHistory(null);setHistoryError("");setHistoryBusy(false);setHistoryFilter("");setHistoryPage(0)}
 function resetAssociation(){associationGeneration.current++;setAssociation(null)}
 async function inspect(){
  reset();const ticket=generation.current;setBusy(true);
  try{
   const raw=mode==="draft"?oaifDraftBytes(draft):await readOaifFile(source);
   const libraryBytes=library?await readOaifFile(library):undefined,timingBytes=timing?await readOaifFile(timing):undefined;
   if(ticket!==generation.current)return;
   const candidate=await session.run(raw,{mode,pin,libraryBytes,timingBytes});
   if(ticket===generation.current&&candidate)setResult(candidate);
  }catch(e){if(ticket===generation.current)setError(e instanceof Error?e.message:String(e))}
  finally{if(ticket===generation.current)setBusy(false)}
 }
 async function reviewHistory(){
  resetHistorical();const ticket=historyGeneration.current;setHistoryBusy(true);
  try{const candidate=await inspectHistoricalOaif(await readOaifFile(historyFile),historyPin);if(ticket===historyGeneration.current)setHistory(candidate)}
  catch(e){if(ticket===historyGeneration.current)setHistoryError(e instanceof Error?e.message:String(e))}
  finally{if(ticket===historyGeneration.current)setHistoryBusy(false)}
 }
 async function associate(){
  if(!result)return;resetAssociation();const ticket=associationGeneration.current,basis=projectBasis;
  try{const record=await createProjectAssociation({result,snapshot,entityKind:kind,entityId:activeEntity,rationale});
   if(ticket===associationGeneration.current&&basis===projectBasisRef.current){setAssociation(record);setAssociationBasis(basis);setError("")}}
  catch(e){if(ticket===associationGeneration.current)setError(e instanceof Error?e.message:String(e))}
 }
 return <section className="panel" aria-label="OAIF 7 declaration engineering">
  <h2>OAIF {OAIF_RELEASE.version} declaration engineering</h2>
  <p className="note">Frozen authority: <code>{OAIF_RELEASE.commit}</code>. Local byte-level admission is not source authenticity, implementation binding, runtime conformance, product acceptance or qualification.</p>
  <label>Admission mode<select value={mode} onChange={e=>{reset();setMode(e.target.value as "pinned"|"draft");setSource(null);setPin("");setLibrary(null);setTiming(null);if(libraryFile.current)libraryFile.current.value="";if(timingFile.current)timingFile.current.value=""}}><option value="pinned">Inspect separately pinned local document</option><option value="draft">Author and validate a local draft</option></select></label>
  {mode==="pinned"?<div className="sim-controls">
   <label>Declaration JSON file<input ref={file} type="file" accept=".json,application/json" onChange={e=>{reset();setSource(e.target.files?.[0]??null)}}/></label>
   <label>Separately supplied SHA-256 pin<input value={pin} maxLength={64} spellCheck={false} onChange={e=>{reset();setPin(e.target.value)}} autoComplete="off"/></label>
  </div>:<>
   <label>Document family<select value={family} onChange={e=>{reset();setFamily(e.target.value)}}>{OAIF_FAMILIES.map(item=><option key={item.key} value={item.key}>{item.title} · {item.format}</option>)}</select></label>
   <p>Required fields: <code>{definition.required.join(", ")}</code>. {definition.library?"A separate admitted semantic library is required. ":""}{definition.timing?"A timing document may be supplied.":""}</p>
   <button onClick={()=>{if(window.confirm("Replace the current draft with an incomplete schema scaffold?")){reset();setDraft(oaifScaffold(family))}}}>Start schema scaffold</button>
   <label>Draft JSON (exact UTF-8 bytes are exported; no numeric normalization)<textarea rows={15} spellCheck={false} maxLength={2*1024*1024} value={draft} onChange={e=>{reset();setDraft(e.target.value)}}/></label>
   <button onClick={()=>download("oaif-local-draft.json",new Blob([draft],{type:"application/json"}))}>Export unvalidated draft</button>
  </>}
  <details open={mode==="draft"&&definition.library}><summary>External declaration context</summary>
   <p className="note">Supply a library for composition, interaction or representation declarations; a timing input is optional only for interaction. Unexpected context is refused by the core.</p>
   <label>Local semantic library JSON<input ref={libraryFile} type="file" accept=".json,application/json" onChange={e=>{reset();setLibrary(e.target.files?.[0]??null)}}/></label>
   <label>Local timing JSON<input ref={timingFile} type="file" accept=".json,application/json" onChange={e=>{reset();setTiming(e.target.files?.[0]??null)}}/></label>
   <button onClick={()=>{reset();setLibrary(null);setTiming(null);if(libraryFile.current)libraryFile.current.value="";if(timingFile.current)timingFile.current.value=""}}>Clear context</button>
  </details>
  <div className="panel-actions"><button className="primary" disabled={busy||mode==="pinned"&&(!source||!/^[a-f0-9]{64}$/.test(pin))||mode==="draft"&&!draft.trim()} onClick={()=>void inspect()}>{mode==="draft"?"Validate draft":"Verify pin and admit"}</button><button onClick={reset}>{t("clear","Clear result")}</button></div>
  {busy&&<p role="status">Validating exact local bytes…</p>}{error&&<p role="alert">{error}</p>}
  {result&&visible&&<>
   <p role="status"><strong>ADMIT</strong> · {result.format} · {result.pinMatched?"Separate source pin matched":"Local draft: calculated digest only"}</p>
   <p>Source SHA-256: <code>{result.sha256}</code></p>{Object.entries(result.contextDigests).map(([name,digest])=><p key={name}>{name} SHA-256: <code>{String(digest)}</code></p>)}
   <button onClick={()=>download("oaif-admitted-declaration.json",new Blob([result.bytes],{type:"application/json"}))}>Export exact admitted bytes</button>
   <label>Filter declaration fields<input maxLength={128} value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}/></label>
   <p className="note">Parsed field presentation only; use the exact-byte export for lossless exchange.</p>
   <div className="scroll-table" role="region" aria-label="Admitted declaration fields" tabIndex={0}><table><caption>Admitted declaration fields</caption><thead><tr><th scope="col">Field</th><th scope="col">Declared value</th></tr></thead><tbody>{visible.rows.map(([name,value],i)=><tr key={i}><th scope="row">{name}</th><td className="wrap-cell">{value}</td></tr>)}</tbody></table></div>
   <Paginator {...visible} onPage={setPage}/>
   <h3>Project entity association</h3><p className="note">Declare a local review association for the active project. This is not an OAIF runtime mapping or proof of interoperability. Changing the project invalidates the association export.</p>
   <div className="sim-controls"><label>Entity kind<select value={kind} onChange={e=>{resetAssociation();setKind(e.target.value as "ecu"|"service");setEntity("")}}><option value="ecu">ECU</option><option value="service">Service</option></select></label>
   <label>Project entity<select value={activeEntity} onChange={e=>{resetAssociation();setEntity(e.target.value)}}>{collection.map(item=><option value={item.id} key={item.id}>{item.name} · {item.id}</option>)}</select></label>
   <label>Association rationale<input value={rationale} maxLength={500} onChange={e=>{resetAssociation();setRationale(e.target.value)}}/></label></div>
   <button disabled={!activeEntity||!rationale.trim()} onClick={()=>void associate()}>Declare local association</button>
   {validAssociation?<><p role="status">Association declared for {association.entity.id} · project snapshot {association.project.snapshotSha256}</p><button onClick={()=>download("oaif-local-association.json",new Blob([JSON.stringify(association,null,2)],{type:"application/json"}))}>Export local association</button></>:association&&<p role="status">Project changed; re-declare the association before exporting.</p>}
  </>}
  <details><summary>Historical OAIF review records (read-only, separate from OAIF 7)</summary>
   <p className="note">Only the frozen historical review identity is enforced here. No declaration, 7.0.0 admission, time alignment or product acceptance is established.</p>
   <label>Historical review JSON<input type="file" accept=".json,application/json" onChange={e=>{resetHistorical();setHistoryFile(e.target.files?.[0]??null)}}/></label>
   <label>Separately supplied historical SHA-256 pin<input value={historyPin} maxLength={64} onChange={e=>{resetHistorical();setHistoryPin(e.target.value)}}/></label>
   <button disabled={!historyFile||!/^[a-f0-9]{64}$/.test(historyPin)||historyBusy} onClick={()=>void reviewHistory()}>Verify historical review record</button><button onClick={resetHistorical}>Clear historical result</button>
   {historyBusy&&<p role="status">Verifying historical record…</p>}{historyError&&<p role="alert">{historyError}</p>}
   {history&&historical&&<><p role="status">Historical review identity matched · {history.target.contract} · {history.target.revision} · acceptance NOT RUN</p><p>Record SHA-256: <code>{history.source_record_sha256}</code></p><label>Filter retained historical rows<input maxLength={128} value={historyFilter} onChange={e=>{setHistoryFilter(e.target.value);setHistoryPage(0)}}/></label><div className="scroll-table" role="region" aria-label="Historical review rows" tabIndex={0}><table><caption>Historical review rows (declared local time only)</caption><thead><tr><th scope="col">Values</th></tr></thead><tbody>{historical.rows.map((row:unknown,i:number)=><tr key={i}><td className="wrap-cell">{JSON.stringify(row)}</td></tr>)}</tbody></table></div><Paginator {...historical} onPage={setHistoryPage}/></>}
  </details>
 </section>
}
