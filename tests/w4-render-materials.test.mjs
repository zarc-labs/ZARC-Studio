// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W4-RENDER §5: metallic-roughness PBR / IBL material kernels against the installed
// Babylon.js 7.54.3 NullEngine. Every coefficient is validated and read back; environment
// lighting must be honestly labelled a probe/HDRI approximation and never claim GI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

class StubContext{
 constructor(){this.canvas=null;}
 createRadialGradient(){return {addColorStop(){}};}
 createLinearGradient(){return {addColorStop(){}};}
 createPattern(){return null;}
 createImageData(w=1,h=1){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};}
 getImageData(x=0,y=0,w=1,h=1){return this.createImageData(w,h);}
 putImageData(){}
 clearRect(){}fillRect(){}drawImage(){}fillText(){}measureText(){return {width:0};}
}
class StubCanvas{
 constructor(w,h){this.width=w||1;this.height=h||1;this.style={};this._ctx=new StubContext();this._ctx.canvas=this;}
 getContext(){return this._ctx;}
}
globalThis.OffscreenCanvas=StubCanvas;

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;
const {MATERIAL_TRANSPARENCY_MODES,resolveTransparencyMode,describeMaterialSupport,configureTransparency,
 createMetallicRoughnessMaterial,configureIBL,configureParallax,configureAnisotropy}=await import('../lab/w4-render-materials.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);
const camera=new B.FreeCamera('materials cam',new B.Vector3(0,2,-8),scene);
scene.activeCamera=camera;

test('per-material capability matrix is probed from the real material object',()=>{
 assert.throws(()=>describeMaterialSupport(B,null),/Material is required/);
 const standard=new B.StandardMaterial('std',scene);
 assert.throws(()=>describeMaterialSupport(B,standard),/PBRMaterial is required/);
 const pbr=new B.PBRMaterial('matrix probe',scene);
 const matrix=describeMaterialSupport(B,pbr);
 assert.equal(matrix.workflow,'metallic-roughness');
 assert.match(matrix.authoring,/no scanned material assets/);
 assert.equal(matrix.clearCoat.supported,true);
 assert.equal(matrix.sheen.supported,true);
 assert.equal(matrix.anisotropy.supported,true);
 assert.equal(matrix.subSurface.supported,true);
 assert.equal(matrix.parallax.supported,true);
 assert.equal(matrix.transparency.supported,true);
 assert.equal(matrix.environment.supported,true);
 assert.match(matrix.clearCoat.note,/flip-flop|multi-lobe/i);
});

test('metallic-roughness material creation validates every coefficient',()=>{
 assert.throws(()=>createMetallicRoughnessMaterial(B,null),/Scene is required/);
 const made=createMetallicRoughnessMaterial(B,scene,{name:'w4 body',albedoColor:[.2,.4,.8],metallic:.65,roughness:.28,
  emissiveColor:[0,0,0],alpha:1,transparency:'opaque',environmentIntensity:1.2});
 assert.ok(made.material instanceof B.PBRMaterial);
 assert.equal(made.material.name,'w4 body');
 assert.equal(made.material.metallic,.65);
 assert.equal(made.material.roughness,.28);
 assert.equal(made.state.environmentIntensity,1.2);
 assert.equal(made.workflow,'metallic-roughness');
 assert.match(made.authoring,/no scanned material assets/);
 assert.throws(()=>createMetallicRoughnessMaterial(B,scene,{metallic:2}),/Invalid metallic/);
 assert.throws(()=>createMetallicRoughnessMaterial(B,scene,{roughness:-1}),/Invalid roughness/);
 assert.throws(()=>createMetallicRoughnessMaterial(B,scene,{albedoColor:[2]}),/Invalid albedo colour/);
 assert.throws(()=>createMetallicRoughnessMaterial(B,scene,{alpha:3}),/Invalid alpha/);
 assert.throws(()=>createMetallicRoughnessMaterial(B,scene,{environmentIntensity:9}),/Invalid environment intensity/);
 assert.throws(()=>createMetallicRoughnessMaterial(B,scene,{transparency:'nope'}),/Unknown transparency mode/);
});

test('transparency modes map onto the engine PBRMATERIAL constants and validate bounds',()=>{
 assert.deepEqual(MATERIAL_TRANSPARENCY_MODES,['opaque','alphaTest','alphaBlend','alphaTestAndBlend']);
 const pbr=new B.PBRMaterial('transparency probe',scene);
 assert.equal(resolveTransparencyMode(B,'opaque'),B.PBRMaterial.PBRMATERIAL_OPAQUE);
 assert.equal(resolveTransparencyMode(B,'alphaBlend'),B.PBRMaterial.PBRMATERIAL_ALPHABLEND);
 assert.throws(()=>resolveTransparencyMode(B,'nope'),/Unknown transparency mode/);
 const state=configureTransparency(B,pbr,{mode:'alphaBlend',alpha:.4});
 assert.equal(pbr.transparencyMode,B.PBRMaterial.PBRMATERIAL_ALPHABLEND);
 assert.equal(state.mode,'alphaBlend');
 assert.match(state.note,/no sorted transparency claim/);
 const tested=configureTransparency(B,pbr,{mode:'alphaTest',alphaCutOff:.3});
 assert.equal(pbr.alphaCutOff,.3);
 assert.equal(tested.mode,'alphaTest');
 assert.throws(()=>configureTransparency(B,pbr,{alphaCutOff:2}),/Invalid alpha cutoff/);
 assert.throws(()=>configureTransparency(B,pbr,{alpha:-1}),/Invalid alpha/);
});

test('IBL configuration binds a caller-constructed environment texture and refuses to fabricate one',()=>{
 assert.throws(()=>configureIBL(B,scene,{intensity:9}),/Invalid environment intensity/);
 // No texture anywhere: the kernel must refuse rather than invent an environment.
 scene.environmentTexture=null;
 assert.throws(()=>configureIBL(B,scene,{intensity:1}),/environment texture is required/);
 // A structurally valid caller texture is bound; the state stays an honest approximation.
 const texture={getClassName:()=>'Texture',isCube:true};
 const material=new B.PBRMaterial('ibl probe',scene);
 const state=configureIBL(B,scene,{environmentTexture:texture,intensity:1.5,material});
 assert.equal(scene.environmentTexture,texture);
 assert.equal(material.environmentIntensity,1.5);
 assert.equal(state.mode,'environment-probe-approximation');
 assert.match(state.note,/not real-time global illumination/);
 assert.equal(state.globalIllumination.operational,false);
 assert.match(state.globalIllumination.reason,/no GI implementation/);
 // Falls back to the scene environment when no texture is supplied.
 scene.environmentTexture=texture;
 const fallback=configureIBL(B,scene,{intensity:1});
 assert.equal(fallback.textureBound,true);
 scene.environmentTexture=null;
});

test('parallax and anisotropy configuration wire engine-native PBR lobes with bounds',()=>{
 const pbr=new B.PBRMaterial('lobe probe',scene);
 const parallax=configureParallax(B,pbr,{enabled:true,occlusion:true,scaleBias:[.03,.02]});
 assert.equal(pbr.useParallax,true);
 assert.equal(pbr.useParallaxOcclusion,true);
 assert.equal(pbr.parallaxScaleBias.x,.03);
 assert.equal(pbr.parallaxScaleBias.y,.02);
 assert.match(parallax.note,/compatible normal map/);
 const plain=configureParallax(B,pbr,{enabled:true,occlusion:false});
 assert.equal(pbr.useParallaxOcclusion,false,'occlusion off when not requested');
 assert.throws(()=>configureParallax(B,pbr,{scaleBias:[2,0]}),/Invalid parallax scaleBias/);
 assert.throws(()=>configureParallax(B,pbr,{enabled:'yes'}),/Invalid parallax enabled flag/);
 const aniso=configureAnisotropy(B,pbr,{enabled:true,intensity:.7});
 assert.equal(pbr.anisotropy.isEnabled,true);
 assert.equal(pbr.anisotropy.intensity,.7);
 assert.match(aniso.note,/texture-driven/);
 assert.throws(()=>configureAnisotropy(B,pbr,{intensity:5}),/Invalid anisotropy intensity/);
 assert.throws(()=>configureAnisotropy(B,pbr,{enabled:1}),/Invalid anisotropy enabled flag/);
 scene.render();
});