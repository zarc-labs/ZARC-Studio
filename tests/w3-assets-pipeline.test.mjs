// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Acceptance tests for the bounded deterministic 3D asset pipeline (mission §40).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {
 pipelineLimits,parseObj,parseStl,parsePly,parseLas,parsePcd,encodeObj,encodeStlBinary,encodePlyAscii,
 encodeGlb,encodeGltf,inspectMesh,weldVertices,optimizeMesh,decimateMesh,buildLod,
 convexHull,buildCollisionProxy,convertCoordinates,convertUnits,buildAssetMetadata,
 createAssetRegistry,registerAsset,registerMaterial,registerTexture,assignMaterial,
 setDependencies,deduplicateAssets,trackDependencies,validateAssetRegistry,
 renderThumbnailPNG,readAnimationTracks,createBlobStore,BLOB_LIMITS,
 denoisePointCloud,registerPointClouds,compressPointCloud,decompressPointCloud,POINT_CLOUD_LIMITS,
} from '../lab/w3-assets-pipeline.mjs';
import {parseAsset} from '../lab/gltf.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

function cube(){
 const corners=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
 const quads=[[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];
 const indices=[];
 for(const [a,b,c,d] of quads)indices.push(a,b,c,a,c,d);
 return {name:'cube',positions:corners.flat(),indices,normals:null,uvs:null};
}

// ------------------------------------------------------------ OBJ
test('OBJ import triangulates polygons, honours negative indices and splits materials',()=>{
 const obj=[
  'mtllib scene.mtl',
  'o box',
  'v 0 0 0','v 1 0 0','v 1 1 0','v 0 1 0',
  'usemtl steel',
  'f 1 2 3 4',
  'usemtl glass',
  'f -4 -3 -2',
  'bogus-directive 1',
 ].join('\n');
 const parsed=parseObj(obj);
 assert.equal(parsed.format,'wavefront-obj');
 assert.deepEqual(parsed.mtllib,['scene.mtl']);
 assert.equal(parsed.skippedDirectives,1);
 assert.equal(parsed.meshes.length,2);
 const [steel,glass]=parsed.meshes;
 assert.equal(steel.material,'steel');
 assert.equal(glass.material,'glass');
 assert.equal(steel.indices.length,6); // quad fan -> 2 triangles
 assert.equal(glass.indices.length,3);
 assert.equal(parsed.meshes.reduce((s,m)=>s+m.positions.length,0)%3,0);
 assert.throws(()=>parseObj('x'.repeat(pipelineLimits.textBytes+1)),/budget/);
 assert.throws(()=>parseObj('o bad\nv 0 0 0\nv 1 0 0\nv 1 1 0\nusemtl \x01x\nf 1 2 3\n'),/material/i);
});

test('OBJ round-trips through encode and re-import',()=>{
 const source=cube();
 const text=encodeObj([source]);
 const parsed=parseObj(text);
 assert.equal(parsed.meshes.length,1);
 const back=parsed.meshes[0];
 // OBJ import rebuilds vertex order by first reference, so compare per triangle.
 assert.equal(back.indices.length,source.indices.length);
 for(let t=0;t<source.indices.length/3;t++){
  for(const corner of [0,1,2]){
   const src=source.indices[t*3+corner]*3;
   const dst=back.indices[t*3+corner]*3;
   assert.deepEqual(back.positions.slice(dst,dst+3),source.positions.slice(src,src+3));
  }
 }
});

// ------------------------------------------------------------ STL
test('STL binary and ASCII import are bounded and consistent',()=>{
 // one binary facet
 const bytes=new Uint8Array(84+50);
 const view=new DataView(bytes.buffer);
 view.setUint32(80,1,true);
 view.setFloat32(84,0,true);view.setFloat32(88,1,true);view.setFloat32(92,0,true);
 for(let v=0;v<3;v++){view.setFloat32(96+v*12,0.1*v,true);view.setFloat32(100+v*12,0.2*v,true);view.setFloat32(104+v*12,0.3*v,true);}
 const binary=parseStl(bytes);
 assert.equal(binary.format,'binary');
 assert.equal(binary.facets,1);
 assert.equal(binary.mesh.indices.length,3);
 const ascii='solid tri\n facet normal 0 1 0\n  outer loop\n   vertex 0 0 0\n   vertex 1 0 0\n   vertex 0 1 0\n  endloop\n endfacet\nendsolid tri\n';
 const text=parseStl(new TextEncoder().encode(ascii));
 assert.equal(text.format,'ascii');
 assert.equal(text.facets,1);
 assert.deepEqual(text.mesh.positions,[0,0,0,1,0,0,0,1,0]);
 assert.throws(()=>parseStl(new Uint8Array(84)),/zero facets|Truncated/);
 assert.throws(()=>parseStl(new Uint8Array(100)),/solid/);
});

test('STL binary export round-trips',()=>{
 const source=cube();
 const bytes=encodeStlBinary([source]);
 const parsed=parseStl(bytes);
 assert.equal(parsed.format,'binary');
 assert.equal(parsed.facets,12);
 // STL is a triangle soup: compare per-triangle vertex coordinates.
 for(let t=0;t<12;t++){
  for(const corner of [0,1,2]){
   const src=(source.indices[t*3+corner])*3;
   const dst=t*9+corner*3;
   assert.deepEqual(parsed.mesh.positions.slice(dst,dst+3),source.positions.slice(src,src+3));
  }
 }
});

// ------------------------------------------------------------ PLY
test('PLY ASCII mesh and point cloud import',()=>{
 const meshPly='ply\nformat ascii 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nelement face 2\nproperty list uchar int vertex_indices\nend_header\n0 0 0\n1 0 0\n1 1 0\n0 1 1\n3 0 1 2\n3 0 2 3\n';
 const mesh=parsePly(new TextEncoder().encode(meshPly));
 assert.equal(mesh.format,'ascii');
 assert.equal(mesh.vertexCount,4);
 assert.equal(mesh.faceCount,2);
 assert.ok(mesh.mesh);
 assert.equal(mesh.mesh.indices.length,6);
 const points=[{x:0,y:0,z:0,red:255,green:0,blue:0},{x:1,y:1,z:1}];
 const cloud=parsePly(new TextEncoder().encode('ply\nformat ascii 1.0\nelement vertex 2\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n0 0 0 255 0 0\n1 1 1 0 0 0\n'));
 assert.equal(cloud.mesh,null);
 assert.equal(cloud.points.length,2);
 assert.deepEqual(cloud.colors[0],[255,0,0]);
 assert.throws(()=>parsePly(new TextEncoder().encode('ply\nformat binary_big_endian 1.0\nelement vertex 1\nproperty float x\nend_header\n')),/admitted/);
 assert.throws(()=>parsePly(new TextEncoder().encode('ply\nformat ascii 1.0\nelement vertex 1\nproperty float bogus\nend_header\n1 2 3\n')),/refused/);
});

test('PLY binary little-endian mesh import',()=>{
 const header='ply\nformat binary_little_endian 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n';
 const head=new TextEncoder().encode(header);
 const body=new Uint8Array(3*12+1+3*4);
 const view=new DataView(body.buffer);
 const verts=[[0,0,0],[1,0,0],[0,1,0]];
 verts.forEach((v,i)=>{view.setFloat32(i*12,v[0],true);view.setFloat32(i*12+4,v[1],true);view.setFloat32(i*12+8,v[2],true);});
 let offset=36;
 view.setUint8(offset,3);offset+=1;
 view.setUint32(offset,0,true);view.setUint32(offset+4,1,true);view.setUint32(offset+8,2,true);
 const bytes=new Uint8Array(head.length+body.length);
 bytes.set(head,0);bytes.set(body,head.length);
 const parsed=parsePly(bytes);
 assert.equal(parsed.format,'binary_little_endian');
 assert.equal(parsed.mesh.indices.length,3);
 assert.deepEqual(parsed.mesh.positions.flat(),verts.flat());
});

test('PLY ASCII point export round-trips',()=>{
 const points=[{x:0,y:0,z:0},{x:1,y:2,z:3}];
 const text=encodePlyAscii(points,{points:true});
 const parsed=parsePly(new TextEncoder().encode(text));
 assert.equal(parsed.points.length,2);
 assert.deepEqual(parsed.points[1],{x:1,y:2,z:3});
});

// ------------------------------------------------------------ glTF / GLB export
test('GLB and glTF export round-trip through the admitted glTF reader',()=>{
 const mesh={...cube(),material:'steel'};
 const materials=[{name:'steel',baseColor:[0.8,0.2,0.2,1],metallic:0.9,roughness:0.3}];
 const glb=encodeGlb([mesh],materials,{title:'Round trip',revision:'test/1'});
 assert.equal(new DataView(glb.buffer,glb.byteOffset).getUint32(0,true),0x46546c67);
 const parsed=parseAsset(glb);
 assert.equal(parsed.triangles,12);
 assert.equal(parsed.meshes.length,1);
 assert.deepEqual(parsed.bounds.min,[-1,-1,-1]);
 assert.deepEqual(parsed.bounds.max,[1,1,1]);
 assert.equal(parsed.meshes[0].material.name,'steel');
 const gltfText=encodeGltf([mesh],materials,{title:'Round trip'});
 const gltfParsed=parseAsset(new TextEncoder().encode(gltfText));
 assert.equal(gltfParsed.triangles,12);
 assert.throws(()=>encodeGlb([mesh],[{name:'missing'}].map((m,i)=>({...m,baseColor:[0,0,0,1]}))),/not in the export material list/);
});

// ------------------------------------------------------------ processing
test('welding merges duplicated vertices deterministically',()=>{
 const mesh=cube();
 // duplicate every vertex so each corner appears twice
 const doubled={name:mesh.name,positions:[],indices:[]};
 const remap=[];
 for(let i=0;i<mesh.positions.length/3;i++){
  doubled.positions.push(...mesh.positions.slice(i*3,i*3+3));
  remap.push(doubled.positions.length/3-1);
  doubled.positions.push(...mesh.positions.slice(i*3,i*3+3));
  remap.push(doubled.positions.length/3-1);
 }
 // faces reference the first copy; welding must collapse the duplicates
 doubled.indices=mesh.indices.map(i=>remap[i*2]);
 const welded=weldVertices(doubled);
 assert.equal(welded.report.verticesBefore,16);
 assert.equal(welded.report.verticesAfter,8);
 assert.equal(welded.report.welded,8);
 assert.throws(()=>weldVertices(doubled,{epsilon:0}),/epsilon/);
});

test('optimization removes degenerate triangles and unreferenced vertices',()=>{
 const mesh=cube();
 const withDegenerate={...mesh,indices:[...mesh.indices,0,0,0]};
 const result=optimizeMesh(withDegenerate);
 assert.equal(result.report.degenerateRemoved,1);
 assert.equal(result.report.triangles,12);
 assert.equal(result.mesh.positions.length/3,8);
 assert.ok(result.mesh.normals);
});

test('decimation and LOD generation are deterministic and shrink the mesh',()=>{
 const mesh=cube();
 const first=decimateMesh(mesh,{targetRatio:0.5});
 const second=decimateMesh(mesh,{targetRatio:0.5});
 assert.deepEqual(first.mesh.positions,second.mesh.positions);
 assert.deepEqual(first.mesh.indices,second.mesh.indices);
 assert.ok(first.report.trianglesAfter<=first.report.trianglesBefore);
 const lod=buildLod(mesh,{ratios:[0.5,0.25]});
 assert.equal(lod.levels.length,3);
 assert.ok(lod.levels[1].triangles<=lod.levels[0].triangles);
 assert.ok(lod.levels[2].triangles<=lod.levels[1].triangles);
 assert.throws(()=>buildLod(mesh,{ratios:[0.25,0.5]}),/strictly decrease/);
 assert.throws(()=>decimateMesh(mesh,{targetRatio:0}),/ratio/);
});

// ------------------------------------------------------------ collision
test('convex hull of a cube has eight vertices and twelve triangles',()=>{
 const hull=convexHull(cube());
 assert.equal(hull.vertices,8);
 assert.equal(hull.triangles,12);
 assert.deepEqual(hull.bounds.min,[-1,-1,-1]);
 assert.deepEqual(hull.bounds.max,[1,1,1]);
 const proxy=buildCollisionProxy(cube());
 assert.deepEqual(proxy.aabb.min,[-1,-1,-1]);
 assert.ok(proxy.convexHull);
 assert.equal(proxy.convexHull.triangles,12);
 assert.throws(()=>convexHull({name:'flat',positions:[0,0,0,1,0,0,0,1,0,1,1,0],indices:[0,1,2]}),/coplanar|collinear/);
});

// ------------------------------------------------------------ transforms
test('coordinate conversion is a right-handed rotation and round-trips',()=>{
 const mesh=cube();
 const zUp=convertCoordinates(mesh,{from:'y-up',to:'z-up'});
 // (x,y,z) -> (x,z,-y)
 assert.deepEqual(zUp.mesh.positions.slice(0,3),[-1,-1,1]);
 const back=convertCoordinates(zUp.mesh,{from:'z-up',to:'y-up'});
 assert.deepEqual(back.mesh.positions,mesh.positions);
 assert.throws(()=>convertCoordinates(mesh,{from:'y-up',to:'left-handed'}),convention=>/convention/.test(convention.message));
});

test('unit conversion scales positions only',()=>{
 const tiny={name:'u',positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2]};
 const mm=convertUnits(tiny,{from:'m',to:'mm'});
 assert.equal(mm.scale,1000);
 assert.deepEqual(mm.mesh.positions,[0,0,0,1000,0,0,0,1000,0]);
 const back=convertUnits(mm.mesh,{from:'mm',to:'m'});
 assert.deepEqual(back.mesh.positions,tiny.positions);
 assert.throws(()=>convertUnits(tiny,{from:'parsecs',to:'m'}),/unit/);
});

// ------------------------------------------------------------ inspection
test('mesh inspection reports counts, degenerates and duplicates',()=>{
 const report=inspectMesh(cube());
 assert.equal(report.vertices,8);
 assert.equal(report.triangles,12);
 assert.equal(report.degenerateTriangles,0);
 assert.equal(report.duplicateVertices,0);
 assert.throws(()=>inspectMesh({name:'bad',positions:[0,0,'x'],indices:[0,1,2]}),/position/);
});

// ------------------------------------------------------------ metadata and registry
test('asset metadata is caller-declared and never claims verified licensing',()=>{
 const metadata=buildAssetMetadata({title:'Lab asset',revision:'r1',units:'m',origin:'procedural',license:'Apache-2.0',sha256:'a'.repeat(64)});
 assert.equal(metadata.licenseVerified,false);
 assert.match(metadata.provenanceNote,/no licence verification/);
 assert.throws(()=>buildAssetMetadata({title:'x',revision:'r',units:'m',origin:'scanned\ninjected'}),/origin/);
 assert.throws(()=>buildAssetMetadata({title:'x',revision:'r',units:'furlongs',origin:'procedural'}),/units/);
});

test('registry validation catches unknown references, cycles and duplicates',()=>{
 let registry=createAssetRegistry();
 const meta={title:'A',revision:'r1',units:'m',origin:'procedural'};
 registerAsset(registry,{id:'alpha',metadata:meta});
 registerAsset(registry,{id:'beta',metadata:{...meta,sha256:'b'.repeat(64)}});
 registerAsset(registry,{id:'gamma',metadata:{...meta,sha256:'b'.repeat(64)}});
 registerMaterial(registry,{id:'steel',name:'Steel'});
 registerTexture(registry,{id:'tex',mimeType:'image/png',width:4,height:4,byteLength:64});
 assignMaterial(registry,{assetId:'alpha',materialId:'steel',textureIds:['tex']});
 setDependencies(registry,{assetId:'alpha',dependencies:['beta']});
 setDependencies(registry,{assetId:'beta',dependencies:['alpha']});
 const validation=validateAssetRegistry(registry);
 assert.equal(validation.valid,false);
 assert.ok(validation.errors.some(e=>/cycle/.test(e)));
 const dedupe=deduplicateAssets(registry);
 assert.equal(dedupe.duplicates.length,1);
 assert.deepEqual(dedupe.duplicates[0].ids,['beta','gamma']);
 assert.equal(dedupe.unique,2);
 const deps=trackDependencies(registry);
 assert.equal(deps.valid,false);
 // fixing the cycle restores validity
 registry.dependencies.length=0;
 setDependencies(registry,{assetId:'alpha',dependencies:['beta']});
 assert.equal(validateAssetRegistry(registry).valid,true);
 assert.throws(()=>assignMaterial(registry,{assetId:'alpha',materialId:'nope'}),/material/);
 assert.throws(()=>registerTexture(registry,{id:'tex',mimeType:'image/png',width:4,height:4,byteLength:64}),/Duplicate/);
 assert.throws(()=>registerTexture(registry,{id:'ktx',mimeType:'image/ktx2',width:4,height:4,byteLength:64}),/PNG or JPEG/);
});

// ------------------------------------------------------------ thumbnails
test('thumbnails are deterministic PNGs with the requested dimensions',()=>{
 const first=renderThumbnailPNG(cube(),{width:32,height:32});
 const second=renderThumbnailPNG(cube(),{width:32,height:32});
 assert.equal(digest(first),digest(second));
 assert.deepEqual(Array.from(first.subarray(0,8)),[137,80,78,71,13,10,26,10]);
 const view=new DataView(first.buffer,first.byteOffset);
 assert.equal(view.getUint32(16,false),32);
 assert.equal(view.getUint32(20,false),32);
 const points=renderThumbnailPNG([{x:0,y:0,z:0},{x:1,y:1,z:1}],{width:16,height:16});
 assert.deepEqual(Array.from(points.subarray(0,8)),[137,80,78,71,13,10,26,10]);
 assert.throws(()=>renderThumbnailPNG(cube(),{width:512,height:32}),/range/);
});

// ------------------------------------------------------------ animation
function animatedGltf(){
 const times=new Float32Array([0,1]);
 const values=new Float32Array([0,0,0,1,2,3]);
 const buffer=new Uint8Array(times.byteLength+values.byteLength);
 buffer.set(new Uint8Array(times.buffer),0);
 buffer.set(new Uint8Array(values.buffer),times.byteLength);
 let binary='';for(const b of buffer)binary+=String.fromCharCode(b);
 const base64=Buffer.from(buffer).toString('base64');
 const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'door'}],
  buffers:[{byteLength:buffer.length,uri:'data:application/octet-stream;base64,'+base64}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:8},{buffer:0,byteOffset:8,byteLength:24}],
  accessors:[{bufferView:0,componentType:5126,count:2,type:'SCALAR'},{bufferView:1,componentType:5126,count:2,type:'VEC3'}],
  animations:[{name:'door-slide',samplers:[{input:0,output:1,interpolation:'LINEAR'}],channels:[{sampler:0,target:{node:0,path:'translation'}}]}]};
 return new TextEncoder().encode(JSON.stringify(gltf));
}

test('animation inspection reads bounded LINEAR tracks and refuses foreign interpolation',()=>{
 const tracks=readAnimationTracks(animatedGltf());
 assert.equal(tracks.animations.length,1);
 assert.equal(tracks.animations[0].tracks.length,1);
 const track=tracks.animations[0].tracks[0];
 assert.equal(track.path,'translation');
 assert.equal(track.interpolation,'LINEAR');
 assert.deepEqual(track.times,[0,1]);
 assert.deepEqual(track.values,[0,0,0,1,2,3]);
 const doc=JSON.parse(new TextDecoder().decode(animatedGltf()));
 doc.animations[0].samplers[0].interpolation='CUBICSPLINE';
 assert.throws(()=>readAnimationTracks(new TextEncoder().encode(JSON.stringify(doc))),/LINEAR and STEP/);
 doc.animations[0].samplers[0].interpolation='LINEAR';
 doc.animations[0].channels[0].target.path='weights';
 assert.throws(()=>readAnimationTracks(new TextEncoder().encode(JSON.stringify(doc))),/path/);
 doc.animations[0].channels[0].target.path='translation';
 doc.buffers[0].uri='https://example.com/external.bin';
 assert.throws(()=>readAnimationTracks(new TextEncoder().encode(JSON.stringify(doc))),/External buffers/);
});

// ------------------------------------------------------------ determinism
test('the whole export chain is byte-reproducible',()=>{
 const mesh=cube();
 const a=encodeGlb([mesh],[],{title:'Deterministic',revision:'r1'});
 const b=encodeGlb([mesh],[],{title:'Deterministic',revision:'r1'});
 assert.equal(digest(a),digest(b));
 const objA=encodeObj([optimizeMesh(mesh).mesh]);
 const objB=encodeObj([optimizeMesh(mesh).mesh]);
 assert.equal(objA,objB);
 const stlA=encodeStlBinary([decimateMesh(mesh,{targetRatio:0.5}).mesh]);
 const stlB=encodeStlBinary([decimateMesh(mesh,{targetRatio:0.5}).mesh]);
 assert.equal(digest(stlA),digest(stlB));
});

// ------------------------------------------------------------ LAS 1.4/1.5
const LAS_SCALE=[0.01,0.01,0.005];
const LAS_OFFSET=[500000,4000000,120];
function lasBuffer({minor=4,pdrf=6,recordLength=null,points=[],vlrs=[]}={}){
 const headerSize=minor===5?393:375;
 const recordLengthEffective=recordLength??[30,36,38][pdrf-6];
 const vlrBytes=vlrs.reduce((acc,v)=>acc+54+v.dataLength,0);
 const pointDataOffset=headerSize+vlrBytes;
 const buf=new Uint8Array(pointDataOffset+points.length*recordLengthEffective);
 const dv=new DataView(buf.buffer);
 buf.set([0x4c,0x41,0x53,0x46],0);
 dv.setUint8(24,1);dv.setUint8(25,minor);
 dv.setUint16(94,headerSize,true);
 dv.setUint32(96,pointDataOffset,true);
 dv.setUint32(100,vlrs.length,true);
 dv.setUint8(104,pdrf);
 dv.setUint16(105,recordLengthEffective,true);
 dv.setFloat64(131,LAS_SCALE[0],true);dv.setFloat64(139,LAS_SCALE[1],true);dv.setFloat64(147,LAS_SCALE[2],true);
 dv.setFloat64(155,LAS_OFFSET[0],true);dv.setFloat64(163,LAS_OFFSET[1],true);dv.setFloat64(171,LAS_OFFSET[2],true);
 dv.setBigUint64(247,BigInt(points.length),true);
 let cursor=headerSize;
 for(const v of vlrs){
  buf.set(new TextEncoder().encode(v.userId),cursor+2);
  dv.setUint16(cursor+18,v.recordId??0,true);
  dv.setUint16(cursor+20,v.dataLength,true);
  if(v.dataBytes)buf.set(v.dataBytes,cursor+54);
  cursor+=54+v.dataLength;
 }
 points.forEach((p,i)=>{
  const base=pointDataOffset+i*recordLengthEffective;
  dv.setInt32(base,Math.round((p.x-LAS_OFFSET[0])/LAS_SCALE[0]),true);
  dv.setInt32(base+4,Math.round((p.y-LAS_OFFSET[1])/LAS_SCALE[1]),true);
  dv.setInt32(base+8,Math.round((p.z-LAS_OFFSET[2])/LAS_SCALE[2]),true);
  dv.setUint16(base+12,p.intensity??0,true);
  if(pdrf>=7){dv.setUint16(base+30,p.red??0,true);dv.setUint16(base+32,p.green??0,true);dv.setUint16(base+34,p.blue??0,true);}
 });
 return buf;
}

test('LAS 1.4 PDRF 6 points decode with scale and offset applied',()=>{
 const buf=lasBuffer({points:[
  {x:500000.12,y:4000000.34,z:120.56,intensity:1234},
  {x:500001.0,y:4000002.0,z:121.0,intensity:7},
  {x:499999.99,y:4000000.0,z:119.5,intensity:0},
 ]});
 const parsed=parseLas(buf);
 assert.equal(parsed.format,'las-1.4');
 assert.equal(parsed.pdrf,6);
 assert.equal(parsed.vertexCount,3);
 assert.equal(parsed.colors,null);
 const expected=[{x:500000.12,y:4000000.34,z:120.56},{x:500001,y:4000002,z:121},{x:499999.99,y:4000000,z:119.5}];
 parsed.points.forEach((p,i)=>{
  assert.ok(Math.abs(p.x-expected[i].x)<0.005,'x decoded within half a scale step');
  assert.ok(Math.abs(p.y-expected[i].y)<0.005,'y decoded within half a scale step');
  assert.ok(Math.abs(p.z-expected[i].z)<0.0025,'z decoded within half a scale step');
 });
 assert.equal(parsed.points[0].intensity,1234);
 assert.deepEqual(parsed.declaredProperties,['x','y','z','intensity']);
});

test('LAS 1.5 PDRF 7 points carry normalized RGB',()=>{
 const buf=lasBuffer({minor:5,pdrf:7,points:[
  {x:500000,y:4000000,z:120,red:65535,green:32768,blue:0},
  {x:500000,y:4000001,z:120,red:0,green:0,blue:65535},
 ]});
 const parsed=parseLas(buf);
 assert.equal(parsed.format,'las-1.5');
 assert.equal(parsed.pdrf,7);
 assert.equal(parsed.vertexCount,2);
 assert.equal(parsed.points[0].red,1);
 assert.ok(Math.abs(parsed.points[0].green-32768/65535)<1e-9);
 assert.equal(parsed.points[0].blue,0);
 assert.equal(parsed.points[1].blue,1);
 assert.deepEqual(parsed.declaredProperties,['x','y','z','intensity','red','green','blue']);
});

test('LAS refusals fail closed: signature, legacy version, PDRF, record length, header size, truncation',()=>{
 const good=lasBuffer({points:[{x:500000,y:4000000,z:120,intensity:1}]});
 const badSignature=Uint8Array.from(good);badSignature[0]=0x4b;
 assert.throws(()=>parseLas(badSignature),/LASF signature/);
 assert.throws(()=>parseLas(lasBuffer({minor:2,points:[{x:500000,y:4000000,z:120}]})),/Only LAS 1\.4 and 1\.5/);
 assert.throws(()=>parseLas(lasBuffer({pdrf:1,recordLength:29,points:[{x:500000,y:4000000,z:120}]})),/point data record format 1 is refused/);
 assert.throws(()=>parseLas(lasBuffer({pdrf:6,recordLength:20,points:[{x:500000,y:4000000,z:120}]})),/shorter than the PDRF 6 minimum/);
 const wrongHeader=Uint8Array.from(good);new DataView(wrongHeader.buffer).setUint16(94,376,true);
 assert.throws(()=>parseLas(wrongHeader),/only the published 375\/393-byte layouts/);
 const truncated=good.subarray(0,good.byteLength-5);
 assert.throws(()=>parseLas(truncated),/point data range is inconsistent/);
});

test('LAS refuses LASzip compression via the laszip VLR user id',()=>{
 const buf=lasBuffer({points:[{x:500000,y:4000000,z:120}],vlrs:[{userId:'laszip',recordId:0,dataLength:4,dataBytes:new Uint8Array([1,2,3,4])}]});
 assert.throws(()=>parseLas(buf),/LASzip-compressed/);
 // A non-laszip VLR is skipped and the points still decode.
 const ok=lasBuffer({points:[{x:500000,y:4000000,z:120,intensity:9}],vlrs:[{userId:'ZARC',recordId:7,dataLength:8,dataBytes:new Uint8Array(8)}]});
 const parsed=parseLas(ok);
 assert.equal(parsed.vertexCount,1);
 assert.equal(parsed.points[0].intensity,9);
});

// ------------------------------------------------------------ PCD 0.7
const PCD_RGB=0xff7f00; // packed 0xRRGGBB: red 255, green 127, blue 0
function pcdHeader({encoding='ascii',fields=['x','y','z','rgb','intensity'],points=3}={}){
 const typeOf=f=>f==='rgb'?'U':(f==='intensity'?'I':'F');
 return [
  '# PCD 0.7 fixture',
  'VERSION 0.7',
  'FIELDS '+fields.join(' '),
  'SIZE '+fields.map(()=>'4').join(' '),
  'TYPE '+fields.map(typeOf).join(' '),
  'COUNT '+fields.map(()=>'1').join(' '),
  'WIDTH '+points,
  'HEIGHT 1',
  'VIEWPOINT 0 0 0 1 0 0 0',
  'POINTS '+points,
  'DATA '+encoding,
 ].join('\n');
}

test('PCD 0.7 ASCII points decode with packed rgb split into channels',()=>{
 const rows=[
  '0.5 1.5 2.5 '+PCD_RGB+' 100',
  '-1 2 3 '+PCD_RGB+' -5',
  '0 0 0 0 0',
 ];
 const text=pcdHeader({encoding:'ascii'})+'\n'+rows.join('\n')+'\n';
 const parsed=parsePcd(new TextEncoder().encode(text));
 assert.equal(parsed.format,'pcd-0.7');
 assert.equal(parsed.vertexCount,3);
 assert.deepEqual(parsed.points[0],{x:0.5,y:1.5,z:2.5,red:1,green:127/255,blue:0});
 assert.deepEqual(parsed.points[1],{x:-1,y:2,z:3,red:1,green:127/255,blue:0});
 assert.deepEqual(parsed.points[2],{x:0,y:0,z:0,red:0,green:0,blue:0});
 assert.equal(parsed.colors.length,3);
 assert.deepEqual(parsed.declaredProperties,['x','y','z','rgb','intensity']);
});

test('PCD 0.7 binary points decode little-endian from the byte offset after the header',()=>{
 const headerText=pcdHeader({encoding:'binary',points:2});
 const stride=20;
 const data=new Uint8Array(stride*2);
 const dv=new DataView(data.buffer);
 // point 0: x 1.25 y -2.5 z 3.75 rgb 0xff7f0000 intensity 42
 dv.setFloat32(0,1.25,true);dv.setFloat32(4,-2.5,true);dv.setFloat32(8,3.75,true);
 dv.setUint32(12,PCD_RGB,true);dv.setInt32(16,42,true);
 // point 1: all zero fields
 const headerBytes=new TextEncoder().encode(headerText+'\n');
 const buf=new Uint8Array(headerBytes.length+data.length);
 buf.set(headerBytes,0);buf.set(data,headerBytes.length);
 const parsed=parsePcd(buf);
 assert.equal(parsed.vertexCount,2);
 assert.deepEqual(parsed.points[0],{x:1.25,y:-2.5,z:3.75,red:1,green:127/255,blue:0});
 assert.deepEqual(parsed.points[1],{x:0,y:0,z:0,red:0,green:0,blue:0});
});

test('PCD refusals fail closed: binary_compressed, missing z, POINTS mismatch, truncated body, wrong version',()=>{
 assert.throws(()=>parsePcd(new TextEncoder().encode(pcdHeader({encoding:'binary_compressed'})+'\n')),/binary_compressed/);
 assert.throws(()=>parsePcd(new TextEncoder().encode(pcdHeader({fields:['x','y','rgb'],points:1})+'\n1 2 '+PCD_RGB)),/lacks the required z field/);
 const mismatch=pcdHeader({encoding:'ascii',points:2}).replace('POINTS 2','POINTS 3');
 assert.throws(()=>parsePcd(new TextEncoder().encode(mismatch+'\n1 2 3 0 0')),/POINTS does not match/);
 const truncated=pcdHeader({encoding:'ascii',points:2})+'\n1 2 3 0 0';
 assert.throws(()=>parsePcd(new TextEncoder().encode(truncated)),/Truncated ASCII PCD body/);
 assert.throws(()=>parsePcd(new TextEncoder().encode('VERSION 0.6\nFIELDS x y z\nDATA ascii\n')),/Only PCD version 0\.7/);
});

// ------------------------------------------------------------ blob store
test('the blob store content-addresses identical blobs and groups duplicate identities',()=>{
 const store=createBlobStore();
 const first=new Uint8Array([1,2,3,4,5]);
 const copy=new Uint8Array([1,2,3,4,5]);
 const other=new Uint8Array([9,9,9]);
 const a=store.put('asset-a',first);
 const b=store.put('asset-b',copy);
 const c=store.put('asset-c',other);
 assert.equal(a.digest,b.digest);
 assert.notEqual(a.digest,c.digest);
 assert.equal(b.contentNew,false,'the copy did not store a second blob');
 assert.equal(store.stats().blobs,2);
 assert.equal(store.stats().deduplicatedBytes,first.byteLength);
 const groups=store.duplicates();
 assert.equal(groups.length,1);
 assert.deepEqual([...groups[0].assetIds],['asset-a','asset-b']);
 // Identity re-pointing to different content is reported, not silent.
 const moved=store.put('asset-a',other);
 assert.equal(moved.identityChanged,true);
 assert.equal(store.get('asset-a').bytes.length,3);
 assert.deepEqual([...store.get('asset-c').bytes],[9,9,9]);
});

test('blob removal physically releases the blob only when unreferenced',()=>{
 const store=createBlobStore();
 const shared=new Uint8Array([7,7,7]);
 store.put('one',shared);
 store.put('two',shared);
 assert.equal(store.blobCount(),1);
 assert.equal(store.remove('one').released,false,'two still references the blob');
 assert.equal(store.blobCount(),1);
 assert.equal(store.remove('two').released,true);
 assert.equal(store.blobCount(),0);
 assert.throws(()=>store.remove('two'),/Unknown blob asset/);
});

test('blob diff reports prefix, suffix and changed bytes deterministically',()=>{
 const store=createBlobStore();
 store.put('base',new Uint8Array([1,2,3,4,5,6,7,8]));
 store.put('same',new Uint8Array([1,2,3,4,5,6,7,8]));
 store.put('edit',new Uint8Array([1,2,3,9,9,6,7,8]));
 store.put('long',new Uint8Array([1,2,3,4,5,6,7,8,9]));
 const same=store.diff('base','same');
 assert.equal(same.equal,true);
 assert.equal(same.changedBytes,0);
 const edit=store.diff('base','edit');
 assert.equal(edit.equal,false);
 assert.equal(edit.prefixBytes,3);
 assert.equal(edit.suffixBytes,3);
 assert.equal(edit.changedBytes,2);
 const long=store.diff('base','long');
 assert.equal(long.changedBytes,1);
 assert.throws(()=>store.diff('base','ghost'),/Unknown blob asset/);
});

test('blob store refusals fail closed on bad inputs and budgets',()=>{
 const store=createBlobStore({maxBlobs:2,maxBlobBytes:4});
 assert.throws(()=>store.put('asset-x','not bytes'),/raw bytes/);
 assert.throws(()=>store.put('asset-x',new Uint8Array(0)),/outside the admitted budget/);
 assert.throws(()=>store.put('asset-x',new Uint8Array(5)),/outside the admitted budget/);
 assert.throws(()=>store.put('bad id!',new Uint8Array([1])),/identifier/);
 store.put('a1',new Uint8Array([1]));
 store.put('a2',new Uint8Array([2]));
 assert.throws(()=>store.put('a3',new Uint8Array([3])),/budget exhausted/);
 // Overwriting an existing identity is still admitted at budget.
 store.put('a1',new Uint8Array([1,2]));
 assert.equal(store.count(),2);
 assert.throws(()=>createBlobStore({maxBlobs:0}),/Invalid blob budget/);
 assert.throws(()=>createBlobStore({maxBlobBytes:BLOB_LIMITS.maxBlobBytes+1}),/Invalid blob byte budget/);
});

// ------------------------------------------------------------ point-cloud processing (S40-10)
const gridCloud=(step=0.5,n=6)=>{
 const points=[];
 for(let i=0;i<n;i++)for(let j=0;j<n;j++)for(let k=0;k<n;k++)points.push({x:i*step,y:j*step,z:k*step,intensity:(i*31+j*7+k*3)%65536});
 return points;};

test('statistical outlier denoising removes injected far points and keeps the cluster',()=>{
 const base=gridCloud();
 const noisy=[...base,{x:50,y:50,z:50,intensity:1},{x:-40,y:50,z:50,intensity:2}];
 const result=denoisePointCloud({points:noisy,k:6,sigma:3});
 assert.equal(result.removedCount,2);
 assert.deepEqual(result.removedIndices,[base.length,base.length+1]);
 assert.equal(result.vertexCount,base.length);
 assert.ok(result.threshold>=0&&Number.isFinite(result.meanDistance));
 assert.match(result.basis,/statistical outlier removal/);
 // Deterministic: the same input yields the same kept set.
 const again=denoisePointCloud({points:noisy,k:6,sigma:3});
 assert.deepEqual(again.points,result.points);
});

test('denoising refuses degenerate clouds and invalid budgets',()=>{
 assert.throws(()=>denoisePointCloud({points:[]}),/outside the admitted budget/);
 assert.throws(()=>denoisePointCloud({points:[{x:0,y:0,z:'nan'}]}),/finite x\/y\/z/);
 assert.throws(()=>denoisePointCloud({points:gridCloud(0.5,2),k:8}),/at least k\+1/);
 assert.throws(()=>denoisePointCloud({points:gridCloud(),k:0}),/Invalid neighbour count/);
 assert.throws(()=>denoisePointCloud({points:gridCloud(),sigma:99}),/Invalid denoise sigma/);
});

test('ICP registration recovers a known rigid transform and converges',()=>{
 const target=gridCloud(0.5,7);
 // A small known perturbation about the cloud centre stays inside the ICP capture
 // range: 2 degrees about Z plus a short translation.
 const angle=2*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
 const centre=[1.5,1.5,1.5],shift=[0.05,-0.04,0.03];
 const source=target.map(p=>{
  const dx=p.x-centre[0],dy=p.y-centre[1];
  const x=cos*dx-sin*dy+centre[0],y=sin*dx+cos*dy+centre[1],z=p.z;
  return {x:x+shift[0],y:y+shift[1],z:z+shift[2],intensity:p.intensity};});
 const result=registerPointClouds({source,target,maxIterations:48,tolerance:1e-7,correspondenceDistance:0.45});
 assert.equal(result.converged,true);
 assert.ok(result.iterations>=1&&result.iterations<=48);
 assert.ok(result.rmsResidual<0.01,'residual after registration: '+result.rmsResidual);
 // Every registered point must land within a small epsilon of its target partner.
 let worst=0;
 for(const p of result.points){
  let best=Infinity;
  for(const q of target){const d=Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);if(d<best)best=d;}
  worst=Math.max(worst,best);
 }
 assert.ok(worst<0.02,'worst nearest-target distance: '+worst);
 const [w,x,y,z]=result.transform.quaternion;
 assert.ok(Math.abs(Math.hypot(w,x,y,z)-1)<1e-9,'unit quaternion');
 // The recovered rotation must equal the inverse of the applied rotation (about Z by -angle).
 const expected=[[cos,sin,0],[-sin,cos,0],[0,0,1]];
 result.transform.matrix.forEach((row,r)=>row.forEach((v,c)=>assert.ok(Math.abs(v-expected[r][c])<1e-6,'matrix entry '+r+','+c)));
 assert.match(result.basis,/ICP/);
});

test('ICP registration refuses non-overlapping clouds and invalid budgets',()=>{
 const target=gridCloud(0.5,4);
 const far=target.map(p=>({x:p.x+100,y:p.y,z:p.z}));
 assert.throws(()=>registerPointClouds({source:far,target,correspondenceDistance:1}),/fewer than three correspondences/);
 assert.throws(()=>registerPointClouds({source:target,target,maxIterations:0}),/Invalid ICP iteration budget/);
 assert.throws(()=>registerPointClouds({source:target,target,correspondenceDistance:-1}),/Invalid correspondence distance/);
});

test('ZPC1 compression round-trips within the declared quantisation step',()=>{
 const points=gridCloud(0.5,6);
 const compressed=compressPointCloud({points,bits:12,includeIntensity:true});
 assert.equal(compressed.format,'zpc-1');
 assert.equal(compressed.vertexCount,points.length);
 assert.ok(compressed.byteLength===compressed.bytes.byteLength);
 const decompressed=decompressPointCloud(compressed.bytes);
 assert.equal(decompressed.vertexCount,points.length);
 const step=compressed.quantisationStep;
 points.forEach((p,i)=>{
  const q=decompressed.points[i];
  assert.ok(Math.abs(q.x-p.x)<=step[0]+1e-9,'x error');
  assert.ok(Math.abs(q.y-p.y)<=step[1]+1e-9,'y error');
  assert.ok(Math.abs(q.z-p.z)<=step[2]+1e-9,'z error');
  assert.equal(q.intensity,p.intensity,'intensity is a lossless uint16 channel');
 });
 // Deterministic byte layout: the same cloud compresses to identical bytes.
 const again=compressPointCloud({points,bits:12,includeIntensity:true});
 assert.deepEqual(Array.from(again.bytes),Array.from(compressed.bytes));
 // Lower bit depth trades precision for size, monotonically.
 const coarse=compressPointCloud({points,bits:6,includeIntensity:false});
 assert.ok(coarse.byteLength<compressed.byteLength);
});

test('ZPC1 decompression refuses malformed payloads fail-closed',()=>{
 const compressed=compressPointCloud({points:gridCloud(0.5,4),bits:8});
 assert.throws(()=>decompressPointCloud(new Uint8Array(10)),/full ZPC1 header/);
 const broken=compressed.bytes.slice();broken[0]=0x5a;broken[1]=0x00;
 assert.throws(()=>decompressPointCloud(broken),/Not a ZPC1/);
 const badVersion=compressed.bytes.slice();badVersion[4]=2;
 assert.throws(()=>decompressPointCloud(badVersion),/Unsupported ZPC1 version/);
 const truncated=compressed.bytes.slice(0,compressed.bytes.byteLength-4);
 assert.throws(()=>decompressPointCloud(truncated),/Truncated ZPC1 body/);
 assert.throws(()=>compressPointCloud({points:[{x:0,y:0,z:0}],bits:3}),/Invalid quantisation bit depth/);
 assert.ok(POINT_CLOUD_LIMITS.quantisationBits[0]===4&&POINT_CLOUD_LIMITS.quantisationBits[1]===16);
});
