// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-CLOSURE §5 (S05-33): bounded flip-flop multi-lobe automotive paint BRDF. The kernel
// mathematics are pinned numerically; the engine-side configuration must never claim a second
// rendered lobe.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;

const {ggxDistribution,smithVisibility,schlickFresnel,evaluateGGXLobe,flipFlopBlendWeight,
 evaluateFlipFlopPaint,configureMultiLobePaint}=await import('../lab/w2-render-paint.mjs');

const N=[0,1,0],V=[0,.7,.71],L=[.3,.8,.5];

test('GGX distribution and Smith visibility are validated and bounded',()=>{
 // D at nh=1 with a=r^2: d=(a-1)+1=a, D=a^2/(pi*a^2)=1/pi (the peak is normalisation-invariant;
 // concentration shows in the lobe width, asserted off-axis below).
 assert.ok(Math.abs(ggxDistribution(1,.3)-1/Math.PI)<1e-12,'D(1,r)=1/pi');
 assert.ok(ggxDistribution(.7,.1)<ggxDistribution(.7,.5),'tighter roughness concentrates the lobe: the off-axis tail drops');
 assert.ok(smithVisibility(1,.5,.5,.3)>0&&smithVisibility(1,.5,.5,.3)<=1);
 assert.throws(()=>ggxDistribution(1,0),/Invalid GGX roughness/);
 assert.throws(()=>ggxDistribution(1,1.2),/Invalid GGX roughness/);
 assert.throws(()=>smithVisibility(1,.5,.5,-.1),/Invalid GGX roughness/);
});

test('Schlick-Fresnel is bounded and endpoint-exact',()=>{
 assert.equal(schlickFresnel(.04,1),.04,'grazing-independent at normal incidence');
 assert.ok(Math.abs(schlickFresnel(.04,0)-1)<1e-12,'F(0)=1');
 assert.throws(()=>schlickFresnel(1.5,.5),/Invalid F0/);
});

test('lobe evaluation is symmetric in view/light and honours geometry',()=>{
 const a=evaluateGGXLobe({normal:N,view:V,light:L,roughness:.3});
 const b=evaluateGGXLobe({normal:N,view:L,light:V,roughness:.3});
 assert.ok(Math.abs(a.value-b.value)<1e-12,'GGX lobe is symmetric under view/light swap');
 const back=evaluateGGXLobe({normal:N,view:[0,-.7,.71],light:L,roughness:.3});
 assert.equal(back.value,0,'a back-facing view contributes nothing');
 assert.throws(()=>evaluateGGXLobe({normal:[0,0,0],view:V,light:L,roughness:.3}),/Invalid normal/);
});

test('flip-flop blend weight is geometry-driven and bounded',()=>{
 const sameSide=flipFlopBlendWeight({normal:N,view:[0,.8,.6],light:[0,.8,.6]});
 const opposite=flipFlopBlendWeight({normal:N,view:[0,.8,.6],light:[0,-.8,.6]});
 assert.ok(sameSide>.5&&sameSide<=1,'same-side geometry reads bright');
 assert.ok(opposite<.5,'opposite-side geometry reads dim (the flip-flop cue)');
 assert.throws(()=>flipFlopBlendWeight({normal:N,view:V,light:L,sharpness:0}),/Invalid flip-flop sharpness/);
});

test('dual-lobe paint evaluation is deterministic, bounded and validated',()=>{
 const one=evaluateFlipFlopPaint({normal:N,view:V,light:L});
 const two=evaluateFlipFlopPaint({normal:N,view:V,light:L});
 assert.equal(one.value,two.value,'deterministic');
 assert.ok(one.value>=0&&Number.isFinite(one.value),'bounded, finite');
 assert.ok(one.blendWeight>=0&&one.blendWeight<=1);
 assert.match(one.note,/bounded dual-lobe GGX approximation/);
 assert.throws(()=>evaluateFlipFlopPaint({normal:N,view:V,light:L,baseWeight:0,flipWeight:0}),/sum must be positive/);
 assert.throws(()=>evaluateFlipFlopPaint({normal:N,view:V,light:L,baseRoughness:0}),/Invalid base roughness/);
});

test('engine-side configuration never claims a second rendered lobe',()=>{
 const material=new B.PBRMaterial('paint',scene0());
 const state=configureMultiLobePaint(B,material,{enabled:true});
 assert.equal(state.multiLobeRendered,false,'the engine renders one anisotropic lobe; the kernel does not add a second');
 assert.match(state.note,/one anisotropic lobe/);
 assert.equal(material.clearCoat.isEnabled,true);
 assert.equal(material.anisotropy.isEnabled,true);
 assert.throws(()=>configureMultiLobePaint(B,{},{enabled:true}),/clear-coat\/anisotropy/);
 function scene0(){return new B.Scene(new B.NullEngine());}
});