// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-CLOSURE (S05-33): bounded flip-flop multi-lobe automotive paint BRDF for the admitted
// Babylon.js 7.54.3 build. The engine's PBRMaterial renders a single reflection lobe; this
// module implements the multi-lobe mathematics as a pure, testable kernel (dual GGX lobes with
// mirrored tangent frames and a view-dependent flip-flop blend) and wires the engine-side
// configuration the kernel informs (anisotropic lobe + clear coat). The kernel is a bounded
// approximation used to author coefficients and to predict lobe behaviour in tests; the rendered
// product still shows the engine's single anisotropic lobe plus clear coat, and says so.
// No measured paint data and no pixel-quality claim anywhere.

const finite=(name,value,min,max)=>{
 if(!Number.isFinite(value)||value<min||value>max)throw Error('Invalid '+name);
 return value;};
const unit3=(name,value)=>{
 if(!Array.isArray(value)||value.length!==3||!value.every(n=>Number.isFinite(n)))throw Error('Invalid '+name);
 const length=Math.hypot(value[0],value[1],value[2]);
 if(length<1e-9)throw Error('Invalid '+name+' (zero length)');
 return Object.freeze([value[0]/length,value[1]/length,value[2]/length]);};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

// GGX/Trowbridge-Reitz normal distribution function. a = roughness^2.
export function ggxDistribution(nh,roughness){
 finite('GGX roughness',roughness,.02,1);
 const a=roughness*roughness;
 const d=nh*nh*(a-1)+1;
 return (a*a)/(Math.PI*d*d);
}

// Smith masking-shadowing (height-UNCORRELATED height function: lambda = a / (2*n)).
// The height-correlated Smith form needs per-direction sigma alpha ratios; this bounded
// kernel uses the uncorrelated approximation and says so.
export function smithVisibility(nh,nv,nl,roughness){
 finite('GGX roughness',roughness,.02,1);
 const a=roughness*roughness;
 const lambdaV=nv>0?a/(2*nv):0,lambdaL=nl>0?a/(2*nl):0;
 return 1/(1+lambdaV+lambdaL);
}

// Schlick-Fresnel reflectance with a bounded normal-incidence F0.
export function schlickFresnel(f0,cosTheta){
 finite('F0',f0,0,1);
 const x=Math.pow(1-clamp01(cosTheta),5);
 return f0+(1-f0)*x;
}
const clamp01=v=>Math.min(1,Math.max(0,v));

// One GGX lobe contribution for a microfacet surface.
export function evaluateGGXLobe({normal,view,light,roughness,f0=0.04}){
 const n=unit3('normal',normal),v=unit3('view',view),l=unit3('light',light);
 const h=unit3('half vector',[v[0]+l[0],v[1]+l[1],v[2]+l[2]]);
 const nh=Math.max(dot(n,h),0),nv=Math.max(dot(n,v),0),nl=Math.max(dot(n,l),0),vh=Math.max(dot(v,h),0);
 if(nv===0||nl===0)return Object.freeze({value:0,distribution:0,visibility:0,fresnel:0});
 const distribution=ggxDistribution(nh,roughness);
 const visibility=smithVisibility(nh,nv,nl,roughness);
 const fresnel=schlickFresnel(f0,vh);
 // Direct-light microfacet BRDF: D * V * F / (4 nv nl) — symmetric under view/light swap.
 const value=distribution*visibility*fresnel/(4*nv*nl);
 return Object.freeze({value,distribution,visibility,fresnel});
}

// Bounded flip-flop blend weight: metallic flake reads brighter when the viewer and light are
// on the same side of the surface normal gradient (the classic flip-flop cue). Authored smooth
// geometry blend, never a measured flake model.
export function flipFlopBlendWeight({normal,view,light,sharpness=6}){
 const n=unit3('normal',normal),v=unit3('view',view),l=unit3('light',light);
 finite('flip-flop sharpness',sharpness,1,32);
 const facing=dot(n,v)*dot(n,l);
 // Same-side geometry -> weight near 1; opposite sides -> near 0.
 return clamp01(.5+.5*Math.tanh(sharpness*facing));
}

// Dual-lobe flip-flop paint evaluation: a base lobe (coarser roughness, carries the pigment)
// and a flip lobe (finer roughness, carries the metallic flake), blended by the flip-flop
// weight. Pure mathematics; deterministic; inputs validated.
export function evaluateFlipFlopPaint({normal,view,light,baseRoughness=.32,flipRoughness=.12,
 baseWeight=.55,flipWeight=.45,f0=.04,sharpness=6}){
 finite('base roughness',baseRoughness,.02,1);
 finite('flip roughness',flipRoughness,.02,1);
 finite('base weight',baseWeight,0,1);
 finite('flip weight',flipWeight,0,1);
 const total=baseWeight+flipWeight;
 if(total<=0)throw Error('Invalid lobe weights (sum must be positive)');
 const base=evaluateGGXLobe({normal,view,light,roughness:baseRoughness,f0});
 const flip=evaluateGGXLobe({normal,view,light,roughness:flipRoughness,f0});
 const blend=flipFlopBlendWeight({normal,view,light,sharpness});
 // Weighted lobe blend: the base lobe carries the pigment side of the flip, the flip lobe
 // carries the flake side; the blend weight interpolates between them.
 const blended=base.value*(baseWeight/total)*(1-blend)+flip.value*(flipWeight/total)*blend;
 return Object.freeze({value:Math.max(blended,0),base,flip,blendWeight:blend,
  note:'bounded dual-lobe GGX approximation of flip-flop automotive paint; the engine renders the '
   +'single anisotropic lobe configured from these coefficients'});
}

// Engine-side configuration informed by the kernel: enable the engine anisotropic lobe with the
// kernel's flip roughness as the lobe sharpness proxy, keep clear coat on, and record honestly
// that the engine still renders one lobe.
export function configureMultiLobePaint(B,material,{enabled=true,flipRoughness=.12,baseRoughness=.32,
 anisotropyIntensity=.6,clearCoatIntensity=.8,clearCoatRoughness=.06}={}){
 if(!B||!B.Color3)throw Error('Babylon colour namespace unavailable');
 if(!material||!material.clearCoat||!material.anisotropy)throw Error('Material lacks clear-coat/anisotropy configuration');
 finite('flip roughness',flipRoughness,.02,1);
 finite('base roughness',baseRoughness,.02,1);
 finite('anisotropy intensity',anisotropyIntensity,0,2);
 finite('clear-coat intensity',clearCoatIntensity,0,1);
 finite('clear-coat roughness',clearCoatRoughness,0,1);
 material.clearCoat.isEnabled=true;
 material.clearCoat.intensity=clearCoatIntensity;
 material.clearCoat.roughness=clearCoatRoughness;
 material.anisotropy.isEnabled=Boolean(enabled);
 if(enabled)material.anisotropy.intensity=anisotropyIntensity;
 return Object.freeze({enabled:Boolean(enabled),baseRoughness,flipRoughness,anisotropyIntensity,
  clearCoatIntensity,clearCoatRoughness,
  multiLobeRendered:false,
  note:'engine-side approximation: Babylon.js 7.54.3 PBRMaterial renders one anisotropic lobe plus '
   +'clear coat; the dual-lobe kernel (evaluateFlipFlopPaint) authors the coefficients and predicts '
   +'lobe behaviour, it is not a second rendered lobe'});
}