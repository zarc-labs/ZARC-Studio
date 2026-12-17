// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advanceWalkPose,approachOpacity,videoDimensions,inspectWebGPU,WALK_ACTIONS,decodeRadianceHdr,radianceCubeFaces,applyMirroredSurface} from '../lab/renderer.mjs';
import {createVehicleGeometry,encodeReferenceGlb,VEHICLE_KINDS} from '../lab/vehicle-geometry.mjs';
import {parseAsset} from '../lab/gltf.mjs';
const pose={alpha:0,beta:Math.PI/2,radius:2,target:[0,1,0],projection:'perspective'};
const near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-8);
const eye=p=>p.target.map((v,i)=>v+p.radius*[Math.cos(p.alpha)*Math.sin(p.beta),Math.cos(p.beta),Math.sin(p.alpha)*Math.sin(p.beta)][i]);
test('walkthrough translation follows the view and rotation preserves the eye',()=>{
 assert.ok(near(advanceWalkPose(pose,'forward',.5).target,[-.5,1,0]));
 assert.ok(near(advanceWalkPose(pose,'right',.5).target,[0,1,.5]));
 assert.ok(near(advanceWalkPose(pose,'up',.5).target,[0,1.5,0]));
 for(const action of ['yawLeft','yawRight','pitchUp','pitchDown'])assert.ok(near(eye(advanceWalkPose(pose,action)),eye(pose)));
 for(const action of WALK_ACTIONS){const p=advanceWalkPose(pose,action);assert.equal(p.radius,2);assert.equal(p.projection,'perspective');}
 assert.throws(()=>advanceWalkPose(pose,'unknown'));assert.throws(()=>advanceWalkPose(pose,'forward',2));
 assert.throws(()=>advanceWalkPose({...pose,target:[50,0,0]},'back'),/boundary/);
});
test('opacity interpolation is bounded and respects reduced motion',()=>{
 assert.equal(approachOpacity(1,.2,0),1);assert.ok(approachOpacity(1,.2,.04)<1);assert.ok(approachOpacity(1,.2,.04)>.2);
 assert.equal(approachOpacity(1,.2,.04,true),.2);assert.equal(approachOpacity(0,1,1),1);
 assert.throws(()=>approachOpacity(-1,.2,.1));assert.throws(()=>approachOpacity(1,.2,-.1));
});
test('recording profiles use exact 16:9 dimensions',()=>{
 assert.deepEqual([1280,1920,2560,3840].map(w=>videoDimensions(w).height),[720,1080,1440,2160]);
 assert.equal(videoDimensions(3840).bitrate,12000000);assert.throws(()=>videoDimensions(4096));
});
test('adapter probe distinguishes no adapter, errors, timeout and exposed adapter',async()=>{
 assert.deepEqual(await inspectWebGPU(null),{state:'unavailable'});
 assert.deepEqual(await inspectWebGPU({requestAdapter:async()=>null}),{state:'no-adapter'});
 assert.deepEqual(await inspectWebGPU({requestAdapter:async()=>({isFallbackAdapter:true})}),{state:'adapter-present',fallbackAdapter:true});
 assert.deepEqual(await inspectWebGPU({requestAdapter:async()=>{throw Error('denied');}}),{state:'adapter-error'});
 assert.deepEqual(await inspectWebGPU({requestAdapter:()=>new Promise(()=>{})},5),{state:'timeout'});
});
test('all four high reference assemblies round trip through the existing bounded GLB parser',()=>{
 for(const kind of VEHICLE_KINDS){
  const first=encodeReferenceGlb(kind),second=encodeReferenceGlb(kind);
  assert.deepEqual(first,second);
  const model=createVehicleGeometry(kind,{detail:'high'}),asset=parseAsset(first);
  assert.equal(asset.triangles,model.components.reduce((n,p)=>n+p.indices.length/3,0));
  assert.equal(asset.meshes.length,model.components.length);assert.equal(asset.materials,9);assert.equal(asset.anchors.length,0);
  assert.equal(asset.units,'m');assert.ok(first.byteLength<8388608);
  assert.deepEqual(asset.meshes.map(p=>p.name),model.components.map(p=>p.id));
  assert.equal(asset.revision,'reference-glb/3');
  for(const mesh of asset.meshes.filter(p=>p.name.startsWith('lamp-'))){
   const role=mesh.name.startsWith('lamp-tail-')?'tail-lamp':'lamp';
   assert.deepEqual(mesh.material.emissive,model.materials[role].emissive);
   assert.deepEqual(mesh.material.baseColor,model.materials[role].baseColor);
  }
  for(const bound of ['min','max'])for(let axis=0;axis<3;axis++)assert.ok(Math.abs(asset.bounds[bound][axis]-model.bounds[bound][axis])<.001);
 }
});

test('Radiance HDRI literal and RLE scanlines preserve values above one in cube conversion',()=>{
 const header=new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 8\n'),row=[2,2,0,8,136,128,136,64,136,32,136,130];
 const bytes=Uint8Array.from([...header,...row,...row,...row,...row]),image=decodeRadianceHdr(bytes);
 assert.equal(image.width,8);assert.equal(image.height,4);assert.deepEqual([...image.rgb.slice(0,3)],[2,1,.5]);
 const faces=radianceCubeFaces(image,64);assert.equal(faces.length,6);
 for(const face of faces){assert.equal(face.length,64*64*4);assert.ok(face.every((v,i)=>Math.abs(v-[2,1,.5,1][i%4])<1e-6));}
 assert.throws(()=>decodeRadianceHdr(bytes.slice(0,-1)),/Truncated/);
 const broken=bytes.slice();broken[header.length+4]=137;assert.throws(()=>decodeRadianceHdr(broken),/packet/);
 assert.throws(()=>decodeRadianceHdr(Uint8Array.from([...bytes,0])),/trailing/);
 const tooLarge=new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4096 +X 8192\n');assert.throws(()=>decodeRadianceHdr(tooLarge),/budget/);
 const smallHeader=new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n'),small=Uint8Array.from([...smallHeader,...Array.from({length:8},()=>[128,64,32,130]).flat()]);assert.deepEqual([...decodeRadianceHdr(small).rgb.slice(0,3)],[2,1,.5]);
});

test('custom mirrored surfaces retain outward normals, reverse exactly once and select clockwise culling',()=>{
 const geometry={positions:[-1,-1,2,1,-1,2,0,1,2],normals:[0,0,1,0,0,1,0,0,1],indices:[0,1,2],uvs:[0,0,1,0,.5,1]};
 const mesh={},B={VertexData:class{applyToMesh(target){target.data=this}},Material:{ClockWiseSideOrientation:0}};
 applyMirroredSurface(B,mesh,geometry);
 assert.equal(mesh.sideOrientation,0);
 assert.deepEqual(mesh.data.positions,[-1,-1,-2,1,-1,-2,0,1,-2]);
 assert.deepEqual(mesh.data.normals,[0,0,-1,0,0,-1,0,0,-1]);
 assert.deepEqual(mesh.data.indices,[0,2,1]);assert.deepEqual(mesh.data.uvs,geometry.uvs);
 assert.deepEqual(geometry.indices,[0,1,2]);assert.equal(geometry.positions[2],2);
 const typed={positions:Float32Array.from(geometry.positions),normals:Float32Array.from(geometry.normals),indices:Uint32Array.from(geometry.indices)};
 const second={};applyMirroredSurface(B,second,typed);assert.deepEqual([...second.data.indices],[0,2,1]);assert.equal(second.data.uvs,undefined);
});
