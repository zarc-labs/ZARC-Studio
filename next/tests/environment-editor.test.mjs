// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {generateEnvironment,admitHeightmap} from "../../lab/environment-generator.mjs";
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
