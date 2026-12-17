// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Rebuild or compare the checked-in authored GLB assets. No external content. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {encodeReferenceGlb,VEHICLE_KINDS} from '../lab/vehicle-geometry.mjs';
import {parseAsset} from '../lab/gltf.mjs';
const root=new URL('../',import.meta.url),dir=new URL('examples/reference-vehicles/',root),manifest=JSON.parse(readFileSync(new URL('manifest.json',dir),'utf8'));
const write=process.argv.includes('--write');
if(write)mkdirSync(fileURLToPath(dir),{recursive:true});
for(const kind of VEHICLE_KINDS){
 const entry=manifest.assets.find(a=>a.kind===kind);assert.ok(entry);
 const bytes=encodeReferenceGlb(kind),actual=createHash('sha256').update(bytes).digest('hex'),asset=parseAsset(bytes);
 assert.equal(actual,entry.sha256,kind+' digest; update provenance under review if geometry changes');
 assert.equal(bytes.length,entry.bytes);assert.equal(asset.triangles,entry.triangles);assert.equal(asset.meshes.length,entry.components);
 const file=new URL(entry.path,root);if(write)writeFileSync(file,bytes);else assert.deepEqual(readFileSync(file),Buffer.from(bytes),kind+' checked-in bytes');
 console.log(kind,bytes.length,actual);
}
