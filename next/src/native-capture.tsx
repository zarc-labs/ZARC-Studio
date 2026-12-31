// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useEffect,useRef,useState} from "react";
import {GENESIS_CAPTURE_ROLES,inspectGenesisNativeCapture,MAX_GENESIS_CAPTURE_BYTES} from "../../studio/runtime-observation.mjs";
import {LocaleText} from "./locale";

type Capture=Awaited<ReturnType<typeof inspectGenesisNativeCapture>>;
type Round=Capture["rounds"][number];
const PAGE=50;
export function NativeCapture(){
 const [digest,setDigest]=useState(""),[capture,setCapture]=useState<Capture|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[zone,setZone]=useState(GENESIS_CAPTURE_ROLES[0]),[filter,setFilter]=useState("all"),[page,setPage]=useState(0);
 const request=useRef(0);
 useEffect(()=>()=>{request.current++},[]);
 function reset(){request.current++;setCapture(null);setBusy(false);setError("");setPage(0)}
 async function read(file:File){
  const token=++request.current,pin=digest.trim();setCapture(null);setPage(0);setError("");setBusy(true);
  try{
   if(file.size===0||file.size>MAX_GENESIS_CAPTURE_BYTES)throw Error("Select a nonempty capture within the 32 MiB limit");
   const value=await inspectGenesisNativeCapture(new Uint8Array(await file.arrayBuffer()),pin);
   if(token===request.current)setCapture(value);
  }catch(e){if(token===request.current)setError(String(e))}
  finally{if(token===request.current)setBusy(false)}
 }
 const zoneIndex=GENESIS_CAPTURE_ROLES.indexOf(zone);
 const rounds=capture?.rounds.filter((r:Round)=>filter==="all"||filter==="incomplete"&&!r.all_zones_observed||filter==="unacknowledged"&&r.zones.some((z:Round["zones"][number])=>z.led!==null&&!z.led.acknowledged))??[];
 const pages=Math.max(1,Math.ceil(rounds.length/PAGE)),visible=rounds.slice(page*PAGE,(page+1)*PAGE);
 function save(){if(!capture)return;const url=URL.createObjectURL(new Blob([JSON.stringify(capture,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="genesis-native-capture-inspection.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 const tracks=[{name:"Button sample",value:(r:Round)=>r.zones[zoneIndex].button},{name:"LED command",value:(r:Round)=>r.zones[zoneIndex].led?.command??null},{name:"Acknowledgement",value:(r:Round)=>r.zones[zoneIndex].led===null?null:Number(r.zones[zoneIndex].led.acknowledged)}];
 return <section aria-label="Retained native capture inspection"><h2>Retained Genesis UART capture</h2><p className="note">Offline inspection only. Provide the raw central UART capture and an independently obtained lowercase SHA-256. This reports captured central UDP messages, not independent GPIO readback, authenticated source, synchronized time, live operation or acceptance. It is separate from the synthetic supplier fixture.</p>
 <label>Independent capture SHA-256<input value={digest} onChange={e=>{reset();setDigest(e.target.value)}} autoComplete="off" spellCheck={false} maxLength={64}/></label>
 <label>Raw UART capture file<input type="file" disabled={!/^[a-f0-9]{64}$/.test(digest.trim())||busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void read(f)}}/></label><button onClick={()=>{reset();setDigest("")}}><LocaleText code="clear" fallback="Clear"/></button>
 {busy&&<p role="status">Validating capture bytes and sequence</p>}{error&&<p role="alert">{error}</p>}
 {capture&&<><p role="status">Digest matched · {capture.completed_rounds} completed rounds · {capture.trailing_round_incomplete?"incomplete trailing round retained as a status only":"no incomplete trailing round"}</p><p className="wrap-pre">SHA-256: {capture.capture_sha256}</p><p>Scope: {capture.observed_scope} · Source authenticity: {capture.producer_authenticity} · Clock order: {capture.clock_order} · Acceptance: {capture.acceptance}</p>
 <div className="sim-controls"><label>Native capture zone<select value={zone} onChange={e=>setZone(e.target.value as typeof zone)}>{GENESIS_CAPTURE_ROLES.map(z=><option key={z}>{z}</option>)}</select></label><label>Native capture filter<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}><option value="all">All completed rounds</option><option value="incomplete">Rounds with unavailable zone</option><option value="unacknowledged">Rounds with NO_ACK</option></select></label></div>
 <div className="panel-actions"><button disabled={page===0} onClick={()=>setPage(p=>p-1)}><LocaleText code="previous" fallback="Previous"/></button><button disabled={page>=pages-1} onClick={()=>setPage(p=>p+1)}><LocaleText code="next" fallback="Next"/></button><button onClick={save}>Export native capture inspection</button></div><p>{rounds.length} matched rounds · Page {page+1} / {pages}</p>
 {visible.length>0&&<svg className="topology" viewBox="0 0 640 224" role="img" aria-label={"Discrete retained observations for "+zone+"; sequence only, no time axis"}>{tracks.map((track,index)=>{
 const y=25+index*62;
 return <g key={track.name}><text x="8" y={y+12} fill="currentColor" fontSize="11">{track.name}</text><line x1="152" x2="625" y1={y} y2={y} stroke="#53677e"/><line x1="152" x2="625" y1={y+32} y2={y+32} stroke="#53677e"/><text x="139" y={y+3} fill="currentColor" fontSize="9">1</text><text x="139" y={y+35} fill="currentColor" fontSize="9">0</text>{visible.map((r:Round,i:number)=>{const v=track.value(r),x=155+i*465/Math.max(1,visible.length-1);return v===null?<text x={x} y={y+18} fill="#f2bc71" fontSize="10" key={r.sequence}><title>Sequence {r.sequence}: unavailable</title>×</text>:<circle key={r.sequence} cx={x} cy={y+(v===1?0:32)} r={3.5} fill="#69d9eb"><title>Sequence {r.sequence}: {v}</title></circle>})}</g>
 })}<text x="152" y="214" fontSize="10" fill="currentColor">Sequence {visible[0].sequence} – {visible.at(-1)?.sequence} (filtered; no time axis)</text></svg>}
 <div className="scroll-table" role="region" aria-label="Retained zone observations" tabIndex={0}><table><thead><tr>{["Sequence","Zone","Button","LED command","Acknowledgement","Complete","Warning"].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{visible.map((r:Round)=>{const z=r.zones[zoneIndex];return <tr key={r.sequence}><td>{r.sequence}</td><td>{z.id}</td><td>{z.button??"UNAVAILABLE"}</td><td>{z.led?.command??"UNAVAILABLE"}</td><td>{z.led===null?"UNAVAILABLE":z.led.acknowledged?"ACK":"NO_ACK"}</td><td>{String(r.all_zones_observed)}</td><td>{String(r.warning)}</td></tr>})}</tbody></table></div></>}
 </section>
}
