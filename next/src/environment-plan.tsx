// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useMemo,useState} from "react";
import {ROAD_SURFACE_KEYS} from "../../lab/environment-surfaces.mjs";
import {addPlanObject,insertPlanWaypoint,listPlanTargets,movePlanTarget,planTargetKey,removePlanRoad,removePlanTarget,setPlanTerrainCell,terrainCellAt,updatePlanRoad,PLAN_COLLECTIONS,type Environment,type PlanCollection,type PlanPoint,type PlanTargetEntry,type RoadProperties} from "./environment-edit";

const colors:Record<PlanCollection|string,string>={"road-vertex":"#9faebb",buildings:"#69b6db",vegetation:"#73b88a",furniture:"#ab9bc9",obstacles:"#f2ad65",pedestrianAreas:"#d1d1b3",signs:"#e4cb61",signals:"#eb8290"};
const labels:Record<PlanCollection|"road",string>={road:"Road",buildings:"Building",vegetation:"Vegetation",furniture:"Street furniture",obstacles:"Obstacle",pedestrianAreas:"Pedestrian area",signs:"Traffic sign",signals:"Traffic signal"};
const points=(values:PlanPoint[])=>values.map(p=>p.xM+","+p.zM).join(" ");
function RoadInspector({road,onSave}:{road:RoadProperties;onSave:(props:RoadProperties)=>void}){
 const [draft,setDraft]=useState<RoadProperties>({...road});
 const fields=[["laneCount","Lane count",1,6,1],["laneWidthM","Lane width (m)",2.5,4.5,.1],["speedLimitKph","Speed limit (km/h)",5,130,1],["gradePercent","Grade (%)",-10,10,.1]] as const;
 return <details><summary>Road properties</summary><div className="sim-controls">{fields.map(([key,label,min,max,step])=><label key={key}>{label}<input type="number" min={min} max={max} step={step} value={Number.isFinite(draft[key])?draft[key]:""} onChange={e=>setDraft({...draft,[key]:e.target.valueAsNumber})}/></label>)}<label>Road surface<select value={draft.surface} onChange={e=>setDraft({...draft,surface:e.target.value})}>{ROAD_SURFACE_KEYS.map(s=><option key={s}>{s}</option>)}</select></label></div><button onClick={()=>onSave(draft)}>Stage road properties</button></details>
}

export function EnvironmentPlan({environment,onChange}:{environment:Environment;onChange:(value:Environment)=>void}){
 const targets=useMemo(()=>listPlanTargets(environment),[environment]);
 const [selected,setSelected]=useState(""),[x,setX]=useState("0"),[z,setZ]=useState("0"),[fitTerrain,setFitTerrain]=useState(false),[kind,setKind]=useState<PlanCollection|"road">("obstacles"),[status,setStatus]=useState(""),[error,setError]=useState(""),[cell,setCell]=useState<ReturnType<typeof terrainCellAt>|null>(null),[elevation,setElevation]=useState("");
 const entry=targets.find(t=>t.key===selected),target=entry?.target;
 const terrain=environment.terrain,tw=(terrain.cols-1)*terrain.cellSizeM,td=(terrain.rows-1)*terrain.cellSizeM;
 const bounds=useMemo(()=>{
  let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
  const include=(p:PlanPoint)=>{minX=Math.min(minX,p.xM);maxX=Math.max(maxX,p.xM);minZ=Math.min(minZ,p.zM);maxZ=Math.max(maxZ,p.zM)};
  for(const t of targets)include(t.point);
  for(const b of environment.buildings)for(const p of b.footprint)include(p);
  for(const {rect:r} of environment.pedestrianAreas){include({xM:r.xM-r.widthM/2,zM:r.zM-r.depthM/2});include({xM:r.xM+r.widthM/2,zM:r.zM+r.depthM/2})}
  if(fitTerrain){include({xM:-tw/2,zM:-td/2});include({xM:tw/2,zM:td/2})}
  const pad=Math.max(15,(maxX-minX)*.08,(maxZ-minZ)*.08);
  return {x:minX-pad,z:minZ-pad,w:maxX-minX+2*pad,h:maxZ-minZ+2*pad};
 },[targets,environment,fitTerrain,tw,td]);
 const radius=Math.max(bounds.w,bounds.h)/130;
 const proposed=()=>{if(!x.trim()||!z.trim())throw Error("Enter both plan coordinates");return {xM:Number(x),zM:Number(z)}};
 const setPoint=(p:PlanPoint)=>{setX(String(Math.round(p.xM*1000)/1000));setZ(String(Math.round(p.zM*1000)/1000));setCell(null)};
 function select(t:PlanTargetEntry){setSelected(t.key);setPoint(t.point);setError("");setStatus("")}
 function run(action:()=>void,message:string){try{action();setStatus(message);setError("")}catch(e){setError(String(e));setStatus("")}}
 function stage(value:Environment){onChange(value);setCell(null)}
 const selectedRoad=target?.kind==="road-vertex"?environment.roads.find((r:{id:string})=>r.id===target.id):null;
 const limited=targets.length>2500;
 return <section aria-label="Graphical environment editor"><h2>Environment plan</h2><p className="note">Select a feature, then click a destination on the plan or enter local metre coordinates. Stage edits here; Apply environment commits the entire validated candidate. Positive Z points down on this plan.</p>
 <label><span><input type="checkbox" checked={fitTerrain} onChange={e=>setFitTerrain(e.target.checked)}/> Include full terrain extent</span></label>
 {!limited?<svg aria-label="Environment plan map" role="group" className="topology" style={{height:380,touchAction:"manipulation"}} viewBox={bounds.x+" "+bounds.z+" "+bounds.w+" "+bounds.h} onClick={e=>{const svg=e.currentTarget,ctm=svg.getScreenCTM();if(!ctm)return;const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const world=p.matrixTransform(ctm.inverse());setPoint({xM:world.x,zM:world.y})}}>
 <rect x={-tw/2} y={-td/2} width={tw} height={td} fill="#203c35" stroke="#56796e" strokeWidth={radius*.15}/>
 {environment.pedestrianAreas.map((a:{id:string;rect:{xM:number;zM:number;widthM:number;depthM:number}})=><rect key={a.id} x={a.rect.xM-a.rect.widthM/2} y={a.rect.zM-a.rect.depthM/2} width={a.rect.widthM} height={a.rect.depthM} fill={colors.pedestrianAreas}/>)}
 {environment.buildings.map((b:{id:string;footprint:PlanPoint[]})=><polygon key={b.id} points={points(b.footprint)} fill="#365777" stroke={colors.buildings} strokeWidth={radius*.2}/>)}
 {environment.roads.map((r:{id:string;waypoints:PlanPoint[];widthM:number})=><g key={r.id} pointerEvents="none"><polyline points={points(r.waypoints)} stroke="#677481" strokeWidth={r.widthM} strokeLinejoin="round" fill="none"/><polyline points={points(r.waypoints)} stroke="#e1d7ae" strokeWidth={radius*.13} strokeDasharray={radius+" "+radius} fill="none"/></g>)}
 {targets.map(t=><g key={t.key} role="button" tabIndex={0} aria-label={"Select "+t.label} onClick={e=>{e.stopPropagation();select(t)}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(t)}}}><title>{t.label}</title><circle cx={t.point.xM} cy={t.point.zM} r={radius*(t.key===selected?1.5:1)} fill={colors[t.target.kind]} stroke={t.key===selected?"#ffffff":"#112430"} strokeWidth={radius*.22}/></g>)}
 {x.trim()&&z.trim()&&Number.isFinite(Number(x))&&Number.isFinite(Number(z))&&<g pointerEvents="none" transform={"translate("+Number(x)+","+Number(z)+")"} stroke="#f8eeee" strokeWidth={radius*.19}><path d={"M"+(-radius*2)+" 0 H"+(radius*2)+" M0 "+(-radius*2)+" V"+(radius*2)}/></g>}
 </svg>:<p>Plan visualization is limited to 2,500 selectable features; use the feature selector and coordinate fields for this document.</p>}
 <div className="panel-actions">{Object.entries(labels).map(([k,label])=><span className="note" key={k} style={{color:colors[k==="road"?"road-vertex":k]}}>● {label}</span>)}</div>
 <label>Plan feature<select value={entry?.key||""} onChange={e=>{const t=targets.find(t=>t.key===e.target.value);if(t)select(t);else setSelected("")}}><option value="">Select a feature</option>{targets.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
 <div className="sim-controls"><label>Plan X (m)<input type="number" step="any" value={x} onChange={e=>{setX(e.target.value);setCell(null)}}/></label><label>Plan Z (m)<input type="number" step="any" value={z} onChange={e=>{setZ(e.target.value);setCell(null)}}/></label></div>
 <div className="panel-actions"><button disabled={!target} onClick={()=>target&&run(()=>stage(movePlanTarget(environment,target,proposed())),"Feature move staged")}>Stage feature move</button><button disabled={!target} onClick={()=>target&&run(()=>{stage(removePlanTarget(environment,target));setSelected("")},"Feature removal staged")}>Stage feature removal</button>{target?.kind==="road-vertex"&&<><button onClick={()=>run(()=>{stage(insertPlanWaypoint(environment,target.id,target.vertex,proposed()));setSelected(planTargetKey({...target,vertex:target.vertex+1}))},"Waypoint insertion staged")}>Insert waypoint after selected</button><button onClick={()=>{if(window.confirm("Remove selected road from candidate?"))run(()=>{stage(removePlanRoad(environment,target.id));setSelected("")},"Road removal staged")}}>Stage road removal</button></>}</div>
 {selectedRoad&&<RoadInspector key={JSON.stringify([selectedRoad.id,selectedRoad.laneCount,selectedRoad.laneWidthM,selectedRoad.speedLimitKph,selectedRoad.surface,selectedRoad.gradePercent])} road={selectedRoad} onSave={props=>run(()=>stage(updatePlanRoad(environment,selectedRoad.id,props)),"Road properties staged")}/>}
 <label>New feature<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{Object.entries(labels).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label><button onClick={()=>run(()=>{const result=addPlanObject(environment,kind,proposed());stage(result.environment);const k=planTargetKey(result.target);const t=listPlanTargets(result.environment).find(t=>t.key===k);if(t)select(t)},"New feature staged")}>Stage new feature at plan point</button>
 <details><summary>Edit terrain sample</summary><p className="note">Inspect the nearest heightmap sample at the proposed point, then stage a new elevation in metres.</p><button onClick={()=>run(()=>{const c=terrainCellAt(environment,proposed());setCell(c);setElevation(String(c.elevation))},"Terrain sample selected")}>Inspect terrain sample</button>{cell&&<><p>Row {cell.row}, column {cell.col} · current elevation {cell.elevation} m</p><label>Terrain elevation (m)<input type="number" step="any" value={elevation} onChange={e=>setElevation(e.target.value)}/></label><button onClick={()=>run(()=>{if(!elevation.trim())throw Error("Enter elevation");stage(setPlanTerrainCell(environment,cell.row,cell.col,Number(elevation)))},"Terrain elevation staged")}>Stage terrain elevation</button></>}</details>
 {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}</section>
}
