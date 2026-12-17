// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// R1 closure (missions S05-34 material families and S05-33 paint lobe composition): authored
// family presets and the automotive paint stack kernel, exercised against the installed
// Babylon.js 7.54.3 on NullEngine with full read-back. Every preset is a procedurally authored
// approximation; no scanned assets or measured BRDF data are claimed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

class StubContext{
 constructor(){this.canvas=null;this.fillStyle='';this.strokeStyle='';this.globalAlpha=1;this.globalCompositeOperation='source-over';
  this.font='';this.textAlign='start';this.textBaseline='alphabetic';this.lineWidth=1;this.filter='none';}
 createRadialGradient(){return {addColorStop(){}};}
 createLinearGradient(){return {addColorStop(){}};}
 createPattern(){return null;}
 createImageData(w=1,h=1){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};}
 getImageData(x=0,y=0,w=1,h=1){return this.createImageData(w,h);}
 putImageData(){}
 clearRect(){}fillRect(){}strokeRect(){}beginPath(){}closePath(){}moveTo(){}lineTo(){}arc(){}ellipse(){}
 rect(){}fill(){}stroke(){}clip(){}save(){}restore(){}translate(){}rotate(){}scale(){}transform(){}setTransform(){}
 resetTransform(){}drawImage(){}fillText(){}strokeText(){}quadraticCurveTo(){}bezierCurveTo(){}measureText(){return {width:0};}
}
class StubCanvas{
 constructor(w,h){this.width=w||1;this.height=h||1;this.style={};this._ctx=new StubContext();this._ctx.canvas=this;}
 getContext(){return this._ctx;}
}
globalThis.OffscreenCanvas=StubCanvas;

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;
const {MATERIAL_FAMILIES,MATERIAL_FAMILY_IDS,createMaterialFamily,configureAutomotivePaintStack,resolveTransparencyMode}=await import('../lab/w4-render-materials.mjs');

test('every admitted material family constructs on NullEngine with honest presets and read-back',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 assert.deepEqual([...MATERIAL_FAMILY_IDS],['leather','fabric','plastic','rubber','carbon-fibre','metal','glass']);
 for(const family of MATERIAL_FAMILY_IDS){
  const entry=createMaterialFamily(B,scene,{family});
  assert.equal(entry.family,family);
  assert.ok(entry.material instanceof B.PBRMaterial);
  assert.match(entry.authoring,/no scanned material assets, no measured material data/);
  assert.equal(entry.material.metallic,entry.state.metallic,'engine read-back matches the preset');
  assert.equal(entry.material.roughness,entry.state.roughness);
  // Families that claim lobes must have them enabled on the real material.
  if(entry.state.sheen)assert.equal(entry.material.sheen.isEnabled,true,family+' sheen lobe is enabled');
  if(entry.state.clearCoat)assert.equal(entry.material.clearCoat.isEnabled,true,family+' clear coat is enabled');
  if(entry.state.anisotropy)assert.equal(entry.material.anisotropy.isEnabled,true,family+' anisotropic lobe is enabled');
  entry.material.dispose();
 }
});

test('family presets encode the expected surface-class physics',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 new B.FreeCamera('mat cam',new B.Vector3(0,2,-8),scene);
 const metal=createMaterialFamily(B,scene,{family:'metal'});
 assert.equal(metal.material.metallic,1);
 assert.ok(metal.material.roughness<=.5,'brushed metal stays below mid roughness');
 const rubber=createMaterialFamily(B,scene,{family:'rubber'});
 assert.equal(rubber.material.metallic,0);
 assert.ok(rubber.material.roughness>=.9,'matte elastomer is near-diffuse');
 assert.equal(rubber.material.clearCoat.isEnabled,false,'rubber carries no clear coat');
 const carbon=createMaterialFamily(B,scene,{family:'carbon-fibre'});
 assert.equal(carbon.material.anisotropy.isEnabled,true);
 assert.match(carbon.familyNote,/tangent direction must come from the weave texture/);
 const glass=createMaterialFamily(B,scene,{family:'glass'});
 assert.equal(glass.material.transparencyMode,resolveTransparencyMode(B,'alphaBlend'));
 assert.ok(glass.material.alpha<1,'glass blends with the stated alpha');
 assert.ok(glass.material.roughness<=.1);
 scene.render();
});

test('family creation refuses unknown families and validates caller overrides',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 assert.throws(()=>createMaterialFamily(B,scene,{family:'titanium'}),/Unknown material family/);
 assert.throws(()=>createMaterialFamily(B,scene,{}),/Unknown material family/);
 const custom=createMaterialFamily(B,scene,{family:'leather',albedoColor:[.8,.2,.1],roughness:.4,name:'race seat'});
 assert.equal(custom.material.name,'race seat');
 assert.equal(custom.material.roughness,.4,'overrides win over the preset');
 assert.deepEqual([...custom.material.albedoColor.asArray()].slice(0,3),[.8,.2,.1]);
 assert.throws(()=>createMaterialFamily(B,scene,{family:'leather',metallic:4}),/Invalid metallic/);
 assert.throws(()=>createMaterialFamily(B,scene,{family:'metal',albedoColor:[-1,0,0]}),/Invalid albedo colour/);
});

test('automotive paint stack composes clear coat, sheen and anisotropy with honest ceiling',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 const material=new B.PBRMaterial('paint stack',scene);
 const applied=configureAutomotivePaintStack(B,material,{
  clearCoat:{enabled:true,intensity:.8,roughness:.06},
  sheen:{enabled:true,intensity:.4},
  anisotropy:{enabled:true,intensity:.7}});
 assert.equal(material.clearCoat.isEnabled,true);
 assert.equal(applied.applied.clearCoatIntensity,.8);
 assert.equal(applied.applied.clearCoatRoughness,.06);
 assert.equal(material.sheen.isEnabled,true);
 assert.equal(applied.applied.sheenIntensity,.4);
 assert.equal(applied.applied.anisotropyIntensity,.7);
 assert.match(applied.note,/not a measured multi-lobe flip-flop automotive BRDF/);
 assert.match(applied.note,/no flake microfacet integration/);
 // Defaults: clear coat on at .7/.08, sheen and anisotropy off.
 const plain=configureAutomotivePaintStack(B,material);
 assert.equal(plain.applied.clearCoatIntensity,.7);
 assert.equal(plain.sheen.enabled,false);
 assert.equal(plain.anisotropy.enabled,false);
 // Bounds are enforced, never clamped silently.
 assert.throws(()=>configureAutomotivePaintStack(B,material,{clearCoat:{intensity:5}}),/Invalid clear-coat intensity/);
 assert.throws(()=>configureAutomotivePaintStack(B,material,{sheen:{intensity:-1}}),/Invalid sheen intensity/);
 assert.throws(()=>configureAutomotivePaintStack(B,material,{anisotropy:{intensity:9}}),/Invalid anisotropic intensity/);
 assert.throws(()=>configureAutomotivePaintStack(B,null),/Material is required/);
 assert.throws(()=>configureAutomotivePaintStack(B,{},{},{}),/Material is required/);
 material.dispose();
});