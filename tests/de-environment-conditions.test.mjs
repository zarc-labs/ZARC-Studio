/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W1-ENV-WORLD (mission §13): environmental conditions consumption wiring.
   The condition states and the dynamic-weather scheduler must feed the live
   consumers — the renderer view lighting/fog/tints, the tyre friction chain,
   the sensor-suite environment input and the seasonal appearance — with every
   derived value an uncalibrated simulated fixture. */
import {test} from 'node:test';
import assert from 'node:assert/strict';

import {createConditionState,createConditionsScheduler,simulationConditionContract,physicsFrictionInput,sensorAtmosphereInput,physicsWindInput,solarProfile} from '../lab/environment-conditions.mjs';
import {buildEnvironmentView,sensorEnvironmentConfig,environmentFriction,conditionContractFrom,environmentDeclarationFromContract,contractSurfaceKey} from '../lab/de-environment-view.mjs';
import {generateEnvironment} from '../lab/environment-generator.mjs';
import {magicFormulaForce} from '../lab/physics-tires.mjs';
import {validateSensorConfig} from '../lab/sensor-schema.mjs';
import {validateScene,SEMANTIC_CLASSES} from '../lab/sensor-scene.mjs';
import {createSensorSuite} from '../lab/sensor-models.mjs';

const urban=()=>generateEnvironment({kind:'urban',seed:11});
const view=(conditions)=>buildEnvironmentView(urban(),conditions);

/* ------------------------------------------------------ solar (S13-01/02/14) */

test('day/night solar profile drives the view lighting (S13-01, S13-14)',()=>{
 const noon=view(createConditionState({timeH:13,weather:'clear'}));
 const midnight=view(createConditionState({timeH:1,weather:'clear'}));
 assert.equal(noon.lighting.dayPhase,'day');
 assert.equal(midnight.lighting.dayPhase,'night');
 assert.equal(noon.lighting.lightingIntensity,1);
 assert.ok(midnight.lighting.lightingIntensity<.05);
 // The smoothstep ramp is monotone across the twilight band.
 const samples=[3,4,5,6].map(timeH=>solarProfile({latDeg:52.5,dayOfYear:172,timeH}).lightingIntensity);
 for(let i=1;i<samples.length;i++)assert.ok(samples[i]>=samples[i-1],'lighting intensity rises toward noon');
 assert.ok(samples[0]<samples[3],'the twilight ramp actually ramps');
 // The sun direction vector is a unit vector toward the sun.
 const [x,y,z]=noon.lighting.sunDirectionM;
 assert.ok(Math.abs(Math.hypot(x,y,z)-1)<1e-3);
 assert.ok(y>0,'the noon sun is above the horizon');
});

test('sunrise and sunset hours reach the view (S13-02)',()=>{
 const state=createConditionState({timeH:9,dayOfYear:172,weather:'clear'});
 const v=view(state);
 assert.ok(v.lighting.sun.sunriseH!==null);
 assert.ok(v.lighting.sun.sunriseH<v.lighting.sun.sunsetH);
 assert.ok(v.lighting.sun.sunriseH>0&&v.lighting.sun.sunriseH<12);
 assert.match(v.lighting.sun.interpretation,/not an ephemeris/);
});

/* ------------------------------------------------------- weather (S13-03..09) */

test('rain, snow, fog and dust conditions reach the view (S13-03..05, S13-09)',()=>{
 const rain=view(createConditionState({timeH:10,weather:'rain',temperatureC:6,precipitationMmPerH:12}));
 assert.equal(rain.lighting.weather,'rain');
 assert.ok(rain.lighting.visibilityM<10000,'rain attenuates visibility');
 assert.equal(rain.lighting.fog.enabled,false,'rain alone does not raise the fog band');
 const snow=view(createConditionState({timeH:10,weather:'snow',temperatureC:-2,precipitationMmPerH:4}));
 assert.equal(snow.lighting.surfaceState,'snow-covered');
 assert.deepEqual([...snow.lighting.friction.band],[.2,.35],'snow friction band');
 const fog=view(createConditionState({timeH:10,weather:'fog',precipitationMmPerH:0,dustLevel:.5}));
 assert.ok(fog.lighting.visibilityM>=100&&fog.lighting.visibilityM<=500);
 assert.equal(fog.lighting.fog.enabled,true);
 assert.ok(fog.lighting.sensors.lidarRangeM<250*.5+.01,'fog attenuates lidar');
 const dust=view(createConditionState({timeH:10,weather:'dust',dustLevel:1}));
 assert.ok(dust.lighting.visibilityM>=200,'dust visibility floor is 200 m');
 assert.equal(dust.lighting.surfaceState,'dry');
});

test('wet surfaces and ice derivation reach the view (S13-06, S13-07)',()=>{
 const wet=view(createConditionState({timeH:10,weather:'rain',temperatureC:6,precipitationMmPerH:5}));
 assert.equal(wet.lighting.surfaceState,'wet');
 assert.equal(wet.lighting.roadTint.surfaceState,'wet');
 assert.ok(wet.lighting.roadTint.roughness<.6,'wet roads are glossier');
 const ice=view(createConditionState({timeH:10,weather:'rain',temperatureC:-3,precipitationMmPerH:2}));
 assert.equal(ice.lighting.surfaceState,'ice');
 assert.equal(ice.lighting.roadTint.surfaceState,'ice');
 // Clear and cold over a wet base also freezes.
 const refreeze=view(createConditionState({timeH:10,weather:'clear',temperatureC:-3,baseSurface:'wet'}));
 assert.equal(refreeze.lighting.surfaceState,'ice');
 const dry=view(createConditionState({timeH:10,weather:'clear'}));
 assert.equal(dry.lighting.roadTint,null,'dry roads carry no overlay');
});

test('wind rides the condition contract with seeded gusts (S13-08)',()=>{
 const script=[{tH:0,weather:'clear',windMps:2},{tH:6,weather:'rain',windMps:9,precipitationMmPerH:8}];
 const a=createConditionsScheduler({seed:42,script});
 const b=createConditionsScheduler({seed:42,script});
 const c=createConditionsScheduler({seed:43,script});
 const at=x=>x.conditionsAt(7);
 assert.equal(at(a).windMps,at(b).windMps,'the same seed reproduces the gust table');
 assert.notEqual(at(a).windMps,at(c).windMps,'different seeds differ');
 assert.ok(at(a).windMps>=0);
 const v=view(at(a));
 assert.equal(v.lighting.weather,'rain');
 assert.ok(v.lighting.windMps>=0);
 assert.ok(v.lighting.windDirectionDeg>=0&&v.lighting.windDirectionDeg<=360);
});

test('temperature and visibility states pass through with overrides (S13-10, S13-11)',()=>{
 const cold=view(createConditionState({timeH:8,weather:'clear',temperatureC:-12}));
 assert.equal(cold.lighting.temperatureC,-12);
 const override=view(createConditionState({timeH:12,weather:'clear',visibilityM:350}));
 assert.equal(override.lighting.visibilityM,350);
 assert.equal(override.lighting.fog.enabled,false,'an explicit visibility alone does not raise weather fog');
 const contract=simulationConditionContract(createConditionState({timeH:12,weather:'fog'}));
 assert.ok(contract.visibilityM>=100&&contract.visibilityM<=500);
});

/* --------------------------------------- friction, seasons, headlights, sensors */

test('road friction under conditions feeds the tyre model (S13-12)',()=>{
 const document=urban();
 const roadId=document.roads[0].id;
 const dry=environmentFriction({document,roadId,conditions:createConditionState({weather:'clear'})});
 const storm=environmentFriction({document,roadId,conditions:createConditionState({weather:'rain',temperatureC:5,precipitationMmPerH:40})});
 assert.ok(storm.effectiveMu<dry.effectiveMu,'precipitation reduces the dry band');
 // The published contract adapter and the tyre model agree on the same input.
 const contract=simulationConditionContract(createConditionState({weather:'rain',temperatureC:5,precipitationMmPerH:40}));
 const physics=physicsFrictionInput(contract);
 assert.ok(Math.abs(physics.maximumBrakingDecelerationMps2-physics.effectiveMu*9.80665)<1e-3);
 const forceDry=magicFormulaForce({friction:dry.effectiveMu,verticalLoadN:3500,slip:.2});
 const forceStorm=magicFormulaForce({friction:storm.effectiveMu,verticalLoadN:3500,slip:.2});
 assert.ok(Math.abs(forceStorm)<Math.abs(forceDry));
});

test('seasonal appearance tints the view vegetation (S13-13)',()=>{
 const tints={};
 for(const season of ['spring','summer','autumn','winter']){
  const v=view(createConditionState({season,weather:'clear'}));
  assert.equal(v.appearance.season,season);
  assert.ok(v.appearance.vegetationTint);
  tints[season]=v.appearance.vegetationTint;
 }
 assert.equal(new Set(Object.values(tints)).size,4,'each season declares its own tint');
});

test('headlight policy resolves into the sensor ranges (S13-15)',()=>{
 const night=view(createConditionState({timeH:1,weather:'clear',headlightPolicy:'auto'}));
 assert.equal(night.lighting.headlightsOn,true,'auto policy lights up at night');
 const day=view(createConditionState({timeH:13,weather:'clear',headlightPolicy:'auto'}));
 assert.equal(day.lighting.headlightsOn,false);
 const forced=view(createConditionState({timeH:13,weather:'clear',headlightPolicy:'on'}));
 assert.equal(forced.lighting.headlightsOn,true);
 // The camera range bonus is bounded by the atmospheric visibility.
 assert.ok(night.lighting.sensors.cameraRangeM<=night.lighting.visibilityM);
 const contract=simulationConditionContract(createConditionState({timeH:1,weather:'fog'}));
 const atmosphere=sensorAtmosphereInput(contract);
 assert.ok(atmosphere.cameraRangeM>0&&atmosphere.cameraRangeM<=atmosphere.visibilityM);
});

test('the sensor suite consumes the condition atmosphere (S13-11)',()=>{
 const fogState=createConditionState({timeH:10,weather:'fog',precipitationMmPerH:0});
 const environment=sensorEnvironmentConfig(fogState);
 assert.equal(environment.visibilityM,fogState.visibilityM,'the visibility override rides through the adapter');
 assert.equal(environment.ambientC,fogState.temperatureC);
 // validateSensorConfig accepts the adapter output unchanged.
 const bridge=validateSensorConfig({id:'bridge',kind:'segmentation-camera',mount:{position:[0,1.5,0]},environment});
 assert.equal(bridge.environment.visibilityM,fogState.visibilityM);
 // Occlusion proof: a vehicle at 150 m is beyond a 100 m visibility. The
 // intrinsics aim two centre pixels so their rays intersect the 1.5 m box.
 const cameraCalibration={calibration:{intrinsics:{fx:100,fy:60,cx:16,cy:8}}};
 const scene=validateScene({objects:[{id:'lead',kind:'vehicle',position:[150,.75,0],size:[4.2,1.5,1.8]}]});
 const ego={timeMs:0,x:0,z:0,heading:0,speed:0,acceleration:0,yawRate:0,steering:0,brake:0,throttle:0};
 const blind=validateSensorConfig({id:'cam',kind:'segmentation-camera',mount:{position:[0,1.5,0]},
  resolution:[32,16],rangeM:200,...cameraCalibration,environment:{...environment,visibilityM:100}});
 const blindSuite=createSensorSuite([blind],{seed:5});
 const blindOut=blindSuite.step(ego,scene,100);
 const labels=blindOut.readings[0].values.labelClasses;
 const blindSeen=new Set(blindOut.readings[0].values.labelIndices);
 assert.ok(!blindSeen.has(labels.indexOf('vehicle')),'100 m visibility occludes the 150 m vehicle');
 assert.ok(blindSeen.has(labels.indexOf('sky')),'the occluded vehicle reads as sky');
 // With clear weather the same vehicle is visible within range.
 const clearEnvironment=sensorEnvironmentConfig(createConditionState({timeH:12,weather:'clear'}));
 const clear=validateSensorConfig({id:'cam',kind:'segmentation-camera',mount:{position:[0,1.5,0]},
  resolution:[32,16],rangeM:200,...cameraCalibration,environment:clearEnvironment});
 const clearSuite=createSensorSuite([clear],{seed:5});
 const clearOut=clearSuite.step(ego,scene,100);
 const clearSeen=new Set(clearOut.readings[0].values.labelIndices);
 assert.ok(clearSeen.has(labels.indexOf('vehicle')),'clear weather sees the vehicle');
 assert.equal(SEMANTIC_CLASSES.includes('vehicle'),true);
 // Byte-identical reruns: the same seed and configuration reproduce the raster.
 const rerun=createSensorSuite([clear],{seed:5}).step(ego,scene,100);
 assert.deepEqual(Array.from(rerun.readings[0].values.labelIndices),Array.from(clearOut.readings[0].values.labelIndices));
});

test('temperature reaches the live thermal/IR sensor path (S13-10)',()=>{
 const scene=validateScene({objects:[{id:'lead',kind:'vehicle',position:[20,.75,0],size:[4.2,1.5,1.8]}]});
 const ego={timeMs:0,x:0,z:0,heading:0,speed:0,acceleration:0,yawRate:0,steering:0,brake:0,throttle:0};
 const thermalFor=ambientC=>validateSensorConfig({id:'th',kind:'thermal-sensor',mount:{position:[0,1.5,0]},
  resolution:[16,8],rangeM:40,noise:{model:'none'},environment:sensorEnvironmentConfig(createConditionState({temperatureC:ambientC}))});
 const mean=a=>{let s=0;for(const v of a)s+=v;return s/a.length;};
 const warm=createSensorSuite([thermalFor(25)],{seed:3}).step(ego,scene,100).readings[0].values.temperatureC;
 const cold=createSensorSuite([thermalFor(-15)],{seed:3}).step(ego,scene,100).readings[0].values.temperatureC;
 assert.ok(mean(warm)-mean(cold)>30,'the ambient temperature shift moves the thermal raster');
});

/* --------------------------------------------- dynamic transitions (S13-16) */

test('the keyframe scheduler drives dynamic transitions through the view',()=>{
 const scheduler=createConditionsScheduler({seed:7,season:'autumn',
  script:[{tH:0,weather:'fog',temperatureC:4,precipitationMmPerH:0},
          {tH:5,weather:'rain',temperatureC:3,precipitationMmPerH:10},
          {tH:9,weather:'clear',temperatureC:8,precipitationMmPerH:0}]});
 const document=urban();
 const morning=view(scheduler.conditionsAt(2));
 const rain=view(scheduler.conditionsAt(6));
 const midday=view(scheduler.conditionsAt(12));
 assert.equal(morning.lighting.weather,'fog');
 assert.equal(rain.lighting.weather,'rain');
 assert.equal(midday.lighting.weather,'clear');
 assert.ok(rain.lighting.friction.effectiveMu<morning.lighting.friction.effectiveMu,'rain cuts friction under fog-wet');
 // Re-running the same script and seed reproduces byte-identical conditions.
 const twin=createConditionsScheduler({seed:7,season:'autumn',
  script:[{tH:0,weather:'fog',temperatureC:4,precipitationMmPerH:0},
          {tH:5,weather:'rain',temperatureC:3,precipitationMmPerH:10},
          {tH:9,weather:'clear',temperatureC:8,precipitationMmPerH:0}]});
 assert.equal(JSON.stringify(twin.conditionsAt(6)),JSON.stringify(scheduler.conditionsAt(6)));
 assert.equal(view(twin.conditionsAt(6)).lighting.weather,'rain');
 // The contract adapter accepts both a state and a contract.
 assert.equal(conditionContractFrom(scheduler.conditionsAt(6)).weather,'rain');
 assert.equal(conditionContractFrom(simulationConditionContract(scheduler.conditionsAt(6))).weather,'rain');
 assert.equal(conditionContractFrom(null),null);
});
test('the §13 physics adapters project wind and temperature honestly (S13-08/S13-10)',()=>{
 const state=createConditionState({windMps:12,windDirectionDeg:225,temperatureC:-2,weather:'rain'});
 const contract=simulationConditionContract(state);
 const wind=physicsWindInput(contract);
 assert.equal(wind.speedMps,12);
 assert.equal(wind.directionDeg,225);
 assert.match(wind.convention,/blows toward/);
 assert.match(wind.interpretation,/never a measured wind/);
 // The adapter accepts a state, a contract, and refuses null.
 assert.equal(physicsWindInput(state).speedMps,12);
 assert.throws(()=>physicsWindInput(null));
 // Temperature rides the declaration bridge as the physics ambient input.
 const declaration=environmentDeclarationFromContract(contract,{surface:contractSurfaceKey(contract.surfaceState)});
 assert.equal(contract.surfaceState,'ice'); // freezing rain at -2 degC
 assert.equal(declaration.weather.ambientC,-2);
 assert.equal(contractSurfaceKey('snow-covered'),'snow');
 assert.throws(()=>contractSurfaceKey('mud'));
 assert.throws(()=>environmentDeclarationFromContract(state,{surface:'mud'})); // refused by the physics validator, never clamped
});
