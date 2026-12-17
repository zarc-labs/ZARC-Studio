// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS4 Demo E (mission §55, S55-05): the day/night bridge that resolves the
// honest refusal recorded by tools/w3-demo-e.mjs. It bridges the admitted
// environment-conditions solar model (solarProfile / DAY_PHASES, merged on the
// base branch) onto the admitted W1-RENDER procedural sky (createProceduralSky)
// and the W4-RENDER lighting/material kernels, stepping one deterministic
// synthetic clock across all seven declared day phases.
//
// HONESTY: the solar model is the simplified deterministic fixture from
// environment-conditions.mjs — not an ephemeris, no weather-station claim. The
// presentation tier is procedural geometry plus admitted PBR/sky shaders only:
// no photorealistic asset tier, no global illumination, no ray tracing (the
// W4-RENDER stack records those as MISSING/gated and this module preserves
// that honesty). Every engine-facing claim is grounded by describeDayNight-
// Support / applyDayNightState probes against the installed Babylon.js 7.54.3;
// anything the admitted build does not expose is reported gated, never faked.
// Pure domain data and rules: no DOM, no Node built-ins, no wall clock.
import {solarProfile,DAY_PHASES} from './environment-conditions.mjs';

export const DEMO_DAY_NIGHT_SCHEMA='zarc-studio.demo-render-daynight/1';

export const DAY_NIGHT_HONESTY=Object.freeze({
 informationClass:'SIMULATED',
 solarModel:'simplified deterministic solar fixture (environment-conditions solarProfile); not an ephemeris and not a weather-station observation',
 claimCap:'procedural sky shader and declarative light rig over procedural geometry; no photorealistic asset tier, no global illumination, no ray tracing (W4-RENDER records those MISSING/gated)',
 pixelPolicy:'headless runs produce deterministic parameter data only; rendered pixels require the browser renderer'
});

// Per-phase sky tuning: declarative shader parameters and horizon/zenith tints
// keyed by the seven admitted DAY_PHASES. The 'day' entry reproduces the W1-RENDER
// createProceduralSky defaults so the noon state is the admitted baseline.
const PHASE_SKY_TUNING=Object.freeze({
 'night':Object.freeze({sunIntensity:.02,rayleighStrength:.12,mieStrength:.04,turbidity:.15,
  zenithColor:[.012,.018,.045],horizonColor:[.03,.045,.09]}),
 'astronomical-twilight':Object.freeze({sunIntensity:.08,rayleighStrength:.3,mieStrength:.12,turbidity:.4,
  zenithColor:[.03,.05,.12],horizonColor:[.07,.09,.18]}),
 'nautical-twilight':Object.freeze({sunIntensity:.2,rayleighStrength:.5,mieStrength:.25,turbidity:.6,
  zenithColor:[.06,.11,.24],horizonColor:[.14,.17,.3]}),
 'civil-twilight':Object.freeze({sunIntensity:.45,rayleighStrength:.7,mieStrength:.4,turbidity:.8,
  zenithColor:[.1,.22,.5],horizonColor:[.35,.38,.52]}),
 'sunrise':Object.freeze({sunIntensity:.75,rayleighStrength:.85,mieStrength:.75,turbidity:1.4,
  zenithColor:[.14,.3,.72],horizonColor:[.95,.62,.42]}),
 'day':Object.freeze({sunIntensity:1,rayleighStrength:1,mieStrength:.6,turbidity:1,
  zenithColor:[.16,.42,.9],horizonColor:[.72,.8,.92]}),
 'sunset':Object.freeze({sunIntensity:.7,rayleighStrength:.8,mieStrength:.8,turbidity:1.6,
  zenithColor:[.12,.26,.62],horizonColor:[.96,.55,.35]})
});

const round=(value,places=4)=>{const f=10**places;return Math.round(value*f)/f;};

const fail=message=>{throw new Error(message);};
const num=(value,lo,hi,label)=>{
 if(typeof value!=='number'||!Number.isFinite(value)||value<lo||value>hi)fail(`${label} must be a finite number in [${lo}, ${hi}]`);
 return value;
};

/* Sun direction (unit vector toward the sun, Babylon y-up frame) derived from
   the solar profile's elevation and azimuth. Deterministic mapping, documented
   as an approximation: the fixture azimuth is the hour-angle projection. */
export function sunDirectionFromProfile(profile){
 const el=profile.elevationDeg*Math.PI/180;
 const az=profile.azimuthDeg*Math.PI/180;
 const cosEl=Math.cos(el);
 const direction=[round(cosEl*Math.sin(az)),round(Math.sin(el)),round(cosEl*Math.cos(az))];
 const length=Math.hypot(...direction)||1;
 return direction.map(v=>round(v/length));
}

/* One deterministic day/night state at a synthetic-clock time: sky shader
   parameters for createProceduralSky, a directional-light declaration and the
   declarative IBL intensity for the W4 configureIBL / scene.environmentIntensity
   channel. All values derive from the admitted solarProfile fixture. */
export function dayNightStateFor({latDeg,dayOfYear,timeH}={}){
 num(latDeg,-85,85,'Latitude');
 num(dayOfYear,1,365,'Day of year');
 num(timeH,0,24,'Time of day');
 const profile=solarProfile({latDeg,dayOfYear,timeH});
 if(!Object.hasOwn(PHASE_SKY_TUNING,profile.dayPhase))fail('Solar profile returned an undeclared day phase');
 const tuning=PHASE_SKY_TUNING[profile.dayPhase];
 const sunDirection=sunDirectionFromProfile(profile);
 const lightIntensity=round(.05+1.9*profile.lightingIntensity,4);
 const iblIntensity=round(.1+.9*profile.lightingIntensity,4);
 return Object.freeze({
  schema:DEMO_DAY_NIGHT_SCHEMA,
  timeH,
  dayPhase:profile.dayPhase,
  profile:Object.freeze({elevationDeg:profile.elevationDeg,azimuthDeg:profile.azimuthDeg,sunriseH:profile.sunriseH,sunsetH:profile.sunsetH,lightingIntensity:profile.lightingIntensity}),
  sky:Object.freeze({sunDirection:Object.freeze(sunDirection),sunIntensity:tuning.sunIntensity,rayleighStrength:tuning.rayleighStrength,mieStrength:tuning.mieStrength,turbidity:tuning.turbidity,zenithColor:Object.freeze([...tuning.zenithColor]),horizonColor:Object.freeze([...tuning.horizonColor])}),
  directionalLight:Object.freeze({direction:Object.freeze(sunDirection.map(v=>round(-v))),intensity:lightIntensity,note:'direction points from the sun toward the scene; intensity is a declarative fixture value, not a measured illuminance'}),
  iblIntensity,
  honesty:DAY_NIGHT_HONESTY
 });
}

/* Deterministic phase sequence over one synthetic day: a fixed time grid from
   startH to endH (both inclusive), every state produced by dayNightStateFor.
   The sequence is pure data — no engine, no clock, byte-identical per input. */
export function createDayNightSequence({latDeg=52.5,dayOfYear=172,startH=0,endH=24,stepH=.25}={}){
 num(latDeg,-85,85,'Latitude');
 num(dayOfYear,1,365,'Day of year');
 num(startH,0,24,'Start hour');
 num(endH,0,24,'End hour');
 num(stepH,.05,4,'Step hours');
 if(endH<=startH)fail('End hour must be after start hour');
 const states=[];
 for(let timeH=startH;timeH<=endH+1e-9;timeH+=stepH){
  states.push(dayNightStateFor({latDeg,dayOfYear,timeH:round(timeH,4)}));
 }
 return Object.freeze({schema:DEMO_DAY_NIGHT_SCHEMA,location:Object.freeze({latDeg,dayOfYear,startH,endH,stepH}),states:Object.freeze(states)});
}

/* Coverage description of a sequence: which of the seven declared DAY_PHASES
   the synthetic clock actually reaches. Missing phases are reported honestly,
   never padded with invented times. */
export function describeDayNightCoverage(sequence){
 if(!sequence||!Array.isArray(sequence.states))fail('Invalid day/night sequence');
 const covered=new Set(sequence.states.map(s=>s.dayPhase));
 const phases=DAY_PHASES.filter(p=>covered.has(p));
 const missing=DAY_PHASES.filter(p=>!covered.has(p));
 return Object.freeze({
  schema:DEMO_DAY_NIGHT_SCHEMA,
  samples:sequence.states.length,
  declaredPhases:Object.freeze([...DAY_PHASES]),
  phasesCovered:Object.freeze(phases),
  phasesMissing:Object.freeze(missing),
  complete:missing.length===0,
  firstPhase:sequence.states[0]?.dayPhase??null,
  lastPhase:sequence.states.at(-1)?.dayPhase??null
 });
}

/* Engine capability probe against the installed Babylon.js build (W1/W4 gating
   pattern): reports only what the namespace actually exposes. */
export function describeDayNightSupport(B){
 if(!B||typeof B!=='object')fail('Invalid Babylon namespace');
 const version=typeof B.Engine?.Version==='string'?B.Engine.Version:null;
 return Object.freeze({
  engineVersion:version,
  shaderMaterial:{inEngine:typeof B.ShaderMaterial==='function'},
  meshBuilderSphere:{inEngine:typeof B.MeshBuilder?.CreateSphere==='function'},
  directionalLight:{inEngine:typeof B.DirectionalLight==='function'},
  environmentIntensityNote:'scene.environmentIntensity is probed per scene instance at apply time',
  gates:[
   'procedural sky is a single-scattering analytic approximation, not atmospheric integration',
   'no global illumination or ray-traced environment lighting exists in the admitted build',
   'IBL intensity is applied only when the scene exposes environmentIntensity'
  ]
 });
}

/* Apply one day/night state to admitted Babylon objects: procedural sky
   (W1 createProceduralSky handle), directional light and the scene IBL
   intensity channel. Values are read back after application; anything the
   engine does not expose is reported gated with a reason, never faked. */
export function applyDayNightState(B,scene,sky,light,state,{capabilities={}}={}){
 if(!B||typeof B!=='object')fail('Invalid Babylon namespace');
 if(!scene||typeof scene!=='object')fail('Scene is required');
 if(!sky||typeof sky.setSun!=='function'||typeof sky.setParameter!=='function')fail('A W1 createProceduralSky handle is required');
 if(!light||typeof light!=='object')fail('A directional light is required');
 if(!state||!state.sky||!state.directionalLight)fail('A day/night state is required');
 const support=describeDayNightSupport(B);
 const applied={};
 const gated=[];
 const direction=state.sky.sunDirection;
 sky.setSun(direction);
 for(const key of ['sunIntensity','rayleighStrength','mieStrength','turbidity'])sky.setParameter(key,state.sky[key]);
 applied.sky=Object.freeze({sunDirection:Object.freeze([...direction]),sunIntensity:state.sky.sunIntensity,rayleighStrength:state.sky.rayleighStrength,mieStrength:state.sky.mieStrength,turbidity:state.sky.turbidity});
 if(typeof B.Vector3==='function'){
  light.direction=new B.Vector3(...state.directionalLight.direction);
  light.intensity=state.directionalLight.intensity;
  applied.light=Object.freeze({direction:Object.freeze([...state.directionalLight.direction]),intensity:state.directionalLight.intensity});
 }else{
  gated.push(Object.freeze({channel:'directional-light',reason:'Babylon Vector3 is not exposed by this build; light direction not applied'}));
 }
 if(typeof scene.environmentIntensity==='number'){
  scene.environmentIntensity=state.iblIntensity;
  applied.iblIntensity=scene.environmentIntensity;
 }else{
  gated.push(Object.freeze({channel:'ibl-intensity',reason:'scene.environmentIntensity is not exposed by this engine build; IBL intensity not applied'}));
 }
 return Object.freeze({
  schema:DEMO_DAY_NIGHT_SCHEMA,
  status:gated.length?'applied-with-gates':'applied',
  timeH:state.timeH,dayPhase:state.dayPhase,
  applied:Object.freeze(applied),
  gated:Object.freeze(gated),
  support,
  capabilities:Object.freeze({webGL:capabilities?.webGL??null}),
  honesty:DAY_NIGHT_HONESTY
 });
}

export {DAY_PHASES};