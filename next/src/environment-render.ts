// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {roadMeshData,sampleElevationM} from "../../lab/environment-generator.mjs";
type Road=Parameters<typeof roadMeshData>[0];
type Terrain=Parameters<typeof sampleElevationM>[0];
// Rendering coordinates are centred on the terrain mesh. The retained sampler
// consumes non-negative grid-space coordinates; translate only at this boundary.
export function sceneElevation(terrain:Terrain,x:number,z:number){
 return sampleElevationM(terrain,x+(terrain.cols-1)*terrain.cellSizeM/2,z+(terrain.rows-1)*terrain.cellSizeM/2);
}
export function sceneRoadMesh(road:Road,terrain:Terrain){
 const forward=roadMeshData(road,null),reverse=roadMeshData({...road,waypoints:[...road.waypoints].reverse()},null);
 const positions:number[]=[],normals:number[]=[],indices:number[]=[];
 const count=road.waypoints.length;
 for(let i=0;i<count;i++){
  const l=(count-i-1)*6+3,r=i*6+3;
  const lx=reverse.positions[l],lz=reverse.positions[l+2],rx=forward.positions[r],rz=forward.positions[r+2];
  positions.push(lx,sceneElevation(terrain,lx,lz)+.025,lz,rx,sceneElevation(terrain,rx,rz)+.025,rz);
  normals.push(0,1,0,0,1,0);
  if(i<count-1)indices.push(2*i,2*i+2,2*i+1,2*i+1,2*i+2,2*i+3);
 }
 return {positions,normals,indices};
}
