// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN §9 — parametric vehicle model contract (studio.vehicle-parameters/1).
// Synthetic reference data only; physical accuracy is not asserted anywhere here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PARAMETER_SCHEMA,MAX_PARAMETER_BYTES,PROVENANCE_KINDS,COORDINATE_CONVENTION,UNIT_CATALOG,VEHICLE_CLASSES,parameter,validateVehicleParameters,createVehicleParameters,serializeVehicleParameters,parseVehicleParameters} from '../lab/twin-vehicle-parameters.mjs';
import {classBaseline,classBaselines,CLASS_BASELINE_BUILDERS} from '../lab/twin-vehicle-classes.mjs';

const docOf=cls=>classBaseline(cls).document();

test('the parameter schema is versioned, frozen and carries the ISO 8855 convention',()=>{
 assert.equal(PARAMETER_SCHEMA,'studio.vehicle-parameters/1');
 assert.equal(COORDINATE_CONVENTION.standard,'ISO 8855');
 assert.equal(COORDINATE_CONVENTION.axes.x,'forward');
 assert.equal(COORDINATE_CONVENTION.axes.y,'left');
 assert.equal(COORDINATE_CONVENTION.axes.z,'up');
 assert.equal(COORDINATE_CONVENTION.handedness,'right-handed');
 assert.ok(Object.isFrozen(COORDINATE_CONVENTION));
 assert.deepEqual(PROVENANCE_KINDS,['authored','imported','derived']);
 const leaf=parameter(4.5,'m');
 assert.deepEqual(leaf,{value:4.5,unit:'m',provenance:'authored',source:null});
 assert.equal(typeof UNIT_CATALOG['m'],'string');
 assert.equal(UNIT_CATALOG['kg'],'kilogram');
});
test('ten vehicle classes ship deterministic authored baselines that all validate without errors',()=>{
 assert.equal(VEHICLE_CLASSES.length,10);
 assert.equal(new Set(VEHICLE_CLASSES).size,10);
 assert.equal(classBaselines().length,10);
 assert.equal(Object.keys(CLASS_BASELINE_BUILDERS).length,10);
 for(const cls of VEHICLE_CLASSES){
  const model=classBaseline(cls);
  const report=model.report();
  assert.deepEqual(report.errors,[],cls+' baseline must validate with zero errors');
  assert.equal(model.document().parameters.identification.vehicleClass.value,cls);
  assert.deepEqual(model.coordinateConvention(),COORDINATE_CONVENTION);
  // deterministic: two builds serialize byte-identically
  assert.equal(serializeVehicleParameters(classBaseline(cls)),serializeVehicleParameters(classBaseline(cls)));
 }
});
test('the truck baseline honestly warns about its reverse ratio instead of silently accepting it',()=>{
 const report=classBaseline('truck').report();
 assert.equal(report.errors.length,0);
 assert.ok(report.warnings.some(w=>w.path==='parameters/transmission/reverseRatio'));
 assert.ok(report.warnings.every(w=>w.message.includes('accepted, warned')));
});
test('plausibility bands warn while hard envelopes and structural rules reject',()=>{
 const mutate=(f)=>{const doc=docOf('electric-vehicle');f(doc);return doc;};
 const rejects=[
  ['unit mismatch',d=>{d.parameters.dimensions.lengthM.unit='cm';},'unit mismatch'],
  ['hard envelope',d=>{d.parameters.dimensions.lengthM.value=100;},'hard envelope'],
  ['invalid provenance',d=>{d.parameters.dimensions.lengthM.provenance='guessed';},'invalid provenance'],
  ['missing provenance',d=>{delete d.parameters.dimensions.lengthM.provenance;},'provenance'],
  ['imported without a source',d=>{d.parameters.mass.curbMassKg.provenance='imported';d.parameters.mass.curbMassKg.source=null;},'requires an explicit source'],
  ['derived cdA cross-check',d=>{d.parameters.aerodynamics.cdA.value=9.9;},'derived cdA'],
  ['software must target a declared ECU',d=>{d.parameters.software.value[0].targetEcu='no-such-ecu';},'does not reference a declared ECU'],
  ['electric drive requires a battery',d=>{delete d.parameters.battery;},'requires a declared battery'],
  ['gross mass below curb mass',d=>{d.parameters.mass.grossMassKg.value=d.parameters.mass.curbMassKg.value-1;},'at least the curb mass'],
  ['wheelbase beyond body length',d=>{d.parameters.wheels.wheelbaseM.value=d.parameters.dimensions.lengthM.value+1;},'exceeds declared vehicle length'],
 ];
 for(const [name,f,fragment] of rejects){
  const doc=mutate(f);
  let message=null;
  try{createVehicleParameters(doc);}catch(error){message=error.message;}
  assert.notEqual(message,null,name+' must be rejected');
  assert.ok(message.includes(fragment),name+': unexpected message '+message);
 }
 const warned=mutate(d=>{d.parameters.aerodynamics.dragCoefficientCd.value=1.4;const a=d.parameters.aerodynamics;d.parameters.aerodynamics.cdA.value=Math.round(1.4*a.frontalAreaM2.value*1e6)/1e6;});
 const report=validateVehicleParameters(warned);
 assert.equal(report.valid,true);
 assert.ok(report.warnings.some(w=>w.path.includes('dragCoefficientCd')));
});
test('derived quantities carry derivation, unit and provenance metadata',()=>{
 const derived=classBaseline('electric-vehicle').derived();
 for(const key of ['wheelRadiusM','cdA','peakPowerToMassKwPerKg','batterySpecificEnergyKwhPerKg']){
  assert.equal(typeof derived[key].value,'number',key+' must be numeric');
  assert.equal(derived[key].provenance,'derived');
  assert.ok(derived[key].derivation.length>0,key+' must state its derivation');
  assert.equal(typeof derived[key].unit,'string');
 }
 assert.equal(derived.wheelRadiusM.unit,'m');
 // An ICE car declares no battery; the derived battery energy stays absent, not invented.
 assert.equal(classBaseline('passenger-car').derived().batterySpecificEnergyKwhPerKg,undefined);
 // A diesel truck has no electric prime mover; the electric power-to-mass ratio stays absent.
 assert.equal(classBaseline('truck').derived().peakPowerToMassKwPerKg,undefined);
});
test('documents round-trip through the portable serialization and are re-verified on parse',()=>{
 const text=serializeVehicleParameters(classBaseline('bus'));
 assert.ok(new TextEncoder().encode(text).length<=MAX_PARAMETER_BYTES);
 const parsed=parseVehicleParameters(text);
 assert.equal(JSON.stringify(parsed.document()),JSON.stringify(classBaseline('bus').document()));
 assert.throws(()=>parseVehicleParameters(text.slice(0,-1)));
 assert.throws(()=>parseVehicleParameters('{"schema":"studio.other/1"}'));
});