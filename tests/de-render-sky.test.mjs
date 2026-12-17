// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// R1 closure (mission S05-17): the bounded multiple-scattering approximation term in the
// analytic sky shader, exercised against the installed Babylon.js 7.54.3 NullEngine.
// The term is a constant-coefficient second-scatter coupling, NOT a full multiple-scattering
// integration; every assertion below keeps that ceiling explicit and reads values back from
// the real material.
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
const {SKY_SHADERS,registerProceduralSkyShaders,createProceduralSky}=await import('../lab/render-features.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);

test('sky shader carries the bounded multiple-scatter approximation term',()=>{
 const frag=SKY_SHADERS.fragment;
 // Single-scattering terms stay pinned alongside the new coupling term.
 assert.match(frag,/rayleighPhase=3\.0\/\(16\.0\*PI\)/,'Rayleigh phase term');
 assert.match(frag,/miePhase=/,'Henyey-Greenstein Mie phase term');
 assert.match(frag,/smoothstep\(0\.99965,0\.99985,sunCos\)/,'bounded sun disc');
 // The second-scatter coupling term is present and declared as a uniform.
 assert.match(frag,/uniform float multiScatterStrength;/);
 assert.match(frag,/float multiScatter=multiScatterStrength\*density\*rayleighPhase\*miePhase/);
 // The term couples both single-scatter phases and is density-attenuated.
 assert.match(frag,/sky\+=vec3\(0\.55,0\.68,0\.95\)\*multiScatter\*rayleighStrength\*0\.35;/);
 assert.match(frag,/sky\+=vec3\(1\.0,0\.93,0\.84\)\*multiScatter\*mieStrength\*0\.22;/);
 // The shader source states its own ceiling: not a full multiple-scattering integration.
 assert.match(frag,/This is NOT a full multiple-scattering/);
 // Registration still publishes the same source into the engine shader store.
 const names=registerProceduralSkyShaders(B);
 assert.deepEqual([...names],['zarcSky']);
 assert.equal(B.Effect.ShadersStore.zarcSkyFragmentShader,frag);
});

test('createProceduralSky validates and binds the multi-scatter parameter',()=>{
 const sky=createProceduralSky(B,scene,{name:'r1 sky'});
 // Default strength is bound into the material (read back from the real uniform store).
 const bound=sky.material._floats?.multiScatterStrength;
 assert.equal(bound,0.35);
 // Out-of-range strengths are refused with the honest parameter name.
 assert.throws(()=>createProceduralSky(B,scene,{multiScatterStrength:-0.1}),/Invalid sky parameter multiScatterStrength/);
 assert.throws(()=>createProceduralSky(B,scene,{multiScatterStrength:2.5}),/Invalid sky parameter multiScatterStrength/);
 assert.throws(()=>createProceduralSky(B,scene,{multiScatterStrength:NaN}),/Invalid sky parameter multiScatterStrength/);
 // setParameter accepts the new key within its bounded range and refuses the rest honestly.
 sky.setParameter('multiScatterStrength',1.25);
 assert.equal(sky.material._floats.multiScatterStrength,1.25);
 assert.throws(()=>sky.setParameter('multiScatterStrength',2.25),/Invalid sky parameter value/);
 assert.throws(()=>sky.setParameter('nope',1),/Unknown sky parameter/);
 sky.dispose();
});