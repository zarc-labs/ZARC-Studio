// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN §10 — component representation (studio.twin-components/1).
// Synthetic reference components; electrical/physical fields stay null with
// honest notes wherever no measured or authored value exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import {COMPONENT_SCHEMA,MAX_COMPONENT_BYTES,COMPONENT_CATEGORIES,COMPONENT_KINDS,instantiateComponents,serializeComponentModel,parseComponentModel} from '../lab/twin-components.mjs';
import {componentGeometryRecord,GEOMETRY_GENERATOR} from '../lab/twin-component-geometry.mjs';
import {classBaseline} from '../lab/twin-vehicle-classes.mjs';

const ev=()=>instantiateComponents(classBaseline('electric-vehicle'));

test('the component schema is versioned and every emitted kind is declared',()=>{
 assert.equal(COMPONENT_SCHEMA,'studio.twin-components/1');
 assert.ok(COMPONENT_KINDS.length>=30);
 assert.ok(COMPONENT_CATEGORIES.length>=6);
 for(const c of ev().document().components)assert.ok(COMPONENT_KINDS.includes(c.kind),c.kind+' must be a declared kind');
});
test('an EV instantiates drivetrain, battery, charging, sensors, ECUs, software and cabin components',()=>{
 const model=ev();
 const kinds=model.byKind;
 assert.equal(kinds('wheel').length,4);
 assert.equal(kinds('tire').length,4);
 assert.equal(kinds('electric-motor').length,1);
 assert.equal(kinds('inverter').length,1);
 assert.equal(kinds('battery-pack').length,1);
 assert.ok(kinds('battery-module').length>1);
 assert.equal(kinds('charging-port').length,classBaseline('electric-vehicle').document().parameters.battery.chargingConnectors.value.length);
 assert.ok(kinds('sensor').length>0);
 assert.ok(kinds('ecu').length+kinds('central-computer').length+kinds('zonal-controller').length+kinds('domain-controller').length+kinds('gateway').length>0);
 assert.ok(kinds('door').length>0);
 assert.ok(kinds('lighting').length>=8);
 // every component carries identity, classification and honest live state
 for(const c of model.document().components){
  assert.ok(c.id.length>0&&c.name.length>0);
  assert.equal(c.classification,'synthetic-reference');
  assert.ok(c.liveState&&typeof c.liveState==='object');
 }
});
test('a motorcycle has no doors, windows or infotainment because none are declared',()=>{
 const model=instantiateComponents(classBaseline('motorcycle'));
 assert.equal(model.byKind('door').length,0);
 assert.equal(model.byKind('window').length,0);
 assert.equal(model.byKind('infotainment').length,0);
 assert.equal(model.byKind('wheel').length,2);
 assert.equal(model.byKind('suspension').length,2);
});
test('instantiation is deterministic and documents round-trip through serialization',()=>{
 const a=serializeVehicleModel(classBaseline('truck'));
 const b=serializeVehicleModel(classBaseline('truck'));
 assert.equal(a,b);
 assert.ok(new TextEncoder().encode(a).length<=MAX_COMPONENT_BYTES);
 const parsed=parseComponentModel(a);
 assert.equal(JSON.stringify(parsed.document()),JSON.stringify(instantiateComponents(classBaseline('truck')).document()));
 assert.throws(()=>parseComponentModel(a.slice(0,-1)));
 function serializeVehicleModel(params){return serializeComponentModel(instantiateComponents(params));}
});
test('live-state and fault updates are validated and unknown targets are refused',()=>{
 const model=ev();
 const door=model.document().components.find(c=>c.kind==='door');
 model.setLiveState(door.id,{locked:false});
 assert.equal(model.component(door.id).liveState.values.locked,false);
 assert.throws(()=>model.setLiveState('component/does-not-exist',{locked:true}));
 assert.throws(()=>model.setLiveState(door.id,{notAScalar:{}}));
 model.setFaultState(door.id,'stuck-closed');
 assert.equal(model.component(door.id).faultState.fault,'stuck-closed');
 model.setFaultState(door.id,null);
 assert.equal(model.component(door.id).faultState.fault,null);
 assert.throws(()=>model.setFaultState(door.id,'stuck','bad code!'));
 const sensor=model.document().components.find(c=>c.kind==='sensor');
 model.addLink(sensor.id,{kind:'requirement',id:'REQ-SYNTHETIC-1',revision:'r1'});
 assert.ok(model.component(sensor.id).requirementLinks.some(l=>l.id==='REQ-SYNTHETIC-1'&&l.revision==='r1'));
 assert.throws(()=>model.addLink('component/does-not-exist',{kind:'requirement',id:'REQ-1',revision:'r1'}));
 assert.throws(()=>model.addLink(sensor.id,{kind:'unknown-link-kind',id:'X',revision:'r1'}));
 assert.throws(()=>model.addLink(sensor.id,{kind:'requirement',id:'REQ-SYNTHETIC-1',revision:'r1'}));
});
test('geometry records are procedural, derived-heuristic and never claim measured accuracy',()=>{
 const model=ev();
 const params=classBaseline('electric-vehicle');
 const wheel=model.byKind('wheel')[0];
 const wheelGeom=componentGeometryRecord(wheel,params);
 assert.equal(wheelGeom.generator,GEOMETRY_GENERATOR);
 assert.equal(wheelGeom.shape,'cylinder');
 assert.equal(wheelGeom.provenance,'derived-heuristic');
 assert.ok(wheelGeom.dimensionsM.diameterM>0);
 const pack=model.byKind('battery-pack')[0];
 const packGeom=componentGeometryRecord(pack,params);
 assert.equal(packGeom.provenance,'derived-heuristic');
 assert.equal(packGeom.dimensionsM.x,params.document().parameters.battery.packLengthM.value);
 const harness=model.byKind('wiring-harness')[0];
 const harnessGeom=componentGeometryRecord(harness,params);
 assert.equal(harnessGeom.shape,'unspecified');
 assert.equal(harnessGeom.provenance,'unavailable');
 const sensor=model.byKind('sensor')[0];
 const sensorGeom=componentGeometryRecord(sensor,params);
 if(sensor.placement){
  assert.ok(sensorGeom.placementNote.includes('ISO 8855'));
  assert.equal(typeof sensorGeom.placement.xM,'number');
 }else assert.equal(sensorGeom.placement,null);
});