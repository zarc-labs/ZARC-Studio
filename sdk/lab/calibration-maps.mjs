/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Calibration map kernel (mission §31): calibrated parameter validation and
// 1D/2D/3D interpolation with a documented extrapolation policy. Virtual
// calibration only; no physical operation exists in this environment.
const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
export const INTERPOLATION_POLICIES=Object.freeze(['clamped','nearest','reject']);
const MAX_AXES=3,MAX_AXIS_POINTS=64,MAX_CELLS=65536;

export function validateMapParameter(parameter){
 check(fields(parameter,['id','unit','min','max','axes','values'])&&identifier(parameter.id)&&typeof parameter.unit==='string'&&parameter.unit.length>0&&parameter.unit.length<=40&&finite(parameter.min)&&finite(parameter.max)&&parameter.min<=parameter.max&&Array.isArray(parameter.axes)&&parameter.axes.length<=MAX_AXES&&Array.isArray(parameter.values),'Invalid calibration map parameter');
 let size=1;
 for(const axis of parameter.axes){
  check(fields(axis,['unit','points'])&&typeof axis.unit==='string'&&axis.unit.length>0&&axis.unit.length<=40&&Array.isArray(axis.points)&&axis.points.length>=2&&axis.points.length<=MAX_AXIS_POINTS&&axis.points.every((v,i)=>finite(v)&&(i===0||v>axis.points[i-1])),'Invalid map axis');
  size*=axis.points.length;
 }
 check(parameter.values.length===size&&size<=MAX_CELLS&&parameter.values.every(v=>finite(v)&&v>=parameter.min&&v<=parameter.max),'Invalid map shape, capacity or value range');
 return copy(parameter);
}

function locate(axis,value){
 const points=axis.points;
 if(value<=points[0])return {index:0,fraction:0,outside:'below'};
 if(value>=points.at(-1))return {index:points.length-2,fraction:1,outside:'above'};
 let lo=0,hi=points.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(points[mid]<=value)lo=mid;else hi=mid;}
 return {index:lo,fraction:(value-points[lo])/(points[hi]-points[lo]),outside:null};
}
function axisValue(axis,position){
 if(position.outside===null){
  const a=axis.points[position.index],b=axis.points[position.index+1];
  return a+(b-a)*position.fraction;
 }
 return position.outside==='below'?axis.points[0]:axis.points.at(-1);
}

// Linear (1D), bilinear (2D) and trilinear (3D) interpolation. The
// extrapolation policy is declared by the caller and reported on every result:
//  'clamped' holds the boundary value (default),
//  'nearest' snaps to the nearest axis endpoint (identical here, kept explicit
//    so a future policy split cannot be misread as interpolation),
//  'reject' refuses out-of-range queries.
export function interpolateMap(parameter,coords,{policy='clamped'}={}){
 const map=validateMapParameter(parameter);
 check(INTERPOLATION_POLICIES.includes(policy),'Unknown interpolation policy');
 check(Array.isArray(coords)&&coords.length===map.axes.length,'Coordinate count must match the axis count');
 coords.forEach((c,i)=>check(finite(c),'Invalid map coordinate for axis '+i));
 const positions=map.axes.map((axis,i)=>locate(axis,coords[i]));
 const outside=positions.some(p=>p.outside!==null);
 // The declared policy governs every axis dimension uniformly.
 if(outside&&policy==='reject')check(false,'Extrapolation refused outside the declared axis range');
 let value;
 if(map.axes.length===1){
  value=axisValue(map.axes[0],positions[0]);
 }else if(map.axes.length===2){
  const [a,b]=positions,cols=map.axes[1].points.length;
  const corner=(i,j)=>map.values[i*cols+j];
  const i0=a.index,i1=Math.min(a.index+1,map.axes[0].points.length-1),j0=b.index,j1=Math.min(b.index+1,map.axes[1].points.length-1);
  const fx=a.outside?0:a.fraction,fy=b.outside?0:b.fraction;
  const top=corner(i0,j0)+(corner(i0,j1)-corner(i0,j0))*fy;
  const bottom=corner(i1,j0)+(corner(i1,j1)-corner(i1,j0))*fy;
  value=top+(bottom-top)*fx;
 }else{
  const [a,b,c]=positions;
  const cols=map.axes[1].points.length,depth=map.axes[2].points.length;
  const fx=a.outside?0:a.fraction,fy=b.outside?0:b.fraction,fz=c.outside?0:c.fraction;
  const i0=a.index,i1=Math.min(a.index+1,map.axes[0].points.length-1),j0=b.index,j1=Math.min(b.index+1,map.axes[1].points.length-1),k0=c.index,k1=Math.min(c.index+1,map.axes[2].points.length-1);
  const corner=(i,j,k)=>map.values[(i*cols+j)*depth+k];
  const lerp=(x,y,t)=>x+(y-x)*t;
  // Slice over (j,k) at axis-i position i, then blend the two slices over i.
  const slice=i=>{
   const front=lerp(corner(i,j0,k0),corner(i,j1,k0),fy);
   const back=lerp(corner(i,j0,k1),corner(i,j1,k1),fy);
   return lerp(front,back,fz);
  };
  value=lerp(slice(i0),slice(i1),fx);
 }
 check(finite(value),'Interpolation result is not finite');
 return copy({schema:'zarc-studio.calibration-interpolation/1',parameterId:map.id,unit:map.unit,coords:copy(coords),policy,
  extrapolation:outside?(policy==='reject'?'REFUSED':policy==='nearest'?'NEAREST_BOUNDARY':'CLAMPED_BOUNDARY'):'INTERPOLATED',
  value,
  method:map.axes.length===1?'linear':map.axes.length===2?'bilinear':'trilinear',
  interpretation:'Virtual interpolation over declared axes; boundary handling follows the declared policy'});
}

// Characteristic curve view data: axis/value pairs for a 1D parameter.
export function characteristicCurve(parameter){
 const map=validateMapParameter(parameter);
 check(map.axes.length===1,'A characteristic curve requires exactly one axis');
 return copy({schema:'zarc-studio.characteristic-curve/1',parameterId:map.id,unit:map.unit,
  points:map.axes[0].points.map((coordinate,index)=>({index,coordinate,value:map.values[index]})),
  interpretation:'Declared axis/value pairs; no smoothing or resampling'});
}

// Calibration table view data for a 0D scalar or 2D map.
export function calibrationTable(parameter){
 const map=validateMapParameter(parameter);
 check(map.axes.length<=2,'A calibration table supports at most two axes');
 const rows=map.axes.length===2?map.axes[0].points:[null];
 const columns=map.axes.length===2?map.axes[1].points:[null];
 return copy({schema:'zarc-studio.calibration-table/1',parameterId:map.id,unit:map.unit,axes:copy(map.axes),
  rows:rows.map((coordinate,i)=>({index:i,coordinate,cells:columns.map((column,j)=>({index:i*columns.length+j,coordinate:column,value:map.values[i*columns.length+j]}))})),
  interpretation:'Declared table projection; cells are exact, never interpolated'});
}