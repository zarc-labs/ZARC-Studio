// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {readBoardPolygon,triangulateBoardRegion} from './twin-imports.mjs';
// Repository-authored schematic geometry. Dimensions are display units, not PCB/CAD measurements.
export function referenceAssemblyParts(ecuId){
 if(typeof ecuId!=='string'||!ecuId.length||ecuId.length>96)throw Error('Invalid ECU identity');
 const a='ecu:'+encodeURIComponent(ecuId)+'/assembly',b=a+'/pcb',p=b+'/processor';
 const parts=[];
 const add=(id,name,size,position,material,explode)=>parts.push({id,name,size,position,material,explode});
 add(a,'Enclosure base',[1.50,.07,1.02],[0,.06,0],'housing',0);
 for(const side of [-1,1]){
  add(a,'Enclosure side',[.055,.16,1.02],[side*.72,.14,0],'housing',0);
  add(a,'Enclosure end',[1.38,.16,.055],[0,.14,side*.48],'housing',0);
 }
 add(b,'PCB substrate',[1.30,.045,.84],[0,.18,0],'board',.20);
 add(b+'/bottom','Illustrative bottom copper',[1.25,.012,.79],[0,.151,0],'copper',.10);
 add(b+'/top','Illustrative top copper',[1.25,.012,.79],[0,.209,0],'copper',.32);
 for(let i=0;i<8;i++){const x=-.52+i*.14;add(b+'/top','Schematic trace',[.021,.009,.28],[x,.219,.24],'copper',.32);}
 add(p,'Processor package',[.44,.095,.37],[-.18,.27,-.11],'chip',.48);
 for(let i=0;i<8;i++)for(const side of [-1,1])add(p,'Package lead',[.022,.025,.085],[-.36+i*.05,.24,-.11+side*.205],'metal',.48);
 add(p+'/core','Illustrative CPU core',[.15,.025,.15],[-.26,.33,-.15],'core',.63);
 add(p+'/memory','Illustrative memory region',[.14,.025,.15],[-.09,.33,-.15],'memory',.63);
 add(p+'/peripheral','Illustrative peripheral',[.30,.075,.16],[.37,.26,-.17],'chip',.48);
 add(b+'/passive','Generic passive component',[.12,.06,.085],[.30,.25,.17],'passive',.48);
 add(b+'/passive','Passive contact',[.025,.06,.09],[.24,.25,.17],'metal',.48);
 add(b+'/passive','Passive contact',[.025,.06,.09],[.36,.25,.17],'metal',.48);
 return parts;
}
// Imported board coordinates are millimetres. Horizontal coordinates use one
// uniform scale; vertical layer separation is explicitly schematic, not stackup.
export function boardArcPoints(p){
 const ax=p.x1Mm,ay=p.y1Mm,bx=p.xMidMm-ax,by=p.yMidMm-ay,cx=p.x2Mm-ax,cy=p.y2Mm-ay;
 const d=2*(bx*cy-by*cx);
 if(![ax,ay,bx,by,cx,cy,d].every(Number.isFinite)||Math.abs(d)<1e-10)throw Error('Degenerate board arc');
 const u=(cy*(bx*bx+by*by)-by*(cx*cx+cy*cy))/d,v=(bx*(cx*cx+cy*cy)-cx*(bx*bx+by*by))/d,r=Math.hypot(u,v);
 if(!Number.isFinite(r)||r<=0||r>1e6)throw Error('Arc radius outside display profile');
 const turn=2*Math.PI,wrap=x=>(x%turn+turn)%turn;
 const start=Math.atan2(-v,-u),middle=wrap(Math.atan2(by-v,bx-u)-start),end=wrap(Math.atan2(cy-v,cx-u)-start);
 const sweep=middle<=end?end:end-turn;
 const count=Math.max(2,Math.ceil(Math.abs(sweep)/(Math.PI/24)));
 return Array.from({length:count+1},(_,i)=>i===0?[ax,ay]:i===count?[p.x2Mm,p.y2Mm]:[ax+u+r*Math.cos(start+sweep*i/count),ay+v+r*Math.sin(start+sweep*i/count)]);
}
// Board-file pad positions are stored relative to the already-oriented
// footprint; pad angle is a board angle. Do not mirror back-side records again.
// The historical drill/offset token describes the copper shape offset from
// the hole centre. See KiCad board_item.cpp, pad.cpp and sexpr writer.
export function boardPadContours(p,f){
 const finite=(...v)=>v.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1e6);
 if(!f||!['F.Cu','B.Cu'].includes(f.layer)||!finite(f.xMm,f.yMm,f.rotationDeg,p.localXmm,p.localYmm,p.boardRotationDeg??p.localRotationDeg,p.widthMm,p.heightMm)||p.widthMm<=0||p.heightMm<=0)throw Error('Invalid pad frame');
 const a=-f.rotationDeg*Math.PI/180,rotate=(x,y,r)=>[x*Math.cos(r)-y*Math.sin(r),x*Math.sin(r)+y*Math.cos(r)];
 const [px,py]=rotate(p.localXmm,p.localYmm,a),center=[f.xMm+px,f.yMm+py],angle=-(p.boardRotationDeg??p.localRotationDeg)*Math.PI/180;
 const offset=[p.copperOffsetXmm??0,p.copperOffsetYmm??0];if(!finite(...offset))throw Error('Invalid copper shape offset');
 const transform=(ring,shift=[0,0])=>ring.map(([x,y])=>{const [u,v]=rotate(x+shift[0],y+shift[1],angle);return [center[0]+u,center[1]+v];});
 // Rounded rectangles use exact straight spans and bounded 15-degree arc
 // samples. Oval = capsule (not ellipse). Deduplicate coincident endpoints.
 function rounded(w,h,r){
  if(!finite(w,h,r)||w<=0||h<=0||r<0||r>Math.min(w,h)/2)throw Error('Invalid rounded contour');
  if(!r)return [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]];
  const points=[],corners=[[w/2-r,h/2-r],[-w/2+r,h/2-r],[-w/2+r,-h/2+r],[w/2-r,-h/2+r]];
  for(let i=0;i<4;i++)for(let j=0;j<=6;j++){
   const t=i*Math.PI/2+j*Math.PI/12,[x,y]=corners[i],point=[x+r*Math.cos(t),y+r*Math.sin(t)];
   if(!points.length||Math.hypot(point[0]-points.at(-1)[0],point[1]-points.at(-1)[1])>1e-10)points.push(point);
  }
  if(Math.hypot(points[0][0]-points.at(-1)[0],points[0][1]-points.at(-1)[1])<=1e-10)points.pop();
  return points;
 }
 let copper=null,drill=null;
 if(!p.complexPadProfile){
  let r=null;
  if(p.shape==='rect')r=0;
  else if(p.shape==='circle'&&p.widthMm===p.heightMm||p.shape==='oval')r=Math.min(p.widthMm,p.heightMm)/2;
  else if(p.shape==='roundrect'&&finite(p.cornerRatio)&&p.cornerRatio>=0&&p.cornerRatio<=.5)r=Math.min(p.widthMm,p.heightMm)*p.cornerRatio;
  if(r!==null&&p.padType!=='np_thru_hole')copper=transform(rounded(p.widthMm,p.heightMm,r),offset);
  if(['thru_hole','np_thru_hole'].includes(p.padType)&&['centered-round','centered-oval'].includes(p.drillProfile)){
   const w=p.drillWidthMm??p.drillMm,h=p.drillHeightMm??p.drillMm;
   if(finite(w,h)&&w>0&&h>0)drill=transform(rounded(w,h,Math.min(w,h)/2));
  }
 }
 return {center,copper,drill};
}
export function importedBoardParts(twin){
 const doc=twin.document(),board=doc.nodes.find(n=>n.kind==='pcb'&&n.properties.coordinateUnit==='mm');
 if(!board||doc.origin!=='user-supplied')throw Error('No admitted imported board inventory');
 const nodes=new Map(doc.nodes.map(n=>[n.id,n])),raw=[],layers=doc.nodes.filter(n=>n.kind==='layer'&&typeof n.properties.layerOrdinal==='number'&&n.name.endsWith('.Cu')).sort((a,b)=>a.properties.layerOrdinal-b.properties.layerOrdinal);
 const depth=new Map(layers.map((n,i)=>[n.name,layers.length===1?.34:.34-.24*i/(layers.length-1)]));
 const cutouts=doc.nodes.filter(n=>n.kind==='board-outline'&&n.properties.contourRole==='cutout');
 const finite=(...v)=>v.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1e6);
 const positive=n=>finite(n)&&n>0;
 const layerY=l=>depth.get(l);
 const circle=(x,z,d)=>Array.from({length:24},(_,i)=>[x+d/2*Math.cos(i*Math.PI/12),z+d/2*Math.sin(i*Math.PI/12)]);
 const contours=new Map(),unmodeledPads=new Set();
 function padContours(n){
  if(!contours.has(n.id)){try{contours.set(n.id,boardPadContours(n.properties,nodes.get(n.parent)?.properties));}catch{contours.set(n.id,null);}}
  return contours.get(n.id);
 }
 const drills=[],unmodeledDrills=[];
 for(const n of doc.nodes){const p=n.properties;
  if(n.kind==='via'){
   let ls;try{ls=JSON.parse(p.layers)}catch{ls=[];}
   if(p.viaType==='through-declared'&&Array.isArray(ls)&&ls.includes('F.Cu')&&ls.includes('B.Cu')&&finite(p.xMm,p.yMm)&&positive(p.drillMm))drills.push({id:n.id,ring:circle(p.xMm,p.yMm,p.drillMm)});
   else unmodeledDrills.push(n.id);
  }else if(n.kind==='pad'&&['thru_hole','np_thru_hole'].includes(p.padType)){
   const hole=padContours(n)?.drill;
   if(hole)drills.push({id:n.id,ring:hole});
   else unmodeledDrills.push(n.id);
  }
 }
 let representedDrillCount=0,drillStatus='No admitted board outline; drill subtraction unavailable';
 const push=p=>{if(raw.length>=6000)throw Error('Board viewport exceeds 6000 primitive limit; hierarchy remains available');raw.push(p);};
 function trace(n,a,b){
  const p=n.properties,y=layerY(p.layer);if(y===undefined)return;
  if(!finite(...a,...b)||!positive(p.widthMm))throw Error('Invalid imported track geometry');
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);if(length<=1e-8)return;
  push({id:n.id,name:n.name,x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,y,w:length+p.widthMm,h:p.widthMm,rotation:-Math.atan2(dy,dx),material:'copper',explode:y});
 }
 for(const n of doc.nodes){const p=n.properties;
  if(n.kind==='board-outline'||n.kind==='copper-fill'){
   const y=n.kind==='board-outline'?.22:layerY(p.layer);if(y===undefined)continue;
   if(n.kind==='board-outline'&&p.contourRole==='cutout')continue;
   const simple=readBoardPolygon(p);let polygon=simple;
   if(n.kind==='board-outline'){
    const holes=cutouts.map(h=>readBoardPolygon(h.properties).points);
    polygon=triangulateBoardRegion(simple.points,holes);
    if(drills.length){
     try{polygon=triangulateBoardRegion(simple.points,[...holes,...drills.map(d=>d.ring)]);representedDrillCount=drills.length;drillStatus='Admitted round and oval through-drills approximated by bounded polygon contours';}
     catch{drillStatus='Through-drill subtraction refused: overlap, boundary or geometry budget';}
    }else drillStatus='No admitted circular through-drill declarations';
   }
   push({id:n.id,name:n.name,polygon,y:n.kind==='board-outline'?y:y-.004,material:n.kind==='board-outline'?'board':'copper',explode:n.kind==='board-outline'?0:y,substrate:n.kind==='board-outline'});
  }else if(n.kind==='trace-segment'){
   const points=p.curve==='three-point circular arc'?boardArcPoints(p):[[p.x1Mm,p.y1Mm],[p.x2Mm,p.y2Mm]];
   for(let i=1;i<points.length;i++)trace(n,points[i-1],points[i]);
  }else if(n.kind==='via'){
   if(!finite(p.xMm,p.yMm)||!positive(p.diameterMm))throw Error('Invalid via geometry');
   let ls;try{ls=JSON.parse(p.layers)}catch{ls=[];}
   if(!Array.isArray(ls)||ls.length!==2||!ls.every(l=>depth.has(l))||!positive(p.drillMm)||p.drillMm>p.diameterMm)throw Error('Invalid via span or drill geometry');
   const a=layerY(ls[0]),b=layerY(ls[1]),y=(a+b)/2;
   if(p.drillMm<p.diameterMm){
    const polygon=triangulateBoardRegion(circle(p.xMm,p.yMm,p.diameterMm),[circle(p.xMm,p.yMm,p.drillMm)]);
    push({id:n.id,name:n.name,polygon,y,w:p.diameterMm,h:p.diameterMm,material:'metal',explode:0,round:true,via:true,displayThickness:Math.max(.006,Math.abs(a-b))});
   }
  }else if(n.kind==='part'&&p.placementSource==='board coordinates'){
   const y=layerY(p.layer);if(y===undefined||!finite(p.xMm,p.yMm,p.rotationDeg))continue;
   // A footprint placement marker, not a component package or body dimension.
   push({id:n.id,name:n.name,x:p.xMm,z:p.yMm,y:y+(p.layer==='B.Cu'?-.035:.035),w:0,h:0,material:'chip',explode:y,marker:true});
  }else if(n.kind==='pad'){
   const contour=padContours(n);
   if(p.padType==='np_thru_hole')continue;
   if(!contour?.copper){unmodeledPads.add(n.id);continue;}
   let declared;try{declared=JSON.parse(p.declaredLayers)}catch{throw Error('Invalid declared pad layers')}
   if(!Array.isArray(declared)||!declared.every(v=>typeof v==='string'))throw Error('Invalid pad layers');
   const selected=layers.filter(l=>declared.includes(l.name)||declared.includes('*.Cu'));
   if(!selected.length){unmodeledPads.add(n.id);continue;}
   let polygon;
   try{
    if(p.padType==='thru_hole'&&!contour.drill)throw Error('Unsupported drill');
    polygon=triangulateBoardRegion(contour.copper,contour.drill?[contour.drill]:[]);
   }catch{unmodeledPads.add(n.id);continue;}
   for(const l of selected){const y=layerY(l.name);push({id:n.id,name:n.name,polygon,y,material:'copper',explode:y,displayThickness:.006});}
  }
 }
 if(!raw.length)throw Error('No supported board geometry to display');
 let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(const p of raw){if(p.polygon){for(const [x,z] of p.polygon.points){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);}continue;}const ext=Math.hypot(p.w,p.h)/2;minX=Math.min(minX,p.x-ext);maxX=Math.max(maxX,p.x+ext);minZ=Math.min(minZ,p.z-ext);maxZ=Math.max(maxZ,p.z+ext);}
 const span=Math.max(maxX-minX,maxZ-minZ,1),scale=1.6/span,cx=(minX+maxX)/2,cz=(minZ+maxZ)/2;
 const thickness=board.properties.declaredThicknessMm,hasThickness=positive(thickness);
 const cutoutMeshes=[];
 const parts=raw.map(p=>{if(p.polygon){
  const positions=p.polygon.points.flatMap(([x,z])=>[(x-cx)*scale,0,(z-cz)*scale]),normals=p.polygon.points.flatMap(()=>[0,1,0]),indices=p.polygon.indices.slice();
  for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
  // Keep solid substrate conditional on actual declared thickness. The
  // separate copper layers remain schematic. No unmodeled drill is subtracted.
  if(p.substrate&&hasThickness||p.displayThickness){
   const half=(p.substrate?thickness*scale:p.displayThickness)/2;
   for(let i=1;i<positions.length;i+=3)positions[i]=half;
   const count=positions.length/3,upper=positions.slice(),top=indices.slice();
   for(let i=0;i<upper.length;i+=3){positions.push(upper[i],-half,upper[i+2]);normals.push(0,-1,0);}
   for(let i=0;i<top.length;i+=3)indices.push(top[i]+count,top[i+2]+count,top[i+1]+count);
   const area=r=>r.reduce((sum,a,i)=>{const b=r[(i+1)%r.length];return sum+a[0]*b[1]-b[0]*a[1]},0);
   for(const [ri,ring] of p.polygon.rings.entries()){
    const ordered=(area(ring)>0)===(ri===0)?ring:ring.slice().reverse();
    const cutout=p.substrate&&ri>0&&ri<=cutouts.length?cutouts[ri-1]:null;
    const pos=cutout?[]:positions,nrm=cutout?[]:normals,idx=cutout?[]:indices;
    for(let i=0;i<ordered.length;i++){
     const a=ordered[i],b=ordered[(i+1)%ordered.length],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz),nx=dz/length,nz=-dx/length;
     const k=pos.length/3,ax=(a[0]-cx)*scale,az=(a[1]-cz)*scale,bx=(b[0]-cx)*scale,bz=(b[1]-cz)*scale;
     pos.push(ax,half,az,bx,half,bz,bx,-half,bz,ax,-half,az);for(let j=0;j<4;j++)nrm.push(nx,0,nz);
     idx.push(k,k+1,k+2,k,k+2,k+3);
    }
    if(cutout)cutoutMeshes.push({id:cutout.id,name:cutout.name,positions:pos,normals:nrm,indices:idx,position:[0,p.y,0],material:'board',explode:0,doubleSided:true,declaredThicknessMm:thickness});
   }
  }
  return {id:p.id,name:p.name,positions,normals,indices,position:[0,p.y,0],material:p.material,explode:p.explode,doubleSided:true,round:p.round===true,...(p.via?{size:[p.w*scale,p.displayThickness,p.h*scale]}:{}),declaredThicknessMm:p.substrate&&hasThickness?thickness:null};
 }return {id:p.id,name:p.name,size:[p.marker?.025:Math.max(p.w*scale,.0005),p.via?.24:p.marker?.025:.006,p.marker?.025:Math.max(p.h*scale,.0005)],position:[(p.x-cx)*scale,p.y,(p.z-cz)*scale],material:p.material,explode:p.explode,rotation:p.rotation??0,round:p.round===true};});
 parts.push(...cutoutMeshes);if(parts.length>6000)throw Error('Board viewport exceeds 6000 primitive limit; hierarchy remains available');
 return {parts,scale,representedDrillCount,unmodeledDrillCount:unmodeledDrills.length+drills.length-representedDrillCount,drillStatus,unmodeledPadCount:unmodeledPads.size,omittedBackPads:doc.nodes.filter(n=>unmodeledPads.has(n.id)&&nodes.get(n.parent)?.properties.layer==='B.Cu').length,description:'User-supplied PCB projection; normalized XY, schematic layer spacing and footprint markers. Explicit cutouts and declared substrate thickness where available. '+drillStatus+'; '+(unmodeledDrills.length+drills.length-representedDrillCount)+' unmodeled drills. '+unmodeledPads.size+' unmodeled copper pads. No DRC, advanced padstack, blind drill cavity or complex copper-fill reconstruction.'};
}
// A local glTF asset uses its exact admitted triangles, not bounding boxes.
// Display normalization is uniform; material appearance is schematic.
export function importedMeshParts(parsed){
 const min=parsed.bounds.min,max=parsed.bounds.max;
 const span=Math.max(...max.map((v,i)=>v-min[i]));
 if(!Number.isFinite(span)||span<=0||!parsed.meshes.length)throw Error('Invalid imported geometry bounds');
 const scale=1.6/span,center=min.map((v,i)=>(v+max[i])/2);
 return parsed.meshes.map((m,i)=>{
  const positions=Array.from(m.positions,(v,j)=>(v-center[j%3])*scale*(j%3===2?-1:1));
  const normals=Array.from(m.normals,(v,j)=>v*(j%3===2?-1:1)),indices=Array.from(m.indices);
  for(let j=0;j<indices.length;j+=3)[indices[j+1],indices[j+2]]=[indices[j+2],indices[j+1]];
  return {id:'geometry/mesh/'+i,name:m.name,positions,normals,indices,position:[0,.35,0],material:'housing',surface:m.material?{name:m.material.name,baseColor:m.material.baseColor.slice(),metallic:m.material.metallic,roughness:m.material.roughness,doubleSided:m.material.doubleSided,alphaMode:m.material.alphaMode,alphaCutoff:m.material.alphaCutoff??.5}:null,explode:0};
 });
}

export function mountAssemblyGeometry({B,scene,pbr,selectedMaterial,wake}){
 const root=new B.TransformNode('reference-electronic-assembly',scene);
 const palette={housing:'#526171',board:'#176850',copper:'#b88749',chip:'#202631',core:'#5976a0',memory:'#6f599a',passive:'#c4b8a0',metal:'#b9bdc6'};
 const materials=new Map();let meshes=[],host=null,current=null,importedParts=null;
 function clear(){for(const x of meshes)x.mesh.dispose();for(const [key,mat] of materials){if(key.startsWith('source:')||key.startsWith('double:')){mat.dispose();materials.delete(key);}}meshes=[];host=null;current=null;importedParts=null;root.setEnabled(false);}
 function set(spec){
  if(!spec){clear();wake();return;}
  if(typeof spec.id!=='string'||typeof spec.exploded!=='boolean'||typeof spec.isolated!=='boolean')throw Error('Invalid assembly view');
  const parts=spec.parts??referenceAssemblyParts(spec.host);
  if(host!==spec.host||importedParts!==(spec.parts??null)){clear();host=spec.host;importedParts=spec.parts??null;for(const part of parts){const key=part.surface?'source:'+JSON.stringify(part.surface):part.doubleSided?'double:'+part.material:part.material;let mat=materials.get(key);if(!mat){if(part.surface){const s=part.surface;mat=new B.PBRMaterial('imported engineering surface '+s.name,scene);mat.albedoColor=new B.Color3(...s.baseColor.slice(0,3));mat.metallic=s.metallic;mat.roughness=s.roughness;mat.backFaceCulling=!s.doubleSided;mat.twoSidedLighting=s.doubleSided;mat.alpha=s.alphaMode==='OPAQUE'?1:s.baseColor[3];mat.alphaCutOff=s.alphaCutoff;mat.transparencyMode=s.alphaMode==='MASK'?B.Material.MATERIAL_ALPHATEST:s.alphaMode==='BLEND'?B.Material.MATERIAL_ALPHABLEND:B.Material.MATERIAL_OPAQUE;}else{mat=pbr('reference electronics '+part.material,palette[part.material],{metallic:['copper','metal','housing'].includes(part.material)?.75:.08,roughness:.5});if(part.doubleSided){mat.backFaceCulling=false;mat.twoSidedLighting=true;}}materials.set(key,mat);}let mesh;if(part.positions){mesh=new B.Mesh(part.name,scene);const data=new B.VertexData();data.positions=part.positions;data.normals=part.normals;data.indices=part.indices;data.applyToMesh(mesh);}else if(part.round){mesh=B.MeshBuilder.CreateCylinder(part.name,{diameter:part.size[0],height:part.size[1],tessellation:20},scene);}else{mesh=B.MeshBuilder.CreateBox(part.name,{width:part.size[0],height:part.size[1],depth:part.size[2]},scene);}mesh.rotation.y=part.rotation??0;mesh.parent=root;mesh.metadata={engineeringId:part.id};mesh.isPickable=true;meshes.push({part,mesh,mat});}}
  current={...spec};const exact=meshes.some(x=>x.part.id===spec.id);
  for(const {part,mesh,mat} of meshes){const selected=part.id===spec.id;mesh.material=selected?selectedMaterial:mat;mesh.position.set(part.position[0],part.position[1]+(spec.exploded?part.explode:0),part.position[2]);mesh.setEnabled(!spec.isolated||!exact||selected);}
  root.setEnabled(true);wake();
 }
 return {set,active:()=>current!==null,dispose(){clear();root.dispose();for(const m of materials.values())m.dispose();materials.clear();}};
}

// Exact presentation projection of the same schematic/normalized part records used by the renderer.
// Mesh vertex arrays are deliberately not copied; the text projection is not a visual equivalence claim.
export function describeAssemblyPresentation(spec,parts=spec.parts??referenceAssemblyParts(spec.host)){
 if(!spec||typeof spec.id!=='string'||typeof spec.exploded!=='boolean'||typeof spec.isolated!=='boolean'||!Array.isArray(parts))throw Error('Invalid assembly description');
 const exact=parts.some(part=>part.id===spec.id);
 const rows=parts.map((part,index)=>({index:index+1,id:part.id,name:part.name,material:part.material,position:[part.position[0],part.position[1]+(spec.exploded?part.explode:0),part.position[2]],size:part.size?.slice()??null,triangles:part.indices?part.indices.length/3:null,rotation:part.rotation??0,shape:part.positions?'mesh':part.round?'cylinder':'box',selected:part.id===spec.id,visible:!spec.isolated||!exact||part.id===spec.id}));
 return {classification:spec.imported?'USER_SUPPLIED_NORMALIZED_DISPLAY':'SCHEMATIC_REFERENCE_DISPLAY',selectedId:spec.id,exploded:spec.exploded,isolated:spec.isolated,isolationApplied:spec.isolated&&exact,total:rows.length,visible:rows.filter(p=>p.visible).length,parts:rows};
}
