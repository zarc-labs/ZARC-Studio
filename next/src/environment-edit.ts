// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {admitHeightmap,roadLaneGeometry,validateEnvironmentDocument} from "../../lab/environment-generator.mjs";
import {ROAD_SURFACES} from "../../lab/environment-surfaces.mjs";
export type Environment=ReturnType<typeof validateEnvironmentDocument>;
export function parseBoundedJson(text:string){
 if(new TextEncoder().encode(text).length>4_000_000)throw Error("Environment input exceeds 4 MB");
 return JSON.parse(text);
}
export function normalizeEnvironmentDraft(value:Environment):Environment{
 const next=structuredClone(value);
 const t=next.terrain;
 next.terrain=admitHeightmap({rows:t.rows,cols:t.cols,cellSizeM:t.cellSizeM,material:t.material,data:t.elevations});
 // Retain original procedural metadata only if the elevations and dimensions
 // are unchanged by this normalization.
 if(JSON.stringify(next.terrain.elevations)===JSON.stringify(t.elevations)&&JSON.stringify(next.terrain.extentM)===JSON.stringify(t.extentM))next.terrain=t;
 // Validate the bounded lane count before expansion; imported values must
 // never drive an unbounded allocation. Carriageway width is derived from
 // the admitted lane count and lane width, not an independent stale value.
 for(const road of next.roads){
  if(!Number.isInteger(road.laneCount)||road.laneCount<1||road.laneCount>6)throw Error("Road lane count must be an integer from 1 to 6");
  if(!Number.isFinite(road.laneWidthM)||road.laneWidthM<2.5||road.laneWidthM>4.5)throw Error("Road lane width must be 2.5–4.5 m");
  if(!Array.isArray(road.waypoints)||road.waypoints.length<2)throw Error("Road needs at least two waypoints");
  ensureNonzeroSegments(road.waypoints);
  if(typeof road.id!=="string"||!road.id.trim())throw Error("Road id required");
  if(!Array.isArray(road.markings?.crosswalks)||road.markings.crosswalks.some((i:number)=>!Number.isInteger(i)||i<0||i>=road.waypoints.length))throw Error("Crosswalk index outside road waypoints");
  road.widthM=Number((road.laneCount*road.laneWidthM).toFixed(3));
 }
 const areaIds=new Set<string>();
 for(const area of next.pedestrianAreas){if(typeof area.id!=="string"||!area.id.trim()||areaIds.has(area.id))throw Error("Pedestrian area ids must be unique nonempty strings");areaIds.add(area.id)}
 next.lanes=next.roads.map((road:Environment["roads"][number])=>({roadId:road.id,lanes:roadLaneGeometry(road)}));
 next.surfaceProperties={...next.surfaceProperties,roadSurfaces:next.roads.map((road:Environment["roads"][number])=>{
 const surface=ROAD_SURFACES[road.surface as keyof typeof ROAD_SURFACES];
 if(!surface)throw Error("Unsupported road surface: "+road.surface);
 return {roadId:road.id,surface:road.surface,muBand:surface.muBand}
 }),terrainMaterial:{...next.surfaceProperties.terrainMaterial,material:next.terrain.material}};
 return validateEnvironmentDocument(next);
}
export function replaceHeightmap(environment:Environment,text:string):Environment{
 const next=structuredClone(environment);next.terrain=admitHeightmap(parseBoundedJson(text));
 return normalizeEnvironmentDraft(next);
}

export type PlanPoint={xM:number;zM:number};
export const PLAN_COLLECTIONS=["buildings","vegetation","furniture","obstacles","pedestrianAreas","signs","signals"] as const;
export type PlanCollection=typeof PLAN_COLLECTIONS[number];
export type PlanTarget={kind:"road-vertex";id:string;vertex:number}|{kind:PlanCollection;id:string};
export type PlanTargetEntry={key:string;label:string;target:PlanTarget;point:PlanPoint};
export const planTargetKey=(target:PlanTarget)=>JSON.stringify(target.kind==="road-vertex"?[target.kind,target.id,target.vertex]:[target.kind,target.id]);
const rounded=(n:number)=>Math.round(n*1000)/1000;
const point=(p:PlanPoint):PlanPoint=>{if(!Number.isFinite(p.xM)||!Number.isFinite(p.zM))throw Error("Enter finite plan coordinates");return {xM:rounded(p.xM),zM:rounded(p.zM)}};
function roadById(env:Environment,id:string){const road=env.roads.find((item:{id:string})=>item.id===id);if(!road)throw Error("Road no longer exists");return road}
function itemByTarget(env:Environment,target:Exclude<PlanTarget,{kind:"road-vertex"}>){const item=env[target.kind].find((item:{id:string})=>item.id===target.id);if(!item)throw Error("Plan feature no longer exists");return item}
function buildingCenter(building:{footprint:PlanPoint[]}):PlanPoint{
 const sum=building.footprint.reduce((total,p)=>({xM:total.xM+p.xM,zM:total.zM+p.zM}),{xM:0,zM:0});
 return {xM:sum.xM/building.footprint.length,zM:sum.zM/building.footprint.length};
}
export function planTargetPoint(env:Environment,target:PlanTarget):PlanPoint{
 if(target.kind==="road-vertex"){
  const p=roadById(env,target.id).waypoints[target.vertex];if(!p)throw Error("Road waypoint no longer exists");return point(p)
 }
 const item=itemByTarget(env,target);
 return point(target.kind==="buildings"?buildingCenter(item):target.kind==="pedestrianAreas"?item.rect:item.position);
}
export function listPlanTargets(env:Environment):PlanTargetEntry[]{
 const out:PlanTargetEntry[]=[];
 const add=(target:PlanTarget,label:string)=>out.push({key:planTargetKey(target),target,point:planTargetPoint(env,target),label});
 for(const road of env.roads)for(let vertex=0;vertex<road.waypoints.length;vertex++)add({kind:"road-vertex",id:road.id,vertex},road.id+" · waypoint "+(vertex+1));
 for(const kind of PLAN_COLLECTIONS)for(const item of env[kind])add({kind,id:item.id},kind+" · "+item.id);
 return out;
}
function ensureNonzeroSegments(waypoints:PlanPoint[]){
 for(let i=1;i<waypoints.length;i++)if(Math.hypot(waypoints[i].xM-waypoints[i-1].xM,waypoints[i].zM-waypoints[i-1].zM)<.001)throw Error("Adjacent road waypoints must remain distinct");
}
function syncRoadFeature(env:Environment,kind:"signs"|"signals",id:string,item:unknown|null){
 for(const road of env.roads)road[kind]=road[kind].flatMap((entry:{id:string})=>entry.id!==id?[entry]:item?[structuredClone(item)]:[]);
}
function ensureRectWithinWorld(env:Environment,rect:{xM:number;zM:number;widthM:number;depthM:number}){
 if(Math.abs(rect.xM)+rect.widthM/2>env.world.halfExtentM||Math.abs(rect.zM)+rect.depthM/2>env.world.halfExtentM)throw Error("Pedestrian area extends outside world bounds");
}
export function movePlanTarget(env:Environment,target:PlanTarget,destination:PlanPoint):Environment{
 const next=structuredClone(env),p=point(destination);
 if(target.kind==="road-vertex"){
  const road=roadById(next,target.id);
  if(!road.waypoints[target.vertex])throw Error("Road waypoint no longer exists");
  if(next.structures.bridge?.roadId===road.id||next.structures.tunnel?.roadId===road.id)throw Error("Structure-linked road geometry requires explicit corridor/deck review; use the document editor");
  road.waypoints[target.vertex]=p;ensureNonzeroSegments(road.waypoints);
 }else{
  const item=itemByTarget(next,target);
  if(target.kind==="buildings"){
   const center=buildingCenter(item);item.footprint=item.footprint.map((v:PlanPoint)=>point({xM:v.xM+p.xM-center.xM,zM:v.zM+p.zM-center.zM}));
  }else if(target.kind==="pedestrianAreas"){item.rect={...item.rect,...p};ensureRectWithinWorld(next,item.rect)}
  else {item.position=p;if(target.kind==="signs"||target.kind==="signals")syncRoadFeature(next,target.kind,target.id,item)}
 }
 return normalizeEnvironmentDraft(next);
}
export function insertPlanWaypoint(env:Environment,roadId:string,after:number,destination:PlanPoint):Environment{
 const next=structuredClone(env),road=roadById(next,roadId);
 if(next.structures.bridge?.roadId===roadId||next.structures.tunnel?.roadId===roadId)throw Error("Structure-linked road editing requires explicit review");
 if(!Number.isInteger(after)||after<0||after>=road.waypoints.length)throw Error("Select an existing road waypoint");
 road.waypoints.splice(after+1,0,point(destination));ensureNonzeroSegments(road.waypoints);
 road.markings.crosswalks=road.markings.crosswalks.map((i:number)=>i>after?i+1:i);
 return normalizeEnvironmentDraft(next);
}
export function removePlanTarget(env:Environment,target:PlanTarget):Environment{
 const next=structuredClone(env);
 if(target.kind==="road-vertex"){
  const road=roadById(next,target.id);
  if(next.structures.bridge?.roadId===road.id||next.structures.tunnel?.roadId===road.id)throw Error("Structure-linked road editing requires explicit review");
  if(road.waypoints.length<=2)throw Error("A road must keep at least two waypoints");
  if(!road.waypoints[target.vertex])throw Error("Road waypoint no longer exists");
  road.waypoints.splice(target.vertex,1);ensureNonzeroSegments(road.waypoints);
  road.markings.crosswalks=road.markings.crosswalks.filter((i:number)=>i!==target.vertex).map((i:number)=>i>target.vertex?i-1:i);
 }else{
  itemByTarget(next,target);next[target.kind]=next[target.kind].filter((item:{id:string})=>item.id!==target.id);
  if(target.kind==="signs"||target.kind==="signals")syncRoadFeature(next,target.kind,target.id,null);
 }
 return normalizeEnvironmentDraft(next);
}
export function removePlanRoad(env:Environment,id:string):Environment{
 const next=structuredClone(env);roadById(next,id);
 if(next.roads.length<=1)throw Error("Environment must retain at least one road");
 if(next.structures.bridge?.roadId===id||next.structures.tunnel?.roadId===id)throw Error("Structure-linked road removal requires explicit review");
 // Independently declared signs/signals remain in the world. Only the road's
 // nested associations disappear; no unrelated object is implicitly deleted.
 next.roads=next.roads.filter((r:{id:string})=>r.id!==id);
 return normalizeEnvironmentDraft(next);
}
export type RoadProperties={laneCount:number;laneWidthM:number;speedLimitKph:number;surface:string;gradePercent:number};
export function updatePlanRoad(env:Environment,id:string,props:RoadProperties):Environment{
 const next=structuredClone(env),road=roadById(next,id);Object.assign(road,{laneCount:props.laneCount,laneWidthM:props.laneWidthM,speedLimitKph:props.speedLimitKph,surface:props.surface,gradePercent:props.gradePercent});
 return normalizeEnvironmentDraft(next);
}
export function addPlanObject(env:Environment,kind:PlanCollection|"road",position:PlanPoint):{environment:Environment;target:PlanTarget}{
 const next=structuredClone(env),p=point(position);
 const collection=kind==="road"?"roads":kind;
 const used=new Set([...next.roads,...PLAN_COLLECTIONS.flatMap(k=>next[k])].map((r:{id:string})=>r.id));
 let index=1,id="authored-"+collection+"-"+index;while(used.has(id))id="authored-"+collection+"-"+(++index);
 let item:unknown,target:PlanTarget;
 if(kind==="road"){
  item={id,widthM:7,laneCount:2,laneWidthM:3.5,speedLimitKph:30,surface:"dry-asphalt",gradePercent:0,waypoints:[{xM:p.xM-10,zM:p.zM},{xM:p.xM+10,zM:p.zM}],markings:{edgeLines:"solid",centerLine:"dashed",laneDividers:true,crosswalks:[]},lighting:{streetlights:false},safety:{guardrails:false},signs:[],signals:[]};
  target={kind:"road-vertex",id,vertex:0};
 }else{
  target={kind,id};
  if(kind==="buildings")item={id,use:"commercial",footprint:[{xM:p.xM-4,zM:p.zM-4},{xM:p.xM+4,zM:p.zM-4},{xM:p.xM+4,zM:p.zM+4},{xM:p.xM-4,zM:p.zM+4}],heightM:4,floors:1,indoor:true};
  else if(kind==="pedestrianAreas"){const rect={...p,widthM:6,depthM:4};ensureRectWithinWorld(next,rect);item={id,rect}}
  else if(kind==="signs")item={id,type:"stop",position:p,headingDeg:0,valueKph:null};
  else if(kind==="signals")item={id,kind:"vehicle",position:p,headingDeg:0,offsetS:0,phases:[{state:"green",durationS:8},{state:"amber",durationS:3},{state:"red",durationS:8}]};
  else item={id,kind:kind==="vegetation"?"tree":kind==="furniture"?"bollard":"cone",position:p,headingDeg:0,heightM:kind==="vegetation"?4:1,sizeM:null};
 }
 next[collection].push(item);
 return {environment:normalizeEnvironmentDraft(next),target};
}
export function terrainCellAt(env:Environment,position:PlanPoint){
 const t=env.terrain,p=point(position),width=(t.cols-1)*t.cellSizeM,depth=(t.rows-1)*t.cellSizeM;
 if(Math.abs(p.xM)>width/2||Math.abs(p.zM)>depth/2)throw Error("Selected point lies outside the terrain grid");
 const col=Math.round((p.xM+width/2)/t.cellSizeM),row=Math.round((p.zM+depth/2)/t.cellSizeM);
 return {row,col,elevation:t.elevations[row*t.cols+col],position:{xM:col*t.cellSizeM-width/2,zM:row*t.cellSizeM-depth/2}};
}
export function setPlanTerrainCell(env:Environment,row:number,col:number,elevation:number):Environment{
 const next=structuredClone(env),t=next.terrain;
 if(!Number.isInteger(row)||!Number.isInteger(col)||row<0||col<0||row>=t.rows||col>=t.cols)throw Error("Terrain cell outside grid");
 const data=[...t.elevations];data[row*t.cols+col]=elevation;
 next.terrain=admitHeightmap({rows:t.rows,cols:t.cols,cellSizeM:t.cellSizeM,material:t.material,data});
 return normalizeEnvironmentDraft(next);
}
