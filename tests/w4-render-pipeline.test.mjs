// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W4-RENDER §5: post-processing configuration kernel exercised against the installed
// Babylon.js 7.54.3 on its headless NullEngine. Every applied value is read back from the
// real pipeline; effects the admitted build cannot execute (motion blur, SMAA, TAA) must be
// refused with honest reasons, and MSAA must demote without a verified WebGL2 probe.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

// Babylon's DynamicTexture touches OffscreenCanvas when no document exists (Node headless).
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
const {POST_PROCESS_EFFECT_IDS,MOTION_BLUR_REFUSAL,describePipelineSupport,validatePipelineConfiguration,
 createPipelineRig,ANTI_ALIASING_MODES,TONE_MAPPING_OPERATORS}=await import('../lab/w4-render-pipeline.mjs');

test('pipeline support probe reports only what the admitted 7.54.3 build exposes',()=>{
 assert.throws(()=>describePipelineSupport(null),/Invalid Babylon namespace/);
 const support=describePipelineSupport(B);
 assert.equal(support.engineVersion,'7.54.3');
 assert.equal(support.defaultRenderingPipeline.inEngine,true);
 // SMAA and TAA are genuinely absent from the admitted UMD build; the probe must say so.
 assert.equal(support.smaa.inEngine,false,'SMAAPostProcess must not be claimed present');
 assert.equal(support.taa.inEngine,false,'no TAA pipeline in the admitted build');
 assert.equal(support.motionBlur.operational,false);
 assert.match(support.motionBlur.reason,/no motion-blur control|object-based/i);
 assert.equal(support.screenSpaceReflections.inEngine,true);
 assert.equal(support.screenSpaceReflections.wired,true,'SSR is wired as a standalone rig');
 assert.match(support.screenSpaceReflections.note,/createScreenSpaceReflectionRig/);
 assert.match(support.screenSpaceReflections.note,/browser runtime verification is pending/);
 assert.equal(support.toneMappingOperators.standard,0);
 assert.equal(support.toneMappingOperators.aces,1);
 assert.equal(support.toneMappingOperators.khrPbrNeutral,2);
 assert.ok(POST_PROCESS_EFFECT_IDS.includes('motion-blur'));
});

test('pipeline configuration validates every bound and refuses motion blur, SMAA and TAA',()=>{
 const defaults=validatePipelineConfiguration({});
 assert.equal(defaults.bloom.enabled,false);
 assert.equal(defaults.bloom.threshold,.9);
 assert.equal(defaults.antiAliasing.mode,'fxaa');
 assert.equal(defaults.motionBlur.refused,true);
 assert.equal(defaults.toneMapping.operator,'aces');
 assert.throws(()=>validatePipelineConfiguration(null),/Invalid pipeline configuration/);
 assert.throws(()=>validatePipelineConfiguration({bloom:{threshold:9}}),/Invalid bloom threshold/);
 assert.throws(()=>validatePipelineConfiguration({bloom:{weight:-1}}),/Invalid bloom weight/);
 assert.throws(()=>validatePipelineConfiguration({bloom:{kernel:1.5}}),/Invalid bloom kernel/);
 assert.throws(()=>validatePipelineConfiguration({bloom:{scale:2}}),/Invalid bloom scale/);
 assert.throws(()=>validatePipelineConfiguration({depthOfField:{focusDistanceMm:0}}),/Invalid focus distance/);
 assert.throws(()=>validatePipelineConfiguration({depthOfField:{fStop:100}}),/Invalid aperture/);
 assert.throws(()=>validatePipelineConfiguration({depthOfField:{blurLevel:3}}),/Invalid depth-of-field blur level/);
 // Motion blur is refused with the honest engine reason, never silently accepted.
 assert.throws(()=>validatePipelineConfiguration({motionBlur:{enabled:true}}),/Motion blur refused/);
 assert.throws(()=>validatePipelineConfiguration({antiAliasing:{mode:'smaa'}}),/SMAA refused/);
 assert.throws(()=>validatePipelineConfiguration({antiAliasing:{mode:'taa'}}),/TAA refused/);
 assert.throws(()=>validatePipelineConfiguration({antiAliasing:{mode:'nope'}}),/Unknown anti-aliasing mode/);
 assert.throws(()=>validatePipelineConfiguration({antiAliasing:{samples:3}}),/Invalid MSAA sample count/);
 assert.throws(()=>validatePipelineConfiguration({toneMapping:{operator:'filmic'}}),/Unknown tone-mapping operator/);
 assert.throws(()=>validatePipelineConfiguration({toneMapping:{exposure:99}}),/Invalid exposure/);
 assert.throws(()=>validatePipelineConfiguration({chromaticAberration:{aberrationAmount:500}}),/Invalid chromatic aberration amount/);
 assert.throws(()=>validatePipelineConfiguration({grain:{intensity:-5}}),/Invalid grain intensity/);
 assert.throws(()=>validatePipelineConfiguration({sharpen:{edgeAmount:9}}),/Invalid sharpen edge amount/);
 assert.ok(ANTI_ALIASING_MODES.includes('msaa'));
 assert.ok(TONE_MAPPING_OPERATORS.includes('khr-pbr-neutral'));
 // mode 'none' forces single sampling; MSAA samples are independent of the FXAA choice.
 assert.equal(validatePipelineConfiguration({antiAliasing:{mode:'none',samples:4}}).antiAliasing.samples,1);
 assert.equal(validatePipelineConfiguration({antiAliasing:{mode:'fxaa',samples:4}}).antiAliasing.samples,4);
});

test('pipeline rig applies bloom, DoF, CA, grain, sharpen, tone mapping and FXAA with read-back',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 const camera=new B.FreeCamera('w4 cam',new B.Vector3(0,2,-8),scene);
 const configuration=validatePipelineConfiguration({
  bloom:{enabled:true,threshold:1.1,weight:.2,kernel:96,scale:.5},
  depthOfField:{enabled:true,focusDistanceMm:4500,focalLengthMm:85,fStop:1.8,blurLevel:2},
  chromaticAberration:{enabled:true,aberrationAmount:40,radialIntensity:.8},
  grain:{enabled:true,intensity:8,animated:true},
  sharpen:{enabled:true,edgeAmount:.4},
  antiAliasing:{mode:'fxaa'},
  toneMapping:{enabled:true,operator:'aces',exposure:1.4,contrast:1.2}});
 const rig=createPipelineRig(B,scene,{cameras:[camera],configuration,capabilities:{webGL:{version:1}}});
 assert.equal(rig.pipeline.bloomEnabled,true);
 assert.equal(rig.applied.bloom.threshold,1.1);
 assert.equal(rig.applied.bloom.weight,.2);
 assert.equal(rig.applied.bloom.kernel,96);
 assert.equal(rig.applied.bloom.scale,.5);
 assert.equal(rig.pipeline.depthOfFieldEnabled,true);
 assert.equal(rig.pipeline.depthOfField.focusDistance,4500);
 assert.equal(rig.applied.chromaticAberration.aberrationAmount,40);
 assert.equal(rig.applied.chromaticAberration.radialIntensity,.8);
 assert.equal(rig.applied.grain.intensity,8);
 assert.equal(rig.applied.grain.animated,true);
 assert.equal(rig.applied.sharpen.edgeAmount,.4);
 assert.equal(rig.pipeline.fxaaEnabled,true);
 assert.equal(rig.applied.toneMapping.enabled,true);
 assert.equal(rig.applied.toneMapping.operatorValue,1,'ACES constant comes from the engine');
 assert.equal(rig.applied.toneMapping.exposure,1.4);
 assert.equal(rig.applied.toneMapping.contrast,1.2);
 // Motion blur is recorded unavailable with the refusal reason, never silently dropped.
 assert.equal(rig.unavailable.length,1);
 assert.equal(rig.unavailable[0].effect,'motion-blur');
 assert.match(rig.unavailable[0].reason,/drawBuffersExtension/);
 assert.equal(rig.demotions.length,0);
 scene.render();
 rig.dispose();
 assert.throws(()=>createPipelineRig(B,scene,{cameras:[],configuration}),/At least one camera/);
 assert.throws(()=>createPipelineRig(B,scene,{cameras:[camera],configuration:{}}),/validated pipeline configuration/);
 scene.render();
});

test('MSAA demotes to one sample without a verified WebGL2 probe and applies with one',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 const camera=new B.FreeCamera('w4 cam2',new B.Vector3(0,2,-8),scene);
 const configuration=validatePipelineConfiguration({antiAliasing:{mode:'fxaa',samples:4}});
 const demoted=createPipelineRig(B,scene,{cameras:[camera],configuration,capabilities:{webGL:{version:1}}});
 assert.equal(demoted.applied.antiAliasing.samples,1);
 assert.equal(demoted.demotions.length,1);
 assert.equal(demoted.demotions[0].effect,'msaa');
 assert.match(demoted.demotions[0].reason,/verified WebGL2 probe/);
 demoted.dispose();
 const wired=createPipelineRig(B,scene,{cameras:[camera],configuration,capabilities:{webGL:{version:2}}});
 assert.equal(wired.applied.antiAliasing.samples,4,'a verified WebGL2 probe admits 4x MSAA');
 assert.equal(wired.demotions.length,0);
 wired.dispose();
 // Unprobed capabilities never count as WebGL2.
 const unprobed=createPipelineRig(B,scene,{cameras:[camera],configuration,capabilities:{}});
 assert.equal(unprobed.applied.antiAliasing.samples,1);
 unprobed.dispose();
});