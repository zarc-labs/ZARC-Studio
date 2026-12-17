/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W1-ENV-WORLD (mission §12/§13): the consumption adapter that wires the
   admitted environment documents and environmental conditions into the live
   product path — renderer view data (lab/renderer.mjs), physics-kernel
   colliders, simulation-side lane/pedestrian queries and tyre-friction input.

   Pure data, headless and deterministic: no Babylon, no DOM, no Node
   built-ins. Every derived value is an uncalibrated simulated fixture and is
   labelled as such; nothing here is a measurement and nothing confers
   qualification. */
import {
 validateEnvironmentDocument,terrainMeshData,roadMeshData,environmentDigest,
 sampleElevationM,createWorldCoordinates
} from './environment-generator.mjs';
import {ROAD_SURFACES} from './environment-surfaces.mjs';
import {simulationConditionContract,deriveFriction,seasonalAppearance} from './environment-conditions.mjs';
import {validateEnvironment} from './environment-models.mjs';

export const DE_ENVIRONMENT_VIEW='zarc-studio.de-environment-view/1';
/* Rendered-feature cap for one environment world. The renderer reports any
   dropped features instead of silently thinning the environment. */
export const MAX_VIEW_FEATURES=512;
const G=9.80665;
const round=(value,places=3)=>{const f=10**places;return Math.round(value*f)/f};
const fail=message=>{throw new Error(message)};

/* Accepts a condition state, an already-built simulation-condition contract,
   or null. Returns the canonical contract or null. */
export function conditionContractFrom(value){
 if(value===null||value===undefined)return null;
 return simulationConditionContract(value);
}

/* Deterministic signal phase at an hour of day: phases repeat with their
   declared durations; offsetS shifts the cycle start. Declarative fixture —
   the same schedule the renderer colours signal heads with. */
export function signalPhaseAt(signal,timeH){
 if(!signal||!Array.isArray(signal.phases)||!signal.phases.length)fail('Signal requires declared phases');
 if(typeof timeH!=='number'||!Number.isFinite(timeH)||timeH<0||timeH>24)fail('Signal time must be an hour in [0, 24]');
 const cycleS=round(signal.phases.reduce((sum,phase)=>sum+phase.durationS,0),3);
 const t=(((timeH*3600)-(signal.offsetS??0))%cycleS+cycleS)%cycleS;
 let accumulated=0;
 for(const phase of signal.phases){accumulated+=phase.durationS;if(t<accumulated)return phase.state;}
 return signal.phases[signal.phases.length-1].state;
}

function featurePrimitive(kind){
 if(kind==='tree')return {primitive:'cylinder'};
 if(kind==='streetlight')return {primitive:'cylinder'};
 if(kind==='bollard')return {primitive:'cylinder'};
 if(kind==='pier')return {primitive:'cylinder'};
 return {primitive:'box'};
}
function featureDimensions(entry){
 const size=entry.sizeM&&typeof entry.sizeM==='object'?entry.sizeM:{};
 const widthM=size.widthM??(entry.primitive==='cylinder'?(entry.heightM??1)*.15:1);
 const depthM=size.depthM??widthM;
 const heightM=entry.heightM??(entry.primitive==='cylinder'?8:1);
 return {widthM:round(widthM,3),depthM:round(depthM,3),heightM:round(heightM,3)};
}

/* The renderer-facing view: plain, Babylon-ready data derived from a validated
   environment document plus an optional condition contract. Conditions null
   selects a declarative clear-noon default so the geometry view always has a
   complete lighting/appearance descriptor. */
export function buildEnvironmentView(document,conditions=null){
 const env=validateEnvironmentDocument(document);
 /* The solar profile rides on a condition state; an already-built contract
    carries only its derived fields, so solar stays null for contracts. */
 const solar=(conditions&&typeof conditions==='object'&&conditions.solar)||null;
 const contract=conditionContractFrom(conditions);
 const season=contract?contract.season:'summer';
 const appearance=seasonalAppearance(season);
 const terrain=terrainMeshData(env.terrain);
 const roads=env.roads.map(road=>Object.freeze({
  id:road.id,surface:road.surface,speedLimitKph:road.speedLimitKph,widthM:road.widthM,
  laneCount:road.laneCount,laneWidthM:road.laneWidthM,gradePercent:road.gradePercent,
  markings:Object.freeze({...road.markings,crosswalks:[...road.markings.crosswalks]}),
  streetlights:road.lighting.streetlights,guardrails:road.safety.guardrails,
  mesh:roadMeshData(road,env.terrain)
 }));
 const buildings=env.buildings.map(building=>{
  const xs=building.footprint.map(p=>p.xM),zs=building.footprint.map(p=>p.zM);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
  const centerM={xM:round((minX+maxX)/2,3),zM:round((minZ+maxZ)/2,3)};
  return Object.freeze({id:building.id,use:building.use,floors:building.floors,indoor:building.indoor,
   heightM:building.heightM,centerM,
   halfExtentsM:{xM:round((maxX-minX)/2,3),zM:round((maxZ-minZ)/2,3)},
   baseElevationM:sampleElevationM(env.terrain,centerM.xM,centerM.zM)});
 });
 const allFeatures=[
  ...env.vegetation.map(entry=>({category:'vegetation',...entry})),
  ...env.furniture.map(entry=>({category:'furniture',...entry})),
  ...env.obstacles.map(entry=>({category:'obstacle',...entry}))
 ];
 const tiles=createWorldCoordinates({tileSizeM:env.world.tileSizeM,halfExtentM:env.world.halfExtentM});
 const features=allFeatures.slice(0,MAX_VIEW_FEATURES).map(entry=>{
  const primitive=featurePrimitive(entry.kind);
  return Object.freeze({id:entry.id,category:entry.category,kind:entry.kind,headingDeg:entry.headingDeg,
   position:entry.position,tile:tiles.tileFor(entry.position.xM,entry.position.zM),
   ...primitive,dimensionsM:featureDimensions(entry),
   baseElevationM:sampleElevationM(env.terrain,entry.position.xM,entry.position.zM)});
 });
 const signs=env.signs.map(sign=>Object.freeze({id:sign.id,type:sign.type,position:sign.position,
  headingDeg:sign.headingDeg,valueKph:sign.valueKph,
  baseElevationM:sampleElevationM(env.terrain,sign.position.xM,sign.position.zM)}));
 const signals=env.signals.map(signal=>Object.freeze({id:signal.id,kind:signal.kind,position:signal.position,
  headingDeg:signal.headingDeg,offsetS:signal.offsetS,phases:signal.phases.map(phase=>({...phase})),
  cycleS:round(signal.phases.reduce((sum,phase)=>sum+phase.durationS,0),3),
  baseElevationM:sampleElevationM(env.terrain,signal.position.xM,signal.position.zM)}));
 const pedestrianAreas=env.pedestrianAreas.map(area=>Object.freeze({id:area.id,rect:{...area.rect},
  baseElevationM:sampleElevationM(env.terrain,area.rect.xM+area.rect.widthM/2,area.rect.zM+area.rect.depthM/2),
  trigger:Object.freeze({id:area.id+'-trigger',kind:'aabb',
   center:[area.rect.xM+area.rect.widthM/2,1,area.rect.zM+area.rect.depthM/2],
   halfExtents:[area.rect.widthM/2,1,area.rect.depthM/2]})}));
 const lighting=contract?Object.freeze({
  weather:contract.weather,season,dayPhase:contract.dayPhase,
  lightingIntensity:contract.lightingIntensity,headlightsOn:contract.headlightsOn,
  temperatureC:contract.temperatureC,windMps:contract.windMps,windDirectionDeg:contract.windDirectionDeg,
  precipitationMmPerH:contract.precipitationMmPerH,visibilityM:contract.visibilityM,
  surfaceState:contract.surfaceState,friction:contract.friction,sensors:contract.sensors,
  timeH:contract.timeH??null,
  sun:Object.freeze({elevationDeg:solar?.elevationDeg??null,azimuthDeg:solar?.azimuthDeg??null,
   sunriseH:solar?.sunriseH??null,sunsetH:solar?.sunsetH??null,
   interpretation:'simplified deterministic solar fixture; not an ephemeris'}),
  sunDirectionM:Object.freeze(sunDirectionFromSolar(solar)),
  fog:Object.freeze({...fogDescriptor(contract.visibilityM,contract.weather),
   interpretation:'declarative exponential-extinction fixture; optical density, not a scattering simulation'}),
  roadTint:roadTintDescriptor(contract.surfaceState)
 }):Object.freeze({
  weather:'clear',season,dayPhase:'day',lightingIntensity:1,headlightsOn:false,
  temperatureC:18,windMps:3,windDirectionDeg:0,precipitationMmPerH:0,visibilityM:20000,
  surfaceState:'dry',friction:null,sensors:null,timeH:12,
  sun:Object.freeze({elevationDeg:null,azimuthDeg:null,sunriseH:null,sunsetH:null,
   interpretation:'no condition contract supplied; declarative clear-noon default'}),
  sunDirectionM:[0.45,1,-0.7],
  fog:Object.freeze({enabled:false,extinctionPerM:0,colorHex:'#b8c4d4',visibilityM:20000,
   interpretation:'declarative exponential-extinction fixture'}),
  roadTint:null
 });
 return Object.freeze({
  schema:DE_ENVIRONMENT_VIEW,
  kind:env.kind,name:env.name,seed:env.seed,digest:environmentDigest(env),
  world:Object.freeze({halfExtentM:env.world.halfExtentM,tileSizeM:env.world.tileSizeM,
   geoAnchor:env.world.geoAnchor?Object.freeze({...env.world.geoAnchor}):null,
   coordinateSystem:env.world.coordinateSystem,
   tileFor(eastM,northM){return tiles.tileFor(eastM,northM)}}),
  terrain:Object.freeze({material:env.terrain.material,mesh:terrain,
   extentM:Object.freeze({...env.terrain.extentM}),cellSizeM:env.terrain.cellSizeM}),
  roads,buildings,features,signs,signals,pedestrianAreas,
  featuresDropped:allFeatures.length-features.length,
  lanes:env.lanes.map(entry=>Object.freeze({roadId:entry.roadId,
   lanes:entry.lanes.map(lane=>Object.freeze({laneIndex:lane.laneIndex,widthM:lane.widthM,
    lateralOffsetM:lane.lateralOffsetM,direction:lane.direction,surface:lane.surface,
    points:lane.points.map(point=>({...point}))}))})),
  structures:Object.freeze({tunnel:env.structures.tunnel,bridge:env.structures.bridge}),
  surfaceProperties:Object.freeze({roadSurfaces:env.surfaceProperties.roadSurfaces.map(entry=>({...entry}))}),
  appearance:Object.freeze({...appearance,terrainMaterial:env.terrain.material}),
  lighting,
  interpretation:'Simulated environment view data; declarative tints, fog density and solar values are uncalibrated fixtures, never measurements'
 });
}

/* Unit vector from the origin toward the sun for a solar profile. Azimuth is
   measured clockwise from north (+z); elevation above the horizon. */
function sunDirectionFromSolar(solar){
 if(!solar||solar.elevationDeg===null||solar.elevationDeg===undefined)return [0.45,1,-0.7];
 const el=solar.elevationDeg*Math.PI/180,az=(solar.azimuthDeg??180)*Math.PI/180;
 return [round(Math.cos(el)*Math.sin(az),4),round(Math.sin(el),4),round(Math.cos(el)*Math.cos(az),4)];
}
/* Declarative fog: 3 extinction lengths across the visibility distance gives
   ~5% transmittance at the visibility horizon. */
function fogDescriptor(visibilityM,weather){
 const visibility=typeof visibilityM==='number'&&visibilityM>0?visibilityM:20000;
 const colors={clear:'#b8c4d4',rain:'#8d99a8',snow:'#dfe6ec',fog:'#c3ccd6',dust:'#c9b79a'};
 return {enabled:weather!=='clear'&&visibility<5000,extinctionPerM:round(3/visibility,6),
  colorHex:colors[weather]??'#b8c4d4',visibilityM:visibility};
}
/* Wet/snow/ice overlay descriptors for the road ribbon; null when dry. */
function roadTintDescriptor(surfaceState){
 if(surfaceState==='wet')return {surfaceState,tintHex:'#3a3f45',roughness:.35,opacityScale:1};
 if(surfaceState==='snow-covered')return {surfaceState,tintHex:'#e6ecf1',roughness:.8,opacityScale:1};
 if(surfaceState==='ice')return {surfaceState,tintHex:'#cfe0ea',roughness:.12,opacityScale:1};
 return null;
}

/* Physics-kernel input derived from an environment document. The kernel
   admits heightfields of at most 256x256 cells with cell size in [0.05, 50] m
   and heights within ±50 m; the terrain is resampled bilinearly onto a kernel-
   sized grid and an out-of-range terrain is refused with the kernel reason
   rather than silently clamped. Obstacles become static boxes (kernel static
   cap 32) and pedestrian areas become AABB triggers; overflow counts are
   reported, never dropped silently. */
export function environmentPhysicsInput(document,{maxColliders=32}={}){
 const env=validateEnvironmentDocument(document);
 const terrain=env.terrain;
 const extentX=terrain.extentM.widthM,extentZ=terrain.extentM.depthM;
 const columns=Math.min(256,Math.max(2,Math.floor(extentX/50)+1));
 const rows=Math.min(256,Math.max(2,Math.floor(extentZ/50)+1));
 const cellSizeM=round(extentX/Math.max(columns-1,1),4);
 const originX=-extentX/2,originZ=-extentZ/2;
 const heights=[];
 for(let r=0;r<rows;r++)for(let c=0;c<columns;c++){
  heights.push(sampleElevationM(terrain,originX+c*cellSizeM,originZ+r*cellSizeM));
 }
 const [hLo,hHi]=[-50,50];
 for(const height of heights){
  if(height<hLo||height>hHi)fail(`Environment terrain exceeds the physics-kernel heightfield window ±${hHi} m (peak ${Math.max(...heights)} m); resample a local window or flatten the terrain`);
 }
 const colliders=env.obstacles.slice(0,maxColliders).map(obstacle=>{
  const size=obstacle.sizeM&&typeof obstacle.sizeM==='object'?obstacle.sizeM:{};
  const half=[(size.widthM??1)/2,(size.heightM??1)/2,(size.depthM??1)/2];
  const base=sampleElevationM(terrain,obstacle.position.xM,obstacle.position.zM);
  return Object.freeze({id:obstacle.id,kind:obstacle.kind,
   min:[round(obstacle.position.xM-half[0],3),round(base,3),round(obstacle.position.zM-half[2],3)],
   max:[round(obstacle.position.xM+half[0],3),round(base+2*half[1],3),round(obstacle.position.zM+half[2],3)]});
 });
 const triggers=env.pedestrianAreas.slice(0,maxColliders).map(area=>Object.freeze({
  id:area.id+'-trigger',kind:'aabb',
  center:[area.rect.xM+area.rect.widthM/2,1,area.rect.zM+area.rect.depthM/2],
  halfExtents:[area.rect.widthM/2,1,area.rect.depthM/2]}));
 return Object.freeze({
  schema:'zarc-studio.environment-physics-input/1',
  heightfield:Object.freeze({id:'environment-terrain',originX,originZ,cellSizeM,columns,rows,
   heights:Object.freeze(heights)}),
  colliders:Object.freeze(colliders),
  triggers:Object.freeze(triggers),
  dropped:Object.freeze({colliders:Math.max(0,env.obstacles.length-colliders.length),
   triggers:Math.max(0,env.pedestrianAreas.length-triggers.length)}),
  interpretation:'Simulated collider input; kernel limits are published in physics-kernel and out-of-range terrain is refused, never clamped'
 });
}

/* Lane association for simulation consumption: the nearest admitted lane at a
   local position, with the planar distance in metres. */
export function laneAssociation(lanes,{xM,zM}={}){
 if(!Array.isArray(lanes)||!lanes.length)fail('Lane association requires lane geometry');
 if(typeof xM!=='number'||typeof zM!=='number'||!Number.isFinite(xM)||!Number.isFinite(zM))fail('Lane association position must be finite');
 let best=null;
 for(const road of lanes)for(const lane of road.lanes){
  for(let i=1;i<lane.points.length;i++){
   const a=lane.points[i-1],b=lane.points[i];
   const dx=b.xM-a.xM,dz=b.zM-a.zM,lengthSq=dx*dx+dz*dz||1;
   const t=Math.min(Math.max(((xM-a.xM)*dx+(zM-a.zM)*dz)/lengthSq,0),1);
   const px=a.xM+dx*t,pz=a.zM+dz*t;
   const distanceM=Math.hypot(xM-px,zM-pz);
   if(!best||distanceM<best.distanceM){
    best={roadId:road.roadId,laneIndex:lane.laneIndex,surface:lane.surface,
     widthM:lane.widthM,distanceM:round(distanceM,3),pointM:{xM:round(px,3),zM:round(pz,3)}};
   }
  }
 }
 return Object.freeze(best);
}

/* Pedestrian-area query: the area rectangle containing a position, or null. */
export function pedestrianAreaAt(pedestrianAreas,{xM,zM}={}){
 if(!Array.isArray(pedestrianAreas))fail('Pedestrian areas list required');
 for(const area of pedestrianAreas){
  const r=area.rect;
  if(xM>=r.xM&&xM<=r.xM+r.widthM&&zM>=r.zM&&zM<=r.zM+r.depthM)return Object.freeze({id:area.id,rect:{...r}});
 }
 return null;
}

/* Tyre-friction input for one road under the current conditions. A dry state
   uses the road's own surface band reduced toward the band floor with
   precipitation (the STU-SIM-006 band model); a wet/snow/ice state adopts the
   state band through deriveFriction. Uncalibrated educational fixture; the
   result feeds physics-tires magicFormulaForce as its friction parameter. */
export function environmentFriction({document,roadId,conditions=null}={}){
 const env=validateEnvironmentDocument(document);
 const contract=conditionContractFrom(conditions);
 const entry=env.surfaceProperties.roadSurfaces.find(candidate=>candidate.roadId===roadId);
 if(!entry)fail('Unknown road id for friction input: '+roadId);
 const surfaceState=contract?contract.surfaceState:'dry';
 const precipitation=contract?contract.precipitationMmPerH:0;
 if(surfaceState!=='dry'){
  const derived=deriveFriction({surfaceState,precipitationMmPerH:precipitation});
  return Object.freeze({...derived,roadId,roadSurface:entry.surface,model:'road-surface-weather/1',
   maximumBrakingDecelerationMps2:round(derived.effectiveMu*G,3),
   interpretation:'Uncalibrated surface-weather band fixture over the road surface vocabulary; tyre-model input, not a measured friction'});
 }
 const band=ROAD_SURFACES[entry.surface].muBand;
 const mid=(band[0]+band[1])/2;
 const intensity=Math.min(Math.max(precipitation/100,0),1);
 const effectiveMu=round(mid-(mid-band[0])*intensity,4);
 return Object.freeze({model:'road-surface-weather/1',surfaceState:'dry',surfaceKey:entry.surface,
  band:Object.freeze([...band]),effectiveMu,roadId,roadSurface:entry.surface,unit:'1',
  maximumBrakingDecelerationMps2:round(effectiveMu*G,3),
  interpretation:'Uncalibrated road-surface band fixture reduced with precipitation; tyre-model input, not a measured friction'});
}

/* Sensor-suite environment config from a condition contract. lab/sensor-models
   consumes config.environment.visibilityM (range clamp and occlusion),
   precipitationIntensityMmPerH (noise) and ambientC; this bridges the §13
   contract onto that live consumption path. */
export function sensorEnvironmentConfig(contract){
 const validated=conditionContractFrom(contract);
 if(!validated)return null;
 return Object.freeze({
  visibilityM:validated.visibilityM,
  precipitationIntensityMmPerH:validated.precipitationMmPerH,
  ambientC:validated.temperatureC,
  interpretation:'Simulated condition contract projected onto the sensor-suite environment input; not a calibrated atmosphere'
 });
}

/* Environment declaration for the vehicle physics provider from a §13
   condition contract (physics-vehicle admits environment-models declarations).
   The contract's temperature becomes the weather facet ambientC consumed by
   the powertrain thermal model, its surface state selects the road surface
   band (friction caps) and its precipitation/visibility ride along. Pure
   data; the declaration validates against environment-models, and any
   mismatch is refused there rather than clamped. Uncalibrated fixtures. */
const CONTRACT_SURFACE_TO_KEY=Object.freeze({dry:'dry-asphalt',wet:'wet-asphalt','snow-covered':'snow',ice:'ice'});
export function contractSurfaceKey(surfaceState){
 oneOfSurface(surfaceState);
 return CONTRACT_SURFACE_TO_KEY[surfaceState];
}
function oneOfSurface(surfaceState){
 if(!Object.hasOwn(CONTRACT_SURFACE_TO_KEY,surfaceState))fail('Unknown surface state');
}
export function environmentDeclarationFromContract(contract,{surface='dry-asphalt',gradePercent=0,curvatureRadiusM=null}={}){
 const validated=conditionContractFrom(contract);
 if(!validated)fail('Environment declaration requires a condition contract');
 // The declaration carries exactly the admitted environment-models keys; the
 // contract surface state is projected by the caller choosing `surface`
 // (contractSurfaceKey maps the §13 vocabulary onto the physics bands). An
 // out-of-domain declaration is refused by the validator, never clamped.
 return Object.freeze(validateEnvironment({
  fidelity:'friction-aware',
  road:Object.freeze({surface,gradePercent,curvatureRadiusM}),
  traffic:null,
  weather:Object.freeze({precipitationIntensityMmPerH:validated.precipitationMmPerH,visibilityM:validated.visibilityM,ambientC:validated.temperatureC}),
  friction:null,
  sensor:null
 }));
}