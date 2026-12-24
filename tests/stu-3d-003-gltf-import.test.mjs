// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// STU-3D-003 / V-STU-3D-003 — "Studio SHALL import admitted glTF/GLB assets with units and
// component mappings." Acceptance: "Import valid asset, reject missing mapping and enforce limits."
//
// Headless verification record (2026-12-17, traceability closure wave):
//  - lab/gltf.mjs        bounded local glTF 2.0 / GLB reader: unit conversion to metres,
//                        zarcEcu component anchors, admission limits, refusal of external
//                        buffers and unsupported units.
//  - lab/twin-imports.mjs fromGltf inventory: explicit dataset scope required, anchors kept
//                        as declared mappings with physicalAllocation null, mesh identity
//                        revision-local (never inferred from names or positions).
// Documented limitation: imported assets remain synthetic and untrusted
// (classification USER_SUPPLIED_UNVERIFIED); GPU rendering of an imported asset and browser
// import journeys stay at browser level, consistent with the STU-FEAT-004 note in
// requirements/features.json. No physical allocation is ever inferred here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseAsset,assetLimits,describeAsset} from '../lab/gltf.mjs';
import {fromGltf} from '../lab/twin-imports.mjs';

const fixture=new Uint8Array(readFileSync(new URL('../examples/lab-asset.glb',import.meta.url)));

// Minimal GLB container builder (same encoding as tests/gltf.test.mjs).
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

// One admitted triangle in an embedded data-URI buffer, with optional ZARC metadata.
function triangleGltf(extras={},nodes=[{name:'tri',mesh:0}]){
 const buffer=Buffer.alloc(36);[0,0,0,1,0,0,0,1,0].forEach((v,i)=>buffer.writeFloatLE(v,i*4));
 const gltf={asset:{version:'2.0',generator:'stu-3d-003 test',...(Object.keys(extras).length?{extras:{zarc:extras}}:{})},
  scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,
  meshes:[{primitives:[{attributes:{POSITION:0},mode:4}]}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],
  buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+buffer.toString('base64')}]};
 return glb(gltf,new Uint8Array(buffer));
}

const scope={datasetId:'example:geometry',revision:'r1',source:'synthetic test fixture',sha256:'a'.repeat(64)};

test('STU-3D-003: a valid admitted asset imports with units and component mappings',()=>{
 const asset=parseAsset(fixture);
 // Units: the asset declares metres and the reader scales to the metre coordinate system.
 assert.equal(asset.units,'m');
 assert.equal(asset.scale,1);
 assert.ok(asset.triangles>0&&asset.meshes.length>0);
 // Component mappings: declared zarcEcu anchors become metre positions.
 assert.ok(asset.anchors.length>0,'no component mappings declared');
 for(const anchor of asset.anchors){
  assert.match(anchor.ecuId,/^[A-Za-z0-9][A-Za-z0-9._/-]*$/);
  assert.equal(anchor.xyz.length,3);
  assert.ok(anchor.xyz.every(Number.isFinite));
 }
 // The description keeps the honest classification: user-supplied, never verified OEM truth.
 const described=describeAsset(asset);
 assert.equal(described.classification,'USER_SUPPLIED_UNVERIFIED');
 assert.equal(described.coordinateUnits,'m');
 assert.equal(described.declaredSourceUnits,'m');
 assert.equal(described.anchors.length,asset.anchors.length);
});

test('STU-3D-003: declared source units are converted to metres, including anchors',()=>{
 // A centimetre asset: 100 cm span and a 150 cm anchor height must land at 1 m / 1.5 m.
 const buffer=Buffer.alloc(36);[0,0,0,100,0,0,0,100,0].forEach((v,i)=>buffer.writeFloatLE(v,i*4));
 const gltf={asset:{version:'2.0',extras:{zarc:{units:'cm',title:'Centimetre part',revision:'r1'}}},
  scene:0,scenes:[{nodes:[0,1]}],
  nodes:[{name:'board',mesh:0},{extras:{zarcEcu:'ecu-cm'},translation:[0,150,0]}],
  meshes:[{primitives:[{attributes:{POSITION:0},mode:4}]}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],
  buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+buffer.toString('base64')}]};
 const asset=parseAsset(glb(gltf));
 assert.equal(asset.units,'cm');
 assert.equal(asset.scale,0.01);
 assert.deepEqual(asset.bounds.max,[1,1,0],'centimetre geometry was not converted to metres');
 assert.deepEqual(asset.anchors,[{ecuId:'ecu-cm',xyz:[0,1.5,0]}],'anchor was not converted to metres');
 // Millimetres use the same admission (regression anchor for the UNITS table).
 const mm=parseAsset(triangleGltf({units:'mm'}));
 assert.equal(mm.units,'mm');
 assert.equal(mm.scale,0.001);
});

test('STU-3D-003: missing or invalid component mappings are refused, never guessed',()=>{
 // An invalid declared anchor identity is rejected at parse time.
 const invalidAnchor=glb({...triangleGltfJson(),nodes:[{name:'tri',mesh:0,extras:{zarcEcu:'..invalid'}}]});
 assert.throws(()=>parseAsset(invalidAnchor),/anchor/);
 // An import without an explicit dataset scope (identity/revision/source/digest) is refused:
 // an asset cannot be mapped into the engineering record without explicit provenance.
 assert.throws(()=>fromGltf(triangleGltf(),undefined),/Explicit dataset ID/);
 assert.throws(()=>fromGltf(triangleGltf(),{...scope,sha256:'unknown'}),/Explicit dataset ID/);
 assert.throws(()=>fromGltf(triangleGltf(),{...scope,datasetId:''}),/Explicit dataset ID/);
 // A valid import keeps mappings explicit and declares no physical allocation.
 const twin=fromGltf(triangleGltf({units:'m'}),scope);
 assert.equal(twin.node('vehicle').properties.physicalVehicle,null,'import invented a physical vehicle');
 const anchorNodes=twin.document().nodes.filter(n=>n.kind==='anchor');
 // This fixture declares no zarcEcu node, so any anchor here is an invented mapping. The assertion
 // this replaces required only that the filtered array have a non-negative size, which no array
 // can violate, so it could never fail (PRD-370).
 assert.deepEqual(anchorNodes,[],'import invented a component mapping the asset never declared');
 // Paired positive control: a declared anchor must survive the import exactly once, revision-keyed
 // and unallocated. Without it the pinned zero above would equally pass a reader that discarded
 // every declared mapping.
 const declared=fromGltf(triangleGltf({units:'m'},[{name:'tri',mesh:0},{name:'mount',extras:{zarcEcu:'ecu-a'},translation:[0,1,2]}]),scope);
 const declaredAnchors=declared.document().nodes.filter(n=>n.kind==='anchor');
 assert.equal(declaredAnchors.length,1,'a declared zarcEcu anchor produced no mapping');
 assert.equal(declaredAnchors[0].id,'geometry/anchor/ecu-a','anchor identity is not derived from the declared ECU id');
 assert.equal(declaredAnchors[0].properties.declaredEcuId,'ecu-a');
 assert.equal(declaredAnchors[0].properties.xyzMetres,'[0,1,2]','declared anchor position was not carried through');
 assert.equal(declaredAnchors[0].properties.physicalAllocation,null,'an imported mapping claimed a physical allocation');
 // Mesh identity is revision-local; names alone are never a cross-revision mapping.
 const part=twin.node('geometry/mesh/0');
 assert.equal(part.properties.identityScope,'revision-local; explicit registry association required');
 // No ECU records are fabricated from an asset import.
 assert.equal(twin.search('ecu').rows.some(n=>n.kind==='ecu'),false);
});

function triangleGltfJson(){
 const buffer=Buffer.alloc(36);
 return {asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'tri',mesh:0}],
  meshes:[{primitives:[{attributes:{POSITION:0},mode:4}]}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],
  buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+buffer.toString('base64')}]};
}

test('STU-3D-003: admission limits are enforced on size, triangles, anchors, nodes and buffers',()=>{
 // Size limit.
 assert.throws(()=>parseAsset(fixture,{bytes:1024}),/size limit/);
 assert.throws(()=>parseAsset(new Uint8Array(19)),/too small/);
 // Triangle budget.
 assert.throws(()=>parseAsset(fixture,{triangles:10}),/triangle budget/);
 // Component anchor budget.
 assert.throws(()=>parseAsset(fixture,{anchors:2}),/anchors/);
 // Node budget.
 assert.throws(()=>parseAsset(fixture,{nodes:0}),/nodes/);
 // External buffers and unsupported units are never admitted.
 const external=triangleGltfJson();
 external.buffers=[{byteLength:36,uri:'vehicle.bin'}];
 assert.throws(()=>parseAsset(glb(external)),/External/);
 assert.throws(()=>parseAsset(triangleGltf({units:'in'})),/units/);
 assert.throws(()=>parseAsset(triangleGltf({units:''})),/units/);
 // The published limits match the admitted policy.
 assert.equal(assetLimits.bytes,8388608);
 assert.ok(assetLimits.triangles>0&&assetLimits.anchors>0&&assetLimits.nodes>0);
});