// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {Workbench,architectures,vehicleTypes,type Architecture,type VehicleType,type Snapshot} from "./domain";
import {Viewport} from "./viewport";
import "./style.css";
const model=new Workbench();
type View="Architecture"|"Virtual Lab"|"Comparison";
function App(){
 const [snapshot,setSnapshot]=useState(model.snapshot());
 const [view,setView]=useState<View>("Architecture");
 const [picked,setPicked]=useState(snapshot.ecus[0]?.id??"");
 const [status,setStatus]=useState("Local synthetic project · Ready");
 const [kind,setKind]=useState<VehicleType>("EV");
 const [arch,setArch]=useState<Architecture>("zonal");
 const [service,setService]=useState(snapshot.services[0]?.id??"");
 const [target,setTarget]=useState(snapshot.ecus[0]?.id??"");
 const metrics=model.metrics(),available=model.availability();
 const chosen=snapshot.ecus.find(e=>e.id===picked);
 function transaction(action:()=>unknown,message:string){try{action();const p=model.snapshot();setSnapshot(p);setKind(p.kind as VehicleType);setArch(p.architecture as Architecture);setPicked(x=>p.ecus.some(e=>e.id===x)?x:p.ecus[0]?.id??"");setTarget(x=>p.ecus.some(e=>e.id===x)?x:p.ecus[0]?.id??"");setStatus(message)}catch(e){setStatus(e instanceof Error?e.message:String(e))}}
 return <div className="app">
 <header><div className="brand"><div className="mark">Z</div><div><strong>ZARC Studio</strong><small>Next-generation workbench</small></div></div><div className="actions"><button onClick={()=>transaction(()=>{if(!model.undo())throw Error("Nothing to undo")},"Transaction undone")}>Undo</button><button onClick={()=>transaction(()=>{if(!model.redo())throw Error("Nothing to redo")},"Transaction redone")}>Redo</button><button className="primary" onClick={()=>transaction(()=>model.validate(),"Project graph validated")}>Validate project</button></div></header>
 <aside className="nav"><div className="eyebrow">Workspace</div>{(["Architecture","Virtual Lab","Comparison"] as View[]).map(v=><button key={v} className={view===v?"active":""} onClick={()=>setView(v)}>{v}</button>)}<div className="eyebrow">Project</div><label>Vehicle<select value={kind} onChange={e=>setKind(e.target.value as VehicleType)}>{vehicleTypes.map(v=><option key={v}>{v}</option>)}</select></label><label>Architecture<select value={arch} onChange={e=>setArch(e.target.value as Architecture)}>{architectures.map(a=><option key={a}>{a}</option>)}</select></label><button onClick={()=>transaction(()=>model.load(kind,arch),"Reference template applied")}>Apply template</button><div className="eyebrow">Controllers</div>{snapshot.ecus.map(e=><button className={e.id===picked?"selected":""} key={e.id} onClick={()=>setPicked(e.id)}>{e.name}</button>)}</aside>
 <main><div className="heading"><div><div className="eyebrow">Synthetic engineering reference</div><h1>{view}</h1><p>{snapshot.name} · {snapshot.architecture}</p></div><span className="tag">{snapshot.kind}</span></div>
 <div className="metrics">{[["Active controllers",metrics.activeECUs],["Services",snapshot.services.length],["Declared CPU",metrics.declaredCpu],["Unavailable",metrics.unavailableServices]].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
 {view==="Architecture"?<><div className="panel"><h2>Controller topology</h2><Topology snapshot={snapshot} picked={picked} onPick={setPicked}/></div><div className="panel"><h2>Service placement</h2><table><thead><tr><th>Service</th><th>Host</th><th>CPU</th><th>Availability</th></tr></thead><tbody>{snapshot.services.map(s=><tr key={s.id}><td>{s.name}</td><td>{s.ecu}</td><td>{s.cpu}</td><td>{available[s.id]?"Available":"Unavailable"}</td></tr>)}</tbody></table></div></>:view==="Virtual Lab"?<div className="panel"><h2>Spatial controller layout</h2><Viewport snapshot={snapshot}/><p className="note">Synthetic controller positions, not a physical vehicle model.</p></div>:<div className="panel"><h2>Reference architecture comparison</h2><p className="note">Declared template resources and illustrative estimated costs, not measured production values.</p><table><thead><tr><th>Architecture</th><th>Controllers</th><th>CPU</th><th>Cost estimate</th><th>Links</th></tr></thead><tbody>{model.compare().map(v=><tr key={v.architecture}><td>{v.architecture}</td><td>{v.activeECUs}</td><td>{v.declaredCpu}</td><td>{v.estimatedCost}</td><td>{v.declaredLinks}</td></tr>)}</tbody></table></div>}
 </main><aside className="inspector"><div className="eyebrow">Inspector</div><h2>{chosen?.name??"No selection"}</h2>{chosen&&<dl><dt>Identifier</dt><dd>{chosen.id}</dd><dt>CPU capacity</dt><dd>{chosen.cpu}</dd><dt>Assigned services</dt><dd>{snapshot.services.filter(s=>s.ecu===chosen.id).length}</dd><dt>State</dt><dd>{chosen.enabled?"Enabled":"Unavailable"}</dd></dl>}<h2>Placement transaction</h2><label>Service<select value={service} onChange={e=>setService(e.target.value)}>{snapshot.services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Destination<select value={target} onChange={e=>setTarget(e.target.value)}>{snapshot.ecus.filter(e=>e.enabled).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label><button className="primary" onClick={()=>transaction(()=>model.assign(service,target),"Placement committed")}>Commit placement</button></aside>
 <footer role="status">{status}</footer></div>
}
function Topology({snapshot,picked,onPick}:{snapshot:Snapshot;picked:string;onPick:(id:string)=>void}){
 const count=snapshot.ecus.length;
 const positions=new Map(snapshot.ecus.map((e,i)=>[e.id,{x:count===1?400:90+620*(i%4)/3,y:80+Math.floor(i/4)*100}]));
 const height=Math.max(200,150+Math.floor((count-1)/4)*100);
 return <svg viewBox={`0 0 800 ${height}`} className="topology" aria-label="Controller topology">{snapshot.links.map((l,i)=>{const a=positions.get(l.from),b=positions.get(l.to);return a&&b?<line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#526785" strokeWidth="2"/>:null})}{snapshot.ecus.map(e=>{const p=positions.get(e.id)!;return <g key={e.id} role="button" tabIndex={0} aria-label={e.name} onClick={()=>onPick(e.id)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();onPick(e.id)}}}><rect x={p.x-72} y={p.y-26} width="144" height="52" rx="8" fill={e.id===picked?"#133d56":"#202e42"} stroke={e.id===picked?"#59d9eb":"#536681"}/><text x={p.x} y={p.y-2} textAnchor="middle" fill="#e1e9f4" fontSize="11">{e.id}</text><text x={p.x} y={p.y+14} textAnchor="middle" fill="#a2b3c9" fontSize="10">{e.cpu} CPU</text></g>})}</svg>
}
createRoot(document.getElementById("root")!).render(<App/>);
