import test from 'node:test';
import assert from 'node:assert/strict';
import {
 WEATHER_KINDS,SEASONS,SURFACE_STATES,
 solarProfile,deriveSurfaceState,deriveFriction,deriveVisibilityM,effectiveSensorRanges,
 createConditionState,validateConditionState,
 createConditionsScheduler,simulationConditionContract,physicsFrictionInput,sensorAtmosphereInput,
 seasonalAppearance
} from '../lab/environment-conditions.mjs';

const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`);

test('solar model classifies day phase and lighting deterministically',()=>{
 const noon=solarProfile({latDeg:52.5,dayOfYear:172,timeH:12});
 const midnight=solarProfile({latDeg:52.5,dayOfYear:172,timeH:0});
 assert.equal(noon.dayPhase,'day');
 assert.equal(midnight.dayPhase,'night');
 assert.ok(noon.elevationDeg>midnight.elevationDeg);
 assert.ok(noon.lightingIntensity>0.9);
 assert.ok(midnight.lightingIntensity<0.05);
 assert.ok(noon.sunriseH!==null&&noon.sunriseH>0&&noon.sunriseH<12);
 assert.ok(nightPolarCheck());
 function nightPolarCheck(){
  // High-latitude winter: short day, sunrise after 08:30 local solar time.
  const winter=solarProfile({latDeg:60,dayOfYear:355,timeH:12});
  return winter.sunriseH!==null&&winter.sunriseH>8.5&&winter.sunsetH<15.5;
 }
 assert.deepEqual(solarProfile({latDeg:52.5,dayOfYear:172,timeH:12}),noon);
 assert.throws(()=>solarProfile({latDeg:52.5,dayOfYear:172,timeH:25}),/Time/);
 assert.throws(()=>solarProfile({latDeg:95,dayOfYear:172,timeH:12}),/Latitude/);
 const sunrise=solarProfile({latDeg:52.5,dayOfYear:172,timeH:5.6});
 assert.ok(['sunrise','civil-twilight','nautical-twilight','day'].includes(sunrise.dayPhase));
});

test('surface state derivation follows weather and temperature',()=>{
 assert.equal(deriveSurfaceState({weather:'rain',temperatureC:10}),'wet');
 assert.equal(deriveSurfaceState({weather:'rain',temperatureC:-1}),'ice');
 assert.equal(deriveSurfaceState({weather:'snow',temperatureC:2}),'snow-covered');
 assert.equal(deriveSurfaceState({weather:'fog',temperatureC:5}),'wet');
 assert.equal(deriveSurfaceState({weather:'dust',temperatureC:30}),'dry');
 assert.equal(deriveSurfaceState({weather:'clear',temperatureC:20}),'dry');
 assert.equal(deriveSurfaceState({weather:'clear',temperatureC:-10,baseSurface:'wet'}),'ice');
 assert.throws(()=>deriveSurfaceState({weather:'hail',temperatureC:5}),/Weather/);
 assert.throws(()=>deriveSurfaceState({weather:'rain',temperatureC:60}),/Temperature/);
});

test('friction derivation stays inside published bands and is monotone in precipitation',()=>{
 const dry=deriveFriction({surfaceState:'dry'});
 close(dry.effectiveMu,0.9);
 assert.deepEqual(dry.band,[0.8,1]);
 close(deriveFriction({surfaceState:'wet',precipitationMmPerH:100}).effectiveMu,0.5);
 close(deriveFriction({surfaceState:'snow-covered'}).effectiveMu,0.275);
 close(deriveFriction({surfaceState:'ice'}).effectiveMu,0.1);
 const heavy=deriveFriction({surfaceState:'dry',precipitationMmPerH:100});
 assert.ok(heavy.effectiveMu<dry.effectiveMu);
 for(const state of SURFACE_STATES){
  const f=deriveFriction({surfaceState:state,precipitationMmPerH:50});
  assert.ok(f.effectiveMu>=f.band[0]-1e-9&&f.effectiveMu<=f.band[1]+1e-9);
 }
 assert.throws(()=>deriveFriction({surfaceState:'mud'}),/Surface state/);
 assert.throws(()=>deriveFriction({surfaceState:'dry',precipitationMmPerH:101}),/Precipitation/);
});

test('visibility and sensor ranges respond to weather, lighting and headlights',()=>{
 assert.equal(deriveVisibilityM({weather:'clear'}),10000);
 assert.ok(deriveVisibilityM({weather:'fog',dustLevel:1})<deriveVisibilityM({weather:'fog',dustLevel:0}));
 assert.ok(deriveVisibilityM({weather:'rain',precipitationMmPerH:50})<10000);
 assert.ok(deriveVisibilityM({weather:'snow',precipitationMmPerH:100})>=300);
 assert.ok(deriveVisibilityM({weather:'dust',dustLevel:1})>=200);
 const night=effectiveSensorRanges({visibilityM:10000,lightingIntensity:0.05,headlightsOn:false});
 const nightLamps=effectiveSensorRanges({visibilityM:10000,lightingIntensity:0.05,headlightsOn:true});
 assert.ok(nightLamps.cameraRangeM>night.cameraRangeM);
 assert.ok(nightLamps.cameraRangeM<=220.0001);
 const fog=effectiveSensorRanges({visibilityM:400,lightingIntensity:1,headlightsOn:false,weather:'fog'});
 const clear=effectiveSensorRanges({visibilityM:10000,lightingIntensity:1,headlightsOn:false});
 assert.ok(fog.lidarRangeM<clear.lidarRangeM);
 assert.throws(()=>effectiveSensorRanges({visibilityM:5,lightingIntensity:0.5}),/Visibility/);
});

test('condition states validate, resolve derived fields and stay deterministic',()=>{
 const state=createConditionState({timeH:22,dayOfYear:320,season:'autumn',latDeg:52.5,weather:'rain',temperatureC:6,precipitationMmPerH:20});
 assert.equal(state.surfaceState,'wet');
 assert.equal(state.headlightsOn,true);
 assert.ok(state.visibilityM<10000);
 assert.equal(validateConditionState(state).weather,'rain');
 assert.deepEqual(JSON.parse(JSON.stringify(state)),JSON.parse(JSON.stringify(createConditionState({timeH:22,dayOfYear:320,season:'autumn',latDeg:52.5,weather:'rain',temperatureC:6,precipitationMmPerH:20}))));
 assert.throws(()=>createConditionState({weather:'typhoon'}),/Weather/);
 assert.throws(()=>createConditionState({season:'monsoon'}),/Season/);
 assert.throws(()=>createConditionState({windMps:70}),/Wind/);
 assert.throws(()=>validateConditionState({schema:'wrong'}),/schema/);
});

test('simulation-condition contract exposes physics and sensor inputs honestly',()=>{
 const contract=simulationConditionContract(createConditionState({timeH:22,weather:'snow',temperatureC:-4,precipitationMmPerH:15}));
 assert.equal(contract.schema,'zarc-studio.simulation-conditions/1');
 assert.equal(contract.surfaceState,'snow-covered');
 close(contract.friction.effectiveMu,0.2638,1e-4);
 close(contract.maximumBrakingDecelerationMps2,contract.friction.effectiveMu*9.80665,1e-3);
 assert.ok(contract.interpretation.includes('never measurements'));
 const physics=physicsFrictionInput(contract);
 assert.equal(physics.effectiveMu,contract.friction.effectiveMu);
 assert.deepEqual(Object.keys(physics).sort(),['band','effectiveMu','interpretation','maximumBrakingDecelerationMps2','model','surfaceState']);
 const sensors=sensorAtmosphereInput(contract);
 assert.ok(sensors.lidarRangeM>0&&sensors.radarRangeM>0);
 assert.equal(sensors.headlightsOn,true);
});

test('the weather scheduler interpolates continuously and forward-holds discrete state',()=>{
 const script=[
  {tH:0,weather:'clear',temperatureC:10,windMps:2,precipitationMmPerH:0},
  {tH:12,weather:'rain',temperatureC:20,windMps:8,precipitationMmPerH:40}
 ];
 const scheduler=createConditionsScheduler({seed:77,script});
 const morning=scheduler.conditionsAt(0);
 const midday=scheduler.conditionsAt(12);
 const evening=scheduler.conditionsAt(18);
 assert.equal(morning.weather,'clear');
 assert.equal(midday.weather,'rain');
 assert.equal(evening.weather,'rain','discrete state forward-holds');
 close(scheduler.conditionsAt(6).temperatureC,15,1e-6,'temperature interpolates linearly');
 close(scheduler.conditionsAt(6).precipitationMmPerH,20,1e-6);
 const again=createConditionsScheduler({seed:77,script});
 assert.deepEqual(scheduler.conditionsAt(9.35),again.conditionsAt(9.35));
 const otherSeed=createConditionsScheduler({seed:78,script});
 assert.notDeepEqual(scheduler.conditionsAt(9.35),otherSeed.conditionsAt(9.35),'seed changes the gust term');
 assert.throws(()=>createConditionsScheduler({seed:1,script:[]}),/script/);
 assert.throws(()=>createConditionsScheduler({seed:1,script:[{tH:0,weather:'clear'},{tH:0,weather:'rain'}]}),/increasing/);
 assert.throws(()=>createConditionsScheduler({seed:1,script:[{tH:0,sun:'shine'}]}),/undeclared/);
 assert.throws(()=>scheduler.conditionsAt(25),/time/);
});

test('seasonal appearance descriptors are declarative and bounded',()=>{
 for(const season of SEASONS){
  const appearance=seasonalAppearance(season);
  assert.equal(appearance.season,season);
  assert.ok(appearance.vegetationTint);
  assert.ok(appearance.daylightBandHours[0]<appearance.daylightBandHours[1]);
 }
 assert.throws(()=>seasonalAppearance('summertime'),/Season/);
 assert.equal(SEASONS.length,4);
 assert.equal(WEATHER_KINDS.length,5);
});