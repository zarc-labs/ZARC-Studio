// Deterministic generator for the fictional OEM demonstrator asset (examples/lab-asset.glb).
// No proprietary CAD, no downloaded content: the geometry below is authored here and dedicated
// to this repository's synthetic lab. Run: node tools/make-asset.mjs
import {writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const target=path.join(root,'examples','lab-asset.glb');

function quad(surface,points,normal){
 const base=surface.positions.length/3;
 for(const p of points)surface.positions.push(...p),surface.normals.push(...normal);
 surface.indices.push(base,base+1,base+2,base,base+2,base+3);
}

function box(name,width,height,depth,cx,cy,cz){
 const x0=cx-width/2,x1=cx+width/2,y0=cy-height/2,y1=cy+height/2,z0=cz-depth/2,z1=cz+depth/2;
 const surface={name,positions:[],normals:[],indices:[]};
 quad(surface,[[x1,y1,z0],[x1,y0,z0],[x1,y0,z1],[x1,y1,z1]],[1,0,0]);
 quad(surface,[[x0,y0,z0],[x0,y1,z0],[x0,y1,z1],[x0,y0,z1]],[-1,0,0]);
 quad(surface,[[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],[0,1,0]);
 quad(surface,[[x0,y0,z1],[x1,y0,z1],[x1,y0,z0],[x0,y0,z0]],[0,-1,0]);
 quad(surface,[[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],[0,0,-1]);
 quad(surface,[[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],[0,0,1]);
 return surface;
}

function cabin(name,front,back,height,floor,widthBottom,widthTop){
 const surface={name,positions:[],normals:[],indices:[]};
 const b=[[back,floor,-widthBottom/2],[front,floor,-widthBottom/2],[front,floor,widthBottom/2],[back,floor,widthBottom/2]];
 const t=[[back,floor+height,-widthTop/2],[front,floor+height,-widthTop/2],[front,floor+height,widthTop/2],[back,floor+height,widthTop/2]];
 quad(surface,[b[1],b[0],t[0],t[1]],[0,0,-1]);
 quad(surface,[b[3],b[2],t[2],t[3]],[0,0,1]);
 quad(surface,[b[0],b[3],t[3],t[0]],[-1,0,0]);
 quad(surface,[t[0],t[3],t[2],t[1]],[0,1,0]);
 quad(surface,[b[2],b[1],t[1],t[2]],[1,0,0]);
 return surface;
}

function wheel(name,cx,cy,cz,radius,width,segments=22){
 const surface={name,positions:[],normals:[],indices:[]},half=width/2;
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

const surfaces=[
 box('lower body',4.16,.3,1.94,0,.35,0),
 box('upper body',3.96,.34,1.84,0,.64,0),
 cabin('cabin',.92,-1.28,.62,.81,1.6,1.18),
 box('front bumper',.3,.26,1.86,1.99,.42,0),
 box('rear bumper',.3,.26,1.86,-1.99,.42,0),
 wheel('front left wheel',1.38,.36,.98,.36,.28),
 wheel('front right wheel',1.38,.36,-.98,.36,.28),
 wheel('rear left wheel',-1.38,.36,.98,.36,.28),
 wheel('rear right wheel',-1.38,.36,-.98,.36,.28),
 box('roof sensor pod',.34,.13,.52,.1,1.52,0)
];

const bin=[],bufferViews=[],accessors=[],meshes=[],nodes=[];
const align=width=>{while(bin.length%width)bin.push(0)};
function view(view3){
 align(4);
 const offset=bin.length;
 for(const byte of new Uint8Array(view3.buffer,view3.byteOffset,view3.byteLength))bin.push(byte);
 bufferViews.push({buffer:0,byteOffset:offset,byteLength:view3.byteLength});
 return bufferViews.length-1;
}
function accessorOf(array,type,componentType){
 const view3=ArrayBuffer.isView(array)?array:new Float32Array(array);
 return {bufferView:view(view3),componentType,count:view3.length/(type==='VEC3'?3:1),type};
}
for(const surface of surfaces){
 const maxIndex=Math.max(...surface.indices);
 accessors.push(accessorOf(new Float32Array(surface.positions),'VEC3',5126));
 accessors.push(accessorOf(new Float32Array(surface.normals),'VEC3',5126));
 const indexArray=maxIndex>65535?new Uint32Array(surface.indices):new Uint16Array(surface.indices);
 accessors.push(accessorOf(indexArray,'SCALAR',maxIndex>65535?5125:5123));
 const base=accessors.length-3;
 meshes.push({name:surface.name,primitives:[{attributes:{POSITION:base,NORMAL:base+1},indices:base+2,mode:4}]});
 nodes.push({name:surface.name,mesh:meshes.length-1});
}
const anchors=[[1.55,.98,.62],[1.55,.98,-.62],[-1.35,.98,.6],[-1.35,.98,-.6],[.1,1.62,0],[0,.78,0]];
const anchorNodes=anchors.map((xyz,index)=>({name:'component '+index,translation:xyz,extras:{zarcEcu:'ecu-'+index}}));
nodes.push({name:'declared components',children:anchorNodes.map((_,index)=>nodes.length+1+index)});
nodes.push(...anchorNodes);

const gltf={
 asset:{version:'2.0',generator:'ZARC Studio synthetic asset generator 1.0',extras:{zarc:{title:'Fictional OEM demonstrator shell',revision:'1.0.0',units:'m',license:'repository-synthetic'}}},
 scene:0,
 scenes:[{nodes:surfaces.map((_,index)=>index).concat(nodes.length-anchorNodes.length-1)}],
 nodes,
 meshes,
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
