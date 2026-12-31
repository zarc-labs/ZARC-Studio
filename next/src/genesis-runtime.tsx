// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {LocaleText} from "./locale";
import {useEffect,useState} from "react";
import {RUNTIMES,SERVICES,COMPONENT_BY_ID,DEFAULT_INSTALLED} from "./genesis/model/genesis";
import {utilisation} from "./genesis/model/compat";
import type {Contract} from "./genesis/types";
export type RuntimeMode="stopped"|"running"|"paused";
export type RuntimeState={time:number;mode:RuntimeMode;rate:number;disabled:string[];replay:boolean};
export const initialRuntime:RuntimeState={time:0,mode:"stopped",rate:1,disabled:[],replay:false};
export function GenesisRuntime({installed,contracts,state,change}:{installed:Record<string,string>;contracts:Contract[];state:RuntimeState;change:(fn:(old:RuntimeState)=>RuntimeState)=>void}){
 const [search,setSearch]=useState(""),[selected,setSelected]=useState(""),[filter,setFilter]=useState("all");
 const running=(id:string)=>state.mode!=="stopped"&&!state.disabled.includes(id);
 const services=SERVICES.filter(s=>!selected||s.host===selected);
 function nominalValue(id:string,t:number):number|string|null{
   const s=t/1000;switch(id){
   case "sig-speed":return Math.max(0,62+28*Math.sin(s/9)+6*Math.sin(s/2.3));
   case "sig-brake-p":return Math.max(0,46*Math.sin(s/9+2.2)-8);
   case "sig-pad-t":return Math.round(182+60*Math.sin(s/30)+s*.4);
   case "sig-rdr-range":return 84+40*Math.sin(s/7);
   case "sig-rdr-count":return Math.round(6+3*Math.sin(s/5));
   case "sig-cam-fps":return s%17<.6?27:30;
   case "sig-cam-lane":return .18*Math.sin(s/3.1);
   case "sig-soc":return 78.4-s*.021;
   case "sig-cell-t":return 31+2*Math.sin(s/40)+s*.012;
   case "sig-pack-v":return 742+6*Math.sin(s/4)-s*.05;
   case "sig-chg-i":return 0;
   case "sig-torque":return 120*Math.sin(s/9+.5)+30*Math.sin(s/1.7);
   case "sig-motor-t":return 64+s*.03+1.5*Math.sin(s/11);
   case "sig-hl-l":case "sig-hl-r":return s<30?"LOW":s<75?"HIGH":"LOW";
   case "sig-door":return s<15?"UNLOCKED":"LOCKED";
   case "sig-chg-st":return "LOCKED";
   default:return null;
   }
 }
 const samples=contracts.flatMap(c=>c.signals.map(s=>{const time=Math.floor(state.time/Math.max(1,s.periodMs))*Math.max(1,s.periodMs);const value=running(c.provider)?nominalValue(s.id,time):null;const quality=value===null?"Unavailable":typeof value==="number"&&(value<s.min||value>s.max)?"Outside declared range":"Synthetic";return {contract:c.name,provider:c.provider,consumers:c.consumers.join(", "),name:s.name,unit:s.unit,value,quality,age:state.time-time,count:running(c.provider)?Math.floor(state.time/Math.max(1,s.periodMs))+1:0}})).filter(s=>(!selected||s.provider===selected)&&(filter==="all"||s.quality===filter)&&(s.name+" "+s.contract+" "+s.provider).toLowerCase().includes(search.toLowerCase()));
 return <><h2>Genesis nominal synthetic scenario</h2><p className="note">Logical fixture lifecycle and deterministic nominal samples. Publication totals are calculated from declared periods; no native execution, actual message transport or physical data.</p><div className="panel-actions"><button onClick={()=>change(s=>({...s,mode:"running",replay:false,time:s.time>=120000?0:s.time}))} disabled={state.mode==="running"}>Run / resume</button><button onClick={()=>change(s=>({...s,mode:"paused"}))} disabled={state.mode!=="running"}>Pause</button><button onClick={()=>change(s=>({...s,mode:"paused",time:Math.min(120000,s.time+100)}))} disabled={state.mode==="running"}>Step 100 ms</button><button onClick={()=>change(s=>({...s,mode:"stopped",time:0}))}><LocaleText code="stop" fallback="Stop"/></button><button onClick={()=>change(s=>({...s,mode:"running",time:0,disabled:[],replay:true}))}>Replay nominal scenario</button></div><label>Logical timeline {(state.time/1000).toFixed(1)} s<input type="range" min={0} max={120000} step={100} value={state.time} onChange={e=>change(s=>({...s,mode:"paused",time:Number(e.target.value),replay:true}))}/></label><label>Rate<select value={state.rate} onChange={e=>change(s=>({...s,rate:Number(e.target.value)}))}>{[.25,.5,1,2,4].map(v=><option key={v} value={v}>{v}×</option>)}</select></label><p>{state.mode} · {state.replay?"Deterministic replay":"Nominal reference"} </p><div className="scroll-table"><table><thead><tr><th>Runtime</th><th>Installed</th><th>Declared CPU</th><th>Lifecycle</th></tr></thead><tbody>{RUNTIMES.map(r=><tr key={r.id}><td><button onClick={()=>setSelected(r.nodeId)}>{r.nodeId}</button></td><td>{COMPONENT_BY_ID[installed[r.nodeId]??DEFAULT_INSTALLED[r.nodeId]]?.model}</td><td>{(utilisation(r.nodeId,installed).cpu*100).toFixed(1)}%</td><td><button disabled={state.mode==="stopped"} onClick={()=>change(s=>({...s,disabled:s.disabled.includes(r.nodeId)?s.disabled.filter(id=>id!==r.nodeId):[...s.disabled,r.nodeId]}))}>{running(r.nodeId)?"Stop fixture instance":"Start fixture instance"}</button></td></tr>)}</tbody></table></div><button onClick={()=>setSelected("")}>All instances</button><h2>Service registry</h2><table><thead><tr><th><LocaleText code="service" fallback="Service"/></th><th>Host</th><th>Declared publishes</th><th>Declared subscribes</th></tr></thead><tbody>{services.map(s=><tr key={s.id}><td>{s.name}</td><td>{s.host}</td><td className="wrap-cell">{s.publishes.join(", ")}</td><td className="wrap-cell">{s.subscribes.join(", ")}</td></tr>)}</tbody></table><h2>Nominal signal projection</h2><label><LocaleText code="search" fallback="Search"/><input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Quality<select value={filter} onChange={e=>setFilter(e.target.value)}>{["all","Synthetic","Unavailable","Outside declared range"].map(q=><option key={q}>{q}</option>)}</select></label><div className="scroll-table"><table><thead><tr><th><LocaleText code="signal" fallback="Signal"/></th><th>Value</th><th><LocaleText code="assistantProviderLabel" fallback="Provider"/></th><th>Consumers</th><th>Quality</th><th>Calculated publications</th></tr></thead><tbody>{samples.map((s,i)=><tr key={i}><td>{s.name}</td><td>{typeof s.value==="number"?s.value.toFixed(2):s.value??"—"} {s.unit}</td><td>{s.provider}</td><td className="wrap-cell">{s.consumers}</td><td>{s.quality}</td><td>{s.count}</td></tr>)}</tbody></table></div></>
}
export function useGenesisClock(state:RuntimeState,change:(fn:(old:RuntimeState)=>RuntimeState)=>void){
 useEffect(()=>{if(state.mode!=="running")return;const timer=window.setInterval(()=>change(s=>{const time=Math.min(120000,s.time+100);return {...s,time,mode:time===120000?"paused":s.mode}}),100/state.rate);return()=>window.clearInterval(timer)},[state.mode,state.rate,change]);
}
