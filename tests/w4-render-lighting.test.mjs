// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W4-RENDER §5: shadow configuration kernels against the installed Babylon.js 7.54.3
// NullEngine. PCF/PCSS filters are applied through the engine setters; when the engine
// demotes them (no shadow samplers under NullEngine) the rig must record the demotion, and
// cascaded shadow maps must refuse with the engine's own IsSupported reason, never fake.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

class StubContext{
 constructor(){this.canvas=null;}
 createRadialGradient(){return {addColorStop(){}};}
 createLinearGradient(){return {addColorStop(){}};}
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
const {SHADOW_FILTER_MODES,SHADOW_FILTERING_QUALITIES,SHADOW_MAP_SIZES,describeShadowSupport,resolveShadowFilter,
 validateShadowConfiguration,planCascadeConfiguration,createShadowRig,createCascadedShadowRig,cascadeSplits}=await import('../lab/w4-render-lighting.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);
const camera=new B.FreeCamera('shadow cam',new B.Vector3(0,2,-8),scene);
scene.activeCamera=camera;

test('shadow support probe reads the engine constants and cascade support honestly',()=>{
 assert.throws(()=>describeShadowSupport(null),/Invalid Babylon namespace/);
 const support=describeShadowSupport(B,engine);
 assert.equal(support.shadowGenerator,true);
 assert.equal(support.filters.none,0);
 assert.equal(support.filters.pcf,6);
 assert.equal(support.filters.pcss,7,'PCSS is a real engine filter constant in 7.54.3');
 assert.equal(support.filteringQualities.high,0);
 assert.equal(support.filteringQualities.low,2);
 assert.equal(support.cascadedShadowGenerator.inEngine,true,'CascadedShadowGenerator ships in the admitted build');
 assert.equal(support.cascadedShadowGenerator.supported,false,'NullEngine reports cascade support false');
 assert.equal(support.shadowSamplers,false,'NullEngine reports no shadow samplers');
 assert.equal(resolveShadowFilter(B,'pcss'),7);
 assert.throws(()=>resolveShadowFilter(B,'nope'),/Unknown shadow filter mode/);
 assert.ok(SHADOW_FILTER_MODES.includes('pcss'));
 assert.deepEqual(SHADOW_MAP_SIZES,[256,512,1024,2048,4096]);
 assert.ok(SHADOW_FILTERING_QUALITIES.includes('medium'));
});

test('shadow configuration validates bias, normal bias, darkness and resolution bounds',()=>{
 const defaults=validateShadowConfiguration({});
 assert.equal(defaults.filter,'none');
 assert.equal(defaults.bias,.00005);
 assert.equal(defaults.mapSize,1024);
 assert.match(defaults.note,/demotes/i);
 assert.throws(()=>validateShadowConfiguration(null),/Invalid shadow configuration/);
 assert.throws(()=>validateShadowConfiguration({filter:'nope'}),/Unknown shadow filter mode/);
 assert.throws(()=>validateShadowConfiguration({filteringQuality:'ultra'}),/Unknown shadow filtering quality/);
 assert.throws(()=>validateShadowConfiguration({bias:-1}),/Invalid shadow bias/);
 assert.throws(()=>validateShadowConfiguration({bias:1}),/Invalid shadow bias/);
 assert.throws(()=>validateShadowConfiguration({normalBias:2}),/Invalid shadow normal bias/);
 assert.throws(()=>validateShadowConfiguration({darkness:1.5}),/Invalid shadow darkness/);
 assert.throws(()=>validateShadowConfiguration({mapSize:300}),/Invalid shadow map size/);
 assert.throws(()=>validateShadowConfiguration({contactHardeningLightSizeUVRatio:-1}),/Invalid contact-hardening light size/);
});

test('cascade plan reuses the coverage-checked splitter and validates lambda and blend',()=>{
 assert.equal(typeof cascadeSplits,'function');
 const plan=planCascadeConfiguration({near:1,far:200,cascades:2,lambda:.75,blendPercentage:.1,mapSize:2048});
 assert.equal(plan.splits.length,2);
 assert.equal(plan.splits[0].near,1);
 assert.equal(plan.splits.at(-1).far,200);
 assert.equal(plan.lambda,.75);
 assert.equal(plan.blendPercentage,.1);
 assert.equal(plan.mapSize,2048);
 assert.match(plan.note,/CascadedShadowGenerator.IsSupported/);
 assert.throws(()=>planCascadeConfiguration({near:200,far:1}),/Invalid cascade depth range/);
 assert.throws(()=>planCascadeConfiguration({cascades:9}),/Invalid cascade count/);
 assert.throws(()=>planCascadeConfiguration({lambda:2}),/Invalid cascade lambda/);
 assert.throws(()=>planCascadeConfiguration({blendPercentage:-1}),/Invalid cascade blend percentage/);
 assert.throws(()=>planCascadeConfiguration({mapSize:777}),/Invalid cascade shadow map size/);
});

test('single shadow rig applies bias and filters, recording engine demotions honestly',()=>{
 const light=new B.DirectionalLight('w4 sun',new B.Vector3(-1,-2,1),scene);
 const pcf=validateShadowConfiguration({filter:'pcf',bias:.002,normalBias:.02,darkness:.4,mapSize:2048});
 const rig=createShadowRig(B,scene,{light,configuration:pcf});
 assert.equal(rig.applied.bias,.002);
 assert.equal(rig.applied.normalBias,.02);
 assert.equal(rig.applied.darkness,.4);
 assert.equal(rig.applied.mapSize,2048);
 // NullEngine has no shadow samplers: the engine itself demotes PCF to Poisson sampling and
 // the rig must record that demotion rather than claim PCF is operational.
 assert.equal(rig.demotions.length,1);
 assert.equal(rig.demotions[0].effect,'filter');
 assert.equal(rig.demotions[0].requested,'pcf');
 assert.equal(rig.applied.filter,B.ShadowGenerator.FILTER_POISSONSAMPLING);
 assert.match(rig.demotions[0].reason,/shadow-sampler support/);
 rig.dispose();
 const pcss=validateShadowConfiguration({filter:'pcss',contactHardeningLightSizeUVRatio:.2});
 const pcRig=createShadowRig(B,scene,{light,configuration:pcss});
 assert.equal(pcRig.applied.filter,B.ShadowGenerator.FILTER_POISSONSAMPLING,'PCSS demotes to Poisson without shadow samplers');
 assert.equal(pcRig.demotions.length,1);
 assert.equal(pcRig.applied.contactHardeningLightSizeUVRatio,.2);
 pcRig.dispose();
 const none=validateShadowConfiguration({filter:'none'});
 const noneRig=createShadowRig(B,scene,{light,configuration:none});
 assert.equal(noneRig.applied.filter,B.ShadowGenerator.FILTER_NONE);
 assert.equal(noneRig.demotions.length,0);
 noneRig.dispose();
 assert.throws(()=>createShadowRig(B,scene,{light:null,configuration:none}),/Shadow light is required/);
 assert.throws(()=>createShadowRig(B,scene,{light,configuration:{}}),/validated shadow configuration/);
 scene.render();
});

test('cascaded shadow rig refuses with the engine IsSupported reason under NullEngine',()=>{
 const light=new B.DirectionalLight('w4 sun2',new B.Vector3(-1,-2,1),scene);
 const plan=planCascadeConfiguration({near:1,far:200,cascades:2,mapSize:2048});
 const rig=createCascadedShadowRig(B,scene,{light,plan,capabilities:{webGL:{version:1}}});
 assert.equal(rig.generator,null);
 assert.equal(rig.status,'unavailable');
 assert.match(rig.reason,/CascadedShadowMap is not supported by the current engine/);
 assert.match(rig.reason,/IsSupported/);
 assert.equal(rig.plan,plan,'the declarative plan survives the refusal');
 // Even a claimed WebGL2 probe cannot override the engine's own IsSupported static.
 const overridden=createCascadedShadowRig(B,scene,{light,plan,capabilities:{webGL:{version:2}}});
 assert.equal(overridden.status,'unavailable');
 assert.throws(()=>createCascadedShadowRig(B,scene,{light:null,plan}),/Shadow light is required/);
 assert.throws(()=>createCascadedShadowRig(B,scene,{light,plan:null}),/validated cascade plan/);
});