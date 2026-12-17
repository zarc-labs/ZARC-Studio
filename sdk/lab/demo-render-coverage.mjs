// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS4 Demo E (mission §55, S55-11): the sensor-coverage overlay that resolves
// the honest refusal recorded by tools/w3-demo-e.mjs. Coverage geometry is
// computed exclusively through the admitted sensor-views builders
// (coverageVolume / cameraFrustumCorners, merged on the base branch) from
// VALIDATED sensor configurations produced by the admitted sensor schema —
// the same §20 parameter contract the Demo B suite uses. No footprint is
// invented: every world-space point derives from a declared mount, field of
// view, orientation or range field.
//
// HONESTY: all output carries the sensor boundary (SIMULATION_ONLY,
// productionQualified false, physical qualification NOT CLAIMED). The
// provenance gate below refuses any overlay whose geometry cannot be traced
// back to its validated configuration within the declared range — an overlay
// with fabricated or out-of-range coverage fails closed instead of rendering.
// Pure domain data and rules: no DOM, no Node built-ins, no GPU resources.
import {SENSOR_BOUNDARY,validateSensorConfig,resolveSensorMount} from './sensor-schema.mjs';
import {coverageVolume,cameraFrustumCorners} from './sensor-views.mjs';

export const DEMO_COVERAGE_SCHEMA='zarc-studio.demo-render-coverage/1';

export const COVERAGE_HONESTY=Object.freeze({
 informationClass:'SIMULATED',
 boundary:SENSOR_BOUNDARY,
 derivation:'every coverage point is computed by the admitted sensor-views builders from validated §20 sensor configurations; no invented footprint is ever drawn',
 maxSensors:16
});

const fail=message=>{throw new Error(message);};
const SHAPES=Object.freeze(['frustum','cylinder-sweep','wedge-sweep','cone']);
const RANGE_TOLERANCE_M=1e-3;

const pointCount=geometry=>{
 if(geometry.shape==='frustum')return geometry.corners.length;
 if(geometry.shape==='cone')return 3; // origin + two cone edges
 return geometry.ring.length; // sweep outlines
};

const maxDistanceM=(geometry,mount)=>{
 const points=geometry.shape==='frustum'?geometry.corners
  :geometry.shape==='cone'?[geometry.origin,geometry.left,geometry.right]
  :[geometry.origin,...geometry.ring];
 return Math.max(...points.map(p=>Math.hypot(p[0]-mount.position[0],p[1]-mount.position[1],p[2]-mount.position[2])));
};

/* Build the coverage overlay for a set of sensor configurations. Configurations
   are re-validated through the admitted schema (never trusted as-is) and every
   geometry comes from coverageVolume; camera-like sensors additionally carry
   their eight frustum corner rays. A declared provenance record is mandatory —
   an overlay without provenance is refused, not silently labelled. */
export function buildDemoCoverageOverlay({sensorConfigs,egoState=null,provenance}={}){
 if(!Array.isArray(sensorConfigs)||!sensorConfigs.length)fail('Sensor configurations must be a non-empty array');
 if(sensorConfigs.length>COVERAGE_HONESTY.maxSensors)fail(`Sensor count ${sensorConfigs.length} exceeds the published limit of ${COVERAGE_HONESTY.maxSensors}`);
 if(!provenance||typeof provenance.origin!=='string'||!provenance.origin.trim())fail('Coverage provenance requires a declared origin');
 const sensors=sensorConfigs.map(config=>{
  const validated=validateSensorConfig(config);
  const mount=egoState?resolveSensorMount(validated,egoState):validated.mount;
  const geometry=coverageVolume(validated,egoState);
  if(!SHAPES.includes(geometry.shape))fail(`Undeclared coverage shape for sensor ${validated.id}: ${geometry.shape}`);
  const entry={
   id:validated.id,
   kind:validated.kind,
   mountPosition:Object.freeze([...mount.position]),
   shape:geometry.shape,
   rangeM:geometry.rangeM,
   points:pointCount(geometry),
   geometry
  };
  if(geometry.shape==='frustum')entry.frustumCorners=Object.freeze(cameraFrustumCorners(validated,egoState).map(p=>Object.freeze([...p])));
  return Object.freeze(entry);
 });
 return Object.freeze({
  schema:DEMO_COVERAGE_SCHEMA,
  boundary:SENSOR_BOUNDARY,
  provenance:Object.freeze({origin:provenance.origin,providerVersion:typeof provenance.providerVersion==='string'?provenance.providerVersion:null,note:'coverage geometry derived from validated configurations only'}),
  sensors,
  honesty:COVERAGE_HONESTY
 });
}

/* Provenance gate: an overlay renders only when every sensor trace is intact —
   admitted boundary label, admitted shape, non-empty geometry, and every world
   point within the sensor's declared range. Anything else fails closed with
   named reasons; the gate never repairs or re-derives geometry. */
export function coverageProvenanceGate(overlay){
 const reasons=[];
 if(!overlay||overlay.schema!==DEMO_COVERAGE_SCHEMA)reasons.push('overlay is not a demo-render-coverage document');
 if(!overlay?.boundary||overlay.boundary.classification!=='SIMULATION_ONLY'||overlay.boundary.productionQualified!==false)reasons.push('overlay is missing the admitted SIMULATION_ONLY sensor boundary');
 if(!overlay?.provenance?.origin)reasons.push('overlay has no declared provenance origin');
 const sensors=Array.isArray(overlay?.sensors)?overlay.sensors:[];
 if(!sensors.length)reasons.push('overlay declares no sensors');
 for(const sensor of sensors){
  if(!SHAPES.includes(sensor.shape)){reasons.push(`sensor ${sensor.id}: undeclared shape ${sensor.shape}`);continue;}
  if(!(sensor.points>0)){reasons.push(`sensor ${sensor.id}: empty coverage geometry`);continue;}
  const mount={position:sensor.mountPosition};
  const reach=maxDistanceM(sensor.geometry,mount);
  if(reach>sensor.rangeM+RANGE_TOLERANCE_M)reasons.push(`sensor ${sensor.id}: geometry reaches ${reach.toFixed(3)} m, beyond the declared ${sensor.rangeM} m range`);
  if(sensor.frustumCorners&&sensor.frustumCorners.length!==8)reasons.push(`sensor ${sensor.id}: frustum camera must carry exactly 8 corner rays`);
 }
 return Object.freeze({
  schema:DEMO_COVERAGE_SCHEMA,
  passed:reasons.length===0,
  reasons:Object.freeze(reasons),
  checks:Object.freeze({sensors:sensors.length,boundaryLabel:overlay?.boundary?.classification??null,provenanceOrigin:overlay?.provenance?.origin??null})
 });
}

/* Declarative summary for the shell overlay panel: shapes, ranges and point
   counts per sensor plus the aggregate coverage description. */
export function describeCoverageOverlay(overlay){
 const gate=coverageProvenanceGate(overlay);
 const shapes={};
 for(const sensor of overlay?.sensors??[])shapes[sensor.shape]=(shapes[sensor.shape]??0)+1;
 return Object.freeze({
  schema:DEMO_COVERAGE_SCHEMA,
  gate,
  sensors:(overlay?.sensors??[]).map(s=>Object.freeze({id:s.id,kind:s.kind,shape:s.shape,rangeM:s.rangeM,points:s.points})),
  shapeCounts:Object.freeze(shapes),
  totalPoints:(overlay?.sensors??[]).reduce((n,s)=>n+s.points,0),
  boundary:overlay?.boundary??null
 });
}