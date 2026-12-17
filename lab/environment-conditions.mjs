/* SPDX-License-Identifier: Apache-2.0 */
/* W2-ENVIRONMENT: environmental conditions (mission §13). Configurable,
   reproducible condition states — day/night, sunrise/sunset, rain, snow,
   fog, wet surfaces, ice, wind, dust, temperature, visibility, road
   friction, seasons, lighting intensity, headlight-dependent visibility and
   dynamic weather transitions — each carrying simulation-relevant
   parameters.

   The exported simulation-condition contract (friction, visibility, sensor
   ranges, lighting) is the interface the physics and sensor workstreams
   consume; §13 requires conditions to connect to physics/sensor models, so
   every derived value is labelled with its model and interpretation. All
   models are simplified, deterministic, uncalibrated educational fixtures:
   simulated values are never measured values and confer no qualification. */
import {ROAD_SURFACES} from './environment-surfaces.mjs';
import {createSeededRandom, admitSeed} from './environment-random.mjs';

export const CONDITION_SCHEMA='zarc-studio.condition-state/1';
export const SIMULATION_CONDITION_CONTRACT='zarc-studio.simulation-conditions/1';
export const CONDITIONS_GENERATOR='zarc-studio.conditions/1';
export const WEATHER_KINDS=Object.freeze(['clear','rain','snow','fog','dust']);
export const SEASONS=Object.freeze(['spring','summer','autumn','winter']);
export const SURFACE_STATES=Object.freeze(['dry','wet','snow-covered','ice']);
export const DAY_PHASES=Object.freeze(['night','astronomical-twilight','nautical-twilight','civil-twilight','sunrise','day','sunset']);
const G=9.80665;

const fail=message=>{throw new Error(message)};
const num=(value,lo,hi,label)=>{
 if(typeof value!=='number'||!Number.isFinite(value)||value<lo||value>hi)fail(`${label} must be a finite number in [${lo}, ${hi}]`);
 return value;
};
const str=(value,label,max=80)=>{
 if(typeof value!=='string'||!value.length||value.length>max)fail(`${label} must be a 1-${max} character string`);
 return value;
};
const oneOf=(value,allowed,label)=>{
 if(!allowed.includes(value))fail(`${label} must be one of ${allowed.join(', ')}`);
 return value;
};
const round=(value,places=4)=>{const f=10**places;return Math.round(value*f)/f};
const clone=value=>JSON.parse(JSON.stringify(value));

/* ------------------------------------------------------------- solar model */

/* Simplified deterministic solar geometry: declination from day-of-year and
   an hour-angle elevation model. Uncalibrated; adequate for lighting
   classification, not for ephemeris-grade position. */
export function solarProfile({latDeg,dayOfYear,timeH}){
 num(latDeg,-85,85,'Latitude');
 num(dayOfYear,1,365,'Day of year');
 num(timeH,0,24,'Time of day');
 const latitude=latDeg*Math.PI/180;
 const declination=23.44*Math.sin(2*Math.PI*(284+dayOfYear)/365)*Math.PI/180;
 const hourAngle=15*(timeH-12)*Math.PI/180;
 const sinElevation=Math.sin(latitude)*Math.sin(declination)+Math.cos(latitude)*Math.cos(declination)*Math.cos(hourAngle);
 const elevationDeg=round(Math.asin(Math.min(Math.max(sinElevation,-1),1))*180/Math.PI,3);
 // Sunrise/settlement hour angles from the horizon-crossing equation.
 const cosH0=-Math.tan(latitude)*Math.tan(declination);
 let sunriseH=null,sunsetH=null;
 if(cosH0>=-1&&cosH0<=1){
  const H0=Math.acos(cosH0)*180/Math.PI/15;
  sunriseH=round(12-H0,3);
  sunsetH=round(12+H0,3);
 }
 // Twilight band mapping on solar elevation (degrees).
 let dayPhase;
 if(elevationDeg>6)dayPhase='day';
 else if(elevationDeg>0.5&&timeH<12&&sunriseH!==null&&Math.abs(timeH-sunriseH)<0.75)dayPhase='sunrise';
 else if(elevationDeg>0.5&&timeH>=12&&sunsetH!==null&&Math.abs(timeH-sunsetH)<0.75)dayPhase='sunset';
 else if(elevationDeg>0)dayPhase='civil-twilight';
 else if(elevationDeg>-6)dayPhase='nautical-twilight';
 else if(elevationDeg>-12)dayPhase='astronomical-twilight';
 else dayPhase='night';
 // Lighting intensity: smooth ramp from full darkness to daylight across the
 // -6 deg .. +6 deg elevation band; a declarative 0..1 fixture value.
 const ramp=Math.min(Math.max((elevationDeg+6)/12,0),1);
 const lightingIntensity=round(ramp*ramp*(3-2*ramp),4);
 return Object.freeze({latDeg,dayOfYear,timeH,elevationDeg,azimuthDeg:round(((15*(timeH-12)+180)%360),2),sunriseH,sunsetH,dayPhase,lightingIntensity,interpretation:'simplified deterministic solar fixture; not an ephemeris'});
}

/* ------------------------------------------------------------ surface state */

export function deriveSurfaceState({weather,temperatureC,baseSurface='dry'}){
 oneOf(weather,WEATHER_KINDS,'Weather');
 oneOf(baseSurface,SURFACE_STATES,'Base surface');
 num(temperatureC,-40,50,'Temperature');
 if(weather==='snow')return 'snow-covered';
 if(weather==='rain')return temperatureC<=0?'ice':'wet';
 if(weather==='fog')return baseSurface==='ice'?'ice':baseSurface==='snow-covered'?'snow-covered':'wet';
 if(weather==='dust')return baseSurface==='ice'?'ice':'dry';
 // clear
 if(temperatureC<=-2&&baseSurface==='wet')return 'ice';
 if(temperatureC<=0&&baseSurface==='snow-covered')return 'snow-covered';
 return baseSurface==='ice'&&temperatureC>4?'wet':baseSurface;
}

/* --------------------------------------------------------------- friction */

const SURFACE_STATE_TO_KEY=Object.freeze({'dry':'dry-asphalt','wet':'wet-asphalt','snow-covered':'snow','ice':'ice'});

/* Effective tyre-road friction from surface state and precipitation intensity,
   following the STU-SIM-006 surface-weather band model (band midpoint reduced
   toward the band floor with precipitation). Uncalibrated educational fixture;
   consumed as physics input through simulationConditionContract. */
export function deriveFriction({surfaceState,precipitationMmPerH=0}){
 oneOf(surfaceState,SURFACE_STATES,'Surface state');
 num(precipitationMmPerH,0,100,'Precipitation');
 const key=SURFACE_STATE_TO_KEY[surfaceState];
 const band=ROAD_SURFACES[key].muBand;
 const mid=(band[0]+band[1])/2;
 const intensity=precipitationMmPerH/100;
 const effectiveMu=round(mid-(mid-band[0])*intensity,4);
 return Object.freeze({model:'surface-weather-band/1',surfaceState,surfaceKey:key,band:Object.freeze([...band]),effectiveMu,unit:'1',interpretation:'uncalibrated surface-weather band fixture; physics input, not a measured friction'});
}

/* -------------------------------------------------------------- visibility */

export function deriveVisibilityM({weather,precipitationMmPerH=0,dustLevel=0}){
 oneOf(weather,WEATHER_KINDS,'Weather');
 num(precipitationMmPerH,0,100,'Precipitation');
 num(dustLevel,0,1,'Dust level');
 let visibilityM;
 switch(weather){
  case 'clear':visibilityM=10000;break;
  case 'fog':visibilityM=round(500-400*dustLevel,1);break;
  case 'rain':visibilityM=Math.max(500,10000-precipitationMmPerH*60);break;
  case 'snow':visibilityM=Math.max(300,10000-precipitationMmPerH*80);break;
  case 'dust':visibilityM=Math.max(200,5000-dustLevel*4800);break;
  default:fail('Unhandled weather');
 }
 return round(Math.min(Math.max(visibilityM,20),20000),1);
}

/* Headlight-dependent visibility: ambient lighting alone bounds the usable
   forward range to a small floor; headlights add a bounded forward bonus on
   top of it, capped by the atmospheric visibility. Sensor ranges for
   fog/rain/dust attenuation are likewise declarative fixtures. */
export const AMBIENT_FLOOR_M=20;
export const AMBIENT_DAYLIGHT_M=1000;
export const HEADLIGHT_BONUS_M=150;
export function effectiveSensorRanges({visibilityM,lightingIntensity,headlightsOn=false,weather='clear',precipitationMmPerH=0}){
 num(visibilityM,20,20000,'Visibility');
 num(lightingIntensity,0,1,'Lighting intensity');
 num(precipitationMmPerH,0,100,'Precipitation');
 oneOf(weather,WEATHER_KINDS,'Weather');
 const ambientM=AMBIENT_FLOOR_M+lightingIntensity*(AMBIENT_DAYLIGHT_M-AMBIENT_FLOOR_M);
 const cameraRangeM=round(Math.min(visibilityM,ambientM+(headlightsOn?HEADLIGHT_BONUS_M:0)),1);
 const attenuation=weather==='fog'?0.5:weather==='rain'||weather==='snow'?0.75:weather==='dust'?0.6:1;
 const lidarRangeM=round(Math.min(250,250-precipitationMmPerH*1.2)*attenuation,1);
 const radarRangeM=round(Math.min(300,300-precipitationMmPerH*0.4)*(weather==='fog'?0.85:1),1);
 return Object.freeze({cameraRangeM,lidarRangeM,radarRangeM,headlightsOn,interpretation:'declarative sensor-range fixtures; not calibrated sensor models'});
}

/* --------------------------------------------------------- condition state */

export function createConditionState({
 timeH=12,dayOfYear=172,season='summer',latDeg=52.5,
 weather='clear',precipitationMmPerH=0,dustLevel=0,
 temperatureC=18,windMps=3,windDirectionDeg=0,
 visibilityM=null,surfaceState=null,baseSurface='dry',
 headlightPolicy='auto'
}={}){
 num(timeH,0,24,'Time of day');
 num(dayOfYear,1,365,'Day of year');
 oneOf(season,SEASONS,'Season');
 num(latDeg,-85,85,'Latitude');
 oneOf(weather,WEATHER_KINDS,'Weather');
 num(precipitationMmPerH,0,100,'Precipitation');
 num(dustLevel,0,1,'Dust level');
 num(temperatureC,-40,50,'Temperature');
 num(windMps,0,60,'Wind speed');
 num(windDirectionDeg,0,360,'Wind direction');
 if(visibilityM!==null)num(visibilityM,20,20000,'Visibility');
 if(surfaceState!==null)oneOf(surfaceState,SURFACE_STATES,'Surface state');
 oneOf(baseSurface,SURFACE_STATES,'Base surface');
 oneOf(headlightPolicy,['auto','on','off'],'Headlight policy');
 const solar=solarProfile({latDeg,dayOfYear,timeH});
 const resolvedSurface=surfaceState??deriveSurfaceState({weather,temperatureC,baseSurface});
 const resolvedVisibility=visibilityM??deriveVisibilityM({weather,precipitationMmPerH,dustLevel});
 const friction=deriveFriction({surfaceState:resolvedSurface,precipitationMmPerH:weather==='rain'||weather==='snow'?precipitationMmPerH:0});
 const headlightsOn=headlightPolicy==='on'||(headlightPolicy==='auto'&&solar.lightingIntensity<0.35);
 const sensors=effectiveSensorRanges({visibilityM:resolvedVisibility,lightingIntensity:solar.lightingIntensity,headlightsOn,weather,precipitationMmPerH});
 const state=Object.freeze({
  schema:CONDITION_SCHEMA,
  generator:CONDITIONS_GENERATOR,
  timeH,dayOfYear,season,latDeg,
  weather,precipitationMmPerH,dustLevel,
  temperatureC,windMps,windDirectionDeg,
  surfaceState:resolvedSurface,
  visibilityM:resolvedVisibility,
  solar,
  headlightsOn,
  sensors,
  friction,
  interpretation:'Simulated environmental condition fixture; derived values are uncalibrated and are physics/sensor inputs, never measurements'
 });
 return state;
}

export function validateConditionState(state){
 if(!state||typeof state!=='object'||Array.isArray(state))fail('Condition state must be an object');
 if(state.schema!==CONDITION_SCHEMA)fail('Unsupported condition schema');
 return createConditionState({
  timeH:state.timeH,dayOfYear:state.dayOfYear,season:state.season,latDeg:state.latDeg,
  weather:state.weather,precipitationMmPerH:state.precipitationMmPerH,dustLevel:state.dustLevel,
  temperatureC:state.temperatureC,windMps:state.windMps,windDirectionDeg:state.windDirectionDeg,
  visibilityM:state.visibilityM,surfaceState:state.surfaceState,baseSurface:state.baseSurface??'dry',
  headlightPolicy:state.headlightsOn?'on':'auto'
 });
}

/* ------------------------------------------------------------- scheduler */

/* Deterministic dynamic-weather scheduler. Keyframes interpolate continuous
   quantities (temperature, precipitation, wind, visibility) linearly and snap
   discrete state (weather, surface) forward-held from the preceding keyframe.
   A seeded per-minute gust term keeps wind reproducible without breaking the
   keyframe contract. */
export function createConditionsScheduler({seed=1,season='summer',latDeg=52.5,dayOfYear=172,wrap=true,script=[]}={}){
 admitSeed(seed);
 oneOf(season,SEASONS,'Season');
 num(latDeg,-85,85,'Latitude');
 num(dayOfYear,1,365,'Day of year');
 if(!Array.isArray(script)||!script.length)fail('Scheduler requires a non-empty keyframe script');
 const keyframes=script.map((entry,index)=>{
  if(!entry||typeof entry!=='object')fail(`Keyframe ${index} must be an object`);
  const allowed=['tH','weather','temperatureC','windMps','windDirectionDeg','precipitationMmPerH','dustLevel','visibilityM','surfaceState'];
  for(const key of Object.keys(entry))if(!allowed.includes(key))fail(`Keyframe ${index} carries undeclared field ${key}`);
  num(entry.tH??0,0,24,`Keyframe ${index} time`);
  if(entry.weather!==undefined)oneOf(entry.weather,WEATHER_KINDS,`Keyframe ${index} weather`);
  if(entry.temperatureC!==undefined)num(entry.temperatureC,-40,50,`Keyframe ${index} temperature`);
  if(entry.windMps!==undefined)num(entry.windMps,0,60,`Keyframe ${index} wind`);
  if(entry.windDirectionDeg!==undefined)num(entry.windDirectionDeg,0,360,`Keyframe ${index} wind direction`);
  if(entry.precipitationMmPerH!==undefined)num(entry.precipitationMmPerH,0,100,`Keyframe ${index} precipitation`);
  if(entry.dustLevel!==undefined)num(entry.dustLevel,0,1,`Keyframe ${index} dust`);
  if(entry.visibilityM!==undefined)num(entry.visibilityM,20,20000,`Keyframe ${index} visibility`);
  if(entry.surfaceState!==undefined)oneOf(entry.surfaceState,SURFACE_STATES,`Keyframe ${index} surface`);
  return {...entry,tH:entry.tH??0};
 }).sort((a,b)=>a.tH-b.tH);
 for(let i=1;i<keyframes.length;i++)if(keyframes[i].tH===keyframes[i-1].tH)fail('Keyframe times must be strictly increasing');
 const rng=createSeededRandom(seed);
 const gustTable=Array.from({length:24*60},()=>round(rng.range(-1.5,1.5),3));
 const sample=(field,index,fallback)=>{
  // forward-held lookup across sorted keyframes
  let chosen=fallback;
  for(const frame of keyframes)if(Object.hasOwn(frame,field)&&frame.tH<=index)chosen=frame[field];
  return chosen;
 };
 const interpolate=(field,index,fallback)=>{
  let lower=null,upper=null;
  for(const frame of keyframes)if(Object.hasOwn(frame,field)){
   if(frame.tH<=index)lower=frame;
   if(upper===null&&frame.tH>index)upper=frame;
  }
  if(lower===null&&upper===null)return fallback;
  if(lower===null)return upper[field];
  if(upper===null)return lower[field];
  if(upper.tH===lower.tH)return lower[field];
  const t=(index-lower.tH)/(upper.tH-lower.tH);
  return lower[field]+(upper[field]-lower[field])*t;
 };
 return Object.freeze({
  schema:'zarc-studio.conditions-scheduler/1',seed,season,latDeg,dayOfYear,wrap,
  keyframes:clone(keyframes),
  conditionsAt(timeH){
   num(timeH,0,24,'Scheduler time');
   const minute=Math.floor(timeH*60)% (24*60);
   const weather=sample('weather',timeH,'clear');
   const surfaceState=sample('surfaceState',timeH,null);
   const temperatureC=round(interpolate('temperatureC',timeH,15),2);
   const baseWind=interpolate('windMps',timeH,3);
   const windMps=round(Math.max(0,baseWind+gustTable[minute]),2);
   const windDirectionDeg=round(interpolate('windDirectionDeg',timeH,0),1);
   const precipitationMmPerH=round(Math.max(0,interpolate('precipitationMmPerH',timeH,0)),2);
   const dustLevel=round(Math.min(Math.max(interpolate('dustLevel',timeH,0),0),1),3);
   const explicitVisibility=interpolate('visibilityM',timeH,null);
   const visibilityM=explicitVisibility===null?undefined:round(Math.max(20,explicitVisibility),1);
   return createConditionState({
    timeH,dayOfYear,season,latDeg,
    weather,precipitationMmPerH,dustLevel,
    temperatureC,windMps,windDirectionDeg,
    visibilityM,surfaceState,baseSurface:'dry',
    headlightPolicy:'auto'
   });
  },
  seasonTemperatureOffset(){
   return {spring:-4,summer:0,autumn:-6,winter:-14}[season];
  }
 });
}

/* ------------------------------------------- simulation-condition contract */

/* The contract physics and sensor workstreams consume. Friction feeds tyre/
   contact models; visibility and sensor ranges feed perception models;
   lighting and headlight state feed camera/lighting models. Everything is a
   simulated input, never a measured quantity. */
export function simulationConditionContract(conditions){
 if(conditions&&typeof conditions==='object'&&conditions.schema===SIMULATION_CONDITION_CONTRACT)return conditions;
 const state=validateConditionState(conditions);
 return Object.freeze({
  schema:SIMULATION_CONDITION_CONTRACT,
  timeH:state.timeH,
  dayPhase:state.solar.dayPhase,
  lightingIntensity:state.solar.lightingIntensity,
  headlightsOn:state.headlightsOn,
  weather:state.weather,
  season:state.season,
  temperatureC:state.temperatureC,
  windMps:state.windMps,
  windDirectionDeg:state.windDirectionDeg,
  precipitationMmPerH:state.precipitationMmPerH,
  visibilityM:state.visibilityM,
  surfaceState:state.surfaceState,
  friction:state.friction,
  maximumBrakingDecelerationMps2:round(state.friction.effectiveMu*G,3),
  sensors:state.sensors,
  gradeAccelerationMps2:0,
  interpretation:'Simulated condition contract; friction, visibility and sensor ranges are uncalibrated inputs to physics and sensor models, never measurements'
 });
}

/* Thin adapters so each workstream reads only the fields it owns. */
export function physicsFrictionInput(contract){
 const validated=simulationConditionContract(contract);
 return Object.freeze({
  effectiveMu:validated.friction.effectiveMu,
  band:validated.friction.band,
  surfaceState:validated.surfaceState,
  maximumBrakingDecelerationMps2:validated.maximumBrakingDecelerationMps2,
  model:validated.friction.model,
  interpretation:validated.interpretation
 });
}
export function sensorAtmosphereInput(contract){
 const validated=simulationConditionContract(contract);
 return Object.freeze({
  visibilityM:validated.visibilityM,
  cameraRangeM:validated.sensors.cameraRangeM,
  lidarRangeM:validated.sensors.lidarRangeM,
  radarRangeM:validated.sensors.radarRangeM,
  lightingIntensity:validated.lightingIntensity,
  headlightsOn:validated.headlightsOn,
  precipitationMmPerH:validated.precipitationMmPerH,
  windMps:validated.windMps,
  interpretation:validated.interpretation
 });
}
/* Aerodynamic wind input for the vehicle physics provider (physics-vehicle
   accepts {speedMps,directionDeg}). The bearing is the compass direction the
   wind blows TOWARD in the studio world frame (0 deg = north/+y, 90 deg =
   east/+x); the §13 contract carries the same convention. Simulated input,
   never a measured wind. */
export function physicsWindInput(contract){
 const validated=simulationConditionContract(contract);
 return Object.freeze({
  speedMps:validated.windMps,
  directionDeg:validated.windDirectionDeg,
  convention:'compass bearing the wind blows toward; 0 deg = north (+y), 90 deg = east (+x)',
  interpretation:'Simulated condition wind projected onto the vehicle aerodynamic input; uncalibrated, never a measured wind'
 });
}

/* Seasonal appearance descriptors: declarative tint/coverage hints for the
   renderer and scenario layers; no rendering is performed here. */
export function seasonalAppearance(season){
 oneOf(season,SEASONS,'Season');
 return Object.freeze({
  season,
  vegetationTint:{spring:'fresh-green',summer:'deep-green',autumn:'amber',winter:'dormant'}[season],
  groundCoverage:{spring:'patchy',summer:'full',autumn:'falling-leaves',winter:'snow-prone'}[season],
  daylightBandHours:{spring:[7,19],summer:[6,21],autumn:[7,18],winter:[8,16]}[season],
  interpretation:'declarative seasonal appearance fixture; rendering consumption belongs to the renderer workstream'
 });
}