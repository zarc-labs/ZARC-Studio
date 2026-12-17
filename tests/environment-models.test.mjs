// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {ENVIRONMENT_FIDELITIES,SURFACES,FACET_MINIMUM,validateEnvironment,deriveEnvironmentEffects,compareEnvironmentFixture,ENVIRONMENT_FIXTURES} from '../lab/environment-models.mjs';

const G=9.80665;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
const road=(over={})=>({surface:'dry-asphalt',gradePercent:0,curvatureRadiusM:null,...over});
const traffic=(over={})=>({leaderSpeedMps:30,headwayS:2,densityVehPerKm:20,...over});
const weather=(over={})=>({precipitationIntensityMmPerH:0,visibilityM:10000,ambientC:20,...over});
const sensor=(over={})=>({latencyTicks:1,updateRateHz:100,...over});
const env=(fidelity,facets={})=>({fidelity,road:null,traffic:null,weather:null,friction:null,sensor:null,...facets});

test('STU-SIM-006 environment fidelity gates road, traffic, weather, friction and sensor facets',()=>{
 assert.deepEqual([...ENVIRONMENT_FIDELITIES],['kinematic','friction-aware','sensor-aware']);
 assert.equal(validateEnvironment(env('kinematic',{road:road()})).fidelity,'kinematic');
 assert.throws(()=>validateEnvironment(env('kinematic',{traffic:traffic()})),/friction-aware/);
 assert.throws(()=>validateEnvironment(env('kinematic',{weather:weather()})),/friction-aware/);
 assert.throws(()=>validateEnvironment(env('kinematic',{friction:{model:'surface-weather-band/1',overrideMu:null}})),/friction-aware/);
 assert.throws(()=>validateEnvironment(env('kinematic',{sensor:sensor()})),/sensor-aware/);
 const rich=env('friction-aware',{road:road(),traffic:traffic(),weather:weather(),friction:{model:'surface-weather-band/1',overrideMu:null}});
 assert.equal(validateEnvironment(rich).fidelity,'friction-aware');
 assert.throws(()=>validateEnvironment(env('friction-aware',{sensor:sensor()})),/sensor-aware/);
 assert.equal(validateEnvironment(env('sensor-aware',{road:road(),traffic:traffic(),weather:weather(),sensor:sensor()})).fidelity,'sensor-aware');
 assert.throws(()=>validateEnvironment(env('physical')));
 assert.throws(()=>validateEnvironment({fidelity:'kinematic',road:road()}));
 assert.throws(()=>validateEnvironment(env('kinematic',{road:road(),extra:1})));
 assert.deepEqual(Object.keys(FACET_MINIMUM),['road','traffic','weather','friction','sensor']);
 assert.deepEqual([...Object.keys(SURFACES)],['dry-asphalt','wet-asphalt','snow','ice']);
});

test('STU-SIM-006 facet parameters stay inside published limits',()=>{
 assert.equal(validateEnvironment(env('kinematic',{road:road({curvatureRadiusM:15})})).road.curvatureRadiusM,15);
 assert.throws(()=>validateEnvironment(env('kinematic',{road:road({gradePercent:11})})));
 assert.throws(()=>validateEnvironment(env('kinematic',{road:road({gradePercent:-10.5})})));
 assert.throws(()=>validateEnvironment(env('kinematic',{road:road({surface:'gravel'})})));
 assert.throws(()=>validateEnvironment(env('kinematic',{road:road({curvatureRadiusM:10})})));
 assert.throws(()=>validateEnvironment(env('friction-aware',{traffic:traffic({leaderSpeedMps:80})})));
 assert.throws(()=>validateEnvironment(env('friction-aware',{traffic:traffic({headwayS:0.1})})));
 assert.throws(()=>validateEnvironment(env('friction-aware',{weather:weather({precipitationIntensityMmPerH:101})})));
 assert.throws(()=>validateEnvironment(env('friction-aware',{weather:weather({visibilityM:5})})));
 assert.throws(()=>validateEnvironment(env('sensor-aware',{sensor:sensor({latencyTicks:11})})));
 assert.throws(()=>validateEnvironment(env('sensor-aware',{sensor:sensor({latencyTicks:1.5})})));
 assert.throws(()=>validateEnvironment(env('sensor-aware',{sensor:sensor({updateRateHz:0})})));
 assert.throws(()=>validateEnvironment(env('friction-aware',{friction:{model:'arbitrary-code/1',overrideMu:null}})));
 assert.throws(()=>validateEnvironment(env('friction-aware',{friction:{model:'surface-weather-band/1',overrideMu:2}})));
 assert.throws(()=>validateEnvironment(env('friction-aware',{friction:{model:'surface-weather-band/1',overrideMu:'low'}})));
});

test('STU-SIM-006 friction derivation is deterministic, monotone and inside published bands',()=>{
 const derive=(surface,precip,friction=null)=>deriveEnvironmentEffects(env('friction-aware',{road:road({surface}),weather:weather({precipitationIntensityMmPerH:precip??0}),friction})).friction;
 const dry=derive('dry-asphalt',0);
 close(dry.effectiveMu,0.9);assert.deepEqual(dry.band,[0.8,1]);assert.equal(dry.override,false);
 close(derive('dry-asphalt',50).effectiveMu,0.85);
 close(derive('dry-asphalt',100).effectiveMu,0.8);
 close(derive('ice',0).effectiveMu,0.1);
 close(derive('ice',100).effectiveMu,0.05);
 close(derive('wet-asphalt',0).effectiveMu,0.6);
 close(derive('snow',100).effectiveMu,0.2);
 const overridden=derive('dry-asphalt',0,{model:'surface-weather-band/1',overrideMu:0.3});
 close(overridden.effectiveMu,0.3);assert.equal(overridden.override,true);
 for(const surface of Object.keys(SURFACES))for(let p=0;p<=100;p+=10){
  const f=derive(surface,p);
  assert.ok(f.effectiveMu>=SURFACES[surface].muBand[0]-1e-9&&f.effectiveMu<=SURFACES[surface].muBand[1]+1e-9);
 }
 assert.deepEqual(derive('dry-asphalt',0),derive('dry-asphalt',0));
 assert.equal(deriveEnvironmentEffects(env('kinematic',{road:road()})).friction,undefined);
});

test('STU-SIM-006 derived effects keep grade, traffic, weather and sensor declarations explicit',()=>{
 const effects=deriveEnvironmentEffects(env('sensor-aware',{road:road({gradePercent:5}),traffic:traffic(),weather:weather({precipitationIntensityMmPerH:10}),sensor:sensor()}));
 close(effects.road.gradeAccelerationMps2,G*0.05);
 assert.ok(effects.road.gradeApproximation.includes('not a validated dynamics result'));
 close(effects.traffic.requiredHeadwayM,30*2);
 assert.equal(effects.weather.precipitationIntensityMmPerH,10);
 assert.deepEqual(effects.sensor,{latencyTicks:1,updateRateHz:100});
 assert.ok(effects.interpretation.includes('not a physical qualification'));
 assert.equal(JSON.parse(JSON.stringify(effects)).schema,'zarc-studio.environment-effects/1');
});

test('STU-SIM-006 configured scenarios compare against published reference fixtures',()=>{
 for(const [id,fixture] of Object.entries(ENVIRONMENT_FIXTURES))assert.equal(validateEnvironment({...fixture}).fidelity,fixture.fidelity);
 const dry=ENVIRONMENT_FIXTURES['fixture-dry-highway'];
 const match=compareEnvironmentFixture({...dry},'fixture-dry-highway');
 assert.equal(match.compatible,true);assert.deepEqual(match.differences,[]);
 const wet=compareEnvironmentFixture({...dry,road:road({surface:'wet-asphalt'})},'fixture-dry-highway');
 assert.equal(wet.compatible,false);
 assert.deepEqual(wet.differences,[{facet:'road',field:'surface',expected:'dry-asphalt',actual:'wet-asphalt'}]);
 const sensorAware=compareEnvironmentFixture(env('sensor-aware',{road:road()}),'fixture-dry-highway');
 assert.equal(sensorAware.compatible,false);
 assert.deepEqual(sensorAware.differences,[
  {facet:'fidelity',field:'fidelity',expected:'friction-aware',actual:'sensor-aware'},
  {facet:'traffic',field:'presence',expected:traffic(),actual:null},
  {facet:'weather',field:'presence',expected:weather(),actual:null}]);
 assert.throws(()=>compareEnvironmentFixture(dry,'fixture-mars'));
 assert.ok(compareEnvironmentFixture({...ENVIRONMENT_FIXTURES['fixture-rain-commute']},'fixture-rain-commute').compatible);
 assert.ok(compareEnvironmentFixture({...ENVIRONMENT_FIXTURES['fixture-ice-lane']},'fixture-ice-lane').compatible);
});