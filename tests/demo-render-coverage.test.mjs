// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS4 Demo E S55-11: coverage geometry is derived exclusively from validated
// §20 sensor configurations through the admitted sensor-views builders, the
// provenance gate fails closed on fabricated or out-of-range coverage, and the
// SIMULATION_ONLY sensor boundary rides on every overlay.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDemoCoverageOverlay,coverageProvenanceGate,describeCoverageOverlay,DEMO_COVERAGE_SCHEMA,COVERAGE_HONESTY} from '../lab/demo-render-coverage.mjs';
import {createSensorSuite} from '../lab/sensor-models.mjs';
import {SENSOR_BOUNDARY} from '../lab/sensor-schema.mjs';

const EGO=Object.freeze({x:0,z:0,heading:0,timeMs:0});
const CONFIGS=Object.freeze([
 {id:'front-camera',kind:'rgb-camera',mount:{mountedOnEgo:true,egoOffset:[2.5,1.2,0]},fovHorizontalDeg:90,fovVerticalDeg:50,rangeM:60,rateHz:10},
 {id:'front-corner-ultrasonic',kind:'ultrasonic',mount:{mountedOnEgo:true,egoOffset:[2,.5,1]},rangeM:5,rateHz:20},
 {id:'front-radar',kind:'radar',mount:{mountedOnEgo:true,egoOffset:[3,1,0]},rangeM:100,rateHz:20,latencyTicks:1},
 {id:'front-lidar',kind:'lidar',mount:{mountedOnEgo:true,egoOffset:[3,1.4,0]},channels:16,samples:48,rangeM:60,rateHz:10},
 {id:'rear-camera',kind:'rgb-camera',mount:{position:[-2.5,1.2,0],orientationRad:[0,Math.PI,0]},fovHorizontalDeg:70,fovVerticalDeg:45,rangeM:30,rateHz:10}
]);
const PROVENANCE=Object.freeze({origin:'test overlay',providerVersion:'1.0.0'});

function build(){
 const suite=createSensorSuite(CONFIGS,{seed:7});
 return buildDemoCoverageOverlay({sensorConfigs:suite.configs,egoState:EGO,provenance:PROVENANCE});
}

test('coverage geometry derives from the validated live sensor configurations',()=>{
 const overlay=build();
 assert.equal(overlay.schema,DEMO_COVERAGE_SCHEMA);
 assert.equal(overlay.boundary,SENSOR_BOUNDARY);
 assert.equal(overlay.boundary.classification,'SIMULATION_ONLY');
 assert.equal(overlay.boundary.productionQualified,false);
 assert.equal(overlay.provenance.origin,'test overlay');
 const byId=Object.fromEntries(overlay.sensors.map(s=>[s.id,s]));
 assert.equal(byId['front-camera'].shape,'frustum');
 assert.equal(byId['rear-camera'].shape,'frustum');
 assert.equal(byId['front-lidar'].shape,'cylinder-sweep');
 assert.equal(byId['front-radar'].shape,'cone');
 assert.equal(byId['front-corner-ultrasonic'].shape,'cone');
 assert.equal(byId['front-camera'].frustumCorners.length,8);
 for(const sensor of overlay.sensors)assert.ok(sensor.points>0,sensor.id+' must carry geometry');
 // Ego-mounted sensors resolve through the declared ego offset, not the origin.
 assert.ok(Math.abs(byId['front-radar'].mountPosition[0]-3)<1e-9);
});

test('the provenance gate passes honest overlays and refuses fabricated coverage',()=>{
 const overlay=build();
 const gate=coverageProvenanceGate(overlay);
 assert.equal(gate.passed,true);
 assert.deepEqual(gate.reasons,[]);
 // A cone claiming 1 m range but reaching 50 m is refused, not rendered.
 const fabricated={schema:DEMO_COVERAGE_SCHEMA,boundary:SENSOR_BOUNDARY,provenance:PROVENANCE,
  sensors:[{id:'liar',kind:'radar',mountPosition:[0,0,0],shape:'cone',rangeM:1,points:3,
   geometry:{shape:'cone',origin:[0,0,0],left:[50,0,-1],right:[50,0,1]}}]};
 const bad=coverageProvenanceGate(fabricated);
 assert.equal(bad.passed,false);
 assert.match(bad.reasons.join(' '),/beyond the declared 1 m range/);
 // Missing boundary label and missing provenance are also refused.
 assert.equal(coverageProvenanceGate({schema:DEMO_COVERAGE_SCHEMA,sensors:[]}).passed,false);
 assert.equal(coverageProvenanceGate({schema:DEMO_COVERAGE_SCHEMA,boundary:SENSOR_BOUNDARY,provenance:{},sensors:overlay.sensors}).passed,false);
});

test('unvalidated, oversized or provenance-less inputs fail closed',()=>{
 assert.throws(()=>buildDemoCoverageOverlay({sensorConfigs:[],provenance:PROVENANCE}),/non-empty/);
 assert.throws(()=>buildDemoCoverageOverlay({sensorConfigs:[CONFIGS[4]]}),/origin/);
 const seventeen=Array.from({length:17},(_,i)=>({...CONFIGS[0],id:'sensor-'+i}));
 assert.throws(()=>buildDemoCoverageOverlay({sensorConfigs:seventeen,provenance:PROVENANCE}),/limit of 16/);
 assert.throws(()=>buildDemoCoverageOverlay({sensorConfigs:[{id:'broken',kind:'not-a-sensor'}],provenance:PROVENANCE}));
});

test('the overlay summary and the builder are deterministic',()=>{
 const first=build(),second=build();
 assert.equal(JSON.stringify(first),JSON.stringify(second));
 const summary=describeCoverageOverlay(first);
 assert.equal(summary.gate.passed,true);
 assert.equal(summary.totalPoints,first.sensors.reduce((n,s)=>n+s.points,0));
 assert.equal(summary.shapeCounts.frustum,2);
 assert.equal(summary.shapeCounts.cone,2);
 assert.equal(summary.shapeCounts['cylinder-sweep'],1);
 assert.equal(summary.boundary,SENSOR_BOUNDARY);
 assert.equal(COVERAGE_HONESTY.informationClass,'SIMULATED');
 assert.match(COVERAGE_HONESTY.derivation,/no invented footprint/);
});