// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS4 Demo E S55-05: the day/night bridge is deterministic across all seven
// declared day phases, every engine-facing claim is grounded by a real
// Babylon.js 7.54.3 NullEngine read-back, and the honesty constants cap the
// photorealistic/GI/ray-tracing claims exactly as the W4-RENDER record does.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createDayNightSequence,describeDayNightCoverage,dayNightStateFor,sunDirectionFromProfile,describeDayNightSupport,applyDayNightState,DAY_NIGHT_HONESTY,DEMO_DAY_NIGHT_SCHEMA,DAY_PHASES} from '../lab/demo-render-daynight.mjs';
import {createProceduralSky} from '../lab/render-features.mjs';
import {solarProfile} from '../lab/environment-conditions.mjs';

const require=createRequire(import.meta.url);
const B=require('babylonjs');

const LOCATION=Object.freeze({latDeg:52.5,dayOfYear:172,startH:0,endH:24,stepH:.25});

test('the synthetic clock reaches all seven declared day phases deterministically',()=>{
 const sequence=createDayNightSequence(LOCATION);
 const coverage=describeDayNightCoverage(sequence);
 assert.equal(coverage.schema,DEMO_DAY_NIGHT_SCHEMA);
 assert.deepEqual(coverage.declaredPhases,DAY_PHASES);
 assert.equal(coverage.complete,true);
 assert.deepEqual(coverage.phasesMissing,[]);
 assert.equal(coverage.phasesCovered.length,7);
 assert.equal(coverage.firstPhase,'night');
 assert.equal(sequence.states.length,97);
 // Repeated runs are byte-identical: the sequence is pure deterministic data.
 assert.deepEqual(createDayNightSequence(LOCATION),sequence);
 assert.equal(JSON.stringify(createDayNightSequence(LOCATION)),JSON.stringify(sequence));
});

test('day/night states follow the admitted solar fixture with ordered intensities',()=>{
 const night=dayNightStateFor({latDeg:52.5,dayOfYear:172,timeH:1});
 const day=dayNightStateFor({latDeg:52.5,dayOfYear:172,timeH:12});
 assert.equal(night.dayPhase,'night');
 assert.equal(day.dayPhase,'day');
 assert.ok(day.profile.lightingIntensity>night.profile.lightingIntensity);
 assert.ok(day.iblIntensity>night.iblIntensity);
 assert.ok(day.sky.sunIntensity>night.sky.sunIntensity);
 assert.ok(day.iblIntensity>=.1&&day.iblIntensity<=1);
 // The sun direction is a unit vector derived from the profile.
 const direction=sunDirectionFromProfile(solarProfile({latDeg:52.5,dayOfYear:172,timeH:12}));
 const length=Math.hypot(...direction);
 assert.ok(Math.abs(length-1)<1e-3,'sun direction must be normalised');
 assert.ok(day.directionalLight.direction.every((v,i)=>Math.abs(v+direction[i])<1e-3),'light travels from sun toward scene');
});

test('the engine probe and apply path read back from the installed Babylon build',()=>{
 const support=describeDayNightSupport(B);
 assert.equal(support.engineVersion,'7.54.3');
 assert.equal(support.shaderMaterial.inEngine,true);
 assert.equal(support.directionalLight.inEngine,true);
 assert.equal(support.meshBuilderSphere.inEngine,true);
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 const sky=createProceduralSky(B,scene,{name:'daynight test sky'});
 const light=new B.DirectionalLight('daynight test sun',new B.Vector3(0,-1,0),scene);
 const night=dayNightStateFor({latDeg:52.5,dayOfYear:172,timeH:1});
 const day=dayNightStateFor({latDeg:52.5,dayOfYear:172,timeH:12});
 const appliedNight=applyDayNightState(B,scene,sky,light,night);
 const appliedDay=applyDayNightState(B,scene,sky,light,day);
 assert.equal(appliedNight.status,'applied');
 assert.equal(appliedDay.status,'applied');
 assert.deepEqual(appliedNight.gated,[]);
 assert.equal(appliedNight.applied.iblIntensity,night.iblIntensity);
 assert.equal(appliedDay.applied.iblIntensity,day.iblIntensity);
 assert.ok(appliedDay.applied.iblIntensity>appliedNight.applied.iblIntensity);
 assert.equal(light.intensity,day.directionalLight.intensity);
 assert.deepEqual([...light.direction.asArray()],day.directionalLight.direction);
 sky.dispose();scene.dispose();engine.dispose();
});

test('invalid inputs fail closed instead of fabricating a state',()=>{
 assert.throws(()=>dayNightStateFor({latDeg:52.5,dayOfYear:172,timeH:25}),/Time of day/);
 assert.throws(()=>createDayNightSequence({startH:12,endH:6}),/after start hour/);
 assert.throws(()=>applyDayNightState(B,null,null,null,dayNightStateFor({latDeg:52.5,dayOfYear:172,timeH:12})),/Scene is required|Invalid Babylon/);
 assert.throws(()=>applyDayNightState(null),/Invalid Babylon namespace/);
 assert.throws(()=>describeDayNightSupport(null),/Invalid Babylon namespace/);
});

test('the honesty constants cap photorealism, GI and ray-tracing claims',()=>{
 assert.equal(DAY_NIGHT_HONESTY.informationClass,'SIMULATED');
 assert.match(DAY_NIGHT_HONESTY.claimCap,/no photorealistic asset tier/);
 assert.match(DAY_NIGHT_HONESTY.claimCap,/no global illumination, no ray tracing/);
 assert.match(DAY_NIGHT_HONESTY.solarModel,/not an ephemeris/);
 assert.match(DAY_NIGHT_HONESTY.pixelPolicy,/rendered pixels require the browser renderer/);
});