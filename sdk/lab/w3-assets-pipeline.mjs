// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Bounded, deterministic 3D asset pipeline for mission §40 (wave W3-ASSETS).
// Pure domain code: no Node built-ins, no wall clock, no network, no random
// source. Every parser is fail-closed and every transform is reproducible, so
// a given input always yields the same output bytes. Imported geometry stays
// user-supplied: this module performs no scanning and never claims a licence
// it cannot verify — licence and origin strings are caller-declared metadata.
import {sha256Hex} from './adas-sha256.mjs';
//
// Formats admitted here: Wavefront OBJ (text), STL (binary + ASCII), PLY
// (ASCII + binary little-endian, meshes and point clouds), ASPRS LAS 1.4/1.5
// point records (PDRF 6/7/8), PCD 0.7 (ASCII + binary), glTF/GLB export
// (round-trips through lab/gltf.mjs) and bounded glTF animation inspection.
// FBX, USD, STEP and IGES require proprietary or external CAD toolchains that
// are not present in this repository; they are refused, not faked. LAZ
// (LASzip) and PCD binary_compressed need external codecs and are refused;
// the legacy 227-byte LAS 1.0-1.3 header layout is outside this bounded
// subset and is refused rather than guessed.

export const pipelineLimits=Object.freeze({
 textBytes:4194304,objVertices:100000,objFaces:200000,stlFacets:200000,
 plyVertices:200000,plyFaces:400000,plyHeaderBytes:65536,plyProperties:24,
 lasHeaderBytes:393,pcdFields:16,pcdHeaderLines:128,
 meshes:64,meshVertices:200000,meshIndices:600000,
 weldEpsilon:1e-6,lodLevels:5,hullVertices:4096,
 thumbnailMin:16,thumbnailMax:256,
 registryAssets:256,registryMaterials:128,registryTextures:128,registryAssignments:512,registryDependencies:512,
 totalTexturePixels:16777216,texturePixels:4194304,textureBytes:8388608,
 animations:64,animationSamplers:256,animationChannels:512,animationKeyframes:8192,animationBytes:8388608,
 exportBytes:8388608,
});

const UNIT_SCALES=Object.freeze({m:1,cm:0.01,mm:0.001,in:0.0254,ft:0.3048});
const CONVENTIONS=Object.freeze(['y-up','z-up']);
const ORIGINS=Object.freeze(['procedural','user-supplied','scanned','licensed','other']);
const TEXTURE_MIME=Object.freeze(['image/png','image/jpeg']);
const ANIMATION_PATHS=Object.freeze(['translation','rotation','scale']);
const PLY_TYPES=Object.freeze({char:1,uchar:1,short:2,ushort:2,int:4,uint:4,int8:1,uint8:1,int16:2,uint16:2,int32:4,uint32:4,float:4,float32:4,double:8,float64:8});
const PLY_SIGNED=Object.freeze(['char','short','int','int8','int16','int32']);
const fail=message=>{throw new Error(message)};
const need=(ok,message)=>{if(!ok)fail(message)};
const ident=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const plainText=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const finite=(v,label)=>{need(typeof v==='number'&&Number.isFinite(v),'Invalid '+label);return v};
const num=v=>{const n=Number(v);need(v!==''&&Number.isFinite(n),'Nonfinite numeric token');return n};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=v=>{const n=Math.hypot(v[0],v[1],v[2]);need(n>0,'Degenerate vector');return [v[0]/n,v[1]/n,v[2]/n]};

function asMesh(mesh,label='mesh'){
 need(mesh&&typeof mesh==='object'&&!Array.isArray(mesh),'Invalid '+label);
 need(mesh.name===undefined||typeof mesh.name==='string','Invalid '+label+' name');
 const positions=mesh.positions;
 need(Array.isArray(positions)&&positions.length>0&&positions.length%3===0&&positions.length/3<=pipelineLimits.meshVertices,label+' positions must be a finite multiple of three');
 for(let i=0;i<positions.length;i++)finite(positions[i],label+' position');
 const indices=mesh.indices;
 need(Array.isArray(indices)&&indices.length>0&&indices.length%3===0&&indices.length<=pipelineLimits.meshIndices,label+' indices must be a triangle list');
 const count=positions.length/3;
 for(let i=0;i<indices.length;i++)need(Number.isSafeInteger(indices[i])&&indices[i]>=0&&indices[i]<count,label+' index out of range');
 if(mesh.normals!=null){need(Array.isArray(mesh.normals)&&mesh.normals.length===positions.length,label+' normals must match positions');for(let i=0;i<mesh.normals.length;i++)finite(mesh.normals[i],label+' normal');}
 if(mesh.uvs!=null)need(Array.isArray(mesh.uvs)&&mesh.uvs.length===positions.length/3*2&&mesh.uvs.every(v=>typeof v==='number'&&Number.isFinite(v)),label+' uvs must be two finite values per vertex');
 return {name:typeof mesh.name==='string'?mesh.name.slice(0,256):label,positions:positions.slice(),indices:indices.slice(),normals:mesh.normals?mesh.normals.slice():null,uvs:mesh.uvs?mesh.uvs.slice():null};
}

function smoothNormals(positions,indices){
 const normals=new Array(positions.length).fill(0);
 for(let i=0;i<indices.length;i+=3){
  const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
  const ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2];
  const vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2];
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  for(const o of [a,b,c]){normals[o]+=nx;normals[o+1]+=ny;normals[o+2]+=nz}
 }
 for(let i=0;i<normals.length;i+=3){const n=Math.hypot(normals[i],normals[i+1],normals[i+2]);if(n>1e-12){normals[i]/=n;normals[i+1]/=n;normals[i+2]/=n}else{normals[i+1]=1}}
 return normals;
}

function boundsOf(positions){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<positions.length;i+=3)for(let axis=0;axis<3;axis++){const v=positions[i+axis];if(v<min[axis])min[axis]=v;if(v>max[axis])max[axis]=v}
 return {min,max};
}

// ---------------------------------------------------------------- OBJ import
/**
 * Bounded Wavefront OBJ subset: v/vt/vn/f/usemtl/o/g/mtllib/s. Polygon faces
 * are fan-triangulated; negative indices are relative to the current counts.
 * mtllib names are recorded but never loaded — external material files are
 * refused as content. Unknown directives are counted, never projected. Faces
 * are split per material so each exported mesh carries one material.
 */
export function parseObj(input,{defaultMaterial='default'}={}){
 need(typeof input==='string'&&input.length<=pipelineLimits.textBytes,'OBJ text exceeds the admitted budget');
 need(plainText(defaultMaterial,'256'),'Invalid default material');
 const positions=[],normals=[],uvs=[],groups=[],cache=new Map();
 let current=null,material=defaultMaterial,skipped=0;
 const mtllib=[];
 function group(name){
  if(current)groups.push(current);
  current={name:String(name??'object').slice(0,256),positions:[],uvs:[],normals:[],faces:[]};
  return current;
 }
 function vertex(ref){
  const [vi,ti,ni]=ref.split('/');
  const resolve=(token,list,per)=>{
   if(token===''||token===undefined)return -1;
   let index=num(token);need(Number.isSafeInteger(index),'Invalid OBJ index');
   if(index<0)index=list.length/per+index;else index-=1;
   need(index>=0&&index<list.length/per,'OBJ index exceeds declared data');
   return index;
  };
  const v=resolve(vi,positions,3),t=resolve(ti,uvs,2),n=resolve(ni,normals,3);
  const key=v+'/'+t+'/'+n;
  if(cache.has(key))return cache.get(key);
  const base=current.positions.length/3;
  for(let axis=0;axis<3;axis++)current.positions.push(positions[v*3+axis]);
  current.uvs.push(t>=0?uvs[t*2]:0,t>=0?uvs[t*2+1]:0);
  current.normals.push(n>=0?normals[n*3]:NaN,n>=0?normals[n*3+1]:NaN,n>=0?normals[n*3+2]:NaN);
  cache.set(key,base);
  return base;
 }
 for(const rawLine of input.split(/\r?\n/)){
  const line=rawLine.trim();
  if(!line||line.startsWith('#'))continue;
  const [directive,...args]=line.split(/\s+/);
  switch(directive){
   case 'v':need(positions.length+3<=pipelineLimits.objVertices*3,'OBJ vertex budget exceeded');positions.push(...args.slice(0,3).map(num));break;
   case 'vt':need(uvs.length+2<=pipelineLimits.objVertices*2,'OBJ texture budget exceeded');uvs.push(...args.slice(0,2).map(num));break;
   case 'vn':need(normals.length+3<=pipelineLimits.objVertices*3,'OBJ normal budget exceeded');normals.push(...args.slice(0,3).map(num));break;
   case 'f':{
    if(!current)group('object');
    need(args.length>=3&&current.faces.length+1<=pipelineLimits.objFaces,'OBJ face budget exceeded');
    const refs=args.map(vertex);
    for(let i=1;i+1<refs.length;)current.faces.push({indices:[refs[0],refs[i],refs[i+1]],material}),i++;
    break;
   }
   case 'usemtl':need(plainText(args[0]??'','256'),'Invalid material name');material=args[0];break;
   case 'o':case 'g':group(args.join(' '));break;
   case 'mtllib':for(const a of args)if(plainText(a,256))mtllib.push(a);break;
   case 's':break;
   default:skipped++;
  }
 }
 if(current)groups.push(current);
 need(groups.length>0,'OBJ declares no geometry');
 const meshes=[];
 for(const g of groups){
  if(!g.faces.length)continue;
  const byMaterial=new Map();
  for(const face of g.faces){if(!byMaterial.has(face.material))byMaterial.set(face.material,[]);byMaterial.get(face.material).push(face);}
  const hasNormals=!g.normals.some(v=>Number.isNaN(v));
  for(const [name,faces] of byMaterial){
   const indices=faces.flatMap(f=>f.indices);
   const normals=hasNormals?g.normals.slice():smoothNormals(g.positions,indices);
   const uvs=g.uvs.some(v=>v!==0)?g.uvs.slice():null;
   meshes.push({name:byMaterial.size>1||groups.length>1?g.name+':'+name:g.name,positions:g.positions.slice(),indices,normals,uvs,material:name});
  }
 }
 need(meshes.length>0,'OBJ declares no triangulated geometry');
 return {meshes,mtllib,skippedDirectives:skipped,format:'wavefront-obj'};
}

// ---------------------------------------------------------------- STL import
export function parseStl(input){
 need(input instanceof Uint8Array&&input.byteLength>=84,'STL input must be at least 84 bytes');
 const view=new DataView(input.buffer,input.byteOffset,input.byteLength);
 const declared=view.getUint32(80,true);
 const mesh={name:'stl',positions:[],indices:[],normals:[],uvs:null};
 let facets=0;
 if(84+declared*50===input.byteLength){
  need(declared>0,'STL declares zero facets');
  let offset=84;
  for(;facets<declared;facets++){
   need(offset+50<=input.byteLength,'Truncated STL facet');
   const nx=view.getFloat32(offset,true),ny=view.getFloat32(offset+4,true),nz=view.getFloat32(offset+8,true);
   finite(nx,'STL normal');finite(ny,'STL normal');finite(nz,'STL normal');
   const base=mesh.positions.length/3;
   for(let v=0;v<3;v++){
    const x=view.getFloat32(offset+12+v*12,true),y=view.getFloat32(offset+16+v*12,true),z=view.getFloat32(offset+20+v*12,true);
    finite(x,'STL vertex');finite(y,'STL vertex');finite(z,'STL vertex');
    mesh.positions.push(x,y,z);mesh.normals.push(nx,ny,nz);
   }
   mesh.indices.push(base,base+1,base+2);
   offset+=50;
  }
  need(facets>0,'STL has no facets');
  return {mesh,format:'binary',facets};
 }
 let text;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(input)}catch(e){fail('STL is neither a valid binary nor UTF-8 ASCII file')}
 need(/^solid(\s|$)/.test(text),'STL ASCII must start with solid');
 need(/endsolid/i.test(text),'STL ASCII lacks endsolid');
 const tokens=text.split(/\s+/).filter(Boolean);
 let i=0;
 const expect=word=>{need(tokens[i]===word,'Malformed ASCII STL at token '+i);i++;};
 i=1;
 while(i<tokens.length&&tokens[i]!=='facet'&&tokens[i]!=='endsolid')i++;
 while(i<tokens.length&&tokens[i]!=='endsolid'){
  need(++facets<=pipelineLimits.stlFacets,'STL facet budget exceeded');
  expect('facet');expect('normal');
  const nx=num(tokens[i++]),ny=num(tokens[i++]),nz=num(tokens[i++]);
  expect('outer');expect('loop');
  const base=mesh.positions.length/3;
  for(let v=0;v<3;v++){
   expect('vertex');
   mesh.positions.push(num(tokens[i++]),num(tokens[i++]),num(tokens[i++]));
   mesh.normals.push(nx,ny,nz);
  }
  expect('endloop');expect('endfacet');
  mesh.indices.push(base,base+1,base+2);
 }
 need(facets>0,'ASCII STL has no facets');
 return {mesh,format:'ascii',facets};
}

// ---------------------------------------------------------------- PLY import
export function parsePly(input){
 need(input instanceof Uint8Array&&input.byteLength>0,'PLY input must be raw bytes');
 let headerText;
 try{headerText=new TextDecoder('utf-8',{fatal:false}).decode(input.subarray(0,Math.min(input.byteLength,pipelineLimits.plyHeaderBytes)))}catch(e){fail('PLY header is not decodable')}
 need(headerText.startsWith('ply\n'),'PLY must start with the ply magic');
 const endHeader=headerText.indexOf('end_header');
 need(endHeader>=0,'PLY header lacks end_header');
 const headerLines=headerText.slice(0,endHeader).split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('ply')&&!l.startsWith('comment'));
 let format=null,vertexCount=0,faceCount=0,element=null,propertyCount=0;
 const vertexProps=[],faceProps=[];
 for(const line of headerLines){
  const [keyword,...rest]=line.split(/\s+/);
  if(keyword==='format'){format=rest[0];need(['ascii','binary_little_endian'].includes(format),'Only ascii and binary_little_endian PLY are admitted');need(rest[1]==='1.0','Only PLY version 1.0 is admitted');}
  else if(keyword==='element'){
   element=rest[0];need(['vertex','face'].includes(element),'Unsupported PLY element '+String(element));
   const count=Number(rest[1]);need(Number.isSafeInteger(count)&&count>=0,'Invalid PLY element count');
   if(element==='vertex')vertexCount=count;else faceCount=count;
  }
  else if(keyword==='property'){
   need(++propertyCount<=pipelineLimits.plyProperties,'PLY property budget exceeded');
   if(rest[0]==='list'){
    need(element==='face'&&rest.length===4&&Object.hasOwn(PLY_TYPES,rest[1])&&Object.hasOwn(PLY_TYPES,rest[2]),'Unsupported PLY list property');
    need(PLY_TYPES[rest[1]]<=4&&PLY_TYPES[rest[2]]<=4,'PLY list property width exceeds 32 bits');
    faceProps.push({countType:rest[1],listType:rest[2]});continue;
   }
   need(element==='vertex'&&rest.length===2&&Object.hasOwn(PLY_TYPES,rest[0]),'Unsupported PLY vertex property '+rest.join(' '));
   need(['x','y','z','nx','ny','nz','red','green','blue'].includes(rest[1]),'Unknown PLY vertex property '+rest[1]+' is refused');
   vertexProps.push({name:rest[1],type:rest[0],size:PLY_TYPES[rest[0]]});
  }
 }
 need(format&&vertexCount>0,'PLY vertex inventory is invalid');
 const points=[];
 let mesh=null;
 const pushPoint=point=>{
  need(Number.isFinite(point.x)&&Number.isFinite(point.y)&&Number.isFinite(point.z),'PLY vertex lacks finite coordinates');
  points.push(point);
 };
 if(format==='ascii'){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(input);
  const bodyStart=text.indexOf('\n',endHeader)+1;
  const lines=text.slice(bodyStart).split(/\r?\n/).filter(l=>l.trim());
  need(lines.length>=vertexCount+(faceCount?1:0),'Truncated ASCII PLY body');
  for(let v=0;v<vertexCount;v++){
   const tokens=lines[v].trim().split(/\s+/);
   need(tokens.length>=vertexProps.length,'Truncated ASCII PLY vertex');
   const point={};
   vertexProps.forEach((p,i)=>{point[p.name]=num(tokens[i]);});
   pushPoint(point);
  }
  if(faceCount){
   need(faceProps.length===1,'Exactly one face list property is admitted');
   mesh={name:'ply',positions:[],indices:[],normals:null,uvs:null};
   const remap=new Int32Array(vertexCount).fill(-1);
   let line=vertexCount;
   for(let f=0;f<faceCount;f++){
    need(line<lines.length,'Truncated ASCII PLY faces');
    const tokens=lines[line++].trim().split(/\s+/);
    const count=num(tokens[0]);need(Number.isSafeInteger(count)&&count>=3&&count<=1024,'PLY face vertex count out of range');
    need(tokens.length===count+1,'PLY face token count mismatch');
    const refs=[];
    for(let i=1;i<=count;i++){const n=num(tokens[i]);need(Number.isSafeInteger(n)&&n>=0&&n<vertexCount,'PLY face index out of range');refs.push(n);}
    for(const r of refs)if(remap[r]<0){remap[r]=mesh.positions.length/3;mesh.positions.push(points[r].x,points[r].y,points[r].z);}
    for(let i=1;i+1<refs.length;){mesh.indices.push(remap[refs[0]],remap[refs[i]],remap[refs[i+1]]);i++;}
   }
   need(mesh.indices.length>0,'PLY declares faces but no triangles');
   mesh.normals=smoothNormals(mesh.positions,mesh.indices);
  }
 }else{
  // Locate end_header in raw bytes so the body offset is exact even if the
  // header contains non-ASCII bytes that decode with replacement characters.
  const marker=new TextEncoder().encode('end_header');
  let bodyStart=-1;
  for(let i=0;i+marker.length<=Math.min(input.byteLength,pipelineLimits.plyHeaderBytes);i++){
   let match=true;
   for(let k=0;k<marker.length;k++)if(input[input.byteOffset+i+k]!==marker[k]){match=false;break;}
   if(match){bodyStart=input.byteOffset+i+marker.length;break;}
  }
  need(bodyStart>=0,'PLY header lacks end_header');
  if(input[bodyStart]===13&&input[bodyStart+1]===10)bodyStart+=2;
  else if(input[bodyStart]===10)bodyStart+=1;
  else fail('PLY header lacks a newline after end_header');
  const view=new DataView(input.buffer,input.byteOffset,input.byteLength);
  let offset=bodyStart;
  const take=type=>{
   const size=PLY_TYPES[type];
   need(offset+size<=input.byteLength,'Truncated binary PLY body');
   let value;
   if(size===1)value=PLY_SIGNED.includes(type)?view.getInt8(offset):view.getUint8(offset);
   else if(size===2)value=PLY_SIGNED.includes(type)?view.getInt16(offset,true):view.getUint16(offset,true);
   else if(size===4)value=type==='float'||type==='float32'?view.getFloat32(offset,true):PLY_SIGNED.includes(type)?view.getInt32(offset,true):view.getUint32(offset,true);
   else value=view.getFloat64(offset,true);
   offset+=size;
   return value;
  };
  for(let v=0;v<vertexCount;v++){
   const point={};
   for(const p of vertexProps)point[p.name]=take(p.type);
   pushPoint(point);
  }
  if(faceCount){
   need(faceProps.length===1,'Exactly one face list property is admitted');
   const {countType,listType}=faceProps[0];
   mesh={name:'ply',positions:[],indices:[],normals:null,uvs:null};
   const remap=new Int32Array(vertexCount).fill(-1);
   for(let f=0;f<faceCount;f++){
    const count=take(countType);
    need(Number.isSafeInteger(count)&&count>=3&&count<=1024,'PLY face vertex count out of range');
    const refs=[];
    for(let i=0;i<count;i++){const n=take(listType);need(n>=0&&n<vertexCount,'PLY face index out of range');refs.push(n);}
    for(const r of refs)if(remap[r]<0){remap[r]=mesh.positions.length/3;mesh.positions.push(points[r].x,points[r].y,points[r].z);}
    for(let i=1;i+1<refs.length;){mesh.indices.push(remap[refs[0]],remap[refs[i]],remap[refs[i+1]]);i++;}
   }
   need(mesh.indices.length>0,'PLY declares faces but no triangles');
   mesh.normals=smoothNormals(mesh.positions,mesh.indices);
  }
 }
 const colors=mesh?null:points.filter(p=>p.red!==undefined).map(p=>[p.red,p.green??0,p.blue??0]);
 return {format,vertexCount,faceCount,mesh,meshHasColors:Boolean(mesh&&points.some(p=>p.red!==undefined)),points:mesh?null:points,colors,declaredProperties:vertexProps.map(p=>p.name)};
}

// ---------------------------------------------------------------- LAS import
/**
 * Bounded ASPRS LAS point-cloud admission for versions 1.4 and 1.5. Only the
 * public header block, the VLR chain (scanned solely to refuse LASzip
 * compression) and point data record formats 6, 7 and 8 are read; the layout
 * follows the published ASPRS LAS specification (header fields at their fixed
 * little-endian offsets, int32 XYZ scaled by the header scale/offset factors).
 * LAZ payload needs the external LASzip codec and the legacy 227-byte
 * LAS 1.0-1.3 header is a different layout; both are refused, not guessed.
 * Waveform formats 9/10 need external waveform tooling and are refused.
 */
export function parseLas(input){
 need(input instanceof Uint8Array&&input.byteLength>=pipelineLimits.lasHeaderBytes,'LAS input must be raw bytes');
 const view=new DataView(input.buffer,input.byteOffset,input.byteLength);
 const signature=[0x4c,0x41,0x53,0x46]; // 'LASF'
 for(let i=0;i<4;i++)need(input[input.byteOffset+i]===signature[i],'LAS must start with the LASF signature');
 const major=view.getUint8(24),minor=view.getUint8(25);
 need(major===1&&(minor===4||minor===5),'Only LAS 1.4 and 1.5 are admitted; legacy 1.0-1.3 headers use a different layout and are refused');
 const headerSize=view.getUint16(94,true);
 need(headerSize===(minor===4?375:393),'LAS '+major+'.'+minor+' declares header size '+headerSize+'; only the published 375/393-byte layouts are admitted');
 const pointDataOffset=view.getUint32(96,true);
 const vlrCount=view.getUint32(100,true);
 const pdrf=view.getUint8(104);
 const recordLength=view.getUint16(105,true);
 need(pdrf>=6&&pdrf<=8,'LAS point data record format '+pdrf+' is refused; only formats 6, 7 and 8 are admitted');
 const minimumRecord=[30,36,38][pdrf-6];
 need(recordLength>=minimumRecord,'LAS point record length '+recordLength+' is shorter than the PDRF '+pdrf+' minimum of '+minimumRecord);
 const countLow=view.getUint32(247,true),countHigh=view.getUint32(251,true);
 need(countHigh===0,'LAS point count exceeds the admitted 32-bit bound');
 const count=countLow;
 need(count>0&&count<=pipelineLimits.plyVertices,'LAS point count is outside the admitted budget');
 need(pointDataOffset>=headerSize&&pointDataOffset+count*recordLength<=input.byteLength,'LAS point data range is inconsistent with the file size');
 // Walk the VLR chain only far enough to detect LASzip compression; a
 // 'laszip' user id means the payload is compressed and must be refused.
 let cursor=headerSize;
 for(let v=0;v<vlrCount&&cursor+54<=pointDataOffset;v++){
  const userId=new TextDecoder('latin1').decode(input.subarray(input.byteOffset+cursor+2,input.byteOffset+cursor+18)).replace(/\0+$/,'');
  const lengthAfter=view.getUint16(cursor+20,true);
  if(/^laszip/i.test(userId))fail('LAS is LASzip-compressed; LAZ decompression needs the external LASzip codec and is refused');
  cursor+=54+lengthAfter;
 }
 const scaleX=view.getFloat64(131,true),scaleY=view.getFloat64(139,true),scaleZ=view.getFloat64(147,true);
 const offsetX=view.getFloat64(155,true),offsetY=view.getFloat64(163,true),offsetZ=view.getFloat64(171,true);
 finite(scaleX,'LAS scale');finite(scaleY,'LAS scale');finite(scaleZ,'LAS scale');
 finite(offsetX,'LAS offset');finite(offsetY,'LAS offset');finite(offsetZ,'LAS offset');
 const points=[],colors=[];
 let colored=false;
 for(let i=0;i<count;i++){
  const base=pointDataOffset+i*recordLength;
  const x=view.getInt32(base,true)*scaleX+offsetX;
  const y=view.getInt32(base+4,true)*scaleY+offsetY;
  const z=view.getInt32(base+8,true)*scaleZ+offsetZ;
  finite(x,'LAS point');finite(y,'LAS point');finite(z,'LAS point');
  const point={x,y,z,intensity:view.getUint16(base+12,true)};
  if(pdrf>=7&&recordLength>=36){
   point.red=view.getUint16(base+30,true)/65535;
   point.green=view.getUint16(base+32,true)/65535;
   point.blue=view.getUint16(base+34,true)/65535;
   colored=true;
  }
  points.push(point);
 }
 return {format:'las-'+major+'.'+minor,pdrf,vertexCount:count,points,colors:colored?points.map(p=>[p.red,p.green,p.blue]):null,declaredProperties:['x','y','z','intensity'].concat(colored?['red','green','blue']:[])};
}

// ---------------------------------------------------------------- PCD import
const PCD_TYPES=Object.freeze(['I','U','F']);
const PCD_SIZES=Object.freeze([1,2,4,8]);
function pcdValue(dv,offset,size,type){
 if(size===4&&type==='F')return dv.getFloat32(offset,true);
 if(size===8&&type==='F')return dv.getFloat64(offset,true);
 if(size===4&&type==='I')return dv.getInt32(offset,true);
 if(size===4&&type==='U')return dv.getUint32(offset,true);
 if(size===2&&type==='I')return dv.getInt16(offset,true);
 if(size===2&&type==='U')return dv.getUint16(offset,true);
 if(size===1&&type==='I')return dv.getInt8(offset);
 if(size===1&&type==='U')return dv.getUint8(offset);
 if(size===8&&type==='I')return Number(dv.getBigInt64(offset,true));
 if(size===8&&type==='U')return Number(dv.getBigUint64(offset,true));
 fail('Unsupported PCD field encoding '+type+' size '+size);
}
function pcdToken(token,size,type){
 const value=Number(token);
 need(Number.isFinite(value),'Nonfinite PCD token');
 if(size===4&&type==='F'||size===8&&type==='F')return value;
 need(Number.isSafeInteger(value),'PCD integer token out of range');
 if(type==='I'&&size===1)need(value>=-128&&value<=127,'PCD int8 token out of range');
 if(type==='I'&&size===2)need(value>=-32768&&value<=32767,'PCD int16 token out of range');
 if(type==='I'&&size===4)need(value>=-2147483648&&value<=2147483647,'PCD int32 token out of range');
 if(type==='U')need(value>=0,'PCD unsigned token is negative');
 return value;
}
/**
 * Bounded PCD 0.7 point-cloud admission: ASCII and binary (little-endian)
 * data encodings with an explicit FIELDS/SIZE/TYPE/COUNT inventory. Only
 * scan-line clouds (HEIGHT 1) are admitted; binary_compressed needs an
 * external codec and is refused. Coordinates are read as declared — PCD
 * carries no scale/offset header fields.
 */
export function parsePcd(input){
 need(input instanceof Uint8Array&&input.byteLength>0,'PCD input must be raw bytes');
 // Lenient decode: for binary encoding the body is arbitrary bytes; header
 // validity is enforced by the ASCII-prefix check in the binary branch.
 const text=new TextDecoder('utf-8').decode(input);
 const lines=text.split(/\r?\n/);
 const header={};
 let dataLine=-1;
 for(let i=0;i<lines.length&&i<pipelineLimits.pcdHeaderLines;i++){
  const line=lines[i].trim();
  if(!line)continue;
  const [key,...rest]=line.split(/\s+/);
  const upper=key.toUpperCase();
  if(upper==='DATA'){header.DATA=rest[0];dataLine=i;break;}
  header[upper]=rest;
 }
 need(dataLine>=0,'PCD header lacks a DATA line');
 need((header.VERSION??[])[0]==='0.7','Only PCD version 0.7 is admitted');
 const fields=(header.FIELDS??[]).map(f=>f.toLowerCase());
 need(fields.length>0&&fields.length<=pipelineLimits.pcdFields,'PCD field budget exceeded');
 for(const required of ['x','y','z'])need(fields.includes(required),'PCD lacks the required '+required+' field');
 const sizes=(header.SIZE??[]).map(Number),types=(header.TYPE??[]).map(t=>t.toUpperCase()),counts=(header.COUNT??[]).map(Number);
 need(sizes.length===fields.length&&types.length===fields.length&&counts.length===fields.length,'PCD header arrays are inconsistent with FIELDS');
 for(let i=0;i<fields.length;i++){
  need(PCD_SIZES.includes(sizes[i]),'Invalid PCD field size '+String(sizes[i]));
  need(PCD_TYPES.includes(types[i]),'Invalid PCD field type '+String(types[i]));
  need(Number.isSafeInteger(counts[i])&&counts[i]>=1&&counts[i]<=4,'Invalid PCD field count');
  if(['x','y','z'].includes(fields[i]))need(counts[i]===1,'PCD coordinate fields must have count 1');
 }
 const width=Number((header.WIDTH??[])[0]),height=Number((header.HEIGHT??['1'])[0]),declared=Number((header.POINTS??[])[0]);
 need(Number.isSafeInteger(width)&&width>0,'Invalid PCD width');
 need(Number.isSafeInteger(height)&&height>0&&width*height<=pipelineLimits.plyVertices,'PCD grid is outside the admitted budget');
 need(declared===width*height,'PCD POINTS does not match WIDTH*HEIGHT');
 const count=declared;
 const index=fields.indexOf.bind(fields);
 const xi=index('x'),yi=index('y'),zi=index('z');
 const offsets=[];
 let stride=0;
 for(let i=0;i<fields.length;i++){offsets.push(stride);stride+=sizes[i]*counts[i];}
 const rgbIndex=fields.indexOf('rgb');
 const readRgb=rgbIndex>=0&&sizes[rgbIndex]===4&&types[rgbIndex]==='U';
 need(!readRgb||counts[rgbIndex]===1,'PCD rgb field must be a single uint32');
 const points=[],colors=[];
 let colored=false;
 const emit=(x,y,z,rgb)=>{
  finite(x,'PCD point');finite(y,'PCD point');finite(z,'PCD point');
  const point={x,y,z};
  if(rgb!==undefined){point.red=((rgb>>>16)&255)/255;point.green=((rgb>>>8)&255)/255;point.blue=(rgb&255)/255;colored=true;}
  points.push(point);
 };
 if(header.DATA==='ascii'){
  const tokensPerPoint=counts.reduce((s,c)=>s+c,0);
  const body=lines.slice(dataLine+1).filter(l=>l.trim());
  need(body.length>=count,'Truncated ASCII PCD body');
  // offsets[] counts bytes; ASCII token positions count fields, so the token
  // index of a field is the sum of the counts of all earlier fields.
  const tokenIndex=fi=>{let acc=0;for(let k=0;k<fi;k++)acc+=counts[k];return acc;};
  for(let i=0;i<count;i++){
   const tokens=body[i].trim().split(/\s+/);
   need(tokens.length>=tokensPerPoint,'Truncated ASCII PCD point');
   emit(pcdToken(tokens[tokenIndex(xi)],sizes[xi],types[xi]),pcdToken(tokens[tokenIndex(yi)],sizes[yi],types[yi]),pcdToken(tokens[tokenIndex(zi)],sizes[zi],types[zi]),
    readRgb?Number(pcdToken(tokens[tokenIndex(rgbIndex)],4,'U')):undefined);
  }
 }else if(header.DATA==='binary'){
  // The DATA line ends the header; require an ASCII-only prefix so the byte
  // offset of the body equals the character offset of the header end.
  const prefixEnd=text.indexOf('\n',text.search(/^DATA/m))+1;
  const prefix=text.slice(0,prefixEnd);
  for(let i=0;i<prefix.length;i++)need(prefix.charCodeAt(i)<128,'PCD header contains non-ASCII bytes before the binary body');
  const dataStart=new TextEncoder().encode(prefix).length;
  need(dataStart+count*stride<=input.byteLength,'Truncated binary PCD body');
  const dv=new DataView(input.buffer,input.byteOffset,input.byteLength);
  for(let i=0;i<count;i++){
   const base=dataStart+i*stride;
   emit(pcdValue(dv,base+offsets[xi],sizes[xi],types[xi]),pcdValue(dv,base+offsets[yi],sizes[yi],types[yi]),pcdValue(dv,base+offsets[zi],sizes[zi],types[zi]),
    readRgb?dv.getUint32(base+offsets[rgbIndex],true):undefined);
  }
 }else if(header.DATA==='binary_compressed'){
  fail('PCD binary_compressed needs the external compression codec and is refused');
 }else{
  fail('Unsupported PCD data encoding '+String(header.DATA));
 }
 return {format:'pcd-0.7',vertexCount:count,points,colors:colored?points.map(p=>[p.red,p.green,p.blue]):null,declaredProperties:fields};
}

// ---------------------------------------------------------------- exporters
function encodeBase64(bytes){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
 let out='';
 for(let i=0;i<bytes.length;i+=3){
  const b0=bytes[i],b1=i+1<bytes.length?bytes[i+1]:0,b2=i+2<bytes.length?bytes[i+2]:0;
  out+=alphabet[b0>>2]+alphabet[(b0&3)<<4|b1>>4]+(i+1<bytes.length?alphabet[(b1&15)<<2|b2>>6]:'=')+(i+2<bytes.length?alphabet[b2&63]:'=');
 }
 return out;
}

export function encodeObj(meshes){
 need(Array.isArray(meshes)&&meshes.length>0&&meshes.length<=pipelineLimits.meshes,'OBJ export needs 1..'+pipelineLimits.meshes+' meshes');
 const lines=[];
 let vOff=0,tOff=0,nOff=0;
 meshes.forEach((source,index)=>{
  const checked=asMesh(source,'exported mesh');
  if(plainText(checked.name,'256'))lines.push('o '+checked.name);
  for(let i=0;i<checked.positions.length;i+=3)lines.push('v '+checked.positions[i]+' '+checked.positions[i+1]+' '+checked.positions[i+2]);
  if(checked.uvs)for(let i=0;i<checked.uvs.length;i+=2)lines.push('vt '+checked.uvs[i]+' '+checked.uvs[i+1]);
  if(checked.normals)for(let i=0;i<checked.normals.length;i+=3)lines.push('vn '+checked.normals[i]+' '+checked.normals[i+1]+' '+checked.normals[i+2]);
  if(typeof source.material==='string'&&plainText(source.material,'256'))lines.push('usemtl '+source.material);
  for(let i=0;i<checked.indices.length;i+=3){
   const parts=checked.indices.slice(i,i+3).map(index2=>{
    const v=index2+1+vOff;
    if(!checked.uvs&&!checked.normals)return String(v);
    return v+'/'+(checked.uvs?index2+1+tOff:'')+'/'+(checked.normals?index2+1+nOff:'');
   });
   lines.push('f '+parts.join(' '));
  }
  vOff+=checked.positions.length/3;
  tOff+=checked.uvs?checked.uvs.length/2:0;
  nOff+=checked.normals?checked.normals.length/3:0;
 });
 const text=lines.join('\n')+'\n';
 need(text.length<=pipelineLimits.exportBytes,'OBJ export exceeds the byte budget');
 return text;
}

export function encodeStlBinary(meshes){
 need(Array.isArray(meshes)&&meshes.length>0&&meshes.length<=pipelineLimits.meshes,'STL export needs 1..'+pipelineLimits.meshes+' meshes');
 const checked=meshes.map(asMesh);
 let facets=0;
 for(const mesh of checked)facets+=mesh.indices.length/3;
 need(facets>0&&facets<=pipelineLimits.stlFacets,'STL facet budget exceeded');
 const bytes=new Uint8Array(84+facets*50),view=new DataView(bytes.buffer);
 bytes.set(new TextEncoder().encode('ZARC Studio W3-ASSETS deterministic STL export'.slice(0,79)),0);
 view.setUint32(80,facets,true);
 let offset=84;
 for(const mesh of checked){
  for(let i=0;i<mesh.indices.length;i+=3){
   const [a,b,c]=mesh.indices.slice(i,i+3).map(v=>v*3);
   const ux=mesh.positions[b]-mesh.positions[a],uy=mesh.positions[b+1]-mesh.positions[a+1],uz=mesh.positions[b+2]-mesh.positions[a+2];
   const vx=mesh.positions[c]-mesh.positions[a],vy=mesh.positions[c+1]-mesh.positions[a+1],vz=mesh.positions[c+2]-mesh.positions[a+2];
   const n=unit([uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx]);
   view.setFloat32(offset,n[0],true);view.setFloat32(offset+4,n[1],true);view.setFloat32(offset+8,n[2],true);offset+=12;
   for(const v of [a,b,c]){view.setFloat32(offset,mesh.positions[v],true);view.setFloat32(offset+4,mesh.positions[v+1],true);view.setFloat32(offset+8,mesh.positions[v+2],true);offset+=12;}
   view.setUint16(offset,0,true);offset+=2;
  }
 }
 return bytes;
}

export function encodePlyAscii(input,{points=false}={}){
 const lines=['ply','format ascii 1.0'];
 let text;
 if(points){
  need(Array.isArray(input)&&input.length>0&&input.length<=pipelineLimits.plyVertices,'PLY point budget exceeded');
  lines.push('element vertex '+input.length,'property float x','property float y','property float z','end_header');
  for(const p of input){need(p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z),'Invalid PLY point');lines.push(p.x+' '+p.y+' '+p.z);}
 }else{
  const mesh=asMesh(input,'exported mesh');
  lines.push('element vertex '+(mesh.positions.length/3),'property float x','property float y','property float z','element face '+(mesh.indices.length/3),'property list uchar int','end_header');
  for(let i=0;i<mesh.positions.length;i+=3)lines.push(mesh.positions[i]+' '+mesh.positions[i+1]+' '+mesh.positions[i+2]);
  for(let i=0;i<mesh.indices.length;i+=3)lines.push('3 '+mesh.indices[i]+' '+mesh.indices[i+1]+' '+mesh.indices[i+2]);
 }
 text=lines.join('\n')+'\n';
 need(text.length<=pipelineLimits.exportBytes,'PLY export exceeds the byte budget');
 return text;
}

const GLB_MAGIC=0x46546c67;
function packGlb(gltf,bin){
 const json=new TextEncoder().encode(JSON.stringify(gltf));
 const jsonLength=Math.ceil(json.length/4)*4,binLength=Math.ceil(bin.length/4)*4;
 const total=12+8+jsonLength+8+binLength;
 need(total<=pipelineLimits.exportBytes,'GLB export exceeds the byte budget');
 const bytes=new Uint8Array(total),view=new DataView(bytes.buffer);
 view.setUint32(0,GLB_MAGIC,true);view.setUint32(4,2,true);view.setUint32(8,total,true);
 view.setUint32(12,jsonLength,true);view.setUint32(16,0x4e4f534a,true);
 bytes.fill(32,20,20+jsonLength);bytes.set(json,20);
 const binaryStart=20+jsonLength;
 view.setUint32(binaryStart,binLength,true);view.setUint32(binaryStart+4,0x004e4942,true);
 bytes.set(bin,binaryStart+8);
 return bytes;
}

function gltfDocument(meshes,materials,metadata){
 need(Array.isArray(meshes)&&meshes.length>0&&meshes.length<=pipelineLimits.meshes,'glTF export needs 1..'+pipelineLimits.meshes+' meshes');
 need(Array.isArray(materials)&&materials.length<=pipelineLimits.registryMaterials,'Material budget exceeded');
 const checked=meshes.map(asMesh);
 const materialRecords=materials.map(m=>{
  need(m&&typeof m==='object','Invalid material');
  need(plainText(m.name??'','256'),'Invalid material name');
  const baseColor=m.baseColor??[1,1,1,1];
  need(Array.isArray(baseColor)&&baseColor.length===4&&baseColor.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1),'Invalid base colour');
  const metallic=finite(m.metallic??1,'metallic'),roughness=finite(m.roughness??1,'roughness');
  need(metallic>=0&&metallic<=1&&roughness>=0&&roughness<=1,'Material factors out of range');
  return {name:String(m.name),pbrMetallicRoughness:{baseColorFactor:baseColor.slice(),metallicFactor:metallic,roughnessFactor:roughness},doubleSided:m.doubleSided===true};
 });
 const chunks=[],views=[],accessors=[];
 let offset=0;
 const add=(values,components,type,integer)=>{
  const bytes=new Uint8Array(values.length*4),dv=new DataView(bytes.buffer);
  for(let i=0;i<values.length;i++)integer?dv.setUint32(i*4,values[i],true):dv.setFloat32(i*4,values[i],true);
  const bufferView=views.length;
  views.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target:integer?34963:34962});
  chunks.push(bytes);offset+=bytes.length;
  const accessor={bufferView,componentType:integer?5125:5126,count:values.length/components,type};
  if(!integer){
   accessor.min=Array(components).fill(Infinity);accessor.max=Array(components).fill(-Infinity);
   for(let i=0;i<values.length;i++){const v=dv.getFloat32(i*4,true),axis=i%components;if(v<accessor.min[axis])accessor.min[axis]=v;if(v>accessor.max[axis])accessor.max[axis]=v;}
  }
  const index=accessors.length;accessors.push(accessor);return index;
 };
 const nodes=[],gltfMeshes=[];
 checked.forEach((mesh,index)=>{
  const attributes={POSITION:add(mesh.positions,3,'VEC3',false)};
  if(mesh.normals)attributes.NORMAL=add(mesh.normals,3,'VEC3',false);
  if(mesh.uvs)attributes.TEXCOORD_0=add(mesh.uvs,2,'VEC2',false);
  const primitive={attributes,indices:add(mesh.indices,1,'SCALAR',true),mode:4};
  const materialName=typeof meshes[index].material==='string'?meshes[index].material:undefined;
  if(materialName!==undefined){
   const known=materialRecords.findIndex(m=>m.name===materialName);
   need(known>=0,'Mesh material '+materialName+' is not in the export material list');
   primitive.material=known;
  }
  gltfMeshes.push({name:mesh.name,primitives:[primitive]});
  nodes.push({name:mesh.name,mesh:index});
 });
 const meta=metadata&&typeof metadata==='object'&&!Array.isArray(metadata)?metadata:{};
 const title=plainText(meta.title??'','100')?String(meta.title).slice(0,100):'W3-ASSETS export';
 const revision=plainText(meta.revision??'','40')?String(meta.revision).slice(0,40):'unspecified';
 const gltf={asset:{version:'2.0',generator:'ZARC Studio W3-ASSETS deterministic exporter',extras:{zarc:{units:'m',title,revision}}},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes:gltfMeshes,materials:materialRecords,buffers:[{byteLength:offset}],bufferViews:views,accessors};
 const bin=new Uint8Array(offset);
 let cursor=0;for(const chunk of chunks){bin.set(chunk,cursor);cursor+=chunk.length;}
 return {gltf,bin};
}

export function encodeGlb(meshes,materials=[],metadata={}){
 const {gltf,bin}=gltfDocument(meshes,materials,metadata);
 return packGlb(gltf,bin);
}

export function encodeGltf(meshes,materials=[],metadata={}){
 const {gltf,bin}=gltfDocument(meshes,materials,metadata);
 gltf.buffers=[{byteLength:bin.length,uri:'data:application/octet-stream;base64,'+encodeBase64(bin)}];
 const text=JSON.stringify(gltf);
 need(text.length<=pipelineLimits.exportBytes,'glTF export exceeds the byte budget');
 return text;
}

// ---------------------------------------------------------------- processing
export function inspectMesh(input){
 const mesh=asMesh(input,'inspected mesh');
 const bounds=boundsOf(mesh.positions);
 let degenerate=0;
 for(let i=0;i<mesh.indices.length;i+=3){
  const [a,b,c]=mesh.indices.slice(i,i+3);
  if(a===b||b===c||a===c){degenerate++;continue;}
  const ax=mesh.positions[a*3],ay=mesh.positions[a*3+1],az=mesh.positions[a*3+2];
  const ux=mesh.positions[b*3]-ax,uy=mesh.positions[b*3+1]-ay,uz=mesh.positions[b*3+2]-az;
  const vx=mesh.positions[c*3]-ax,vy=mesh.positions[c*3+1]-ay,vz=mesh.positions[c*3+2]-az;
  if(!(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)/2>1e-12))degenerate++;
 }
 const seen=new Set();let duplicates=0;
 for(let i=0;i<mesh.positions.length;i+=3){const key=mesh.positions[i]+','+mesh.positions[i+1]+','+mesh.positions[i+2];if(seen.has(key))duplicates++;else seen.add(key);}
 const referenced=new Set(mesh.indices);
 let unreferenced=0;
 for(let i=0;i<mesh.positions.length/3;i++)if(!referenced.has(i))unreferenced++;
 return {vertices:mesh.positions.length/3,triangles:mesh.indices.length/3,bounds,degenerateTriangles:degenerate,duplicateVertices:duplicates,unreferencedVertices:unreferenced,hasNormals:Boolean(mesh.normals),hasUvs:Boolean(mesh.uvs)};
}

export function weldVertices(input,{epsilon=pipelineLimits.weldEpsilon}={}){
 const mesh=asMesh(input,'mesh');
 need(typeof epsilon==='number'&&Number.isFinite(epsilon)&&epsilon>0&&epsilon<=1e-2,'Invalid weld epsilon');
 const map=new Map(),remap=new Int32Array(mesh.positions.length/3);
 let welded=0;
 for(let i=0;i<remap.length;i++){
  const key=Math.round(mesh.positions[i*3]/epsilon)+','+Math.round(mesh.positions[i*3+1]/epsilon)+','+Math.round(mesh.positions[i*3+2]/epsilon);
  if(map.has(key)){remap[i]=map.get(key);welded++;continue;}
  map.set(key,i);remap[i]=i;
 }
 const positions=[],uvs=[],compact=new Map();let next=0;
 for(let i=0;i<remap.length;i++){
  const target=remap[i];
  if(compact.has(target))continue;
  compact.set(target,next);
  positions.push(mesh.positions[target*3],mesh.positions[target*3+1],mesh.positions[target*3+2]);
  if(mesh.uvs)uvs.push(mesh.uvs[target*2],mesh.uvs[target*2+1]);
  next++;
 }
 const indices=mesh.indices.map(i=>compact.get(remap[i]));
 return {mesh:{name:mesh.name,positions,indices,normals:null,uvs:mesh.uvs?uvs:null},report:{verticesBefore:remap.length,verticesAfter:next,welded}};
}

function compactMesh(mesh){
 const referenced=new Set(mesh.indices),positions=[],uvs=[],remap=new Map();let next=0;
 for(let i=0;i<mesh.positions.length/3;i++){
  if(!referenced.has(i))continue;
  remap.set(i,next);positions.push(mesh.positions[i*3],mesh.positions[i*3+1],mesh.positions[i*3+2]);
  if(mesh.uvs)uvs.push(mesh.uvs[i*2],mesh.uvs[i*2+1]);
  next++;
 }
 return {name:mesh.name,positions,indices:mesh.indices.map(i=>remap.get(i)),normals:null,uvs:mesh.uvs?uvs:null};
}

export function optimizeMesh(input,{epsilon=pipelineLimits.weldEpsilon}={}){
 const welded=weldVertices(input,{epsilon});
 const indices=[];let removed=0;
 for(let i=0;i<welded.mesh.indices.length;i+=3){
  const [a,b,c]=welded.mesh.indices.slice(i,i+3);
  if(a===b||b===c||a===c){removed++;continue;}
  indices.push(a,b,c);
 }
 const mesh=compactMesh({...welded.mesh,indices});
 mesh.normals=smoothNormals(mesh.positions,mesh.indices);
 return {mesh,report:{...welded.report,degenerateRemoved:removed,triangles:mesh.indices.length/3}};
}

export function decimateMesh(input,{targetRatio=0.5}={}){
 const mesh=asMesh(input,'mesh');
 need(typeof targetRatio==='number'&&Number.isFinite(targetRatio)&&targetRatio>0&&targetRatio<1,'Invalid decimation target ratio');
 const bounds=boundsOf(mesh.positions);
 const extent=Math.max(bounds.max[0]-bounds.min[0],bounds.max[1]-bounds.min[1],bounds.max[2]-bounds.min[2]);
 need(extent>0,'Degenerate bounds cannot be decimated');
 const cell=extent*Math.cbrt(targetRatio)*1.0001;
 const map=new Map(),sums=new Map(),remap=new Int32Array(mesh.positions.length/3);
 for(let i=0;i<remap.length;i++){
  const key=Math.floor((mesh.positions[i*3]-bounds.min[0])/cell)+','+Math.floor((mesh.positions[i*3+1]-bounds.min[1])/cell)+','+Math.floor((mesh.positions[i*3+2]-bounds.min[2])/cell);
  if(!map.has(key)){map.set(key,i);sums.set(key,[mesh.positions[i*3],mesh.positions[i*3+1],mesh.positions[i*3+2],1]);}
  else{const s=sums.get(key);s[0]+=mesh.positions[i*3];s[1]+=mesh.positions[i*3+1];s[2]+=mesh.positions[i*3+2];s[3]++;}
  remap[i]=map.get(key);
 }
 const positions=[],representative=new Map();
 for(const [key,target] of map){
  const s=sums.get(key);
  representative.set(target,positions.length/3);
  positions.push(s[0]/s[3],s[1]/s[3],s[2]/s[3]);
 }
 const indices=[];let removed=0;
 for(const i of mesh.indices)indices.push(representative.get(remap[i]));
 const kept=[];
 for(let i=0;i<indices.length;i+=3){
  const [a,b,c]=indices.slice(i,i+3);
  if(a===b||b===c||a===c){removed++;continue;}
  kept.push(a,b,c);
 }
 const out=compactMesh({name:mesh.name,positions,indices:kept});
 out.normals=smoothNormals(out.positions,out.indices);
 const before=mesh.indices.length/3,after=out.indices.length/3;
 if(!after)fail('Vertex clustering at this ratio collapses every triangle; choose a gentler target ratio');
 return {mesh:out,report:{trianglesBefore:before,trianglesAfter:after,removedDegenerate:removed,ratio:before?after/before:0,cellSize:cell}};
}

export function buildLod(input,{ratios=[0.5,0.25,0.125]}={}){
 need(Array.isArray(ratios)&&ratios.length>0&&ratios.length<=pipelineLimits.lodLevels,'LOD ratio budget exceeded');
 for(const r of ratios)need(typeof r==='number'&&Number.isFinite(r)&&r>0&&r<1,'Invalid LOD ratio');
 for(let i=1;i<ratios.length;i++)need(ratios[i]<ratios[i-1],'LOD ratios must strictly decrease');
 const root=asMesh(input,'mesh');
 const levels=[{lod:0,name:root.name,positions:root.positions,indices:root.indices,normals:root.normals,uvs:root.uvs,triangles:root.indices.length/3}];
 let previous=root;
 for(const ratio of ratios){
  const {mesh,report}=decimateMesh(previous,{targetRatio:ratio});
  levels.push({lod:levels.length,name:mesh.name,positions:mesh.positions,indices:mesh.indices,normals:mesh.normals,uvs:mesh.uvs,triangles:report.trianglesAfter});
  previous=mesh;
 }
 return {levels,method:'cumulative grid vertex clustering keyed to the largest bounds axis; no quadric edge-collapse and no texture-aware optimisation. Thin or elongated meshes may be refused when clustering would collapse every triangle.'};
}

// ---------------------------------------------------------------- collision
export function convexHull(input,{maxVertices=pipelineLimits.hullVertices}={}){
 const mesh=asMesh(input,'mesh');
 need(Number.isSafeInteger(maxVertices)&&maxVertices>=4,'Invalid hull vertex budget');
 const eps=1e-9;
 const unique=[],seen=new Set();
 for(let i=0;i<mesh.positions.length;i+=3){
  const p=[mesh.positions[i],mesh.positions[i+1],mesh.positions[i+2]];
  const key=Math.round(p[0]/eps)+','+Math.round(p[1]/eps)+','+Math.round(p[2]/eps);
  if(seen.has(key))continue;
  seen.add(key);unique.push(p);
 }
 need(unique.length>=4,'Convex hull needs at least four distinct vertices');
 need(unique.length<=maxVertices,'Convex hull input exceeds '+maxVertices+' vertices; decimate the mesh first');
 unique.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
 // Deterministic initial tetrahedron: lex-smallest point, farthest from it,
 // farthest from that line, farthest from that plane.
 const p0=unique[0];
 let p1=p0,d1=-1;
 for(const p of unique){const d=dot(sub(p,p0),sub(p,p0));if(d>d1){d1=d;p1=p;}}
 need(d1>eps,'All vertices coincide');
 const e1=unit(sub(p1,p0));
 let p2=p1,d2=-1;
 for(const p of unique){const v=sub(p,p0),projection=dot(v,e1);const perp=sub(v,[projection*e1[0],projection*e1[1],projection*e1[2]]);const d=dot(perp,perp);if(d>d2){d2=d;p2=p;}}
 need(d2>eps,'Vertices are collinear; no volume hull exists');
 const planeNormal=unit(cross(e1,sub(p2,p0)));
 let p3=p2,d3=-1;
 for(const p of unique){const d=Math.abs(dot(sub(p,p0),planeNormal));if(d>d3){d3=d;p3=p;}}
 need(d3>eps,'Vertices are coplanar; no volume hull exists');
 const faces=[];
 const addFace=(a,b,c)=>{
  const normal=unit(cross(sub(unique[b],unique[a]),sub(unique[c],unique[a])));
  faces.push({indices:[a,b,c],normal,offset:dot(normal,unique[a])});
 };
 const tetra=[0,unique.indexOf(p1),unique.indexOf(p2),unique.indexOf(p3)];
 addFace(tetra[0],tetra[1],tetra[2]);addFace(tetra[0],tetra[2],tetra[3]);addFace(tetra[0],tetra[3],tetra[1]);addFace(tetra[1],tetra[2],tetra[3]);
 const centroid=[0,1,2].map(axis=>tetra.reduce((s,i)=>s+unique[i][axis],0)/4);
 for(const f of faces)if(dot(f.normal,sub(unique[f.indices[0]],centroid))<0){f.indices.reverse();f.normal=[-f.normal[0],-f.normal[1],-f.normal[2]];f.offset=dot(f.normal,unique[f.indices[0]]);}
 for(let vi=0;vi<unique.length;vi++){
  const p=unique[vi];
  const visible=[];
  for(let fi=0;fi<faces.length;fi++)if(dot(faces[fi].normal,sub(p,unique[faces[fi].indices[0]]))>eps)visible.push(fi);
  if(!visible.length)continue;
  const visibleSet=new Set(visible);
  const visibleFaces=visible.map(fi=>faces[fi]);
  // Horizon edges keep the directed winding of the visible face they belong
  // to, so replacement faces stay outward-oriented.
  const directed=new Set();
  for(const face of visibleFaces)for(let e=0;e<3;e++){
   directed.add(face.indices[e]+'>'+face.indices[(e+1)%3]);
  }
  const kept=faces.filter((_,fi)=>!visibleSet.has(fi));
  faces.length=0;faces.push(...kept);
  for(const key of directed){
   const [a,b]=key.split('>').map(Number);
   if(directed.has(b+'>'+a))continue;
   const normal=cross(sub(unique[b],unique[a]),sub(unique[vi],unique[a]));
   if(Math.hypot(...normal)<=eps)continue;
   const n=unit(normal);
   faces.push({indices:[a,b,vi],normal:n,offset:dot(n,unique[a])});
  }
 }
 const positions=[],indices=[],normals=[];
 for(const f of faces){
  const base=positions.length/3;
  for(const i of f.indices){positions.push(...unique[i]);normals.push(...f.normal);}
  indices.push(base,base+1,base+2);
 }
 return {mesh:{name:'convex-hull',positions,indices,normals,uvs:null},vertices:unique.length,triangles:faces.length,bounds:boundsOf(positions),note:'Convex hull only; concave shapes need a decomposition this module does not provide'};
}

export function buildCollisionProxy(input){
 const mesh=asMesh(input,'mesh');
 const bounds=boundsOf(mesh.positions);
 let hull=null,reason=null;
 try{
  let source=mesh;
  const vertices=mesh.positions.length/3;
  if(vertices>pipelineLimits.hullVertices){
   const ratio=Math.max(1e-3,Math.min(0.9,pipelineLimits.hullVertices/Math.max(1,vertices-1)));
   source=decimateMesh(mesh,{targetRatio:ratio}).mesh;
  }
  hull=convexHull(source);
 }catch(e){reason=String(e?.message??e).slice(0,200);}
 return {aabb:{min:bounds.min.slice(),max:bounds.max.slice()},convexHull:hull?{vertices:hull.vertices,triangles:hull.triangles,mesh:hull.mesh}:null,reason,scope:'AABB plus optional convex hull proxy; no concave collision decomposition'};
}

// ------------------------------------------------------- coordinate/units
export function convertCoordinates(input,{from='y-up',to='z-up'}={}){
 const mesh=asMesh(input,'mesh');
 need(CONVENTIONS.includes(from)&&CONVENTIONS.includes(to),'Unknown coordinate convention');
 const positions=mesh.positions.slice(),normals=mesh.normals?mesh.normals.slice():null;
 if(from!==to){
  for(const list of normals?[positions,normals]:[positions])for(let i=0;i<list.length;i+=3){
   const [x,y,z]=list.slice(i,i+3);
   if(from==='y-up'){list[i]=x;list[i+1]=z;list[i+2]=-y;}
   else{list[i]=x;list[i+1]=-z;list[i+2]=y;}
  }
 }
 return {mesh:{name:mesh.name,positions,indices:mesh.indices,normals,uvs:mesh.uvs},from,to,note:'Right-handed axis rotation; handedness and triangle winding are preserved'};
}

export function convertUnits(input,{from='m',to='m'}={}){
 const mesh=asMesh(input,'mesh');
 need(Object.hasOwn(UNIT_SCALES,from)&&Object.hasOwn(UNIT_SCALES,to),'Unknown unit');
 const scale=UNIT_SCALES[from]/UNIT_SCALES[to];
 const positions=mesh.positions.map(v=>v*scale);
 return {mesh:{name:mesh.name,positions,indices:mesh.indices,normals:mesh.normals?mesh.normals.slice():null,uvs:mesh.uvs},from,to,scale,note:'Uniform scale applied to positions; unit normals are direction-only and stay unscaled'};
}

// ------------------------------------------------- metadata and registries
export function buildAssetMetadata(record){
 need(record&&typeof record==='object'&&!Array.isArray(record),'Metadata record must be a plain object');
 need(plainText(record.title??'','120'),'Invalid metadata title');
 need(plainText(record.revision??'','64'),'Invalid metadata revision');
 need(Object.hasOwn(UNIT_SCALES,record.units??''),'Invalid metadata units');
 need(ORIGINS.includes(record.origin),'Invalid origin; admitted: '+ORIGINS.join(', '));
 const license=record.license??null;
 need(license===null||plainText(license,'256'),'Invalid license string');
 const source=record.source??null;
 need(source===null||plainText(source,'600'),'Invalid source string');
 const sha256=record.sha256??null;
 need(sha256===null||sha(sha256),'Invalid SHA-256 digest');
 return {schema:'studio.asset-metadata/1',title:record.title,revision:record.revision,units:record.units,origin:record.origin,license,licenseVerified:false,sha256,source,provenanceNote:'Origin and licence strings are caller-declared. This module performs no licence verification, no external lookup and no scanning; licenseVerified is always false here.'};
}

export function createAssetRegistry(){return {schema:'studio.asset-registry/1',assets:[],materials:[],textures:[],assignments:[],dependencies:[]}}

function registryOf(registry){need(registry&&registry.schema==='studio.asset-registry/1','Invalid registry');return registry}

export function registerAsset(registry,{id,metadata}={}){
 registryOf(registry);
 need(ident(id),'Invalid asset id');
 need(registry.assets.length<pipelineLimits.registryAssets,'Asset registry budget exceeded');
 need(!registry.assets.some(a=>a.id===id),'Duplicate asset id');
 registry.assets.push({id,metadata:buildAssetMetadata(metadata)});
 return registry;
}

export function registerMaterial(registry,{id,name,baseColor=[1,1,1,1],metallic=1,roughness=1,doubleSided=false}={}){
 registryOf(registry);
 need(ident(id),'Invalid material id');
 need(registry.materials.length<pipelineLimits.registryMaterials,'Material registry budget exceeded');
 need(!registry.materials.some(m=>m.id===id),'Duplicate material id');
 need(plainText(name??'','256'),'Invalid material name');
 need(Array.isArray(baseColor)&&baseColor.length===4&&baseColor.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1),'Invalid base colour');
 need(finite(metallic,'metallic')>=0&&metallic<=1&&finite(roughness,'roughness')>=0&&roughness<=1,'Material factors out of range');
 registry.materials.push({id,name,baseColor:baseColor.slice(),metallic,roughness,doubleSided:doubleSided===true});
 return registry;
}

export function registerTexture(registry,{id,mimeType,width,height,byteLength,fingerprint=null}={}){
 registryOf(registry);
 need(ident(id),'Invalid texture id');
 need(registry.textures.length<pipelineLimits.registryTextures,'Texture registry budget exceeded');
 need(!registry.textures.some(t=>t.id===id),'Duplicate texture id');
 need(TEXTURE_MIME.includes(mimeType),'Only embedded PNG or JPEG textures are admitted');
 need(Number.isSafeInteger(width)&&width>=1&&width<=4096&&Number.isSafeInteger(height)&&height>=1&&height<=4096,'Invalid texture dimensions');
 const pixels=width*height;
 need(pixels<=pipelineLimits.texturePixels,'Texture exceeds the admitted pixel budget');
 need(registry.textures.reduce((s,t)=>s+t.pixels,0)+pixels<=pipelineLimits.totalTexturePixels,'Registry texture pixel budget exceeded');
 need(Number.isSafeInteger(byteLength)&&byteLength>=1&&byteLength<=pipelineLimits.textureBytes,'Invalid texture byte length');
 need(fingerprint===null||sha(fingerprint),'Invalid texture fingerprint');
 registry.textures.push({id,mimeType,width,height,pixels,byteLength,fingerprint});
 return registry;
}

export function assignMaterial(registry,{assetId,materialId,textureIds=[]}={}){
 registryOf(registry);
 need(registry.assignments.length<pipelineLimits.registryAssignments,'Assignment budget exceeded');
 need(registry.assets.some(a=>a.id===assetId),'Unknown asset '+assetId);
 need(registry.materials.some(m=>m.id===materialId),'Unknown material '+materialId);
 need(Array.isArray(textureIds)&&textureIds.length<=8,'Texture assignment budget exceeded');
 for(const t of textureIds)need(registry.textures.some(x=>x.id===t),'Unknown texture '+t);
 need(!registry.assignments.some(a=>a.assetId===assetId&&a.materialId===materialId),'Duplicate assignment for this asset/material pair');
 registry.assignments.push({assetId,materialId,textureIds:textureIds.slice()});
 return registry;
}

export function setDependencies(registry,{assetId,dependencies}={}){
 registryOf(registry);
 need(Array.isArray(dependencies)&&dependencies.every(d=>ident(d)),'Invalid dependency id list');
 need(registry.dependencies.length+dependencies.length<=pipelineLimits.registryDependencies,'Dependency budget exceeded');
 registry.dependencies.push({assetId,dependencies:dependencies.slice()});
 return registry;
}

export function deduplicateAssets(registry){
 registryOf(registry);
 const groups=new Map();
 for(const asset of registry.assets){
  const digest=asset.metadata.sha256??('identifier:'+asset.id);
  if(!groups.has(digest))groups.set(digest,[]);
  groups.get(digest).push(asset.id);
 }
 const duplicates=[...groups.entries()].filter(([,ids])=>ids.length>1).map(([digest,ids])=>({digest,ids:ids.slice()}));
 duplicates.sort((a,b)=>a.digest<b.digest?-1:1);
 return {duplicates,unique:registry.assets.length-duplicates.reduce((s,d)=>s+d.ids.length-1,0),note:'Assets are grouped by declared SHA-256 when present; otherwise each asset is unique by construction. No content store is scanned.'};
}

export function trackDependencies(registry){
 registryOf(registry);
 const ids=new Set(registry.assets.map(a=>a.id));
 const missing=[],graph=new Map();
 for(const dep of registry.dependencies){
  need(ids.has(dep.assetId),'Unknown dependent asset '+dep.assetId);
  graph.set(dep.assetId,dep.dependencies);
  for(const d of dep.dependencies)if(!ids.has(d))missing.push({assetId:dep.assetId,dependency:d});
 }
 const cycles=[],state=new Map();
 function visit(id,stack){
  if(state.get(id)==='done')return;
  if(state.get(id)==='open'){cycles.push([...stack,id]);return;}
  state.set(id,'open');stack.push(id);
  for(const d of graph.get(id)??[])if(ids.has(d))visit(d,stack);
  stack.pop();state.set(id,'done');
 }
 for(const id of ids)visit(id,[]);
 return {valid:missing.length===0&&cycles.length===0,missing:[...missing],cycles:[...cycles]};
}

export function validateAssetRegistry(registry){
 registryOf(registry);
 const errors=[],warnings=[];
 const assetIds=new Set(registry.assets.map(a=>a.id));
 const materialIds=new Set(registry.materials.map(a=>a.id));
 const textureIds=new Set(registry.textures.map(a=>a.id));
 for(const a of registry.assets){
  if(a.metadata.licenseVerified)errors.push('Asset '+a.id+' claims verified licensing');
  if(a.metadata.origin==='scanned')warnings.push('Asset '+a.id+' declares a scanned origin; scanning is not performed here');
 }
 for(const assignment of registry.assignments){
  if(!assetIds.has(assignment.assetId))errors.push('Assignment references unknown asset '+assignment.assetId);
  if(!materialIds.has(assignment.materialId))errors.push('Assignment references unknown material '+assignment.materialId);
  for(const t of assignment.textureIds)if(!textureIds.has(t))errors.push('Assignment references unknown texture '+t);
 }
 const deps=trackDependencies(registry);
 for(const m of deps.missing)errors.push('Dependency '+m.assetId+' references missing asset '+m.dependency);
 for(const c of deps.cycles)errors.push('Dependency cycle: '+c.join(' -> '));
 const pixels=registry.textures.reduce((s,t)=>s+t.pixels,0);
 if(pixels>pipelineLimits.totalTexturePixels)errors.push('Registry texture pixel budget exceeded');
 return {valid:errors.length===0,errors:[...new Set(errors)],warnings:[...new Set(warnings)],texturePixels:pixels};
}

// ------------------------------------------------------------- thumbnails
function pngChunk(type,data){
 const out=new Uint8Array(12+data.length),view=new DataView(out.buffer);
 view.setUint32(0,data.length,false);
 for(let i=0;i<4;i++)out[4+i]=type.charCodeAt(i);
 out.set(data,8);
 let crc=0xffffffff;
 for(let i=4;i<8+data.length;i++){crc^=out[i];for(let k=0;k<8;k++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}
 view.setUint32(8+data.length,(crc^0xffffffff)>>>0,false);
 return out;
}
function adler32(bytes){
 let s1=1,s2=0;
 for(let i=0;i<bytes.length;i++){s1=(s1+bytes[i])%65521;s2=(s2+s1)%65521;}
 return ((s2<<16)|s1)>>>0;
}
function encodePngRGB(width,height,pixels){
 const stride=width*3+1;
 const raw=new Uint8Array(stride*height);
 for(let y=0;y<height;y++){raw[y*stride]=0;pixels.slice(y*width*3,(y+1)*width*3).forEach((v,i)=>{raw[y*stride+1+i]=v});}
 const blocks=[];
 for(let offset=0;offset<raw.length;){
  const size=Math.min(65535,raw.length-offset),head=new Uint8Array(5);
  head[0]=offset+size>=raw.length?1:0;
  const hv=new DataView(head.buffer);
  hv.setUint16(1,size,true);hv.setUint16(3,(~size)&0xffff,true);
  blocks.push(head,raw.subarray(offset,offset+size));offset+=size;
 }
 const idat=new Uint8Array(2+blocks.reduce((s,b)=>s+b.length,0)+4);
 let cursor=0;idat[cursor++]=0x78;idat[cursor++]=0x01;
 for(const b of blocks){idat.set(b,cursor);cursor+=b.length;}
 new DataView(idat.buffer).setUint32(cursor,adler32(raw),true);
 const ihdr=new Uint8Array(13),iv=new DataView(ihdr.buffer);
 iv.setUint32(0,width,false);iv.setUint32(4,height,false);ihdr[8]=8;ihdr[9]=2;
 const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),pngChunk('IHDR',ihdr),pngChunk('IDAT',idat),pngChunk('IEND',new Uint8Array(0))];
 const total=parts.reduce((s,p)=>s+p.length,0),out=new Uint8Array(total);
 let offset=0;for(const p of parts){out.set(p,offset);offset+=p.length;}
 return out;
}

/**
 * Deterministic offscreen thumbnail: orthographic projection with flat shading
 * and a depth buffer. No GPU, no wall clock — the same input always yields the
 * same PNG bytes. Points are drawn as single pixels.
 */
export function renderThumbnailPNG(input,{width=128,height=128,background=[255,255,255]}={}){
 need(Number.isSafeInteger(width)&&width>=pipelineLimits.thumbnailMin&&width<=pipelineLimits.thumbnailMax,'Thumbnail width out of range');
 need(Number.isSafeInteger(height)&&height>=pipelineLimits.thumbnailMin&&height<=pipelineLimits.thumbnailMax,'Thumbnail height out of range');
 need(Array.isArray(background)&&background.length===3&&background.every(v=>Number.isSafeInteger(v)&&v>=0&&v<=255),'Invalid background');
 const isPoints=Array.isArray(input)&&input.length>0&&input[0]&&!Array.isArray(input[0].positions)&&Number.isFinite(input[0]?.x);
 let positions,triangles=null,points=null;
 if(isPoints){
  points=input;
  need(points.length<=pipelineLimits.plyVertices,'Point budget exceeded');
  positions=[];for(const p of points){need(p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z),'Invalid point');positions.push(p.x,p.y,p.z);}
 }else{
  const mesh=asMesh(input,'thumbnail mesh');
  positions=mesh.positions;triangles=mesh.indices;
 }
 const bounds=boundsOf(positions);
 const extent=Math.max(bounds.max[0]-bounds.min[0],bounds.max[1]-bounds.min[1],bounds.max[2]-bounds.min[2],1e-9);
 const center=[(bounds.min[0]+bounds.max[0])/2,(bounds.min[1]+bounds.max[1])/2,(bounds.min[2]+bounds.max[2])/2];
 const d=unit([1,0.55,0.8]);
 let up=[0,1,0];
 if(Math.abs(dot(d,up))>0.95)up=[0,0,1];
 const right=unit(cross(up,d)),upAxis=unit(cross(d,right));
 const scale=Math.min(width,height)*0.8/extent;
 const pixels=new Uint8Array(width*height*3);
 for(let i=0;i<pixels.length;i+=3){pixels[i]=background[0];pixels[i+1]=background[1];pixels[i+2]=background[2];}
 const depth=new Float64Array(width*height).fill(Infinity);
 const project=p=>{
  const rel=[p[0]-center[0],p[1]-center[1],p[2]-center[2]];
  return [width/2+dot(rel,right)*scale,height/2-dot(rel,upAxis)*scale,dot(rel,d)];
 };
 const light=unit([0.4,0.7,0.5]);
 const shade=n=>Math.round(60+195*Math.max(0,dot(n,light)));
 if(triangles){
  for(let i=0;i<triangles.length;i+=3){
   const [a,b,c]=triangles.slice(i,i+3).map(v=>v*3);
   const pa=project([positions[a],positions[a+1],positions[a+2]]);
   const pb=project([positions[b],positions[b+1],positions[b+2]]);
   const pc=project([positions[c],positions[c+1],positions[c+2]]);
   const nx=cross([positions[b]-positions[a],positions[b+1]-positions[a+1],positions[b+2]-positions[a+2]],[positions[c]-positions[a],positions[c+1]-positions[a+1],positions[c+2]-positions[a+2]]);
   const nl=Math.hypot(...nx);
   const color=shade(nl>1e-12?[nx[0]/nl,nx[1]/nl,nx[2]/nl]:[0,0,0]);
   const minX=Math.max(0,Math.floor(Math.min(pa[0],pb[0],pc[0]))),maxX=Math.min(width-1,Math.ceil(Math.max(pa[0],pb[0],pc[0])));
   const minY=Math.max(0,Math.floor(Math.min(pa[1],pb[1],pc[1]))),maxY=Math.min(height-1,Math.ceil(Math.max(pa[1],pb[1],pc[1])));
   const area=(pb[0]-pa[0])*(pc[1]-pa[1])-(pc[0]-pa[0])*(pb[1]-pa[1]);
   if(Math.abs(area)<1e-9)continue;
   for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
    const px=x+0.5,py=y+0.5;
    const w0=((pb[0]-px)*(pc[1]-py)-(pc[0]-px)*(pb[1]-py))/area;
    const w1=((pc[0]-px)*(pa[1]-py)-(pa[0]-px)*(pc[1]-py))/area;
    const w2=1-w0-w1;
    if(w0<-1e-9||w1<-1e-9||w2<-1e-9)continue;
    const z=w0*pa[2]+w1*pb[2]+w2*pc[2];
    const index=y*width+x;
    if(z>=depth[index])continue;
    depth[index]=z;
    pixels[index*3]=color;pixels[index*3+1]=color;pixels[index*3+2]=color;
   }
  }
 }else{
  for(const p of points){
   const pr=project([p.x,p.y,p.z]);
   const x=Math.round(pr[0]),y=Math.round(pr[1]);
   if(x<0||x>=width||y<0||y>=height)continue;
   const index=y*width+x;
   if(pr[2]>=depth[index])continue;
   depth[index]=pr[2];
   const hasColor=Number.isFinite(p.red)&&Number.isFinite(p.green)&&Number.isFinite(p.blue);
   pixels[index*3]=hasColor?Math.round(255*Math.min(1,Math.max(0,p.red))):120;
   pixels[index*3+1]=hasColor?Math.round(255*Math.min(1,Math.max(0,p.green))):120;
   pixels[index*3+2]=hasColor?Math.round(255*Math.min(0.999,Math.max(0,p.blue))):160;
  }
 }
 return encodePngRGB(width,height,pixels);
}

// ---------------------------------------------------- animation inspection
/**
 * Bounded glTF 2.0 animation inspector. Reads animation samplers and channels
 * from a local .gltf/.glb document without rendering anything. Only LINEAR and
 * STEP interpolation and translation/rotation/scale paths are admitted; the
 * document is never executed and external buffers are refused.
 */
export function readAnimationTracks(input){
 need(input instanceof Uint8Array&&input.byteLength>=20&&input.byteLength<=pipelineLimits.animationBytes,'Animation input size out of range');
 let json=null,bin=null;
 if(input.byteLength>=12&&new DataView(input.buffer,input.byteOffset).getUint32(0,true)===GLB_MAGIC){
  const view=new DataView(input.buffer,input.byteOffset,input.byteLength);
  need(view.getUint32(4,true)===2,'Unsupported GLB version');
  let offset=12,chunks=0;
  while(offset<input.byteLength){
   need(offset+8<=input.byteLength,'Malformed GLB chunk header');
   const length=view.getUint32(offset,true),type=view.getUint32(offset+4,true);
   offset+=8;need(offset+length<=input.byteLength,'Malformed GLB chunk length');
   need(++chunks<=4,'Too many GLB chunks');
   const data=input.subarray(offset,offset+length);
   if(type===0x4e4f534a){need(json===null,'Duplicate GLB JSON chunk');json=data;}
   else if(type===0x004e4942){need(bin===null,'Duplicate GLB binary chunk');bin=data;}
   else fail('Unsupported GLB chunk type');
   offset+=length;
  }
  need(json!==null,'GLB asset has no JSON chunk');
 }else{
  try{json=new TextEncoder().encode(new TextDecoder('utf-8',{fatal:true}).decode(input))}catch(e){fail('Animation input is not valid UTF-8')}
 }
 let document;
 try{document=JSON.parse(new TextDecoder('utf-8').decode(json))}catch(e){fail('Invalid glTF JSON')}
 need(document&&document.asset?.version==='2.0','Asset must declare glTF 2.0');
 const nodes=document.nodes??[];
 need(Array.isArray(nodes),'Invalid node list');
 const buffers=(document.buffers??[]).map((buffer,index)=>{
  if(buffer?.uri===undefined){need(index===0&&bin,'External or missing buffers are not admitted');return bin;}
  const match=typeof buffer.uri==='string'?/^data:[^,]*;base64,([A-Za-z0-9+/=]+)$/.exec(buffer.uri):null;
  need(match,'External buffers are not admitted');
  const text=atob(match[1]),out=new Uint8Array(text.length);
  for(let i=0;i<text.length;i++)out[i]=text.charCodeAt(i);
  return out;
 });
 const readAccessor=(index,type,components)=>{
  const a=document.accessors?.[index];
  need(a&&a.type===type&&a.componentType===5126&&Number.isSafeInteger(a.count)&&a.count>0&&a.count<=pipelineLimits.animationKeyframes,'Unsupported animation accessor');
  const view=document.bufferViews?.[a.bufferView];
  need(view,'Accessor without buffer view');
  const buffer=buffers[view.buffer];
  need(buffer,'Accessor references an unavailable buffer');
  const start=(view.byteOffset??0)+(a.byteOffset??0);
  need(start+a.count*components*4<=buffer.byteLength,'Accessor exceeds its buffer');
  const dv=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength);
  const values=new Array(a.count*components);
  for(let i=0;i<values.length;i++){const v=dv.getFloat32(start+i*4,true);need(Number.isFinite(v),'Nonfinite animation value');values[i]=v;}
  return {count:a.count,values};
 };
 const animations=document.animations??[];
 need(Array.isArray(animations)&&animations.length<=pipelineLimits.animations,'Animation count exceeds the admitted budget');
 const result=animations.map(animation=>{
  need(animation&&typeof animation==='object','Invalid animation');
  const samplers=animation.samplers??[];
  need(Array.isArray(samplers)&&samplers.length<=pipelineLimits.animationSamplers,'Sampler budget exceeded');
  const tracks=samplers.map(sampler=>{
   need(sampler&&typeof sampler==='object','Invalid sampler');
   const interpolation=sampler.interpolation??'LINEAR';
   need(['LINEAR','STEP'].includes(interpolation),'Only LINEAR and STEP animation interpolation are admitted');
   const outputType=document.accessors?.[sampler.output]?.type;
   need(['VEC3','VEC4'].includes(outputType),'Unsupported animation output type');
   const times=readAccessor(sampler.input,'SCALAR',1);
   const output=readAccessor(sampler.output,outputType,outputType==='VEC4'?4:3);
   need(output.count===times.count,'Animation input/output count mismatch');
   return {interpolation,times:times.values,values:output.values};
  });
  const channels=animation.channels??[];
  need(Array.isArray(channels)&&channels.length<=pipelineLimits.animationChannels,'Channel budget exceeded');
  return {name:typeof animation.name==='string'?animation.name.slice(0,256):'animation',tracks:channels.map(channel=>{
   need(channel&&typeof channel==='object','Invalid channel');
   const sampler=tracks[channel.sampler];
   need(sampler,'Channel references a missing sampler');
   need(Number.isSafeInteger(channel.target?.node)&&channel.target.node>=0&&channel.target.node<nodes.length,'Channel targets a missing node');
   need(ANIMATION_PATHS.includes(channel.target.path),'Unsupported animation path');
   return {node:channel.target.node,path:channel.target.path,interpolation:sampler.interpolation,times:sampler.times,values:sampler.values};
  })};
 });
 return {animations:result,nodeCount:nodes.length,format:'gltf-2.0',note:'Inspection only: tracks are read and validated, never applied or exported by this module'};
}

// ---------------------------------------------------------------- blob store
/* Content-addressed asset store (mission §40 asset deduplication, physical
   layer): blobs are addressed by a deterministic content digest and stored
   once regardless of how many asset identities reference them. Digests follow
   the repository bytesHexDigest convention (SHA-256 over the lowercase hex
   encoding of the blob bytes, lab/adas-sha256.mjs) — deterministic and pure,
   and honest about what it is: a content identity digest, not a signature.
   Removing the last referencing identity physically releases the blob; blob
   diffing reports prefix/suffix/changed-byte overlap, never rewrites. */
export const BLOB_LIMITS=Object.freeze({maxBlobs:256,maxBlobBytes:8388608});
const blobDigest=bytes=>{let hex='';for(const b of bytes)hex+=b.toString(16).padStart(2,'0');return sha256Hex(hex)};
export function createBlobStore({maxBlobs=pipelineLimits.registryAssets,maxBlobBytes=pipelineLimits.exportBytes}={}){
 need(Number.isSafeInteger(maxBlobs)&&maxBlobs>=1&&maxBlobs<=BLOB_LIMITS.maxBlobs,'Invalid blob budget');
 need(Number.isSafeInteger(maxBlobBytes)&&maxBlobBytes>=1&&maxBlobBytes<=BLOB_LIMITS.maxBlobBytes,'Invalid blob byte budget');
 const assets=new Map(); // assetId -> {digest, bytes}
 const blobs=new Map();  // digest -> Uint8Array
 function put(assetId,input){
  need(ident(assetId),'Blob asset id must be an identifier');
  need(input instanceof Uint8Array,'Blob content must be raw bytes');
  need(input.byteLength>0&&input.byteLength<=maxBlobBytes,'Blob size is outside the admitted budget');
  const digest=blobDigest(input);
  const previous=assets.get(assetId);
  need(previous||assets.size<maxBlobs,'Blob asset budget exhausted');
  const fresh=!blobs.has(digest);
  blobs.set(digest,input.slice());
  assets.set(assetId,{digest,bytes:input.byteLength});
  return {assetId,digest,bytes:input.byteLength,contentNew:fresh,identityChanged:previous?previous.digest!==digest:false};
 }
 function get(assetId){
  need(assets.has(assetId),'Unknown blob asset: '+JSON.stringify(assetId));
  const entry=assets.get(assetId);
  return {assetId,digest:entry.digest,bytes:blobs.get(entry.digest).slice()};
 }
 function remove(assetId){
  need(assets.has(assetId),'Unknown blob asset: '+JSON.stringify(assetId));
  const digest=assets.get(assetId).digest;
  assets.delete(assetId);
  const referenced=[...assets.values()].some(entry=>entry.digest===digest);
  if(!referenced)blobs.delete(digest);
  return {assetId,released:!referenced};
 }
 function diff(assetIdA,assetIdB){
  need(assets.has(assetIdA)&&assets.has(assetIdB),'Unknown blob asset in diff');
  const a=blobs.get(assets.get(assetIdA).digest),b=blobs.get(assets.get(assetIdB).digest);
  const shared=Math.min(a.byteLength,b.byteLength);
  let prefix=0;while(prefix<shared&&a[prefix]===b[prefix])prefix++;
  let suffix=0;while(suffix<shared-prefix&&a[a.byteLength-1-suffix]===b[b.byteLength-1-suffix])suffix++;
  const equal=prefix===shared&&suffix===shared-prefix&&a.byteLength===b.byteLength;
  return {assetIdA,assetIdB,equal,prefixBytes:prefix,suffixBytes:suffix,changedBytes:equal?0:shared-prefix-suffix+Math.abs(a.byteLength-b.byteLength)};
 }
 function duplicates(){
  const byDigest=new Map();
  for(const [assetId,entry] of assets){
   if(!byDigest.has(entry.digest))byDigest.set(entry.digest,[]);
   byDigest.get(entry.digest).push(assetId);
  }
  return [...byDigest.entries()].filter(([,ids])=>ids.length>1)
   .map(([digest,ids])=>Object.freeze({digest,assetIds:Object.freeze(ids.sort())}))
   .sort((a,b)=>a.digest<b.digest?-1:1);
 }
 function stats(){
  let storedBytes=0;
  for(const bytes of blobs.values())storedBytes+=bytes.byteLength;
  let referencedBytes=0;
  for(const entry of assets.values())referencedBytes+=entry.bytes;
  return {assets:assets.size,blobs:blobs.size,storedBytes,referencedBytes,deduplicatedBytes:referencedBytes-storedBytes,maxBlobs,maxBlobBytes};
 }
 return Object.freeze({put,get,remove,diff,duplicates,stats,count:()=>assets.size,blobCount:()=>blobs.size});
}

// ---------------------------------------------------------------- point-cloud processing
// S40-10 completion: denoising, rigid registration and bounded lossy compression over the
// parsed point shape produced by parseLas/parsePcd/parsePly ({x,y,z,intensity?,red?..}).
// Pure deterministic domain code like the rest of this module: no Node built-ins, no random
// source. Denoising is statistical outlier removal over k-nearest distances; registration is
// point-to-point ICP with a Horn-quaternion rigid fit (Jacobi eigen-decomposition of the 4x4
// correspondence matrix); compression is a declared-tolerance bbox quantisation codec with a
// lossless round-trip decompressor. None of these claim scanned-data fidelity.
export const POINT_CLOUD_LIMITS=Object.freeze({
 maxPoints:pipelineLimits.plyVertices,
 denoiseK:[1,64],denoiseSigma:[0,10],denoiseRadius:[1e-6,1e6],
 icpIterations:[1,64],icpTolerance:[1e-12,10],icpCorrespondenceDistance:[1e-6,1e6],
 quantisationBits:[4,16],
});
const pcPoint=p=>{need(p&&typeof p==='object'&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z),'Point cloud entries must carry finite x/y/z');};
const pcCloud=points=>{
 need(Array.isArray(points)&&points.length>0&&points.length<=POINT_CLOUD_LIMITS.maxPoints,'Point cloud is outside the admitted budget');
 for(const p of points)pcPoint(p);
 return points;};

/**
 * Statistical outlier removal (deterministic): a uniform grid narrows candidate
 * neighbours; each point's mean distance to its k nearest neighbours is compared
 * against the global mean + sigma * standard deviation; points above the threshold
 * are removed. The grid only bounds the candidate search — distances are exact.
 * Returns the kept points (identity preserved), the removal accounting and the
 * declared threshold. Never a scanning or sensor-fusion claim.
 */
export function denoisePointCloud({points,k=8,sigma=2,radius=null}={}){
 pcCloud(points);
 need(Number.isSafeInteger(k)&&k>=POINT_CLOUD_LIMITS.denoiseK[0]&&k<=POINT_CLOUD_LIMITS.denoiseK[1],'Invalid neighbour count k');
 finite(sigma,'denoise sigma');need(sigma>=POINT_CLOUD_LIMITS.denoiseSigma[0]&&sigma<=POINT_CLOUD_LIMITS.denoiseSigma[1],'Invalid denoise sigma');
 const n=points.length;
 need(n>=k+1,'Point cloud needs at least k+1 points for k-nearest denoising');
 // Declared search radius: caller value, else the span-derived default (bbox diagonal).
 const span=boundsOf(points.flatMap(p=>[p.x,p.y,p.z]));
 const diagonal=Math.hypot(span.max[0]-span.min[0],span.max[1]-span.min[1],span.max[2]-span.min[2]);
 const cellSize=radius==null?Math.max(diagonal/Math.cbrt(n),1e-9):finite(radius,'denoise radius');
 need(cellSize>=POINT_CLOUD_LIMITS.denoiseRadius[0]&&cellSize<=POINT_CLOUD_LIMITS.denoiseRadius[1],'Invalid denoise radius');
 const grid=new Map();
 const cellOf=p=>[Math.floor((p.x-span.min[0])/cellSize),Math.floor((p.y-span.min[1])/cellSize),Math.floor((p.z-span.min[2])/cellSize)];
 points.forEach((p,index)=>{const [cx,cy,cz]=cellOf(p);const key0=cx+','+cy+','+cz;if(!grid.has(key0))grid.set(key0,[]);grid.get(key0).push(index);});
 const neighboursOf=index=>{
  const p=points[index];const [cx,cy,cz]=cellOf(p);const found=[];
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
   const bucket=grid.get((cx+dx)+','+(cy+dy)+','+(cz+dz));
   if(!bucket)continue;
   for(const other of bucket){if(other===index)continue;const q=points[other];found.push(Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z));}
  }
  return found;};
 const distances=new Array(n);
 const isolated=[];
 for(let i=0;i<n;i++){
  const candidates=neighboursOf(i).sort((a,b)=>a-b);
  const take=candidates.slice(0,k);
  // An isolated point (empty 27-cell neighbourhood) carries no neighbour evidence:
  // it is removed unconditionally instead of poisoning the global mean/stddev.
  if(!take.length){isolated.push(i);distances[i]=Infinity;continue;}
  distances[i]=take.reduce((a,b)=>a+b,0)/take.length;
 }
 const measured=distances.filter(Number.isFinite);
 need(measured.length>0,'Point cloud has no measurable neighbours; widen the denoise radius');
 const mean=measured.reduce((a,b)=>a+b,0)/measured.length;
 const variance=measured.reduce((a,b)=>a+(b-mean)*(b-mean),0)/measured.length;
 const std=Math.sqrt(variance);
 const threshold=mean+sigma*std;
 const kept=[],removedIndices=[...isolated];
 for(let i=0;i<n;i++)if(!Number.isFinite(distances[i]))continue;else if(distances[i]>threshold)removedIndices.push(i);else kept.push(i);
 removedIndices.sort((a,b)=>a-b);
 return {format:'denoised',vertexCount:kept.length,removedCount:removedIndices.length,
  points:kept.map(i=>({...points[i]})),removedIndices:Object.freeze(removedIndices),
  k,meanDistance:mean,stdDeviation:std,threshold,cellSize,
  basis:'statistical outlier removal over k-nearest neighbour distances; deterministic grid-narrowed search'};
}

/** Jacobi eigen-decomposition of a small symmetric matrix; returns eigenvalues and the
 * eigenvector of the largest eigenvalue. Deterministic cyclic rotations, bounded sweeps.
 * The eigenvectors are accumulated as the columns of the rotation product V (A' = J^T A J,
 * V' = V J), never read off the converged diagonal. */
function largestEigenVector(matrix,size){
 const a=matrix.map(row=>row.slice());
 const v=Array.from({length:size},(_,i)=>Array.from({length:size},(_,j)=>i===j?1:0));
 const tolerance=1e-14;
 for(let sweep=0;sweep<100;sweep++){
  let off=0;
  for(let i=0;i<size;i++)for(let j=i+1;j<size;j++)off+=a[i][j]*a[i][j];
  if(off<=tolerance*tolerance*size*size)break;
  for(let i=0;i<size;i++)for(let j=i+1;j<size;j++){
   if(Math.abs(a[i][j])<=1e-18)continue;
   const theta=(a[j][j]-a[i][i])/(2*a[i][j]);
   const t=Math.sign(theta||1)/(Math.abs(theta)+Math.sqrt(theta*theta+1));
   const c=1/Math.sqrt(t*t+1),s=t*c;
   for(let k=0;k<size;k++){
    const aik=a[k][i],akj=a[k][j];
    a[k][i]=c*aik-s*akj;a[k][j]=s*aik+c*akj;
    const vik=v[k][i],vjk=v[k][j];
    v[k][i]=c*vik-s*vjk;v[k][j]=s*vik+c*vjk;
   }
   for(let k=0;k<size;k++){
    const aki=a[i][k],akj=a[j][k];
    a[i][k]=c*aki-s*akj;a[j][k]=s*aki+c*akj;
   }
  }
 }
 let best=0;
 for(let i=1;i<size;i++)if(a[i][i]>a[best][best])best=i;
 const vector=[];
 for(let i=0;i<size;i++)vector.push(v[i][best]);
 return {eigenvalue:a[best][best],vector};
}

/** Horn quaternion rigid fit. Convention (pinned by the unit tests): the returned rotation
 * maps the SECOND point set onto the FIRST (R * second + translation ≈ first), minimising
 * the sum of squared residuals over the correspondence pairs; no scale, no non-rigid
 * freedom. Exact least squares over the pairs via the Horn 4x4 correspondence matrix and
 * its largest-eigenvalue unit eigenvector. */
function hornRotation(firstSet,secondSet){
 const n=firstSet.length;
 const cP=[0,0,0],cQ=[0,0,0];
 for(let i=0;i<n;i++)for(let axis=0;axis<3;axis++){cP[axis]+=firstSet[i][axis]/n;cQ[axis]+=secondSet[i][axis]/n;}
 const S=[[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]];
 const sum=(axisP,axisQ)=>{let acc=0;for(let i=0;i<n;i++)acc+=(firstSet[i][axisP]-cP[axisP])*(secondSet[i][axisQ]-cQ[axisQ]);return acc;};
 const sxx=sum(0,0),sxy=sum(0,1),sxz=sum(0,2),syx=sum(1,0),syy=sum(1,1),syz=sum(1,2),szx=sum(2,0),szy=sum(2,1),szz=sum(2,2);
 S[0][0]=sxx+syy+szz;S[0][1]=szy-syz;S[0][2]=szx-sxz;S[0][3]=syx-sxy;
 S[1][0]=szy-syz;S[1][1]=sxx-syy-szz;S[1][2]=sxy+syx;S[1][3]=sxz+szx;
 S[2][0]=szx-sxz;S[2][1]=sxy+syx;S[2][2]=-sxx+syy-szz;S[2][3]=syz+szy;
 S[3][0]=syx-sxy;S[3][1]=sxz+szx;S[3][2]=syz+szy;S[3][3]=-sxx-syy+szz;
 const {vector}=largestEigenVector(S,4);
 let [w,x,y,z]=vector;
 if(w<0){w=-w;x=-x;y=-y;z=-z;}
 const norm=Math.hypot(w,x,y,z);
 need(norm>1e-12,'Degenerate correspondence fit');
 w/=norm;x/=norm;y/=norm;z/=norm;
 // Rotation matrix from the unit quaternion.
 const rotation=[[1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y)],
  [2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x)],
  [2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)]];
 // With the R * second ≈ first convention the centroid anchor is cP - R * cQ.
 const translation=[cP[0]-(rotation[0][0]*cQ[0]+rotation[0][1]*cQ[1]+rotation[0][2]*cQ[2]),
  cP[1]-(rotation[1][0]*cQ[0]+rotation[1][1]*cQ[1]+rotation[1][2]*cQ[2]),
  cP[2]-(rotation[2][0]*cQ[0]+rotation[2][1]*cQ[1]+rotation[2][2]*cQ[2])];
 return {quaternion:[w,x,y,z],rotation,translation};
}

const applyRigid=(rotation,translation,p)=>[
 rotation[0][0]*p.x+rotation[0][1]*p.y+rotation[0][2]*p.z+translation[0],
 rotation[1][0]*p.x+rotation[1][1]*p.y+rotation[1][2]*p.z+translation[1],
 rotation[2][0]*p.x+rotation[2][1]*p.y+rotation[2][2]*p.z+translation[2]];

/**
 * Point-to-point ICP registration of a source cloud onto a target cloud (S40-10).
 * Correspondences are nearest-target-point searches over a uniform grid, bounded by
 * the declared correspondence distance; each accepted round refits the rigid transform
 * with the Horn quaternion above and composes it into the running transform. Iteration
 * is bounded and convergence is declared from the step size. Deterministic: same inputs,
 * same transform. No scan-pair provenance or sensor claim is made.
 */
export function registerPointClouds({source,target,maxIterations=32,tolerance=1e-9,correspondenceDistance=null}={}){
 const src=pcCloud(source.map(p=>({x:p.x,y:p.y,z:p.z})));
 const tgt=pcCloud(target);
 need(Number.isSafeInteger(maxIterations)&&maxIterations>=POINT_CLOUD_LIMITS.icpIterations[0]&&maxIterations<=POINT_CLOUD_LIMITS.icpIterations[1],'Invalid ICP iteration budget');
 finite(tolerance,'ICP tolerance');need(tolerance>=POINT_CLOUD_LIMITS.icpTolerance[0]&&tolerance<=POINT_CLOUD_LIMITS.icpTolerance[1],'Invalid ICP tolerance');
 const spanT=boundsOf(tgt.flatMap(p=>[p.x,p.y,p.z]));
 const spanS=boundsOf(src.flatMap(p=>[p.x,p.y,p.z]));
 const span=[Math.min(spanS.min[0],spanT.min[0]),Math.min(spanS.min[1],spanT.min[1]),Math.min(spanS.min[2],spanT.min[2])];
 const extent=[Math.max(spanS.max[0],spanT.max[0])-span[0],Math.max(spanS.max[1],spanT.max[1])-span[1],Math.max(spanS.max[2],spanT.max[2])-span[2]];
 const diagonal=Math.hypot(...extent);
 const distance=correspondenceDistance==null?diagonal/10:finite(correspondenceDistance,'correspondence distance');
 need(distance>=POINT_CLOUD_LIMITS.icpCorrespondenceDistance[0]&&distance<=POINT_CLOUD_LIMITS.icpCorrespondenceDistance[1],'Invalid correspondence distance');
 // Grid over the target for nearest-neighbour correspondence.
 const cellSize=distance;
 const grid=new Map();
 tgt.forEach((p,index)=>{const key0=Math.floor((p.x-span[0])/cellSize)+','+Math.floor((p.y-span[1])/cellSize)+','+Math.floor((p.z-span[2])/cellSize);if(!grid.has(key0))grid.set(key0,[]);grid.get(key0).push(index);});
 const nearest=p=>{
  const cx=Math.floor((p.x-span[0])/cellSize),cy=Math.floor((p.y-span[1])/cellSize),cz=Math.floor((p.z-span[2])/cellSize);
  let best=-1,bestDistance=Infinity;
  // Search rings expand until the nearest found is provably within the ring or the budget ends.
  for(let ring=1;ring<=3;ring++){
   for(let dx=-ring;dx<=ring;dx++)for(let dy=-ring;dy<=ring;dy++)for(let dz=-ring;dz<=ring;dz++){
    if(ring>1&&Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz))!==ring)continue;
    const bucket=grid.get((cx+dx)+','+(cy+dy)+','+(cz+dz));
    if(!bucket)continue;
    for(const index of bucket){const q=tgt[index];const d=Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);if(d<bestDistance){bestDistance=d;best=index;}}
   }
   if(best>=0&&bestDistance<=ring*cellSize)break;
  }
  return best>=0&&bestDistance<=distance?{index:best,distance:bestDistance}:null;};
 let rotation=[[1,0,0],[0,1,0],[0,0,1]],translation=[0,0,0];
 let iterations=0,matchedLastRound=0,rms=Infinity,converged=false;
 for(let iteration=0;iteration<maxIterations;iteration++){
  iterations=iteration+1;
  const pairs=[];
  let matched=0;
  const moved=src.map(p=>{const v=applyRigid(rotation,translation,p);return {x:v[0],y:v[1],z:v[2]};});
  for(let i=0;i<moved.length;i++){
   const hit=nearest(moved[i]);
   if(!hit)continue;
   matched++;
   pairs.push([[moved[i].x,moved[i].y,moved[i].z],[tgt[hit.index].x,tgt[hit.index].y,tgt[hit.index].z]]);
  }
  matchedLastRound=matched;
  need(pairs.length>=3,'ICP found fewer than three correspondences; the clouds do not overlap within the declared distance');
  let squared=0;
  for(const [p,q] of pairs)squared+=(p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;
  rms=Math.sqrt(squared/pairs.length);
  const fit=hornRotation(pairs.map(pair=>pair[1]),pairs.map(pair=>pair[0]));
  // Compose the fresh fit into the running transform (fit acts on the moved points).
  const next=fit.rotation.map((row,r)=>row.map((_,c)=>fit.rotation[r][0]*rotation[0][c]+fit.rotation[r][1]*rotation[1][c]+fit.rotation[r][2]*rotation[2][c]));
  const nextTranslation=[
   fit.translation[0]+fit.rotation[0][0]*translation[0]+fit.rotation[0][1]*translation[1]+fit.rotation[0][2]*translation[2],
   fit.translation[1]+fit.rotation[1][0]*translation[0]+fit.rotation[1][1]*translation[1]+fit.rotation[1][2]*translation[2],
   fit.translation[2]+fit.rotation[2][0]*translation[0]+fit.rotation[2][1]*translation[1]+fit.rotation[2][2]*translation[2]];
  const step=Math.hypot(...nextTranslation.map((v,axis)=>v-translation[axis]));
  // The rotation step is the INCREMENTAL fit's angle from identity, never the cumulative
  // transform's total angle — the cumulative angle stays at the solved misalignment.
  const angle=Math.acos(Math.min(1,Math.max(-1,(fit.rotation[0][0]+fit.rotation[1][1]+fit.rotation[2][2]-1)/2)));
  rotation=next;translation=nextTranslation;
  if(step<=tolerance&&angle<=tolerance){converged=true;break;}
 }
 const registered=src.map(p=>{const v=applyRigid(rotation,translation,p);return {x:v[0],y:v[1],z:v[2]};});
 return {format:'icp-registered',vertexCount:registered.length,points:registered,matchedLastRound,
  iterations,rmsResidual:rms,converged,
  transform:Object.freeze({quaternion:hornQuaternionOf(rotation),translation:Object.freeze([...translation]),matrix:rotation.map(row=>Object.freeze(row.map(v=>v)))}),
  basis:'point-to-point ICP with Horn-quaternion rigid fits over grid-bounded correspondences; deterministic planning model, no scan provenance claim'};
}
function hornQuaternionOf(rotation){
 const trace=rotation[0][0]+rotation[1][1]+rotation[2][2];
 if(trace>0){const s=Math.sqrt(trace+1)*2;return [0.25*s,(rotation[2][1]-rotation[1][2])/s,(rotation[0][2]-rotation[2][0])/s,(rotation[1][0]-rotation[0][1])/s];}
 if(rotation[0][0]>rotation[1][1]&&rotation[0][0]>rotation[2][2]){const s=Math.sqrt(1+rotation[0][0]-rotation[1][1]-rotation[2][2])*2;return [(rotation[2][1]-rotation[1][2])/s,0.25*s,(rotation[0][1]+rotation[1][0])/s,(rotation[0][2]+rotation[2][0])/s];}
 if(rotation[1][1]>rotation[2][2]){const s=Math.sqrt(1+rotation[1][1]-rotation[0][0]-rotation[2][2])*2;return [(rotation[0][2]-rotation[2][0])/s,(rotation[0][1]+rotation[1][0])/s,0.25*s,(rotation[1][2]+rotation[2][1])/s];}
 const s=Math.sqrt(1+rotation[2][2]-rotation[0][0]-rotation[1][1])*2;return [(rotation[1][0]-rotation[0][1])/s,(rotation[0][2]+rotation[2][0])/s,(rotation[1][2]+rotation[2][1])/s,0.25*s];
}

// Lossy bbox quantisation codec ('ZPC1'): bounded bit depth per coordinate, float64 bbox
// anchors, LSB-first bit packing, optional uint16 intensity channel. Decompression is the
// exact inverse decode; the quantisation error bound is declared per axis and travels with
// the result. Pure byte arithmetic — no external codec, no scan-data fidelity claim.
const ZPC_MAGIC=[0x5a,0x50,0x43,0x31]; // 'ZPC1'
const ZPC_HEADER_BYTES=59; // magic(4)+version(1)+bits(1)+intensity(1)+count(4)+min(3*8)+max(3*8)
export function compressPointCloud({points,bits=12,includeIntensity=false}={}){
 pcCloud(points);
 need(Number.isSafeInteger(bits)&&bits>=POINT_CLOUD_LIMITS.quantisationBits[0]&&bits<=POINT_CLOUD_LIMITS.quantisationBits[1],'Invalid quantisation bit depth');
 const n=points.length;
 const span=boundsOf(points.flatMap(p=>[p.x,p.y,p.z]));
 const extent=[span.max[0]-span.min[0],span.max[1]-span.min[1],span.max[2]-span.min[2]];
 const levels=Math.pow(2,bits)-1;
 const step=extent.map(e=>e>0?e/levels:0);
 const packedBytes=Math.ceil(bits*3/8);
 const totalBytes=ZPC_HEADER_BYTES+n*packedBytes+(includeIntensity?n*2:0);
 need(totalBytes<=pipelineLimits.exportBytes,'Quantised cloud exceeds the export byte budget');
 const out=new Uint8Array(totalBytes);
 const view=new DataView(out.buffer);
 ZPC_MAGIC.forEach((byte,index)=>{out[index]=byte;});
 out[4]=1;out[5]=bits;out[6]=includeIntensity?1:0;
 view.setUint32(7,n,true);
 for(let axis=0;axis<3;axis++){view.setFloat64(11+axis*8,span.min[axis],true);view.setFloat64(35+axis*8,span.max[axis],true);}
 // Bit writer: LSB-first across the whole stream, no per-point byte padding.
 let bitCursor=ZPC_HEADER_BYTES*8;
 const writeBits=(value,count)=>{
  for(let i=0;i<count;i++){
   const byte=bitCursor>>3,shift=bitCursor&7;
   out[byte]|=(value>>>i&1)<<shift;
   bitCursor++;
  }};
 for(const p of points){
  for(let axis=0;axis<3;axis++){
   const coordinate=axis===0?p.x:axis===1?p.y:p.z;
   const code=step[axis]>0?Math.round((coordinate-span.min[axis])/step[axis]):0;
   writeBits(Math.min(levels,Math.max(0,code)),bits);
  }
  if(includeIntensity){
   // The intensity channel is byte-aligned: pad the bit cursor, then a uint16 LE.
   while(bitCursor&7)bitCursor++;
   const intensity=Number.isFinite(p.intensity)?Math.min(65535,Math.max(0,Math.round(p.intensity))):0;
   view.setUint16(bitCursor>>3,intensity,true);
   bitCursor+=16;
  }
 }
 return {format:'zpc-1',byteLength:out.byteLength,vertexCount:n,bits,includeIntensity,bytes:out,
  quantisationStep:Object.freeze([...step]),
  maxErrorPerAxis:Object.freeze([...step]),
  basis:'lossy bbox quantisation codec; declared error bound per axis, deterministic byte layout'};
}

export function decompressPointCloud(input){
 need(input instanceof Uint8Array&&input.byteLength>=ZPC_HEADER_BYTES,'Compressed cloud must be raw bytes with the full ZPC1 header');
 for(let i=0;i<4;i++)need(input[i]===ZPC_MAGIC[i],'Not a ZPC1 compressed cloud');
 const version=input[4],bits=input[5],intensity=input[6];
 need(version===1,'Unsupported ZPC1 version '+version);
 need(bits>=POINT_CLOUD_LIMITS.quantisationBits[0]&&bits<=POINT_CLOUD_LIMITS.quantisationBits[1],'Invalid ZPC1 bit depth');
 need(intensity===0||intensity===1,'Invalid ZPC1 intensity flag');
 const view=new DataView(input.buffer,input.byteOffset,input.byteLength);
 const count=view.getUint32(7,true);
 need(count>0&&count<=POINT_CLOUD_LIMITS.maxPoints,'ZPC1 point count is outside the admitted budget');
 const min=[view.getFloat64(11,true),view.getFloat64(19,true),view.getFloat64(27,true)];
 const max=[view.getFloat64(35,true),view.getFloat64(43,true),view.getFloat64(51,true)];
 need(min.every((v,axis)=>v<=max[axis]),'Inverted ZPC1 bounding box');
 const levels=Math.pow(2,bits)-1;
 const step=[0,1,2].map(axis=>max[axis]-min[axis]>0?(max[axis]-min[axis])/levels:0);
 const packedBytes=Math.ceil(bits*3/8);
 need(ZPC_HEADER_BYTES+count*packedBytes+(intensity?count*2:0)<=input.byteLength,'Truncated ZPC1 body');
 const points=[];
 let bitCursor=ZPC_HEADER_BYTES*8;
 const readBits=cursorCount=>{let value=0;for(let i=0;i<cursorCount;i++){const at=bitCursor+i;value|=((input[at>>3]>>((at)&7)&1)<<i);}bitCursor+=cursorCount;return value;};
 for(let i=0;i<count;i++){
  const codes=[readBits(bits),readBits(bits),readBits(bits)];
  const point={x:min[0]+codes[0]*step[0],y:min[1]+codes[1]*step[1],z:min[2]+codes[2]*step[2]};
  if(intensity){
   while(bitCursor&7)bitCursor++;
   point.intensity=view.getUint16(bitCursor>>3,true);
   bitCursor+=16;
  }
  points.push(point);
 }
 return {format:'zpc-1',vertexCount:count,points,
  quantisationStep:Object.freeze([...step]),maxErrorPerAxis:Object.freeze([...step]),
  basis:'exact inverse decode of the ZPC1 quantisation layout; error bound is the declared quantisation step'};
}