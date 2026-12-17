// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAsset,describeAsset} from '../lab/gltf.mjs';
function triangle(){const bin=new Uint8Array(36),dv=new DataView(bin.buffer);[0,0,0,1,0,0,0,1,0].forEach((v,i)=>dv.setFloat32(i*4,v,true));const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'tri',mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],bufferViews:[{buffer:0,byteLength:36}],buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+Buffer.from(bin).toString('base64')}]};return new TextEncoder().encode(JSON.stringify(gltf));}
test('renderer-independent geometry description preserves bounded geometry facts',()=>{const asset=parseAsset(triangle()),d=describeAsset(asset);assert.equal(d.classification,'USER_SUPPLIED_UNVERIFIED');assert.equal(d.triangles,1);assert.equal(d.meshes.length,1);assert.equal(d.meshes[0].vertices,3);assert.equal(d.meshes[0].triangles,1);assert.deepEqual(d.meshes[0].boundsMetres,{min:[0,0,0],max:[1,1,0]});assert.equal(d.coordinateUnits,'m');assert.equal(d.meshes[0].material,null);assert.equal(Object.hasOwn(d.meshes[0],'positions'),false);assert.equal(Object.hasOwn(d.meshes[0],'indices'),false);});
