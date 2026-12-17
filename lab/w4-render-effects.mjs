// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W4-RENDER: reflection, particle and decal configuration kernels for the admitted
// Babylon.js 7.54.3 build. Reflections are honestly labelled real-time planar (mirror) and
// reflection-probe approximations — never ray-traced screen-space reflections. Particle
// configurations are deterministic parameter sets; simulation timing follows the engine frame
// delta and no bit-exact replay is claimed. Decals use the engine's projected-decal path;
// the MeshDecal deferred path is absent from this build (package probe) and is refused.
import {attachReflectionProbe} from './render-features.mjs';

export {attachReflectionProbe};

const finite=(name,value,min,max)=>{
 if(!Number.isFinite(value)||value<min||value>max)throw Error('Invalid '+name);
 return value;};
const vector=(name,value,length,min,max)=>{
 if(!Array.isArray(value)||value.length!==length||!value.every(n=>Number.isFinite(n)&&n>=min&&n<=max))throw Error('Invalid '+name);
 return Object.freeze([...value]);};
const oneOf=(name,value,options)=>{
 if(!options.includes(value))throw Error('Unknown '+name+': '+String(value));
 return value;};

// Probe the installed engine for the reflection/decal facts this kernel relies on.
export function describeReflectionSupport(B){
 if(!B||typeof B!=='object')throw Error('Invalid Babylon namespace');
 const has=name=>typeof B[name]==='function';
 return Object.freeze({
  mirrorTexture:Object.freeze({inEngine:has('MirrorTexture'),wired:'kernel',
   note:'real-time planar mirror capture; a single planar reflection, not ray-traced SSR'}),
  reflectionProbe:Object.freeze({inEngine:has('ReflectionProbe'),wired:'kernel',
   note:'cube-probe capture bound as PBR reflection texture; a probe approximation, not ray-traced GI'}),
  screenSpaceReflections:Object.freeze({inEngine:has('ScreenSpaceReflectionPostProcess'),wired:false,
   note:'present in the package but deliberately unwired by this product, as W1-RENDER recorded'}),
  meshDecal:Object.freeze({inEngine:has('MeshDecal'),wired:false,
   note:'MeshDecal is not exported by the admitted Babylon.js 7.54.3 UMD build (probe); decals use the '
    +'engine CreateDecal projected-mesh path'}),
  createDecal:Object.freeze({inEngine:has('CreateDecal'),wired:'kernel',
   note:'projected decal geometry onto a source surface'})});
}

// Real-time planar mirror configuration: a validated MirrorTexture bound to a mesh material
// as its reflection texture. Labelled a planar approximation; no SSR claim.
export function configureMirrorSurface(B,scene,{mesh,name='w4 mirror',planeNormal=[0,1,0],planeD=-1,textureSize=512,renderList=[]}={}){
 if(!B||typeof B.MirrorTexture!=='function')throw Error('Engine lacks MirrorTexture in this build');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 if(!mesh||typeof mesh!=='object')throw Error('Mirror surface mesh is required');
 if(typeof B.Plane!=='function')throw Error('Engine lacks Plane in this build');
 vector('mirror plane normal',planeNormal,3,-1,1);
 finite('mirror plane distance',planeD,-10000,10000);
 if(!Number.isInteger(textureSize)||textureSize<32||textureSize>2048||(textureSize&(textureSize-1))!==0)throw RangeError('Invalid mirror texture size (power of two, 32..2048)');
 if(!Array.isArray(renderList))throw Error('Invalid mirror render list');
 const mirrorTexture=new B.MirrorTexture(name,textureSize,scene,true);
 mirrorTexture.mirrorPlane=new B.Plane(planeNormal[0],planeNormal[1],planeNormal[2],planeD);
 for(const entry of renderList){
  if(!entry||typeof entry!=='object')throw Error('Invalid mirror render list entry');
  mirrorTexture.renderList.push(entry);}
 let materialBound=false;
 if(mesh.material&&typeof mesh.material.reflectionTexture!==undefined){
  mesh.material.reflectionTexture=mirrorTexture;
  materialBound=true;}
 return Object.freeze({mirrorTexture,materialBound,
  state:Object.freeze({textureSize,planeNormal,planeD,renderCount:mirrorTexture.renderList.length}),
  label:'real-time planar mirror approximation; single planar reflection, not ray-traced screen-space reflections',
  dispose(){try{mirrorTexture.dispose();}catch{}}});
}

// Reflection-probe rig configuration: delegates to the W1-RENDER probe helper and optionally
// binds the first probe's cube texture as a material reflection texture. Probe approximation,
// never ray-traced GI.
export function configureProbeReflections(B,scene,{probes,material=null}={}){
 if(!Array.isArray(probes)||!probes.length||probes.length>4)throw Error('Invalid probe configuration list (1..4)');
 const rigs=probes.map(spec=>attachReflectionProbe(B,scene,spec));
 let bound=null;
 if(material&&typeof material.reflectionTexture!==undefined&&rigs[0].probe.cubeTexture){
  material.reflectionTexture=rigs[0].probe.cubeTexture;
  bound=rigs[0].probe.name;}
 return Object.freeze({rigs,boundMaterial:bound,
  label:'reflection-probe approximation; cube capture bound as PBR reflection texture, not ray-traced GI',
  dispose(){for(const rig of rigs){try{rig.dispose();}catch{}}}});
}

// Particle blend modes mapped onto the engine's ParticleSystem.BLENDMODE_* constants
// (values probed from the installed package at call time).
export const PARTICLE_BLEND_MODES=Object.freeze(['one-one','standard','add','multiply']);
const BLEND_CONSTANT_KEYS=Object.freeze({'one-one':'BLENDMODE_ONEONE','standard':'BLENDMODE_STANDARD','add':'BLENDMODE_ADD','multiply':'BLENDMODE_MULTIPLY'});

// Deterministic particle-system configuration kernel. Every parameter is validated and
// bounded; the returned state is the declarative configuration actually assigned. Emission
// timing follows the engine frame delta — no bit-exact replay or "cinematic particle" claim.
export function configureParticles(B,scene,{name='w4 particles',capacity=1000,emitRate=10,
 minSize=.1,maxSize=.3,minLifeTime=1,maxLifeTime=2,emitter=[0,1,0],gravity=[0,-9.81,0],
 color1=[1,1,1,1],color2=[1,1,1,.5],blendMode='standard',texture=null,start=false}={}){
 if(!B||typeof B.ParticleSystem!=='function')throw Error('Engine lacks ParticleSystem in this build');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 if(!Number.isInteger(capacity)||capacity<1||capacity>20000)throw RangeError('Invalid particle capacity (1..20000)');
 finite('emit rate',emitRate,0,10000);
 finite('minimum size',minSize,0.001,100);
 finite('maximum size',maxSize,0.001,100);
 if(maxSize<minSize)throw Error('Maximum particle size must be at least the minimum size');
 finite('minimum lifetime',minLifeTime,.01,1000);
 finite('maximum lifetime',maxLifeTime,.01,1000);
 if(maxLifeTime<minLifeTime)throw Error('Maximum lifetime must be at least the minimum lifetime');
 vector('particle emitter',emitter,3,-10000,10000);
 vector('particle gravity',gravity,3,-100,100);
 vector('particle colour 1',color1,4,0,4);
 vector('particle colour 2',color2,4,0,4);
 oneOf('particle blend mode',blendMode,PARTICLE_BLEND_MODES);
 const blendConstant=B.ParticleSystem[BLEND_CONSTANT_KEYS[blendMode]];
 if(typeof blendConstant!=='number')throw Error('Particle blend mode '+blendMode+' is absent from this engine build');
 const system=new B.ParticleSystem(name,capacity,scene);
 system.emitter=new B.Vector3(...emitter);
 system.emitRate=emitRate;
 system.minSize=minSize;system.maxSize=maxSize;
 system.minLifeTime=minLifeTime;system.maxLifeTime=maxLifeTime;
 system.gravity=new B.Vector3(...gravity);
 system.color1=new B.Color4(...color1);
 system.color2=new B.Color4(...color2);
 system.blendMode=blendConstant;
 if(texture)system.particleTexture=texture;
 if(start)system.start();
 return Object.freeze({system,
  state:Object.freeze({capacity,emitRate,minSize,maxSize,minLifeTime,maxLifeTime,emitter,gravity,color1,color2,blendMode,
   blendConstant,started:Boolean(start),textureBound:Boolean(texture)}),
  label:'deterministic parameter configuration; simulation timing follows the engine frame delta, '
   +'no bit-exact replay claim',
  dispose(){try{system.dispose();}catch{}}});
}

// Projected decal configuration: validated placements mapped onto the engine's CreateDecal
// projected-mesh path. The MeshDecal deferred-decal path is absent from the admitted build
// (package probe) and is never presented as available.
export function projectDecals(B,scene,{source,placements,texture=null,size=[1,1],name='w4 decal'}={}){
 if(!B||typeof B.CreateDecal!=='function')throw Error('Engine lacks CreateDecal in this build');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 if(!source||typeof source!=='object')throw Error('Decal source surface is required');
 if(!Array.isArray(placements)||!placements.length||placements.length>64)throw Error('Invalid decal placement list (1..64)');
 if(texture&&(typeof texture!=='object'||typeof texture.getClassName!=='function'))throw Error('Decal texture must be an engine texture object');
 const meshes=placements.map((placement,index)=>{
  if(!placement||typeof placement!=='object')throw Error('Invalid decal placement');
  const position=vector('decal position',placement.position??[0,0,0],3,-10000,10000);
  const normal=placement.normal===undefined?[0,1,0]:vector('decal normal',placement.normal,3,-1,1);
  const decalSize=placement.size===undefined?vector('decal size',size,2,.01,100):vector('decal size',placement.size,2,.01,100);
  const decal=B.CreateDecal(name+' '+index,source,{position:new B.Vector3(...position),normal:new B.Vector3(...normal),
   size:new B.Vector3(decalSize[0],decalSize[1],1)});
  if(texture){
   const material=new B.StandardMaterial(name+' material '+index,scene);
   material.diffuseColor=B.Color3.Black();material.specularColor=B.Color3.Black();
   material.disableLighting=true;material.opacityTexture=texture;material.backFaceCulling=false;material.zOffset=-2;
   decal.material=material;}
  decal.isPickable=false;decal.receiveShadows=false;
  return decal;});
 return Object.freeze({meshes,
  state:Object.freeze({count:meshes.length,textureBound:Boolean(texture)}),
  label:'projected decal geometry (engine CreateDecal path); MeshDecal deferred decals are absent from '
   +'the admitted build and are never claimed',
  setEnabled(enabled){for(const decal of meshes)decal.setEnabled(Boolean(enabled));},
  dispose(){for(const decal of meshes)decal.dispose();}});
}