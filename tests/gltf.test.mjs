// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {parseAsset,assetLimits,parseAssetAndDigest,describeAsset} from '../lab/gltf.mjs';

const fixture=new Uint8Array(readFileSync(new URL('../examples/lab-asset.glb',import.meta.url)));

function glb(gltf,bin=new Uint8Array(0)){
 const json=Buffer.from(JSON.stringify(gltf),'utf8'),pad=(4-json.length%4)%4;
 const jsonChunk=Buffer.concat([json,Buffer.alloc(pad,0x20)]);
 const binChunk=Buffer.concat([Buffer.from(bin),Buffer.alloc((4-bin.length%4)%4,0)]);
 const header=Buffer.alloc(12),jsonHeader=Buffer.alloc(8),binHeader=Buffer.alloc(8);
 const length=12+8+jsonChunk.length+8+binChunk.length;
 header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(length,8);
 jsonHeader.writeUInt32LE(jsonChunk.length,0);jsonHeader.writeUInt32LE(0x4e4f534a,4);
 binHeader.writeUInt32LE(binChunk.length,0);binHeader.writeUInt32LE(0x004e4942,4);
 return new Uint8Array(Buffer.concat([header,jsonHeader,jsonChunk,binHeader,binChunk]));
}

function triangle(extra={},options={}){
 const buffer=Buffer.alloc(36);[0,0,0,1,0,0,0,1,0].forEach((v,i)=>buffer.writeFloatLE(v,i*4));
 const gltf={asset:{version:'2.0',generator:'test',...(options.assetExtras?{extras:{zarc:options.assetExtras}}:{})},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'tri',mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},mode:options.mode??4,...extra}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',...(options.accessor??{})}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],buffers:[{byteLength:36}]};
 return {gltf,buffer};
}

test('repository fixture parses with metres, geometry, materials and declared anchors',()=>{
 const asset=parseAsset(fixture);
 assert.equal(asset.title,'Fictional OEM demonstrator shell');
 assert.equal(asset.revision,'1.1.0');
 assert.equal(asset.units,'m');
 assert.equal(asset.scale,1);
 assert.equal(asset.triangles,716);
 assert.equal(asset.meshes.length,18);
 assert.equal(asset.materials,6);
 assert.deepEqual(parseAsset(fixture),asset);
 assert.equal(asset.anchors.length,6);
 assert.deepEqual(asset.anchors[0],{ecuId:'ecu-0',xyz:[1.55,.98,.62]});
 assert.ok(asset.bounds.max[0]<2.2&&asset.bounds.min[1]>=0);
 for(const mesh of asset.meshes){assert.equal(mesh.normals.length,mesh.positions.length);assert.equal(mesh.indices.length%3,0)}
});

test('authored materials, alpha mode and double-sided glass survive parsing',()=>{
 const asset=parseAsset(fixture);
 const glass=asset.meshes.find(m=>m.name==='cabin').material;
 assert.equal(glass.name,'glass');assert.equal(glass.alphaMode,'BLEND');assert.equal(glass.doubleSided,true);
 assert.deepEqual(glass.baseColor,[.22,.55,.66,.8]);
 const paint=asset.meshes.find(m=>m.name==='lower body').material;
 assert.equal(paint.name,'oem paint');assert.equal(paint.doubleSided,false);assert.equal(paint.alphaMode,'OPAQUE');
 assert.equal(paint.metallic,.55);assert.equal(paint.roughness,.4);assert.equal(paint.texture,null);
});

test('embedded PNG texture and its UV coordinates are admitted',()=>{
 const asset=parseAsset(fixture);
 assert.equal(asset.images.length,1);
 const image=asset.images[0];
 assert.equal(image.mimeType,'image/png');
 assert.deepEqual([...image.bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
 assert.ok(image.byteLength>1000&&image.byteLength<=262144);
 const grille=asset.meshes.find(m=>m.name==='front grille');
 assert.equal(grille.material.texture,0);
 assert.equal(grille.uvs.length,grille.positions.length/3*2);
 assert.ok(grille.uvs.every(value=>value>=0&&value<=1));
});

test('wheel meshes expose a declared pivot, axle and radius',()=>{
 const asset=parseAsset(fixture);
 const wheels=asset.meshes.filter(m=>m.wheel);
 assert.equal(wheels.length,4);
 assert.deepEqual(wheels.map(w=>w.wheel.axle),['z','z','z','z']);
 assert.deepEqual(wheels[0].wheel,{pivot:[1.38,.36,.98],axle:'z',radius:.36});
 assert.deepEqual(wheels[3].wheel,{pivot:[-1.38,.36,-.98],axle:'z',radius:.36});
 assert.ok(asset.meshes.filter(m=>!m.wheel).every(m=>m.wheel===null));
});

test('millimetre assets are converted to metres, including anchors',()=>{
 const buffer=Buffer.alloc(36);[0,0,0,1000,0,0,0,1000,0].forEach((v,i)=>buffer.writeFloatLE(v,i*4));
 const gltf={asset:{version:'2.0',extras:{zarc:{units:'mm',title:'Millimetre part'}}},scene:0,scenes:[{nodes:[0,1]}],nodes:[{mesh:0},{extras:{zarcEcu:'ecu-mm'},translation:[0,500,0]}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],buffers:[{byteLength:36}]};
 const asset=parseAsset(glb(gltf,new Uint8Array(buffer)));
 assert.equal(asset.units,'mm');
 assert.deepEqual(asset.bounds.min,[0,0,0]);
 assert.deepEqual(asset.bounds.max,[1,1,0]);
 assert.deepEqual(asset.anchors,[{ecuId:'ecu-mm',xyz:[0,.5,0]}]);
});

test('embedded gltf JSON buffers are admitted without network access',()=>{
 const buffer=Buffer.alloc(36);const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},mode:4}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+buffer.toString('base64')}]};
 const asset=parseAsset(new TextEncoder().encode(JSON.stringify(gltf)));
 assert.equal(asset.triangles,1);
 assert.ok(asset.meshes[0].normals.every(n=>Number.isFinite(n)));
});

test('external buffers, required extensions and non-triangles are rejected',()=>{
 const external={...triangle().gltf,buffers:[{byteLength:36,uri:'vehicle.bin'}]};
 assert.throws(()=>parseAsset(glb(external)),/External/);
 const extension={...triangle().gltf,extensionsRequired:['KHR_draco_mesh_compression']};
 assert.throws(()=>parseAsset(glb(extension)),/extensions/);
 const lines=triangle({}, {mode:1});
 assert.throws(()=>parseAsset(glb(lines.gltf,new Uint8Array(lines.buffer))),/triangle primitives/);
});

test('unsupported units, size and geometry budgets are rejected',()=>{
 assert.throws(()=>parseAsset(fixture,{bytes:1024}),/size limit/);
 assert.throws(()=>parseAsset(fixture,{triangles:10}),/triangle budget/);
 assert.throws(()=>parseAsset(fixture,{anchors:2}),/anchors/);
 const inches=triangle({}, {assetExtras:{units:'in'}});
 assert.throws(()=>parseAsset(glb(inches.gltf,new Uint8Array(inches.buffer))),/units/);
});

test('malformed containers, versions and accessors are rejected',()=>{
 const valid=glb(triangle().gltf,new Uint8Array(triangle().buffer));
 assert.throws(()=>parseAsset(valid.slice(0,valid.length-8)),/Malformed GLB/);
 const patched=valid.slice();patched[4]=3;
 assert.throws(()=>parseAsset(patched),/version/);
 assert.throws(()=>parseAsset(new TextEncoder().encode('{"hello":1,"padding":"0123456789"}')),/glTF 2.0/);
 assert.throws(()=>parseAsset(new Uint8Array([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19])),/asset/i);
 const wrongType=triangle({}, {accessor:{type:'VEC2'}});
 assert.throws(()=>parseAsset(glb(wrongType.gltf,new Uint8Array(wrongType.buffer))),/accessor/);
});

test('assets without triangles, POSITION or valid anchors are rejected',()=>{
 const empty={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'empty'}]};
 assert.throws(()=>parseAsset(glb(empty)),/no renderable/);
 const noPosition={...triangle().gltf,meshes:[{primitives:[{attributes:{NORMAL:0}}]}]};
 assert.throws(()=>parseAsset(glb(noPosition,new Uint8Array(triangle().buffer))),/POSITION/);
 const badAnchor={...triangle().gltf,nodes:[{mesh:0,extras:{zarcEcu:'..invalid'}}]};
 assert.throws(()=>parseAsset(glb(badAnchor,new Uint8Array(triangle().buffer))),/anchor/);
});

test('materials and textures outside the admitted policy are rejected',()=>{
 const material=triangle({material:0});
 assert.throws(()=>parseAsset(glb({...material.gltf,materials:[{pbrMetallicRoughness:{baseColorFactor:[2,0,0,1]}}]},new Uint8Array(material.buffer))),/base colour/);
 assert.throws(()=>parseAsset(glb({...material.gltf,materials:[{pbrMetallicRoughness:{metallicFactor:'shiny'}}]},new Uint8Array(material.buffer))),/metallic factor/);
 const texture={...material.gltf,materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}],textures:[{source:0}]};
 assert.throws(()=>parseAsset(glb(texture,new Uint8Array(material.buffer))),/texture reference/);
 const external={...material.gltf,images:[{uri:'grille.png'}],textures:[{source:0}],materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}]};
 assert.throws(()=>parseAsset(glb(external,new Uint8Array(material.buffer))),/External textures/);
 assert.throws(()=>parseAsset(fixture,{imageBytes:64}),/texture exceeds/);
 assert.throws(()=>parseAsset(glb(triangle({material:2}).gltf,new Uint8Array(triangle().buffer))),/material reference/);
 const mismatch=Buffer.alloc(52);
 const coords={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1}}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5126,count:2,type:'VEC2'}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:16}],buffers:[{byteLength:52}]};
 assert.throws(()=>parseAsset(glb(coords,new Uint8Array(mismatch))),/Texture coordinate count/);
});

test('admitted limits are published for documentation',()=>{
 assert.equal(assetLimits.bytes,8388608);
 assert.ok(assetLimits.triangles>=716);
 assert.equal(assetLimits.materials,32);
 assert.equal(assetLimits.images,8);
});


test('local asset processing preserves admitted geometry and original SHA-256',async()=>{
 const expected=createHash('sha256').update(fixture).digest('hex'),original=fixture.slice();
 const result=await parseAssetAndDigest(fixture,{subtle:webcrypto.subtle});
 assert.equal(result.sha256,expected);assert.equal(result.byteLength,fixture.length);assert.deepEqual(result.value,parseAsset(fixture));
 const described=await parseAssetAndDigest(fixture,{describeOnly:true,subtle:webcrypto.subtle});
 assert.equal(described.sha256,expected);assert.deepEqual(described.value,describeAsset(result.value));assert.deepEqual(fixture,original);
 await assert.rejects(parseAssetAndDigest(new Uint8Array(19),{subtle:webcrypto.subtle}),/size/);
});
