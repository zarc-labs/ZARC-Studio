// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W3-ASSETS pipeline demonstration (mission §40). Runs the bounded,
// deterministic asset pipeline over the repository-authored reference GLBs and
// writes a reproducible report, thumbnails and interchange exports to an
// explicit output directory. No network, no wall-clock values, no random
// source: running twice over identical inputs produces identical bytes.
//
// Usage: node tools/w3-assets-pipeline.mjs --out DIR [--kinds EV,ICE,Hybrid,Commercial]
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseAsset} from '../lab/gltf.mjs';
import {
 inspectMesh,optimizeMesh,buildLod,buildCollisionProxy,convertCoordinates,convertUnits,
 encodeObj,encodeStlBinary,encodePlyAscii,renderThumbnailPNG,
 buildAssetMetadata,createAssetRegistry,registerAsset,validateAssetRegistry,deduplicateAssets,
 readAnimationTracks,pipelineLimits,
} from '../lab/w3-assets-pipeline.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const argv=process.argv.slice(2);
const outIndex=argv.indexOf('--out');
if(outIndex<0||!argv[outIndex+1]){console.error('usage: node tools/w3-assets-pipeline.mjs --out DIR');process.exit(2);}
const outDir=path.resolve(argv[outIndex+1]);
const kindsIndex=argv.indexOf('--kinds');
const kinds=kindsIndex>=0&&argv[kindsIndex+1]?argv[kindsIndex+1].split(',').map(s=>s.trim()).filter(Boolean):['EV','ICE','Hybrid','Commercial'];
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

mkdirSync(outDir,{recursive:true});
mkdirSync(path.join(outDir,'thumbnails'),{recursive:true});
mkdirSync(path.join(outDir,'interchange'),{recursive:true});

const manifest=JSON.parse(readFileSync(path.join(root,'examples/reference-vehicles/manifest.json'),'utf8'));
const registry=createAssetRegistry();
const report={schema:'studio.w3-assets-report/1',generatedBy:'tools/w3-assets-pipeline.mjs',deterministic:true,assets:[],limitations:[
 'FBX, USD, STEP and IGES are not admitted: they require proprietary or external CAD toolchains absent from this repository.',
 'Point clouds are admitted through PLY only; LAS/LAZ/PCD are not supported.',
 'Textures are admitted as embedded PNG/JPEG declarations only; no texture re-encoding or KTX2 transcode exists here.',
 'Collision proxies are AABB plus convex hull; concave decomposition is not provided.',
 'LOD uses cumulative grid vertex clustering; no quadric edge-collapse.',
 'Licence strings are caller-declared metadata; licenseVerified is always false.',
]};

for(const entry of manifest.assets){
 if(!kinds.includes(entry.kind))continue;
 const file=path.join(root,entry.path);
 const bytes=new Uint8Array(readFileSync(file));
 const actualSha=sha256(bytes);
 if(actualSha!==entry.sha256)throw new Error(entry.kind+' digest drift: '+actualSha);
 const parsed=parseAsset(bytes);
 const metadata=buildAssetMetadata({title:'ZARC '+entry.kind+' reference',revision:'reference-glb/3',units:'m',origin:'procedural',license:'Apache-2.0',source:'lab/vehicle-geometry.mjs::encodeReferenceGlb',sha256:actualSha});
 registerAsset(registry,{id:'reference-'+entry.kind,metadata});
 const ranked=parsed.meshes.map((mesh,index)=>({index,triangles:mesh.indices.length/3})).sort((a,b)=>b.triangles-a.triangles||a.index-b.index);
 const processed=[];
 for(const {index} of ranked.slice(0,3)){
  const mesh=parsed.meshes[index];
  const inspection=inspectMesh(mesh);
  const optimized=optimizeMesh(mesh);
  let lodTriangles=null,lodNote=null;
  try{lodTriangles=buildLod(optimized.mesh,{ratios:[0.5,0.25]}).levels.map(level=>level.triangles);}
  catch(e){lodNote=String(e?.message??e).slice(0,200);}
  const collision=buildCollisionProxy(optimized.mesh);
  const zUp=convertCoordinates(optimized.mesh,{from:'y-up',to:'z-up'});
  const millimetres=convertUnits(optimized.mesh,{from:'m',to:'mm'});
  const thumb=renderThumbnailPNG(optimized.mesh,{width:128,height:128});
  const thumbPath=path.join(outDir,'thumbnails',entry.kind+'-mesh-'+index+'.png');
  writeFileSync(thumbPath,thumb);
  processed.push({meshIndex:index,inspection,optimized:{welded:optimized.report.welded,degenerateRemoved:optimized.report.degenerateRemoved,triangles:optimized.report.triangles},lodTriangles,lodNote,collision:{aabb:collision.aabb,convexHullTriangles:collision.convexHull?collision.convexHull.triangles:null,reason:collision.reason},coordinateConversion:'y-up -> z-up applied',unitConversion:'m -> mm applied',thumbnail:{path:path.relative(outDir,thumbPath).replaceAll('\\','/'),sha256:sha256(thumb),bytes:thumb.length}});
 }
 // Interchange exports for the densest mesh: OBJ text, binary STL, ASCII PLY.
 const dense=parsed.meshes[ranked[0].index];
 const interchange={
  obj:encodeObj([dense]).length,
  stlBinaryBytes:encodeStlBinary([dense]).length,
  plyAsciiBytes:encodePlyAscii(dense).length,
 };
 writeFileSync(path.join(outDir,'interchange',entry.kind+'.obj'),encodeObj([dense]));
 writeFileSync(path.join(outDir,'interchange',entry.kind+'.stl'),encodeStlBinary([dense]));
 writeFileSync(path.join(outDir,'interchange',entry.kind+'.ply'),encodePlyAscii(dense));
 // Animation inspection: reference GLBs carry no animations; report honestly.
 const animation=readAnimationTracks(bytes);
 report.assets.push({kind:entry.kind,path:entry.path,sha256:actualSha,bytes:bytes.length,triangles:parsed.triangles,meshes:parsed.meshes.length,animations:animation.animations.length,processed,interchange});
 console.log(entry.kind,'triangles',parsed.triangles,'meshes',parsed.meshes.length,'animations',animation.animations.length);
}

const validation=validateAssetRegistry(registry);
const dedupe=deduplicateAssets(registry);
report.registry={assets:registry.assets.length,valid:validation.valid,errors:validation.errors,duplicates:dedupe.duplicates.length,unique:dedupe.unique};
const text=JSON.stringify(report,null,2)+'\n';
writeFileSync(path.join(outDir,'report.json'),text);
console.log('report sha256',sha256(new TextEncoder().encode(text)));
if(!validation.valid){console.error('registry validation failed:',validation.errors);process.exit(1);}