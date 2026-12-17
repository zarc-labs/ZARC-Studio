// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// R1 closure (mission S05-24): the engine's own ScreenSpaceReflectionPostProcess wired as a
// standalone rig with validated gating and read-back. NullEngine refuses headless construction,
// so the headless path refuses honestly and browser runtime verification stays pending;
// reflection probes remain the shipped real-time reflection path meanwhile.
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
const {validateScreenSpaceReflectionConfiguration,createScreenSpaceReflectionRig,describePipelineSupport}=await import('../lab/w4-render-pipeline.mjs');

test('SSR configuration validates every bound and states the reflection-method ceiling',()=>{
 const defaults=validateScreenSpaceReflectionConfiguration();
 assert.equal(defaults.enableSmoothReflections,true);
 assert.equal(defaults.reflectionSamples,4);
 assert.equal(defaults.smoothSteps,8);
 assert.match(defaults.note,/not a hybrid or ray-traced reflection method/);
 assert.throws(()=>validateScreenSpaceReflectionConfiguration(null),/Invalid screen-space-reflection configuration/);
 assert.throws(()=>validateScreenSpaceReflectionConfiguration({reflectionSamples:0}),/Invalid reflection samples/);
 assert.throws(()=>validateScreenSpaceReflectionConfiguration({reflectionSamples:65}),/Invalid reflection samples/);
 assert.throws(()=>validateScreenSpaceReflectionConfiguration({smoothSteps:129}),/Invalid smooth steps/);
 assert.throws(()=>validateScreenSpaceReflectionConfiguration({enableSmoothReflections:1}),/Invalid smooth-reflections flag/);
 const custom=validateScreenSpaceReflectionConfiguration({enableSmoothReflections:false,reflectionSamples:16,smoothSteps:24});
 assert.equal(custom.enableSmoothReflections,false);
 assert.equal(custom.reflectionSamples,16);
 assert.equal(custom.smoothSteps,24);
});

test('NullEngine refuses SSR construction with the honest never-operational reason',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 const camera=new B.FreeCamera('ssr cam',new B.Vector3(0,2,-8),scene);
 assert.equal(typeof B.ScreenSpaceReflectionPostProcess,'function','the admitted 7.54.3 build exports ScreenSpaceReflectionPostProcess');
 assert.throws(()=>createScreenSpaceReflectionRig(B,scene,camera,{}),e=>{
  assert.match(e.message,/never claimed operational headlessly/);
  assert.match(e.message,/real WebGL render target/);
  assert.match(e.message,/drawBuffersExtension absent/);
  return true;
 },'the engine refusal is wrapped, never swallowed or faked');
 assert.throws(()=>createScreenSpaceReflectionRig(null,scene,camera),/Engine lacks ScreenSpaceReflectionPostProcess/);
 assert.throws(()=>createScreenSpaceReflectionRig(B,null,camera),/Scene is required/);
 assert.throws(()=>createScreenSpaceReflectionRig(B,scene,null),/Camera is required/);
 assert.throws(()=>createScreenSpaceReflectionRig(B,scene,camera,{reflectionSamples:999}),/Invalid reflection samples/,
  'validation runs before construction so bad configs never reach the engine');
});

test('the support probe reports SSR as wired with verification pending, not as pipeline control',()=>{
 const support=describePipelineSupport(B);
 assert.equal(support.screenSpaceReflections.inEngine,true);
 assert.equal(support.screenSpaceReflections.wired,true);
 assert.match(support.screenSpaceReflections.note,/reflection probes remain|browser runtime verification is pending/);
});