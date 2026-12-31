// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {LocaleText} from "./locale";
import {useEffect,useState} from "react";
import {RUNTIMES,SERVICES,COMPONENT_BY_ID,DEFAULT_INSTALLED} from "./genesis/model/genesis";
import {utilisation} from "./genesis/model/compat";
import {INITIAL_CONTRACTS} from "./genesis/contracts";
import {advanceRuntime,stepRuntime,seekRuntime,replayRuntime,newRuntime,nodeState,recordEvent,projectSignals,eventSeverity,DURATION_MS,TICK_MS,type RuntimeState,type RuntimeAction} from "./genesis/model/runtime";
import {downloadJson} from "./genesis/model/evidence-package";
import type {Contract} from "./genesis/types";
export type {RuntimeState} from "./genesis/model/runtime";

const eventLabels:Record<RuntimeAction,string>={stop:"Fixture stopped",start:"Fixture restarted","inject-offline":"Offline fault injected",recover:"Offline fault recovered"};

export function GenesisTrace({state}:{state:RuntimeState}){
 const [query,setQuery]=useState(""),[severity,setSeverity]=useState("all"),[node,setNode]=useState("all"),[scope,setScope]=useState("cursor");
 const events=state.events.filter(e=>(scope==="all"||e.timeMs<=state.time)&&(severity==="all"||eventSeverity(e)===severity)&&(node==="all"||node===e.node)&&(eventLabels[e.action]+" "+e.node).toLowerCase().includes(query.toLowerCase()));
 return <section aria-label="Genesis fixture trace"><h2>Fixture lifecycle and fault trace</h2><p className="note">Logical operator actions, not observed network messages. At the replay cursor, later events have not occurred yet.</p><div className="sim-controls"><label>Trace search<input value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Trace severity<select value={severity} onChange={e=>setSeverity(e.target.value)}>{["all","info","warning","error"].map(s=><option key={s}>{s}</option>)}</select></label><label>Trace node<select value={node} onChange={e=>setNode(e.target.value)}><option value="all">All runtime nodes</option>{RUNTIMES.map(r=><option key={r.id} value={r.nodeId}>{r.nodeId}</option>)}</select></label><label>Trace time window<select value={scope} onChange={e=>setScope(e.target.value)}><option value="cursor">Through cursor</option><option value="all">Entire retained trace</option></select></label></div>
 <button onClick={()=>downloadJson("genesis-synthetic-trace.json",{schema:"zarc-studio.genesis-fixture-trace/1",provenance:"Synthetic operator actions on logical clock; not transmitted or observed messages",cursorMs:state.time,events:state.events})}>Export complete fixture trace</button>
 <p role="status">{events.length} of {state.events.length} fixture events</p><div className="scroll-table"><table><thead><tr><th>Sequence</th><th>Logical time</th><th>Node</th><th>Severity</th><th>Action</th></tr></thead><tbody>{events.map(e=><tr key={e.id}><td>{e.id}</td><td>{e.timeMs} ms</td><td>{e.node}</td><td>{eventSeverity(e)}</td><td>{eventLabels[e.action]}</td></tr>)}</tbody></table></div></section>;
}

export function GenesisRuntime({installed,contracts,state,change}:{installed:Record<string,string>;contracts:Contract[];state:RuntimeState;change:(fn:(old:RuntimeState)=>RuntimeState)=>void}){
 const [search,setSearch]=useState(""),[selected,setSelected]=useState(""),[filter,setFilter]=useState("all"),[faultNode,setFaultNode]=useState("esc"),[error,setError]=useState("");
 const services=SERVICES.filter(s=>!selected||s.host===selected);
 const samples=projectSignals(state,contracts,INITIAL_CONTRACTS).filter(s=>(!selected||s.provider===selected)&&(filter==="all"||s.quality===filter)&&(s.name+" "+s.contract+" "+s.provider).toLowerCase().includes(search.toLowerCase()));
 const editable=state.mode!=="stopped"&&!state.replay;
 const fault=nodeState(state.events,faultNode,state.time).fault;
 function mutate(node:string,action:RuntimeAction){
  try{recordEvent(state,node,action);change(old=>{try{return recordEvent(old,node,action)}catch{return old}});setError("")}catch(e){setError(String(e))}
 }
 return <><h2>Genesis nominal synthetic scenario</h2>
 <p className="note">Deterministic nominal formulas and projected publication instants; no native execution, actual message transport or physical data. Offline injection affects only this fixture projection.</p>
 <div className="panel-actions"><button onClick={()=>change(s=>s.time>=DURATION_MS?{...s,time:0,mode:"running",replay:true}:{...s,mode:"running"})} disabled={state.mode==="running"}>Run / resume</button>
 <button onClick={()=>change(s=>({...s,mode:"paused"}))} disabled={state.mode!=="running"}>Pause</button>
 <button onClick={()=>change(stepRuntime)} disabled={state.mode==="running"}>Step 100 ms</button>
 <button onClick={()=>change(s=>({...s,mode:"stopped"}))}><LocaleText code="stop" fallback="Stop"/></button>
 <button onClick={()=>change(replayRuntime)}>Replay retained scenario</button>
 <button onClick={()=>{if(!state.events.length||window.confirm("Start a fresh fixture session and discard its retained trace?"))change(()=>newRuntime())}}>New nominal session</button></div>
 <label>Logical timeline {(state.time/1000).toFixed(1)} s<input aria-label="Logical timeline" type="range" min={0} max={DURATION_MS} step={TICK_MS} value={state.time} onChange={e=>change(s=>seekRuntime(s,Number(e.target.value)))}/></label>
 <label>Rate<select value={state.rate} onChange={e=>change(s=>({...s,rate:Number(e.target.value)}))}>{[.25,.5,1,2,4].map(v=><option key={v} value={v}>{v}×</option>)}</select></label>
 <p role="status">{state.mode} · {state.replay?"Deterministic replay":"Nominal reference"} · {state.time} ms</p>
 <h2>Offline fault injection and recovery</h2><label>Fault target<select value={faultNode} onChange={e=>setFaultNode(e.target.value)}>{RUNTIMES.map(r=><option key={r.id} value={r.nodeId}>{r.nodeId}</option>)}</select></label>
 <div className="panel-actions"><button disabled={!editable||fault} onClick={()=>mutate(faultNode,"inject-offline")}>Inject synthetic offline fault</button><button disabled={!editable||!fault} onClick={()=>mutate(faultNode,"recover")}>Recover synthetic offline fault</button></div>
 <p role="status">{faultNode}: {fault?"offline fault active":"no offline fault"}</p>{error&&<p role="alert">{error}</p>}
 <div className="scroll-table"><table><thead><tr><th>Runtime</th><th>Installed</th><th>Declared CPU</th><th>Lifecycle</th></tr></thead><tbody>{RUNTIMES.map(r=>{const n=nodeState(state.events,r.nodeId,state.time);return <tr key={r.id}><td><button onClick={()=>setSelected(r.nodeId)}>{r.nodeId}</button></td><td>{COMPONENT_BY_ID[installed[r.nodeId]??DEFAULT_INSTALLED[r.nodeId]]?.model}</td><td>{(utilisation(r.nodeId,installed).cpu*100).toFixed(1)}%</td><td>{state.mode==="stopped"?"Session stopped":n.fault?"Fault offline":n.stopped?"Stopped":"Available"} <button disabled={!editable} onClick={()=>mutate(r.nodeId,n.stopped?"start":"stop")}>{n.stopped?"Start fixture instance":"Stop fixture instance"}</button></td></tr>})}</tbody></table></div>
 <button onClick={()=>setSelected("")}>All instances</button><h2>Service registry</h2><table><thead><tr><th><LocaleText code="service" fallback="Service"/></th><th>Host</th><th>Declared publishes</th><th>Declared subscribes</th></tr></thead><tbody>{services.map(s=><tr key={s.id}><td>{s.name}</td><td>{s.host}</td><td className="wrap-cell">{s.publishes.join(", ")}</td><td className="wrap-cell">{s.subscribes.join(", ")}</td></tr>)}</tbody></table>
 <h2>Nominal signal projection</h2><label><LocaleText code="search" fallback="Search"/><input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Quality<select value={filter} onChange={e=>setFilter(e.target.value)}>{["all","Synthetic","Unavailable","Outside declared range/type"].map(q=><option key={q}>{q}</option>)}</select></label><div className="scroll-table"><table aria-label="Nominal signal projection"><thead><tr><th><LocaleText code="signal" fallback="Signal"/></th><th>Value</th><th><LocaleText code="assistantProviderLabel" fallback="Provider"/></th><th>Consumers</th><th>Quality</th><th>Sample age</th><th>Calculated publications</th></tr></thead><tbody>{samples.map(s=><tr key={s.id}><td>{s.name}</td><td>{typeof s.value==="number"?s.value.toFixed(2):s.value??"—"} {s.unit}</td><td>{s.provider}</td><td className="wrap-cell">{s.consumers}</td><td>{s.quality}</td><td>{s.age===null?"—":s.age+" ms"}</td><td>{s.count}</td></tr>)}</tbody></table></div>
 <GenesisTrace state={state}/></>;
}
export function useGenesisClock(state:RuntimeState,change:(fn:(old:RuntimeState)=>RuntimeState)=>void){
 useEffect(()=>{if(state.mode!=="running")return;const timer=window.setInterval(()=>change(advanceRuntime),TICK_MS/state.rate);return()=>window.clearInterval(timer)},[state.mode,state.rate,change]);
}
