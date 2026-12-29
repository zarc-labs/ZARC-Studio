// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
export const VIEWS=Object.freeze([
 {id:'vehicle',label:'Vehicle',native:'vehicle'},
 {id:'topology',label:'Topology',native:'architecture'},
 {id:'contracts',label:'Contracts',native:'architecture'},
 {id:'traces',label:'Traces',native:'measurement'},
 {id:'evidence',label:'Evidence',native:'verification'},
 {id:'projects',label:'Projects',native:'project'}
]);
export const NATIVE_VIEWS=Object.freeze(['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant']);
export function filterFrames(frames,query=''){
 const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return frames.filter(f=>terms.every(t=>{
  const [key,...rest]=t.split(':');
  const value=rest.join(':');
  if(rest.length&&['id','unit','quality'].includes(key))return String(f[key]??'').toLowerCase().includes(value);
  return [f.id,f.unit,f.quality,f.timestampMs].some(v=>String(v??'').toLowerCase().includes(t));
 }));
}
export function graphLayout(ecus){
 const n=ecus.length;
 return ecus.map((ecu,i)=>{
  const angle=2*Math.PI*i/Math.max(1,n)-Math.PI/2;
  return {id:ecu.id,x:300+220*Math.cos(angle),y:190+135*Math.sin(angle)};
 });
}
export function compareSamples(base,current){
 const prior=new Map(base.map(s=>[s.id,s]));
 return current.map(s=>{
  const b=prior.get(s.id);
  const delta=b&&b.unit===s.unit&&b.quality==='valid'&&s.quality==='valid'&&Number.isFinite(b.value)&&Number.isFinite(s.value)?s.value-b.value:null;
  return {...s,baseline:b?.value??null,delta};
 });
}


// Project coordinates are projected into a schematic. Coincident positions
// are separated visually without changing any engineering coordinates.
export function planPositions(ecus){
 const values=ecus.map(e=>({id:e.id,x:Number(e.xyz?.[0])||0,z:Number(e.xyz?.[2])||0}));
 if(!values.length)return [];
 const xs=values.map(v=>v.x),zs=values.map(v=>v.z);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
 const occupied=[];
 return values.map(v=>{
  let x=minX===maxX?500:160+(v.x-minX)/(maxX-minX)*670;
  let y=minZ===maxZ?230:145+(v.z-minZ)/(maxZ-minZ)*185;
  for(let i=0;i<24&&occupied.some(p=>Math.hypot(p.x-x,p.y-y)<28);i++){
   const angle=i*2.4;x=Math.max(140,Math.min(850,x+30*Math.cos(angle)));y=Math.max(125,Math.min(345,y+30*Math.sin(angle)));
  }
  occupied.push({x,y});return {id:v.id,x,y};
 });
}
