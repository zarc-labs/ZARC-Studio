// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// R1 closure (mission S05-21): the engine's object-based MotionBlurPostProcess wired as a
// standalone rig with validated gating. NullEngine refuses headless construction (the engine
// itself throws), so the headless path refuses honestly and browser runtime verification stays
// pending; the pipeline surface (DefaultRenderingPipeline) never reports motion blur operational.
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
const {validateMotionBlurConfiguration,createMotionBlurRig,MOTION_BLUR_REFUSAL}=await import('../lab/w4-render-pipeline.mjs');

test('motion blur configuration validates every bound and defaults to object-based sampling',()=>{
 const defaults=validateMotionBlurConfiguration();
 assert.equal(defaults.motionStrength,1);
 assert.equal(defaults.motionBlurSamples,32);
 assert.equal(defaults.objectBased,true);
 assert.match(defaults.note,/object-based/);
 assert.throws(()=>validateMotionBlurConfiguration(null),/Invalid motion-blur configuration/);
 assert.throws(()=>validateMotionBlurConfiguration({motionStrength:5}),/Invalid motion strength/);
 assert.throws(()=>validateMotionBlurConfiguration({motionStrength:-1}),/Invalid motion strength/);
 assert.throws(()=>validateMotionBlurConfiguration({motionBlurSamples:4}),/Invalid motion blur samples/);
 assert.throws(()=>validateMotionBlurConfiguration({motionBlurSamples:129}),/Invalid motion blur samples/);
 assert.throws(()=>validateMotionBlurConfiguration({motionBlurSamples:12.5}),/Invalid motion blur samples/);
 assert.throws(()=>validateMotionBlurConfiguration({objectBased:'yes'}),/Invalid object-based flag/);
 const custom=validateMotionBlurConfiguration({motionStrength:2.5,motionBlurSamples:64,objectBased:false});
 assert.equal(custom.motionStrength,2.5);
 assert.equal(custom.motionBlurSamples,64);
 assert.equal(custom.objectBased,false);
});

test('NullEngine refuses motion blur construction with the honest never-operational reason',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 const camera=new B.FreeCamera('blur cam',new B.Vector3(0,2,-8),scene);
 assert.equal(typeof B.MotionBlurPostProcess,'function','the admitted 7.54.3 build exports MotionBlurPostProcess');
 assert.throws(()=>createMotionBlurRig(B,scene,camera,{}),e=>{
  assert.match(e.message,/never claimed operational headlessly/);
  assert.match(e.message,/MotionBlurPostProcess requires a real WebGL render target/);
  assert.match(e.message,/drawBuffersExtension absent/);
  return true;
 },'the engine refusal is wrapped, never swallowed or faked');
 assert.throws(()=>createMotionBlurRig(null,scene,camera),/Engine lacks MotionBlurPostProcess/);
 assert.throws(()=>createMotionBlurRig(B,null,camera),/Scene is required/);
 assert.throws(()=>createMotionBlurRig(B,scene,null),/Camera is required/);
 assert.throws(()=>createMotionBlurRig(B,scene,camera,{motionStrength:99}),/Invalid motion strength/,
  'validation runs before construction so bad configs never reach the engine');
});

test('the pipeline surface keeps refusing motion blur even with the standalone rig wired',()=>{
 assert.equal(MOTION_BLUR_REFUSAL.operational,false);
 assert.match(MOTION_BLUR_REFUSAL.reason,/no motion-blur control|object-based/i);
 assert.match(MOTION_BLUR_REFUSAL.reason,/standalone rig/);
 assert.match(MOTION_BLUR_REFUSAL.reason,/drawBuffersExtension/);
});