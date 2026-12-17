// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Deterministic generator for the fictional OEM demonstrator asset (examples/lab-asset.glb).
// No proprietary CAD, no downloaded content: the geometry, materials and texture below are
// authored here and dedicated to this repository's synthetic lab. Run: node tools/make-asset.mjs
import {writeFileSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const target=path.join(root,'examples','lab-asset.glb');

// --- minimal PNG encoder: stored deflate blocks, no dependencies ---
const CRC_TABLE=(()=>{
 const table=new Uint32Array(256);
 for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c>>>0}
 return table;
})();
function crc32(bytes){let c=0xffffffff;for(const byte of bytes)c=CRC_TABLE[(c^byte)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function chunk(type,data){
 const out=Buffer.alloc(12+data.length);
 out.writeUInt32BE(data.length,0);out.write(type,4,'ascii');data.copy(out,8);
 out.writeUInt32BE(crc32(out.subarray(4,8+data.length)),8+data.length);
 return out;
}
function adler32(bytes){let a=1,b=0;for(const byte of bytes){a=(a+byte)%65521;b=(b+a)%65521}return ((b<<16)|a)>>>0}
function deflateStored(raw){
 const blocks=[];
 for(let offset=0;offset<raw.length;){
  const size=Math.min(65535,raw.length-offset),head=Buffer.alloc(5);
  head[0]=offset+size>=raw.length?1:0;head.writeUInt16LE(size,1);head.writeUInt16LE(~size&0xffff,3);
  blocks.push(head,raw.subarray(offset,offset+size));offset+=size;
 }
 const tail=Buffer.alloc(4);tail.writeUInt32BE(adler32(raw),0);
 return Buffer.concat([Buffer.from([0x78,0x01]),...blocks,tail]);
}
function png(width,height,pixel){
 const raw=Buffer.alloc((width*4+1)*height);
 let i=0;
 for(let y=0;y<height;y++){
  raw[i++]=0;
  for(let x=0;x<width;x++){const [r,g,b,a]=pixel(x,y);raw[i++]=r;raw[i++]=g;raw[i++]=b;raw[i++]=a}
 }
 const ihdr=Buffer.alloc(13);
 ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=6;
 return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),chunk('IHDR',ihdr),chunk('IDAT',deflateStored(raw)),chunk('IEND',Buffer.alloc(0))]);
}

// --- geometry ---
function quad(surface,points,normal,uvs){
 const base=surface.positions.length/3;
 points.forEach((point,index)=>{
  surface.positions.push(...point);surface.normals.push(...normal);
  if(surface.uvs)surface.uvs.push(...(uvs?uvs[index]:[0,0]));
 });
 surface.indices.push(base,base+1,base+2,base,base+2,base+3);
}

function box(name,width,height,depth,cx,cy,cz,material){
 const x0=cx-width/2,x1=cx+width/2,y0=cy-height/2,y1=cy+height/2,z0=cz-depth/2,z1=cz+depth/2;
 const surface={name,material,positions:[],normals:[],indices:[]};
 quad(surface,[[x1,y1,z0],[x1,y0,z0],[x1,y0,z1],[x1,y1,z1]],[1,0,0]);
 quad(surface,[[x0,y0,z0],[x0,y1,z0],[x0,y1,z1],[x0,y0,z1]],[-1,0,0]);
 quad(surface,[[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],[0,1,0]);
 quad(surface,[[x0,y0,z1],[x1,y0,z1],[x1,y0,z0],[x0,y0,z0]],[0,-1,0]);
 quad(surface,[[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],[0,0,-1]);
 quad(surface,[[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],[0,0,1]);
 return surface;
}

function cabin(name,front,back,height,floor,widthBottom,widthTop,material){
 const surface={name,material,positions:[],normals:[],indices:[]};
 const b=[[back,floor,-widthBottom/2],[front,floor,-widthBottom/2],[front,floor,widthBottom/2],[back,floor,widthBottom/2]];
 const t=[[back,floor+height,-widthTop/2],[front,floor+height,-widthTop/2],[front,floor+height,widthTop/2],[back,floor+height,widthTop/2]];
 quad(surface,[b[1],b[0],t[0],t[1]],[0,0,-1]);
 quad(surface,[b[3],b[2],t[2],t[3]],[0,0,1]);
 quad(surface,[b[0],b[3],t[3],t[0]],[-1,0,0]);
 quad(surface,[t[0],t[3],t[2],t[1]],[0,1,0]);
 quad(surface,[b[2],b[1],t[1],t[2]],[1,0,0]);
 return surface;
}

function wheel(name,cx,cy,cz,radius,width,material,segments=22){
 const surface={name,material,positions:[],normals:[],indices:[]},half=width/2;
 for(let i=0;i<segments;i++){
  const a=i/segments*Math.PI*2,b=(i+1)/segments*Math.PI*2;
  const base=surface.positions.length/3;
  for(const [angle,z] of [[a,-half],[a,half],[b,half],[b,-half]]){
   surface.positions.push(cx+Math.cos(angle)*radius,cy+Math.sin(angle)*radius,cz+z);
   surface.normals.push(Math.cos(angle),Math.sin(angle),0);
  }
  surface.indices.push(base,base+1,base+2,base,base+2,base+3);
  for(const [z,sign] of [[-half,-1],[half,1]]){
   const base=surface.positions.length/3;
   surface.positions.push(cx+Math.cos(a)*radius,cy+Math.sin(a)*radius,cz+z,cx,cy,cz+z,cx+Math.cos(b)*radius,cy+Math.sin(b)*radius,cz+z);
   surface.normals.push(0,0,sign,0,0,sign,0,0,sign);
   surface.indices.push(base,base+1,base+2);
  }
 }
 return surface;
}

// Textured panel: a flat quad carrying TEXCOORD_0 so the importer exercises its texture path.
// origin is the lower-left corner; u and v are the full edge vectors, wound counter-clockwise
// when viewed from the declared normal so the face survives back-face culling.
function panel(name,origin,u,v,uvRect,material){
 const at=(s,t)=>[origin[0]+u[0]*s+v[0]*t,origin[1]+u[1]*s+v[1]*t,origin[2]+u[2]*s+v[2]*t];
 const [u0,v0,u1,v1]=uvRect;
 const surface={name,material,positions:[],normals:[],indices:[],uvs:[]};
 const nx=u[1]*v[2]-u[2]*v[1],ny=u[2]*v[0]-u[0]*v[2],nz=u[0]*v[1]-u[1]*v[0],len=Math.hypot(nx,ny,nz);
 quad(surface,[at(0,0),at(1,0),at(1,1),at(0,1)],[nx/len,ny/len,nz/len],[[u0,v0],[u1,v0],[u1,v1],[u0,v1]]);
 return surface;
}

const surfaces=[
 box('chassis',4.1,.16,1.7,0,.34,0,1),
 box('lower body',4.16,.34,1.94,0,.58,0,0),
 box('upper body',3.96,.3,1.84,0,.9,0,0),
 cabin('cabin',.92,-1.28,.66,.96,1.6,1.16,2),
 box('front bumper',.34,.34,1.9,2.0,.52,0,1),
 box('rear bumper',.34,.34,1.9,-2.0,.52,0,1),
 panel('front grille',[2.175,.37,-.8],[0,.3,0],[0,0,1.6],[0,0,1,1],4),
 box('sill left',4.2,.14,.18,0,.44,1.0,1),
 box('sill right',4.2,.14,.18,0,.44,-1.0,1),
 wheel('front left wheel',1.38,.36,.98,.36,.28,3),
 wheel('front right wheel',1.38,.36,-.98,.36,.28,3),
 wheel('rear left wheel',-1.38,.36,.98,.36,.28,3),
 wheel('rear right wheel',-1.38,.36,-.98,.36,.28,3),
 wheel('front left hub',1.38,.36,1.14,.24,.03,5,16),
 wheel('front right hub',1.38,.36,-1.14,.24,.03,5,16),
 wheel('rear left hub',-1.38,.36,1.14,.24,.03,5,16),
 wheel('rear right hub',-1.38,.36,-1.14,.24,.03,5,16),
 box('roof sensor pod',.34,.13,.52,.1,1.66,0,1)
];

// Authored PBR materials; the grille references the embedded texture.
const materials=[
 {name:'oem paint',pbrMetallicRoughness:{baseColorFactor:[.15,.18,.22,1],metallicFactor:.55,roughnessFactor:.4}},
 {name:'trim',pbrMetallicRoughness:{baseColorFactor:[.1,.13,.17,1],metallicFactor:.6,roughnessFactor:.45}},
 {name:'glass',pbrMetallicRoughness:{baseColorFactor:[.22,.55,.66,.8],metallicFactor:.1,roughnessFactor:.05},alphaMode:'BLEND',doubleSided:true},
 {name:'rubber',pbrMetallicRoughness:{baseColorFactor:[.035,.04,.045,1],metallicFactor:0,roughnessFactor:.95}},
 {name:'grille',pbrMetallicRoughness:{baseColorFactor:[1,1,1,1],metallicFactor:.2,roughnessFactor:.5,baseColorTexture:{index:0}}},
 {name:'rim',pbrMetallicRoughness:{baseColorFactor:[.52,.57,.63,1],metallicFactor:.9,roughnessFactor:.22}}
];

const texture=png(64,64,(x,y)=>{
 if(x>54&&y<14)return [101,232,193,255];
 if(y%8<2)return [12,18,24,255];
 if(y%8===2)return [58,72,84,255];
 return [92,108,120,255];
});

const bin=[],bufferViews=[],accessors=[],meshes=[],nodes=[];
const align=width=>{while(bin.length%width)bin.push(0)};
function view(view3){
 align(4);
 const offset=bin.length;
 for(const byte of new Uint8Array(view3.buffer,view3.byteOffset,view3.byteLength))bin.push(byte);
 bufferViews.push({buffer:0,byteOffset:offset,byteLength:view3.byteLength});
 return bufferViews.length-1;
}
function rawView(bytes){
 align(4);
 const offset=bin.length;
 for(const byte of bytes)bin.push(byte);
 bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});
 return bufferViews.length-1;
}
function accessorOf(array,type,componentType){
 const view3=ArrayBuffer.isView(array)?array:new Float32Array(array);
 return {bufferView:view(view3),componentType,count:view3.length/(type==='VEC3'?3:type==='VEC2'?2:1),type};
}
for(const surface of surfaces){
 accessors.push(accessorOf(new Float32Array(surface.positions),'VEC3',5126));
 accessors.push(accessorOf(new Float32Array(surface.normals),'VEC3',5126));
 const attributes={POSITION:accessors.length-2,NORMAL:accessors.length-1};
 if(surface.uvs?.length){accessors.push(accessorOf(new Float32Array(surface.uvs),'VEC2',5126));attributes.TEXCOORD_0=accessors.length-1}
 const maxIndex=Math.max(...surface.indices);
 const indexArray=maxIndex>65535?new Uint32Array(surface.indices):new Uint16Array(surface.indices);
 accessors.push(accessorOf(indexArray,'SCALAR',maxIndex>65535?5125:5123));
 meshes.push({name:surface.name,primitives:[{attributes,indices:accessors.length-1,mode:4,material:surface.material}]});
 nodes.push({name:surface.name,mesh:meshes.length-1});
}
const imageView=rawView(new Uint8Array(texture));

const anchors=[[1.55,.98,.62],[1.55,.98,-.62],[-1.35,.98,.6],[-1.35,.98,-.6],[.1,1.66,0],[0,.6,0]];
const anchorNodes=anchors.map((xyz,index)=>({name:'component '+index,translation:xyz,extras:{zarcEcu:'ecu-'+index}}));
nodes.push({name:'declared components',children:anchorNodes.map((_,index)=>nodes.length+1+index)});
nodes.push(...anchorNodes);

const gltf={
 asset:{version:'2.0',generator:'ZARC Studio synthetic asset generator 1.1',extras:{zarc:{title:'Fictional OEM demonstrator shell',revision:'1.1.0',units:'m',license:'repository-synthetic'}}},
 scene:0,
 scenes:[{nodes:surfaces.map((_,index)=>index).concat(nodes.length-anchorNodes.length-1)}],
 nodes,
 meshes,
 materials,
 textures:[{source:0, sampler:0}],
 samplers:[{magFilter:9729,minFilter:9987,wrapS:10497,wrapT:10497}],
 images:[{name:'fictional grille pattern',bufferView:imageView,mimeType:'image/png'}],
 accessors,
 bufferViews,
 buffers:[{byteLength:0}]
};
align(4);
gltf.buffers[0].byteLength=bin.length;

const json=Buffer.from(JSON.stringify(gltf),'utf8');
const jsonPad=(4-json.length%4)%4;
const jsonChunk=Buffer.concat([json,Buffer.alloc(jsonPad,0x20)]);
const binChunk=Buffer.from(bin);
const length=12+8+jsonChunk.length+8+binChunk.length;
const header=Buffer.alloc(12);
header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(length,8);
const jsonHeader=Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonChunk.length,0);jsonHeader.writeUInt32LE(0x4e4f534a,4);
const binHeader=Buffer.alloc(8);
binHeader.writeUInt32LE(binChunk.length,0);binHeader.writeUInt32LE(0x004e4942,4);
const glb=Buffer.concat([header,jsonHeader,jsonChunk,binHeader,binChunk]);
mkdirSync(path.dirname(target),{recursive:true});
writeFileSync(target,glb);
console.log(`wrote ${path.relative(root,target)} · ${glb.length} bytes · sha256 ${createHash('sha256').update(glb).digest('hex')}`);
