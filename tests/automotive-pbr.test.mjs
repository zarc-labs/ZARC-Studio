// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {webcrypto} from 'node:crypto';
import {parseAsset,describeAsset,parseAssetAndDigest,decodeAssetBytes,textureBindingKey} from '../lab/gltf.mjs';
function glb(doc,bin){
 const json=new TextEncoder().encode(JSON.stringify(doc)),length=(json.length+3)&~3,size=28+length+bin.length,bytes=new Uint8Array(size),v=new DataView(bytes.buffer);
 v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,size,true);v.setUint32(12,length,true);v.setUint32(16,0x4e4f534a,true);bytes.fill(32,20,20+length);bytes.set(json,20);v.setUint32(20+length,bin.length,true);v.setUint32(24+length,0x004e4942,true);bytes.set(bin,28+length);return bytes;
}
function fixture(){
 const bin=new Uint8Array(80),v=new DataView(bin.buffer);[0,0,0,1,0,0,0,1,0].forEach((n,i)=>v.setFloat32(i*4,n,true));bin.set([0,0,255,0,0,255],36);
 // A bounded PNG header for the parser's predecode test; deliberately not a decodable texture.
 bin.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,2,0,0,0,2,8,6,0,0,0,0,0,0,0],44);
 const tex={index:0},doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5121,normalized:true,count:3,type:'VEC2'}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:6},{buffer:0,byteOffset:44,byteLength:33}],buffers:[{byteLength:80}],images:[{bufferView:2,mimeType:'image/png'}],samplers:[{wrapS:33071,wrapT:33648,magFilter:9728,minFilter:9984}],textures:[{source:0,sampler:0}],extensionsUsed:['KHR_materials_clearcoat','KHR_materials_ior'],extensionsRequired:['KHR_materials_clearcoat'],materials:[{alphaMode:'MASK',alphaCutoff:.7,pbrMetallicRoughness:{baseColorFactor:[.7,.2,.1,.8],metallicFactor:.9,roughnessFactor:.24,baseColorTexture:tex,metallicRoughnessTexture:tex},normalTexture:{index:0,scale:.4},occlusionTexture:{index:0,strength:.6},emissiveFactor:[.5,.1,0],emissiveTexture:tex,extensions:{KHR_materials_clearcoat:{clearcoatFactor:.8,clearcoatRoughnessFactor:.12},KHR_materials_ior:{ior:1.45}}}]};
 return {doc,bin};
}
test('PBR maps, alpha masking, normalized UVs, clearcoat and IOR survive admission',()=>{
 const {doc,bin}=fixture(),asset=parseAsset(glb(doc,bin)),m=asset.meshes[0].material;
 assert.equal(asset.triangles,1);assert.deepEqual(asset.meshes[0].uvs,[0,0,1,0,0,1]);
 assert.equal(m.alphaMode,'MASK');assert.equal(m.alphaCutoff,.7);assert.equal(m.maps.baseColor.colorSpace,'srgb');assert.equal(m.maps.emissive.colorSpace,'srgb');
 for(const role of ['metallicRoughness','normal','occlusion'])assert.equal(m.maps[role].colorSpace,'linear');
 assert.equal(m.maps.normal.level,.4);assert.equal(m.maps.occlusion.level,.6);assert.equal(m.maps.normal.wrapS,33071);assert.equal(m.maps.normal.wrapT,33648);
 assert.deepEqual(m.clearcoat,{factor:.8,roughness:.12});assert.equal(m.indexOfRefraction,1.45);assert.deepEqual(m.emissive,[.5,.1,0]);
 assert.equal(asset.texturePlan.bindings.length,5);assert.equal(asset.texturePlan.pixels,20);assert.ok(asset.texturePlan.bindings.some(b=>b.key===textureBindingKey(m.maps.normal)));
 assert.equal(describeAsset(asset).textureBindingPixels,20);assert.equal(describeAsset(asset).meshes[0].material.alphaCutoff,.7);
});
test('distinct texture allocations, unadmitted channels and malformed geometry are rejected',()=>{
 let f=fixture();assert.throws(()=>parseAsset(glb(f.doc,f.bin),{totalBindingPixels:19}),/binding budget/);
 f=fixture();assert.throws(()=>parseAsset(glb(f.doc,f.bin),{textureBindings:4}),/binding budget/);
 f=fixture();f.doc.materials[0].normalTexture.texCoord=1;assert.throws(()=>parseAsset(glb(f.doc,f.bin)),/TEXCOORD_0/);
 f=fixture();delete f.doc.meshes[0].primitives[0].attributes.TEXCOORD_0;assert.throws(()=>parseAsset(glb(f.doc,f.bin)),/TEXCOORD_0/);
 f=fixture();f.doc.materials[0].alphaCutoff=2;assert.throws(()=>parseAsset(glb(f.doc,f.bin)),/alpha cutoff/);
 f=fixture();f.doc.materials[0].extensions.KHR_materials_clearcoat.clearcoatTexture={index:0};assert.throws(()=>parseAsset(glb(f.doc,f.bin)),/Clearcoat texture/);
 f=fixture();f.doc.samplers[0].wrapS=0;assert.throws(()=>parseAsset(glb(f.doc,f.bin)),/sampler/);
 f=fixture();new DataView(f.bin.buffer).setFloat32(0,NaN,true);assert.throws(()=>parseAsset(glb(f.doc,f.bin)),/Nonfinite/);
 f=fixture();f.doc.extensionsRequired.push('KHR_draco_mesh_compression');assert.throws(()=>parseAsset(glb(f.doc,f.bin)),/extensions/);
});
test('source and decoded SHA-256 are bound to different gzip representations',async()=>{
 const {doc,bin}=fixture(),raw=glb(doc,bin),compressed=new Uint8Array(gzipSync(raw));
 const plain=await parseAssetAndDigest(raw,{subtle:webcrypto.subtle}),packed=await parseAssetAndDigest(compressed,{subtle:webcrypto.subtle});
 assert.equal(plain.compression,'none');assert.equal(packed.compression,'gzip');assert.equal(packed.decodedSha256,plain.sha256);assert.notEqual(packed.sha256,plain.sha256);assert.equal(packed.decodedBytes,raw.length);assert.equal(packed.byteLength,compressed.length);assert.deepEqual(packed.value,plain.value);
 await assert.rejects(decodeAssetBytes(compressed,{limit:raw.length-1}),/Decompressed asset exceeds/);
 await assert.rejects(decodeAssetBytes(compressed.slice(0,-8)));
 const controller=new AbortController();controller.abort();await assert.rejects(decodeAssetBytes(compressed,{signal:controller.signal}),{name:'AbortError'});
});
