// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-CLOSURE (S05-34): distinct interior/exterior material families authored on top of the
// validated W4 metallic-roughness kernels (createMetallicRoughnessMaterial / configureTransparency /
// configureAnisotropy / configureParallax). Every family is a procedurally authored, bounded
// coefficient set with an honest capability note; no scanned material assets and no measured
// material data are claimed. "Realistic" here means authored plausible coefficients within the
// engine's PBR model — pixel realism is only observable in a verified browser runtime.

import {createMetallicRoughnessMaterial,configureTransparency,configureAnisotropy,configureParallax,
 MATERIAL_TRANSPARENCY_MODES} from './w4-render-materials.mjs';

export {MATERIAL_TRANSPARENCY_MODES};

// Authored family profiles. Each entry: bounded metallic-roughness coefficients plus optional
// lobe configuration. Values are authored choices, never measured material data.
export const MATERIAL_FAMILY_IDS=Object.freeze(['leather','fabric','plastics','rubber','carbon-fibre','metals']);
export const MATERIAL_FAMILY_PROFILES=Object.freeze({
 leather:Object.freeze({albedoColor:[.23,.14,.09],metallic:0,roughness:.58,clearCoat:0,sheenIntensity:.25,
  sheenColor:'#6b4a33',anisotropy:false,transparency:'opaque',
  note:'grain-leather approximation: coarse roughness with a soft sheen lobe; no pore normal-map data'}),
 fabric:Object.freeze({albedoColor:[.32,.34,.38],metallic:0,roughness:.86,clearCoat:0,sheenIntensity:.45,
  sheenColor:'#9aa4b2',anisotropy:false,transparency:'opaque',
  note:'woven-fabric approximation: very rough diffuse base with a broad sheen lobe; no weave texture data'}),
 plastics:Object.freeze({albedoColor:[.55,.56,.58],metallic:0,roughness:.34,clearCoat:.35,
  note:'injection-moulded plastic approximation: semi-gloss dielectric with a light clear coat'}),
 rubber:Object.freeze({albedoColor:[.05,.055,.06],metallic:0,roughness:.93,clearCoat:0,
  note:' vulcanised-rubber approximation: near-diffuse, very rough, no coat'}),
 'carbon-fibre':Object.freeze({albedoColor:[.07,.075,.085],metallic:.25,roughness:.22,clearCoat:.85,
  anisotropy:true,anisotropyIntensity:.7,parallax:{enabled:true,occlusion:false,scaleBias:[.015,.008]},
  note:'carbon-fibre approximation: anisotropic lobe plus parallax mapping standing in for the weave; '
   +'occlusion parallax needs a compatible weave normal map which this product does not ship'}),
 metals:Object.freeze({albedoColor:[.72,.73,.75],metallic:1,roughness:.18,clearCoat:0,
  note:'polished-metal approximation: full metallic with a tight lobe; brushed variants raise roughness'})});

export function describeMaterialFamilies(){
 return Object.freeze(Object.fromEntries(Object.entries(MATERIAL_FAMILY_PROFILES)
  .map(([id,profile])=>[id,Object.freeze({id,family:MATERIAL_FAMILY_IDS.includes(id),
   authored:true,measured:false,note:profile.note})])));
}

const hex=([r,g,b])=>'#'+[r,g,b].map(v=>Math.round(Math.min(1,Math.max(0,v))*255).toString(16).padStart(2,'0')).join('');

// Create an engine material for one family on top of the validated W4 kernels. Throws for
// unknown families; the returned record carries the family, the authored state and the engine
// transparency/lobe configuration results.
export function createMaterialFamily(B,scene,{family,name,albedoOverride=null}={}){
 if(!Object.hasOwn(MATERIAL_FAMILY_PROFILES,family))throw Error('Unknown material family: '+String(family));
 const profile=MATERIAL_FAMILY_PROFILES[family];
 const albedo=albedoOverride??profile.albedoColor;
 const created=createMetallicRoughnessMaterial(B,scene,{
  name:name??('w2 '+family),albedoColor:albedo,metallic:profile.metallic,roughness:profile.roughness,
  transparency:profile.transparency??'opaque'});
 const material=created.material;
 // Sheen lobe where the profile asks for one (leather/fabric); PBRMaterial always exposes it.
 if(profile.sheenIntensity!==undefined&&material.sheen){
  material.sheen.isEnabled=true;
  material.sheen.intensity=profile.sheenIntensity;
  if(profile.sheenColor&&typeof B.Color3.FromHexString==='function')material.sheen.color=B.Color3.FromHexString(profile.sheenColor);
 }
 if(profile.clearCoat){material.clearCoat.isEnabled=true;material.clearCoat.intensity=profile.clearCoat;material.clearCoat.roughness=.08;}
 const lobe=profile.anisotropy?configureAnisotropy(B,material,{enabled:true,intensity:profile.anisotropyIntensity??.5}):null;
 const parallax=profile.parallax?configureParallax(B,material,profile.parallax):null;
 return Object.freeze({material,family,created,
  authoring:'procedurally authored bounded coefficients; no scanned assets, no measured material data',
  state:Object.freeze({albedoHex:hex(albedo),metallic:profile.metallic,roughness:profile.roughness,
   clearCoat:profile.clearCoat??0,sheenIntensity:profile.sheenIntensity??0}),
  transparency:created.transparency,anisotropy:lobe,parallax,note:profile.note});
}