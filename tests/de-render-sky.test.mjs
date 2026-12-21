// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// S05-17 closure (mission inventory): the multiple-scattering integration in the analytic sky
// shader — single scattering plus a truncated order expansion (orders 2..4) — exercised against
// the installed Babylon.js 7.54.3 NullEngine. NullEngine cannot execute GLSL, so the read-back
// criteria are: (1) the pinned shader source carries the expansion terms; (2) the deterministic
// reference sampleSkyMultiScatter implements the same series and its bounds/order structure;
// (3) the material uniform read-back binds and validates the parameter. The expansion is
// truncated at order 4; every assertion below keeps that ceiling explicit.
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
const {SKY_SHADERS,registerProceduralSkyShaders,createProceduralSky,sampleSkyMultiScatter}=await import('../lab/render-features.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);

test('sky shader carries the multiple-scattering order expansion',()=>{
 const frag=SKY_SHADERS.fragment;
 // Single-scattering terms stay pinned alongside the integration term.
 assert.match(frag,/rayleighPhase=3\.0\/\(16\.0\*PI\)/,'Rayleigh phase term');
 assert.match(frag,/miePhase=/,'Henyey-Greenstein Mie phase term');
 assert.match(frag,/smoothstep\(0\.99965,0\.99985,sunCos\)/,'bounded sun disc');
 // The strength uniform is declared and drives the bounded scattering albedo.
 assert.match(frag,/uniform float multiScatterStrength;/);
 assert.match(frag,/float scatterAlbedo=min\(0\.92,0\.46\*multiScatterStrength\);/);
 // The forward wrap, the coupled phase product and the scatter coefficients are pinned.
 assert.match(frag,/float scatterWrap=0\.55\+0\.45\*sunCos;/);
 assert.match(frag,/float scatterPhase=rayleighPhase\*miePhase;/);
 assert.match(frag,/vec3 scatterCoeffs=vec3\(0\.55,0\.68,0\.95\)\*rayleighStrength\*0\.35\+vec3\(1\.0,0\.93,0\.84\)\*mieStrength\*0\.22;/);
 // The order-2..4 expansion is present, density-attenuated per order, and added to the sky.
 assert.match(frag,/vec3 multiScatter=scatterCoeffs\*scatterWrap\*scatterPhase\*/);
 assert.match(frag,/scatterAlbedo\*density\*density/,'order 2 term');
 assert.match(frag,/scatterAlbedo\*scatterAlbedo\*density\*density\*density/,'order 3 term');
 assert.match(frag,/scatterAlbedo\*scatterAlbedo\*scatterAlbedo\*density\*density\*density\*density/,'order 4 term');
 assert.match(frag,/sky\+=multiScatter;/);
 // The shader source states its own ceiling: truncated at order 4, not a full radiative transfer.
 assert.match(frag,/truncated at order 4/);
 // Registration still publishes the same source into the engine shader store.
 const names=registerProceduralSkyShaders(B);
 assert.deepEqual([...names],['zarcSky']);
 assert.equal(B.Effect.ShadersStore.zarcSkyFragmentShader,frag);
});

test('reference reads back the series bounds, order structure and monotonicity',()=>{
 // Zero strength zeroes the whole expansion (albedo clamp at 0).
 const zero=sampleSkyMultiScatter({multiScatterStrength:0});
 assert.equal(zero.albedo,0);
 assert.deepEqual(zero.total,[0,0,0]);
 // The expansion is monotone non-decreasing in strength and strictly increasing while albedo<0.92.
 const samples=[0,0.5,1,2].map(strength=>sampleSkyMultiScatter({multiScatterStrength:strength}));
 for(let i=1;i<samples.length;i++){
  for(let c=0;c<3;c++)assert.ok(samples[i].total[c]>=samples[i-1].total[c],'monotone in strength');}
 assert.ok(samples[2].total[2]>samples[1].total[2],'strict increase between strengths');
 // Order structure: each higher order is strictly smaller while albedo*density<1 (always true:
 // albedo<=0.92, density<=1), so the truncated series is a decaying geometric expansion.
 const strong=sampleSkyMultiScatter({multiScatterStrength:2});
 assert.ok(strong.orders[0]>strong.orders[1]&&strong.orders[1]>strong.orders[2],'decaying orders');
 // Albedo clamp: strength 2 saturates at 0.92, never reaching 1 (series bounded by construction).
 assert.equal(strong.albedo,0.92);
 // Closed-form bound independent of the implementation path: worst-case coefficients, wrap=1,
 // PR<=3/(16pi)*2, PM at g=0.78 and sunCos=1, order sum <= 0.92*(1+0.92+0.92^2).
 const prMax=3.0/(16.0*Math.PI)*2.0;
 const pmMax=(1.0-0.78*0.78)/(4.0*Math.PI*Math.pow(1.0+0.78*0.78-2.0*0.78,1.5));
 const sumMax=0.92*(1+0.92+0.92*0.92);
 const coeffMax=Math.max(...sampleSkyMultiScatter({multiScatterStrength:2,rayleighStrength:10,mieStrength:10}).coefficients);
 const bound=coeffMax*1.0*prMax*pmMax*sumMax;
 const worst=sampleSkyMultiScatter({multiScatterStrength:2,turbidity:0,rayleighStrength:10,mieStrength:10},[-.45,-1,.7]);
 for(let c=0;c<3;c++)assert.ok(worst.total[c]<=bound,'bounded series: '+worst.total[c]+' <= '+bound);
 // Validation mirrors the factory: refusals are honest and named.
 assert.throws(()=>sampleSkyMultiScatter({multiScatterStrength:2.5}),/Invalid sky parameter multiScatterStrength/);
 assert.throws(()=>sampleSkyMultiScatter({turbidity:-1}),/Invalid sky parameter turbidity/);
 assert.throws(()=>sampleSkyMultiScatter({},[0,0,0]),/Invalid view direction/);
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
 // setParameter accepts the key within its bounded range and refuses the rest honestly.
 sky.setParameter('multiScatterStrength',1.25);
 assert.equal(sky.material._floats.multiScatterStrength,1.25);
 assert.throws(()=>sky.setParameter('multiScatterStrength',2.25),/Invalid sky parameter value/);
 assert.throws(()=>sky.setParameter('nope',1),/Unknown sky parameter/);
 sky.dispose();
});