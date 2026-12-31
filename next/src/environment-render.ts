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

type FootprintPoint={xM:number;zM:number};
const orient=(a:FootprintPoint,b:FootprintPoint,c:FootprintPoint)=>(b.xM-a.xM)*(c.zM-a.zM)-(b.zM-a.zM)*(c.xM-a.xM);
const epsilon=1e-8;
const samePoint=(a:FootprintPoint,b:FootprintPoint)=>Math.hypot(a.xM-b.xM,a.zM-b.zM)<epsilon;
const onSegment=(a:FootprintPoint,b:FootprintPoint,p:FootprintPoint)=>Math.abs(orient(a,b,p))<=epsilon&&p.xM>=Math.min(a.xM,b.xM)-epsilon&&p.xM<=Math.max(a.xM,b.xM)+epsilon&&p.zM>=Math.min(a.zM,b.zM)-epsilon&&p.zM<=Math.max(a.zM,b.zM)+epsilon;
function intersects(a:FootprintPoint,b:FootprintPoint,c:FootprintPoint,d:FootprintPoint){
 const u=orient(a,b,c),v=orient(a,b,d),w=orient(c,d,a),x=orient(c,d,b);
 return ((u>epsilon&&v< -epsilon||u< -epsilon&&v>epsilon)&&(w>epsilon&&x< -epsilon||w< -epsilon&&x>epsilon))||onSegment(a,b,c)||onSegment(a,b,d)||onSegment(c,d,a)||onSegment(c,d,b);
}
/** Bounded simple-polygon extrusion. No guessed holes, self intersections,
 * terrain foundations or physical building qualification. */
export function sceneBuildingMesh(footprint:FootprintPoint[],heightM:number,terrain:Terrain){
 if(!Array.isArray(footprint)||footprint.length<3||footprint.length>257||!Number.isFinite(heightM)||heightM<=0||footprint.some(p=>!Number.isFinite(p.xM)||!Number.isFinite(p.zM)))throw Error("Invalid or oversized building footprint");
 const polygon=footprint.map(p=>({...p}));
 if(samePoint(polygon[0],polygon.at(-1)!))polygon.pop();
 if(polygon.length<3)throw Error("Footprint requires at least three distinct corners");
 for(let i=0;i<polygon.length;i++){
  const a=polygon[i],b=polygon[(i+1)%polygon.length];
  if(samePoint(a,b))throw Error("Repeated adjacent footprint corners");
  for(let j=i+1;j<polygon.length;j++){
   if(j===i+1||i===0&&j===polygon.length-1)continue;
   if(intersects(a,b,polygon[j],polygon[(j+1)%polygon.length]))throw Error("Self-intersecting footprint");
  }
 }
 // Remove collinear points, but never silently normalize backtracking edges.
 for(let i=0;i<polygon.length&&polygon.length>3;){
  const a=polygon[(i+polygon.length-1)%polygon.length],b=polygon[i],c=polygon[(i+1)%polygon.length];
  if(Math.abs(orient(a,b,c))<=epsilon){if(!onSegment(a,c,b))throw Error("Footprint edge backtracks");polygon.splice(i,1);i=0}else i++;
 }
 const area=polygon.reduce((sum,p,i)=>sum+p.xM*polygon[(i+1)%polygon.length].zM-p.zM*polygon[(i+1)%polygon.length].xM,0)/2;
 if(Math.abs(area)<=epsilon)throw Error("Footprint has no area");
 if(area<0)polygon.reverse();
 const n=polygon.length,remaining=Array.from({length:n},(_,i)=>i),roof:number[]=[];
 const inside=(a:FootprintPoint,b:FootprintPoint,c:FootprintPoint,p:FootprintPoint)=>orient(a,b,p)>=-epsilon&&orient(b,c,p)>=-epsilon&&orient(c,a,p)>=-epsilon;
 while(remaining.length>3){
  let clipped=false;
  for(let i=0;i<remaining.length;i++){
   const a=remaining[(i+remaining.length-1)%remaining.length],b=remaining[i],c=remaining[(i+1)%remaining.length];
   if(orient(polygon[a],polygon[b],polygon[c])<=epsilon)continue;
   if(remaining.some(j=>j!==a&&j!==b&&j!==c&&inside(polygon[a],polygon[b],polygon[c],polygon[j])))continue;
   roof.push(a,c,b);remaining.splice(i,1);clipped=true;break;
  }
  if(!clipped)throw Error("Unable to triangulate footprint without ambiguity");
 }
 roof.push(remaining[0],remaining[2],remaining[1]);
 // A common level atop the highest sampled footprint corner avoids an
 // invented foundation profile; terrain under the interior is not solved.
 const base=Math.max(...polygon.map(p=>sceneElevation(terrain,p.xM,p.zM)));
 const positions:number[]=[],normals:number[]=[],indices=[...roof];
 for(const p of polygon){positions.push(p.xM,base+heightM,p.zM);normals.push(0,1,0)}
 for(let i=0;i<n;i++){
  const a=polygon[i],b=polygon[(i+1)%n],start=positions.length/3,dx=b.xM-a.xM,dz=b.zM-a.zM,length=Math.hypot(dx,dz);
  positions.push(a.xM,base,a.zM,a.xM,base+heightM,a.zM,b.xM,base+heightM,b.zM,b.xM,base,b.zM);
  for(let j=0;j<4;j++)normals.push(dz/length,0,-dx/length);
  indices.push(start,start+1,start+2,start,start+2,start+3);
 }
 return {positions,normals,indices,roofTriangleCount:roof.length/3,footprintAreaM2:Math.abs(area)};
}
