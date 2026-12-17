// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Virtual environment contracts for STU-SIM-006: declarative road, traffic,
   weather, friction and sensor model descriptors admitted according to a
   selected fidelity tier, with bounded deterministic derivation and published
   reference fixtures. Educational fixtures only; derived values are
   uncalibrated and never a physical qualification. No executable scenario
   code and no real-world environment data acquisition. */
function createEnvironmentModels(){
 const cp=x=>JSON.parse(JSON.stringify(x));
 const fail=m=>{throw new Error(m)};
 const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
 const fields=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
 const finite=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi;
 const integer=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
 const G=9.80665;
 const ENVIRONMENT_FIDELITIES=Object.freeze(['kinematic','friction-aware','sensor-aware']);
 const INTERPRETATION='Educational declarative environment fixture; derived values are uncalibrated and not a physical qualification';
 const SURFACES=Object.freeze({
  'dry-asphalt':Object.freeze({muBand:Object.freeze([0.8,1.0])}),
  'wet-asphalt':Object.freeze({muBand:Object.freeze([0.5,0.7])}),
  'snow':Object.freeze({muBand:Object.freeze([0.2,0.35])}),
  'ice':Object.freeze({muBand:Object.freeze([0.05,0.15])})});
 const FACET_MINIMUM=Object.freeze({road:'kinematic',traffic:'friction-aware',weather:'friction-aware',friction:'friction-aware',sensor:'sensor-aware'});
 const FACETS=Object.freeze({
  road:['surface','gradePercent','curvatureRadiusM'],
  traffic:['leaderSpeedMps','headwayS','densityVehPerKm'],
  weather:['precipitationIntensityMmPerH','visibilityM','ambientC'],
  friction:['model','overrideMu'],
  sensor:['latencyTicks','updateRateHz']});
 const atLeast=(selected,minimum)=>ENVIRONMENT_FIDELITIES.indexOf(selected)>=ENVIRONMENT_FIDELITIES.indexOf(minimum);

 function validateFacet(name,facet){
  if(!Object.hasOwn(FACETS,name))fail('Unknown environment facet');
  const keys=FACETS[name];
  if(!fields(facet,keys))fail('Invalid environment facet: '+name);
  if(name==='road'){
   if(!Object.hasOwn(SURFACES,facet.surface))fail('Unknown road surface');
   if(!finite(facet.gradePercent,-10,10)||!(facet.curvatureRadiusM===null||finite(facet.curvatureRadiusM,15,10000)))fail('Road parameters outside published limits');
  }else if(name==='traffic'){
   if(!finite(facet.leaderSpeedMps,0,70)||!finite(facet.headwayS,0.5,10)||!finite(facet.densityVehPerKm,0,200))fail('Traffic parameters outside published limits');
  }else if(name==='weather'){
   if(!finite(facet.precipitationIntensityMmPerH,0,100)||!finite(facet.visibilityM,20,20000)||!finite(facet.ambientC,-40,50))fail('Weather parameters outside published limits');
  }else if(name==='friction'){
   if(facet.model!=='surface-weather-band/1'||!(facet.overrideMu===null||finite(facet.overrideMu,0.05,1.5)))fail('Friction model outside published limits');
  }else if(name==='sensor'){
   if(!integer(facet.latencyTicks,0,10)||!finite(facet.updateRateHz,1,1000))fail('Sensor parameters outside published limits');
  }
 }
 function validateEnvironment(environment){
  if(!fields(environment,['fidelity','road','traffic','weather','friction','sensor']))fail('Invalid environment declaration');
  if(!ENVIRONMENT_FIDELITIES.includes(environment.fidelity))fail('Unknown environment fidelity');
  for(const name of Object.keys(FACETS)){
   const facet=environment[name];
   if(facet===null||facet===undefined)continue;
   if(!atLeast(environment.fidelity,FACET_MINIMUM[name]))fail('Facet '+name+' requires fidelity '+FACET_MINIMUM[name]);
   validateFacet(name,facet);
  }
  return cp(environment);
 }

 function deriveEnvironmentEffects(environment){
  const e=validateEnvironment(environment);
  const effects={schema:'zarc-studio.environment-effects/1',fidelity:e.fidelity,interpretation:INTERPRETATION};
  if(e.road&&atLeast(e.fidelity,'friction-aware')){
   const band=SURFACES[e.road.surface].muBand;
   const mid=(band[0]+band[1])/2;
   const intensity=e.weather===null||e.weather===undefined?0:e.weather.precipitationIntensityMmPerH/100;
   let mu=mid-(mid-band[0])*intensity;
   if(e.friction&&e.friction.overrideMu!==null)mu=e.friction.overrideMu;
   effects.friction={model:e.friction?e.friction.model:'surface-weather-band/1',effectiveMu:mu,band:cp(band),override:e.friction!==null&&e.friction!==undefined&&e.friction.overrideMu!==null,unit:'1'};
  }
  if(e.road)effects.road={surface:e.road.surface,gradeAccelerationMps2:G*e.road.gradePercent/100,gradeApproximation:'small-angle educational approximation; not a validated dynamics result',curvatureRadiusM:e.road.curvatureRadiusM};
  if(e.traffic)effects.traffic={requiredHeadwayM:e.traffic.leaderSpeedMps*e.traffic.headwayS,densityVehPerKm:e.traffic.densityVehPerKm,unit:'m'};
  if(e.weather)effects.weather={precipitationIntensityMmPerH:e.weather.precipitationIntensityMmPerH,visibilityM:e.weather.visibilityM,ambientC:e.weather.ambientC};
  if(e.sensor)effects.sensor={latencyTicks:e.sensor.latencyTicks,updateRateHz:e.sensor.updateRateHz};
  return cp(effects);
 }

 const ENVIRONMENT_FIXTURES=Object.freeze({
  'fixture-dry-highway':Object.freeze({fidelity:'friction-aware',road:Object.freeze({surface:'dry-asphalt',gradePercent:0,curvatureRadiusM:null}),traffic:Object.freeze({leaderSpeedMps:30,headwayS:2,densityVehPerKm:20}),weather:Object.freeze({precipitationIntensityMmPerH:0,visibilityM:10000,ambientC:20}),friction:null,sensor:null}),
  'fixture-rain-commute':Object.freeze({fidelity:'sensor-aware',road:Object.freeze({surface:'wet-asphalt',gradePercent:2,curvatureRadiusM:200}),traffic:Object.freeze({leaderSpeedMps:20,headwayS:1.5,densityVehPerKm:40}),weather:Object.freeze({precipitationIntensityMmPerH:25,visibilityM:4000,ambientC:12}),friction:null,sensor:Object.freeze({latencyTicks:1,updateRateHz:100})}),
  'fixture-ice-lane':Object.freeze({fidelity:'friction-aware',road:Object.freeze({surface:'ice',gradePercent:-3,curvatureRadiusM:null}),traffic:Object.freeze({leaderSpeedMps:15,headwayS:3,densityVehPerKm:5}),weather:Object.freeze({precipitationIntensityMmPerH:5,visibilityM:8000,ambientC:-10}),friction:null,sensor:null})});
 function compareEnvironmentFixture(environment,fixtureId){
  const e=validateEnvironment(environment);
  if(!Object.hasOwn(ENVIRONMENT_FIXTURES,fixtureId))fail('Unknown environment reference fixture');
  const fixture=ENVIRONMENT_FIXTURES[fixtureId],differences=[];
  const compare=(facet,keys)=>{
   const expected=fixture[facet],actual=e[facet];
   if((expected===null||expected===undefined)!==(actual===null||actual===undefined)){differences.push({facet,field:'presence',expected:expected??null,actual:actual??null});return;}
   if(expected===null||expected===undefined)return;
   for(const k of keys)if(expected[k]!==actual[k])differences.push({facet,field:k,expected:expected[k],actual:actual[k]});
  };
  if(fixture.fidelity!==e.fidelity)differences.push({facet:'fidelity',field:'fidelity',expected:fixture.fidelity,actual:e.fidelity});
  compare('road',FACETS.road);compare('traffic',FACETS.traffic);compare('weather',FACETS.weather);compare('friction',FACETS.friction);compare('sensor',FACETS.sensor);
  return cp({schema:'zarc-studio.environment-fixture-comparison/1',fixtureId,compatible:differences.length===0,differences,interpretation:'Strict declared fixture comparison; a match is not environment or vehicle qualification'});
 }

 return {ENVIRONMENT_FIDELITIES,SURFACES,FACET_MINIMUM,validateEnvironment,deriveEnvironmentEffects,compareEnvironmentFixture,ENVIRONMENT_FIXTURES};
}
export const {ENVIRONMENT_FIDELITIES,SURFACES,FACET_MINIMUM,validateEnvironment,deriveEnvironmentEffects,compareEnvironmentFixture,ENVIRONMENT_FIXTURES}=createEnvironmentModels();