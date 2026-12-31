// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {generateEnvironment,admitHeightmap,ENVIRONMENT_KINDS} from "../../lab/environment-generator.mjs";
import {normalizeEnvironmentDraft,replaceHeightmap} from "../src/environment-edit.ts";
import {sceneElevation,sceneRoadMesh} from "../src/environment-render.ts";
test("normalization preserves an unedited generated environment and rebuilds edited road declarations",()=>{
 const source=generateEnvironment({kind:"test-track",seed:3});
 assert.deepEqual(normalizeEnvironmentDraft(source),source);
 const draft=structuredClone(source);
 draft.roads[0].laneCount=1;
 draft.roads[0].surface="gravel";
 const result=normalizeEnvironmentDraft(draft);
 assert.equal(result.lanes[0].lanes.length,1);
 assert.equal(result.surfaceProperties.roadSurfaces[0].surface,"gravel");
 assert.notEqual(source.roads[0].surface,"gravel");
 assert.throws(()=>normalizeEnvironmentDraft({...source,roads:[]}));
});
test("heightmap admission and renderer coordinates retain full road width",()=>{
 const source=generateEnvironment({kind:"test-track",seed:3});
 const h=admitHeightmap({rows:2,cols:2,cellSizeM:10,data:[0,10,20,30]});
 assert.equal(sceneElevation(h,0,0),15);
 const road={...source.roads[0],widthM:8,waypoints:[{xM:0,zM:-2},{xM:0,zM:2}]};
 const mesh=sceneRoadMesh(road,h);
 assert.equal(Math.abs(mesh.positions[0]-mesh.positions[3]),8);
 assert.equal(mesh.indices.length,6);
 const changed=replaceHeightmap(source,JSON.stringify({rows:2,cols:2,cellSizeM:10,data:[0,10,20,30]}));
 assert.equal(changed.terrain.rows,2);
 assert.throws(()=>replaceHeightmap(source,JSON.stringify({rows:2,cols:2,data:[0]})));
});

import {addPlanObject,insertPlanWaypoint,listPlanTargets,movePlanTarget,removePlanRoad,removePlanTarget,setPlanTerrainCell,terrainCellAt,updatePlanRoad,PLAN_COLLECTIONS} from "../src/environment-edit.ts";
test("plan mutations are immutable, regenerate road geometry and reject invalid edits",()=>{
 const source=generateEnvironment({kind:"test-track",seed:3}),road=source.roads[0],target={kind:"road-vertex",id:road.id,vertex:0};
 const dest={xM:road.waypoints[0].xM+1,zM:road.waypoints[0].zM+2};
 const moved=movePlanTarget(source,target,dest);
 assert.deepEqual(moved.roads[0].waypoints[0],dest);
 assert.notDeepEqual(moved.lanes,source.lanes);
 assert.notDeepEqual(source.roads[0].waypoints[0],dest);
 assert.throws(()=>movePlanTarget(source,target,{xM:1e9,zM:0}));
 assert.throws(()=>movePlanTarget(source,target,road.waypoints[1]),/distinct/);
 const props={laneCount:3,laneWidthM:3,speedLimitKph:50,surface:"gravel",gradePercent:1};
 const changed=updatePlanRoad(source,road.id,props);
 assert.equal(changed.roads[0].widthM,9);
 assert.equal(changed.lanes[0].lanes.length,3);
 assert.throws(()=>updatePlanRoad(source,road.id,{...props,laneCount:1e9}));
 const inserted=insertPlanWaypoint(source,road.id,0,dest);
 assert.equal(inserted.roads[0].waypoints.length,road.waypoints.length+1);
 assert.deepEqual(removePlanTarget(inserted,{...target,vertex:1}),source);
 const bridge=generateEnvironment({kind:"bridge",seed:1});
 assert.throws(()=>movePlanTarget(bridge,{kind:"road-vertex",id:bridge.roads[0].id,vertex:0},dest),/Structure-linked/);
});
test("all plan object kinds admit deterministic defaults and can be removed transactionally",()=>{
 const source=generateEnvironment({kind:"test-track",seed:3});
 for(const kind of PLAN_COLLECTIONS){
  const {environment,target}=addPlanObject(source,kind,{xM:25,zM:25});
  assert.equal(environment[kind].length,source[kind].length+1);
  assert.ok(listPlanTargets(environment).some(t=>t.target.id===target.id));
  const moved=movePlanTarget(environment,target,{xM:30,zM:30});
  assert.deepEqual(listPlanTargets(moved).find(t=>t.target.id===target.id).point,{xM:30,zM:30});
  assert.deepEqual(removePlanTarget(moved,target),source);
 }
 const {environment,target}=addPlanObject(source,"road",{xM:25,zM:25});
 assert.equal(environment.roads.length,source.roads.length+1);
 assert.deepEqual(removePlanRoad(environment,target.id),source);
});
test("terrain point resolves to a centered sample and staged height is retained without mutating source",()=>{
 const src=generateEnvironment({kind:"test-track",seed:3});
 const source=replaceHeightmap(src,JSON.stringify({rows:3,cols:3,cellSizeM:10,data:[0,1,2,3,4,5,6,7,8]}));
 const c=terrainCellAt(source,{xM:0,zM:0});
 assert.deepEqual(c,{row:1,col:1,elevation:4,position:{xM:0,zM:0}});
 const changed=setPlanTerrainCell(source,c.row,c.col,12.5);
 assert.equal(sceneElevation(changed.terrain,0,0),12.5);
 assert.equal(source.terrain.elevations[4],4);
 assert.throws(()=>terrainCellAt(source,{xM:11,zM:0}));
 assert.throws(()=>setPlanTerrainCell(source,1,1,Infinity));
});

test("every retained procedural environment admits the graphical plan with unique selectable features",()=>{
 for(const kind of ENVIRONMENT_KINDS.filter(k=>k!=="custom")){
  const source=generateEnvironment({kind,seed:1});
  assert.deepEqual(normalizeEnvironmentDraft(source),source,kind);
  const targets=listPlanTargets(source);
  assert.equal(new Set(targets.map(t=>t.key)).size,targets.length,kind);
 }
});
