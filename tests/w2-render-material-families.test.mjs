// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-CLOSURE §5 (S05-34): distinct material families authored on the validated W4 kernels,
// verified against the installed Babylon.js 7.54.3 NullEngine. Every family is procedurally
// authored; no scanned assets and no measured material data are claimed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;

const {MATERIAL_FAMILY_IDS,MATERIAL_FAMILY_PROFILES,describeMaterialFamilies,createMaterialFamily}=
 await import('../lab/w2-render-material-families.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);

test('every family is authored, bounded and honestly labelled',()=>{
 assert.deepEqual([...MATERIAL_FAMILY_IDS],['leather','fabric','plastics','rubber','carbon-fibre','metals']);
 for(const id of MATERIAL_FAMILY_IDS){
  const profile=MATERIAL_FAMILY_PROFILES[id];
  assert.ok(profile,'profile exists for '+id);
  assert.equal(profile.measured,undefined,'no measured-data claim');
  assert.match(profile.note,/approximation/,'each family states its approximation nature');
  assert.ok(profile.metallic>=0&&profile.metallic<=1&&profile.roughness>=0&&profile.roughness<=1);
 }
 const described=describeMaterialFamilies();
 assert.equal(Object.keys(described).length,MATERIAL_FAMILY_IDS.length);
 for(const id of MATERIAL_FAMILY_IDS){
  assert.equal(described[id].authored,true);
  assert.equal(described[id].measured,false);
 }
});

test('each family constructs a real engine material with its kernel configuration',()=>{
 for(const id of MATERIAL_FAMILY_IDS){
  const result=createMaterialFamily(B,scene,{family:id});
  assert.equal(result.family,id);
  assert.ok(result.material&&typeof result.material.getClassName==='function');
  assert.equal(result.material.getClassName(),'PBRMaterial');
  assert.match(result.authoring,/no scanned assets, no measured material data/);
  assert.equal(result.transparency.mode,'opaque');
  if(id==='carbon-fibre'){
   assert.equal(result.anisotropy.enabled,true,'carbon fibre carries the anisotropic weave lobe');
   assert.equal(result.parallax.enabled,true,'carbon fibre carries parallax in place of a weave normal map');
   assert.equal(result.parallax.occlusion,false,'occlusion parallax is refused without a compatible normal map');
  }else{
   assert.equal(result.anisotropy,null);
   assert.equal(result.parallax,null);
  }
  if(id==='leather'||id==='fabric'){
   assert.ok(result.material.sheen.isEnabled===true,id+' carries a sheen lobe');
   assert.ok(result.state.sheenIntensity>0);
  }
  result.material.dispose();
 }
});

test('unknown families and invalid overrides are refused',()=>{
 assert.throws(()=>createMaterialFamily(B,scene,{family:'gold'}),/Unknown material family/);
 assert.throws(()=>createMaterialFamily(B,scene,{family:'metals',albedoOverride:[.5,.5]}),/Invalid albedo colour/);
 assert.throws(()=>createMaterialFamily(B,null,{family:'metals'}),/Scene is required/);
});

engine.dispose();