// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
/** Presentation-only vehicle inspection helpers. All coordinates are declared/rendered, not observations. */
type XYZ=[number,number,number];
export type Bounds={min:XYZ;max:XYZ};
type Controller={id:string;xyz:readonly number[]};
type Anchor={ecuId:string;xyz:readonly number[]};
type Link={from:string;to:string;kind:string};
function xyz(value:ArrayLike<number>):XYZ{
 if(value.length!==3||!Array.from(value).every(Number.isFinite))throw Error("Expected three finite coordinates");
 return [value[0],value[1],value[2]];
}
export function geometryBounds(positions:ArrayLike<number>):Bounds{
 if(positions.length<3||positions.length%3!==0)throw Error("Invalid geometry coordinate count");
 const min:XYZ=[Infinity,Infinity,Infinity],max:XYZ=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<positions.length;i++){const value=positions[i];if(!Number.isFinite(value))throw Error("Invalid geometry coordinate");const k=i%3;min[k]=Math.min(min[k],value);max[k]=Math.max(max[k],value)}
 return {min,max};
}
export function mergeBounds(values:readonly Bounds[]):Bounds{
 if(!values.length)throw Error("No mesh bounds");
 return {min:[0,1,2].map(i=>Math.min(...values.map(b=>b.min[i]))) as XYZ,max:[0,1,2].map(i=>Math.max(...values.map(b=>b.max[i]))) as XYZ};
}
export function explodeOffset(part:Bounds,whole:Bounds,distance:number):XYZ{
 if(!Number.isFinite(distance)||distance<0||distance>2)throw Error("Exploded offset must be between 0 and 2 m");
 const delta=[0,1,2].map(i=>(part.min[i]+part.max[i]-whole.min[i]-whole.max[i])*.5),length=Math.hypot(...delta);
 return length<1e-10?[0,0,0]:delta.map(n=>n*distance/length) as XYZ;
}
export function inspectControllers(controllers:readonly Controller[],anchors:readonly Anchor[]=[]){
 const byId=new Map(anchors.map(a=>[a.ecuId,a.xyz]));
 return controllers.map(e=>{
  const declared=xyz(e.xyz),anchor=byId.get(e.id),rendered=xyz(anchor??declared);
  // Match the existing viewport's minimum marker height; do not disguise this as an engineering coordinate.
  rendered[1]=Math.max(.15,rendered[1]);
  return {id:e.id,declared,rendered,source:anchor?"IMPORTED_OR_AUTHORED_ANCHOR":"PROJECT_DECLARATION"};
 });
}
export function controllerLinks(controllers:ReturnType<typeof inspectControllers>,links:readonly Link[],kind:"all"|"network"|"power"){
 const byId=new Map(controllers.map(e=>[e.id,e.rendered]));
 return links.flatMap(l=>{
  const from=byId.get(l.from),to=byId.get(l.to);
  if(!from||!to||l.from===l.to||(l.kind!=="network"&&l.kind!=="power")||(kind!=="all"&&l.kind!==kind))return [];
  if(Math.hypot(...from.map((v,i)=>v-to[i]))<1e-10)return [];
  return [{...l,fromPosition:[...from] as XYZ,toPosition:[...to] as XYZ}];
 });
}
export function declaredControllerDistance(controllers:readonly Controller[],from:string,to:string):number{
 if(!from||from===to)throw Error("Select two distinct declared controllers");
 const a=controllers.find(e=>e.id===from),b=controllers.find(e=>e.id===to);
 if(!a||!b)throw Error("Selected controller is not part of this project");
 const av=xyz(a.xyz),bv=xyz(b.xyz);
 return Math.hypot(...av.map((n,i)=>n-bv[i]));
}
