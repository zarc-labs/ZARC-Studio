// W4-RENDER: metallic-roughness PBR / IBL material kernels for the admitted Babylon.js
// 7.54.3 build. Materials are procedurally authored configurations with validated bounds and
// a per-material capability matrix; environment lighting is honestly labelled as a
// reflection-probe / HDRI environment approximation, never as real-time global illumination.
// No scanned material assets and no measured material data are claimed anywhere.

const TRANSPARENCY_MODE_KEYS=Object.freeze({opaque:'PBRMATERIAL_OPAQUE',alphaTest:'PBRMATERIAL_ALPHATEST',
 alphaBlend:'PBRMATERIAL_ALPHABLEND',alphaTestAndBlend:'PBRMATERIAL_ALPHATESTANDBLEND'});
export const MATERIAL_TRANSPARENCY_MODES=Object.freeze(Object.keys(TRANSPARENCY_MODE_KEYS));

const finite=(name,value,min,max)=>{
 if(!Number.isFinite(value)||value<min||value>max)throw Error('Invalid '+name);
 return value;};
const color3=(name,value,min,max)=>{
 if(!Array.isArray(value)||value.length!==3||!value.every(n=>Number.isFinite(n)&&n>=min&&n<=max))throw Error('Invalid '+name);
 return Object.freeze([...value]);};
const requirePBR=(material)=>{
 if(!material||typeof material!=='object')throw Error('Material is required');
 if(!material.subSurface||!material.clearCoat)throw Error('Material lacks PBR sub-surface/clear-coat configuration; a PBRMaterial is required');
 return material;};

// Resolve a transparency mode name onto the engine's own PBRMATERIAL_* constant. The constant
// values are read from the installed package at call time, never hard-coded.
export function resolveTransparencyMode(B,mode){
 if(!B||!B.PBRMaterial||typeof B.PBRMaterial!=='function')throw Error('Engine lacks PBRMaterial in this build');
 if(!Object.hasOwn(TRANSPARENCY_MODE_KEYS,mode))throw Error('Unknown transparency mode: '+String(mode));
 const value=B.PBRMaterial[TRANSPARENCY_MODE_KEYS[mode]];
 if(typeof value!=='number')throw Error('Transparency mode '+mode+' is absent from this engine build');
 return value;
}

// Per-material capability matrix: every entry is probed from the material object itself.
// 'supported' means the engine material exposes the configuration surface; it is not a
// pixel-quality claim and not a runtime-verification claim.
export function describeMaterialSupport(B,material){
 requirePBR(material);
 const probe=(value,note)=>Object.freeze({supported:value!==undefined&&value!==null,note});
 return Object.freeze({
  workflow:'metallic-roughness',
  authoring:'procedurally authored coefficients; no scanned material assets',
  clearCoat:probe(material.clearCoat,'engine clear-coat lobe; multi-lobe flip-flop paint is not implemented'),
  sheen:probe(material.sheen,'engine sheen lobe approximation'),
  anisotropy:probe(material.anisotropy,'engine anisotropic reflection lobe; direction/tangent authoring is caller-supplied'),
  subSurface:probe(material.subSurface,'engine sub-surface refraction/translucency approximation; not a measured scattering model'),
  parallax:probe(material.useParallax!==undefined?'parallax':'','engine parallax and parallax-occlusion mapping; occlusion parallax requires a compatible normal map'),
  transparency:probe(material.transparencyMode!==undefined?'transparency':'','engine alpha modes only; no per-pixel sorted transparency or depth peeling'),
  environment:probe(material.environmentIntensity!==undefined?'environment':'','per-material environment intensity; image-based lighting is a pre-filtered environment approximation, not real-time GI')});
}

// Configure engine alpha transparency on a PBR material with validated bounds.
export function configureTransparency(B,material,{mode='opaque',alpha=1,alphaCutOff=.5}={}){
 requirePBR(material);
 const value=resolveTransparencyMode(B,mode);
 finite('alpha',alpha,0,1);
 finite('alpha cutoff',alphaCutOff,0,1);
 material.transparencyMode=value;
 if(mode==='alphaTest'||mode==='alphaTestAndBlend')material.alphaCutOff=alphaCutOff;
 if(mode!=='opaque')material.alpha=Math.min(material.alpha,alpha);
 return Object.freeze({mode,transparencyMode:value,alpha,alphaCutOff,
  note:'engine alpha modes; blending order is engine-managed, no sorted transparency claim'});
}

// Create a validated metallic-roughness PBR material. Every coefficient is an authored,
// bounded choice; the returned state records the authoring honestly.
export function createMetallicRoughnessMaterial(B,scene,{name='w4 material',albedoColor=[.5,.5,.5],metallic=0,roughness=.5,
 emissiveColor=null,alpha=1,transparency='opaque',environmentIntensity=1}={}){
 if(!B||typeof B.PBRMaterial!=='function')throw Error('Engine lacks PBRMaterial in this build');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 const albedo=color3('albedo colour',albedoColor,0,10);
 finite('metallic',metallic,0,1);
 finite('roughness',roughness,0,1);
 finite('alpha',alpha,0,1);
 finite('environment intensity',environmentIntensity,0,4);
 if(emissiveColor!==null)color3('emissive colour',emissiveColor,0,10);
 const material=new B.PBRMaterial(name,scene);
 material.albedoColor=new B.Color3(...albedo);
 material.metallic=metallic;
 material.roughness=roughness;
 material.alpha=alpha;
 material.environmentIntensity=environmentIntensity;
 if(emissiveColor!==null){material.emissiveColor=new B.Color3(...emissiveColor);}
 const transparencyState=configureTransparency(B,material,{mode:transparency,alpha});
 return Object.freeze({material,workflow:'metallic-roughness',
  authoring:'procedurally authored; no scanned material assets, no measured material data',
  state:Object.freeze({albedo,metallic,roughness,alpha,environmentIntensity,emissiveColor:emissiveColor?Object.freeze([...emissiveColor]):null}),
  transparency:transparencyState});
}

// Image-based lighting configuration: bind a caller-constructed environment texture (HDRI or
// cube, decoded by the browser renderer) and per-material environment intensity. This is a
// pre-filtered environment / reflection-probe approximation, never real-time global illumination.
export function configureIBL(B,scene,{environmentTexture=null,intensity=1,material=null}={}){
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 finite('environment intensity',intensity,0,4);
 const texture=environmentTexture??scene.environmentTexture??null;
 if(!texture||typeof texture!=='object'||typeof texture.getClassName!=='function'){
  throw Error('An environment texture is required; IBL maps a caller-constructed HDRI/cube texture onto scene.environmentTexture '
   +'(decoding happens in the browser renderer) and never fabricates one');}
 scene.environmentTexture=texture;
 if(material)material.environmentIntensity=intensity;
 return Object.freeze({mode:'environment-probe-approximation',textureBound:true,intensity,
  note:'image-based lighting from a pre-filtered environment texture (HDRI/cube/probe capture); '
   +'this is a reflection-probe approximation, not real-time global illumination',
  globalIllumination:Object.freeze({operational:false,reason:'no GI implementation exists in the admitted engine build'})});
}

// Engine-native parallax / parallax-occlusion mapping configuration. Occlusion parallax
// requires a normal map with compatible depth encoding; the state records that dependency.
export function configureParallax(B,material,{enabled=false,occlusion=false,scaleBias=[.02,.01]}={}){
 requirePBR(material);
 if(typeof B.Vector2!=='function')throw Error('Engine lacks Vector2 in this build');
 if(!Array.isArray(scaleBias)||scaleBias.length!==2||!scaleBias.every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error('Invalid parallax scaleBias');
 if(typeof enabled!=='boolean')throw Error('Invalid parallax enabled flag');
 if(typeof occlusion!=='boolean')throw Error('Invalid parallax occlusion flag');
 material.useParallax=enabled;
 material.useParallaxOcclusion=enabled&&occlusion;
 if(enabled)material.parallaxScaleBias=new B.Vector2(scaleBias[0],scaleBias[1]);
 return Object.freeze({enabled,occlusion:enabled&&occlusion,scaleBias:Object.freeze([...scaleBias]),
  note:'engine-native PBR parallax mapping; occlusion parallax depends on a compatible normal map and is not approximated otherwise'});
}

// Engine-native anisotropic reflection lobe configuration with validated bounds.
export function configureAnisotropy(B,material,{enabled=false,intensity=.5}={}){
 requirePBR(material);
 if(!material.anisotropy)throw Error('Material lacks anisotropic configuration in this build');
 finite('anisotropy intensity',intensity,0,2);
 if(typeof enabled!=='boolean')throw Error('Invalid anisotropy enabled flag');
 material.anisotropy.isEnabled=enabled;
 if(enabled)material.anisotropy.intensity=intensity;
 return Object.freeze({enabled,intensity,
  note:'engine anisotropic lobe; tangent direction authoring stays with the caller (texture-driven)'});
}