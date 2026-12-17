// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN §9 — Parametric vehicle model (the contract W1-PHYSICS consumes).
// Pure, deterministic, engine-neutral ESM: no DOM, no fetch, no clock, no Math.random.
//
// Design rules (§9):
//  - Every scalar leaf carries an explicit unit string, a provenance
//    ('authored' | 'imported' | 'derived') and an optional source note.
//  - Coordinate convention is ISO 8855 (see COORDINATE_CONVENTION below).
//  - Validation separates hard errors (schema, units, envelopes, cross-checks)
//    from physical-plausibility warnings. Out-of-plausibility values are
//    accepted but honestly reported; nothing is silently accepted.
//  - Values are SYNTHETIC REFERENCE data unless a leaf declares provenance
//    'imported' with a source. No manufacturer data is embedded.

export const PARAMETER_SCHEMA='studio.vehicle-parameters/1';
export const MAX_PARAMETER_BYTES=2000000;
export const PROVENANCE_KINDS=Object.freeze(['authored','imported','derived']);
export const COORDINATE_CONVENTION=Object.freeze({
 standard:'ISO 8855',
 handedness:'right-handed',
 axes:Object.freeze({x:'forward',y:'left',z:'up'}),
 origin:Object.freeze({description:'rear-axle centreline intersected with the ground plane',units:'m'}),
 angleUnits:'deg',
 massUnits:'kg',
 lengthUnits:'m',
 note:'All positions and lengths in this parameter set are ISO 8855 (x forward, y left, z up), metres and degrees. Consumers in other frames must apply a documented mapping; the geometry kernel lab/vehicle-geometry.mjs uses a right-handed Y-up frame with +x forward and maps iso(x,y,z) to geo(x, z, ±y) per its declared handedness rules. This parameter set asserts no physical accuracy.'
});
export const UNIT_CATALOG=Object.freeze({
 m:'metre',kg:'kilogram',s:'second',deg:'degree',N_per_m:'newton per metre',Ns_per_m:'newton second per metre',N_per_m_per_m:'newton per metre per metre',
 kW:'kilowatt',Nm:'newton metre',kWh:'kilowatt hour',V:'volt',A:'ampere',pct:'percent',rpmRpm:'revolutions per minute',
 L:'litre',Mbps:'megabit per second',Gops:'giga operations per second',count:'dimensionless count',ratio:'dimensionless ratio'
});

const CLASSES=Object.freeze(['passenger-car','electric-vehicle','hybrid-vehicle','commercial-vehicle','truck','bus','motorcycle','research-vehicle','autonomous-shuttle','custom-architecture']);
export const VEHICLE_CLASSES=CLASSES;
const SENSOR_TYPES=Object.freeze(['camera-front','camera-surround','lidar-roof','lidar-corner','radar-front','radar-corner','ultrasonic','gnss','imu','gnss-imu','driver-monitoring','occupancy']);
const ECU_ROLES=Object.freeze(['central-computer','zonal-controller','domain-controller','gateway','body','chassis','powertrain','infotainment','adas']);
const NETWORK_TYPES=Object.freeze(['can','can-fd','lin','flexray','ethernet-100base-t1','ethernet-1000base-t1','most']);
const DEPLOYMENTS=Object.freeze(['bare-metal','hypervisor-partition','container']);
const CHARGING_CONNECTORS=Object.freeze(['acs-type-1','acs-type-2','ccs-type-1','ccs-type-2','chademo','nacs-type-2']);
const FUELS=Object.freeze(['petrol','diesel','ethanol-e85','hydrogen-ice']);
const SUSPENSION_TYPES=Object.freeze(['double-wishbone','macpherson','multi-link','solid-axle','leaf-spring','torsion-beam','trailing-arm','telescopic-fork','monoshock-swingarm','air-spring']);
const STEERING_TYPES=Object.freeze(['rack-and-pinion','recirculating-ball','steer-by-wire','fork']);
const ASSIST=Object.freeze(['none','hydraulic','electric']);
const LAYOUTS=Object.freeze(['fwd','rwd','awd','single-track-front','single-track-rear']);
const TRANSMISSION_TYPES=Object.freeze(['single-speed','manual','automatic','cvt','amt']);
const CHEMISTRIES=Object.freeze(['li-ion-nmc','li-ion-lfp','nimh','lead-acid','solid-state-developmental']);
const MOUNTINGS=Object.freeze(['body-mounted','roof-mounted','bumper-mounted','axle-mounted','frame-mounted','internal']);

// Leaf spec: {unit, type, min, max (hard envelope → error), plausMin, plausMax (warning band),
// enum, integer, optional}. Arrays use {array:{item, minItems, maxItems}}.
const leaf=(o)=>({leaf:true,...o});
const grp=(o,extra={})=>({group:o,...extra});

const PARAMETER_SPEC=Object.freeze({
 identification:grp({
  name:leaf({type:'string',max:120}),
  vehicleClass:leaf({type:'enum',enum:CLASSES}),
  programNote:leaf({type:'string',max:400,optional:true})
 }),
 body:grp({
  doorCount:leaf({type:'integer',unit:'count',min:0,max:8,plausMin:0,plausMax:6}),
  windowCount:leaf({type:'integer',unit:'count',min:0,max:14,plausMin:0,plausMax:10}),
  seatCount:leaf({type:'integer',unit:'count',min:1,max:90,plausMin:1,plausMax:60})
 }),
 dimensions:grp({
  lengthM:leaf({type:'number',unit:'m',min:1,max:30,plausMin:1.6,plausMax:20}),
  widthM:leaf({type:'number',unit:'m',min:0.4,max:4,plausMin:0.6,plausMax:2.6}),
  heightM:leaf({type:'number',unit:'m',min:0.8,max:8,plausMin:1.1,plausMax:4.5})
 }),
 mass:grp({
  curbMassKg:leaf({type:'number',unit:'kg',min:80,max:60000,plausMin:120,plausMax:40000}),
  grossMassKg:leaf({type:'number',unit:'kg',min:80,max:80000,plausMin:200,plausMax:60000,optional:true}),
  payloadKg:leaf({type:'number',unit:'kg',min:0,max:60000,plausMin:0,plausMax:40000,optional:true})
 }),
 centerOfGravity:grp({
  xM:leaf({type:'number',unit:'m',min:-5,max:35}),
  yM:leaf({type:'number',unit:'m',min:-3,max:3,plausMin:-0.3,plausMax:0.3}),
  zM:leaf({type:'number',unit:'m',min:0.05,max:5,plausMin:0.25,plausMax:1.6})
 }),
 wheels:grp({
  wheelCount:leaf({type:'integer',unit:'count',min:2,max:18}),
  axleCount:leaf({type:'integer',unit:'count',min:1,max:9}),
  wheelbaseM:leaf({type:'number',unit:'m',min:0.5,max:25,plausMin:0.9,plausMax:8}),
  frontTrackM:leaf({type:'number',unit:'m',min:0,max:4,plausMin:0.08,plausMax:2.4}),
  rearTrackM:leaf({type:'number',unit:'m',min:0,max:4,plausMin:0.08,plausMax:2.4})
 }),
 tire:grp({
  rimDiameterM:leaf({type:'number',unit:'m',min:0.1,max:1.2,plausMin:0.25,plausMax:0.8}),
  tireWidthM:leaf({type:'number',unit:'m',min:0.05,max:0.8,plausMin:0.1,plausMax:0.4}),
  tireAspectRatio:leaf({type:'number',unit:'ratio',min:0.15,max:1.5,plausMin:0.25,plausMax:1.0}),
  nominalFrictionMu:leaf({type:'number',unit:'ratio',min:0.05,max:2,plausMin:0.5,plausMax:1.2,optional:true}),
  wheelMassKg:leaf({type:'number',unit:'kg',min:0.5,max:200,plausMin:2,plausMax:120})
 }),
 suspension:grp({
  front:grp({
   type:leaf({type:'enum',enum:SUSPENSION_TYPES}),
   springRateNPerM:leaf({type:'number',unit:'N_per_m',min:500,max:1000000,plausMin:5000,plausMax:400000}),
   damperNsPerM:leaf({type:'number',unit:'Ns_per_m',min:50,max:50000,plausMin:500,plausMax:20000}),
   antiRollBarNPerM:leaf({type:'number',unit:'N_per_m_per_m',min:0,max:500000,plausMin:1000,plausMax:100000,optional:true})
  }),
  rear:grp({
   type:leaf({type:'enum',enum:SUSPENSION_TYPES}),
   springRateNPerM:leaf({type:'number',unit:'N_per_m',min:500,max:1000000,plausMin:5000,plausMax:400000}),
   damperNsPerM:leaf({type:'number',unit:'Ns_per_m',min:50,max:50000,plausMin:500,plausMax:20000}),
   antiRollBarNPerM:leaf({type:'number',unit:'N_per_m_per_m',min:0,max:500000,plausMin:1000,plausMax:100000,optional:true})
  })
 }),
 steering:grp({
  type:leaf({type:'enum',enum:STEERING_TYPES}),
  ratio:leaf({type:'number',unit:'ratio',min:3,max:45,plausMin:5,plausMax:30}),
  maxAngleDeg:leaf({type:'number',unit:'deg',min:5,max:70,plausMin:15,plausMax:45}),
  ackermann:leaf({type:'boolean'}),
  assist:leaf({type:'enum',enum:ASSIST})
 }),
 drivetrain:grp({
  layout:leaf({type:'enum',enum:LAYOUTS}),
  drivenWheelCount:leaf({type:'integer',unit:'count',min:0,max:18})
 }),
 powertrain:grp({
  primeMovers:leaf({type:'array',array:{minItems:1,maxItems:4},special:'primeMovers'})
 }),
 transmission:grp({
  type:leaf({type:'enum',enum:TRANSMISSION_TYPES}),
  forwardRatios:leaf({type:'array',array:{minItems:1,maxItems:12},special:'ratios'}),
  reverseRatio:leaf({type:'number',unit:'ratio',min:0.05,max:15,plausMin:0.5,plausMax:6,optional:true}),
  finalDriveRatio:leaf({type:'number',unit:'ratio',min:0.3,max:25,plausMin:0.5,plausMax:12})
 }),
 aerodynamics:grp({
  dragCoefficientCd:leaf({type:'number',unit:'ratio',min:0.05,max:1.8,plausMin:0.15,plausMax:0.9}),
  frontalAreaM2:leaf({type:'number',unit:'m',min:0.3,max:25,plausMin:0.6,plausMax:12}),
  cdA:leaf({type:'number',unit:'m',min:0.05,max:30,optional:true,special:'cdA'})
 }),
 battery:grp({
  capacityKwh:leaf({type:'number',unit:'kWh',min:0.2,max:600,plausMin:0.5,plausMax:200}),
  nominalVoltageV:leaf({type:'number',unit:'V',min:6,max:1500,plausMin:12,plausMax:900}),
  chemistry:leaf({type:'enum',enum:CHEMISTRIES}),
  massKg:leaf({type:'number',unit:'kg',min:2,max:4000,plausMin:5,plausMax:1200}),
  moduleCount:leaf({type:'integer',unit:'count',min:1,max:200,plausMin:4,plausMax:96}),
  packLengthM:leaf({type:'number',unit:'m',min:0.05,max:6,plausMin:0.3,plausMax:3.5,optional:true}),
  packWidthM:leaf({type:'number',unit:'m',min:0.05,max:6,plausMin:0.3,plausMax:2.2,optional:true}),
  packHeightM:leaf({type:'number',unit:'m',min:0.02,max:2,plausMin:0.05,plausMax:0.6,optional:true}),
  maxChargePowerKw:leaf({type:'number',unit:'kW',min:0.5,max:1200,plausMin:1,plausMax:400}),
  maxDischargePowerKw:leaf({type:'number',unit:'kW',min:0.5,max:2500,plausMin:5,plausMax:800}),
  chargingConnectors:leaf({type:'array',array:{minItems:0,maxItems:3},special:'connectors'})
 },{optionalGroup:true}),
 sensors:leaf({type:'array',array:{minItems:0,maxItems:64},special:'sensors'}),
 ecus:leaf({type:'array',array:{minItems:1,maxItems:64},special:'ecus'}),
 network:leaf({type:'array',array:{minItems:1,maxItems:16},special:'network'}),
 software:leaf({type:'array',array:{minItems:0,maxItems:64},special:'software'})
});

const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const clone=v=>JSON.parse(JSON.stringify(v));
const encoder=new TextEncoder();
const byteSize=text=>encoder.encode(text).length;

// Convenience constructor for authored leaves; kept exported so class templates
// and user documents share one honest shape.
export function parameter(value,unit,provenance='authored',source=null){
 return {value,unit,provenance,source};
}

function checkLeaf(path,spec,node,report,ctx){
 if(node===undefined){
  if(!spec.optional)report.errors.push({path,message:'missing parameter'});
  return;
 }
 if(node===null){
  if(!spec.optional)report.errors.push({path,message:'null value for a required parameter'});
  return;
 }
 // Every scalar leaf must carry a declared provenance; validation is not
 // optional — a leaf without a recognised provenance kind is rejected.
 // Array nodes carry value arrays (items declare their own provenance).
 if(spec.array===undefined){
  if(typeof node.provenance!=='string'){
   report.errors.push({path,message:'missing or invalid provenance field'});
  }else if(!PROVENANCE_KINDS.includes(node.provenance)){
   report.errors.push({path,message:'invalid provenance '+JSON.stringify(node.provenance)});
  }else if(node.provenance==='imported'&&!(typeof node.source==='string'&&node.source.length>0&&node.source.length<=400)){
   report.errors.push({path,message:'imported provenance requires an explicit source note'});
  }else if(node.provenance==='authored'&&node.source!=null&&!(typeof node.source==='string'&&node.source.length<=400)){
   report.errors.push({path,message:'invalid source note'});
  }
 }
 if(spec.unit!==undefined&&node.unit!==spec.unit)report.errors.push({path,message:'unit mismatch: expected '+JSON.stringify(spec.unit)+', received '+JSON.stringify(node.unit)});
 const v=node.value;
 switch(spec.type){
  case 'string':
   if(typeof v!=='string'||!v.length||v.length>(spec.max??256))report.errors.push({path,message:'invalid string value'});
   break;
  case 'boolean':
   if(typeof v!=='boolean')report.errors.push({path,message:'invalid boolean value'});
   break;
  case 'enum':
   if(!spec.enum.includes(v))report.errors.push({path,message:'value outside declared enumeration'});
   break;
  case 'integer':case 'number':{
   if(typeof v!=='number'||!Number.isFinite(v)){report.errors.push({path,message:'invalid numeric value'});break;}
   if(spec.type==='integer'&&!Number.isInteger(v))report.errors.push({path,message:'expected an integer'});
   if(spec.min!==undefined&&v<spec.min)report.errors.push({path,message:'value below hard envelope minimum '+spec.min});
   if(spec.max!==undefined&&v>spec.max)report.errors.push({path,message:'value above hard envelope maximum '+spec.max});
   if(typeof v==='number'&&Number.isFinite(v)&&spec.plausMin!==undefined&&v<spec.plausMin)report.warnings.push({path,message:'value below the physical-plausibility band (accepted, warned: not silently accepted)'});
   if(typeof v==='number'&&Number.isFinite(v)&&spec.plausMax!==undefined&&v>spec.plausMax)report.warnings.push({path,message:'value above the physical-plausibility band (accepted, warned: not silently accepted)'});
   break;
  }
  case 'array':{
   if(!Array.isArray(v)){report.errors.push({path,message:'expected an array'});break;}
   const {minItems,maxItems}=spec.array;
   if(v.length<minItems||v.length>maxItems)report.errors.push({path,message:'array length outside '+minItems+'..'+maxItems});
   if(spec.special)checkArray(path,spec.special,v,report,ctx);
   break;
  }
  default:report.errors.push({path,message:'unsupported leaf spec'});
 }
}

function checkRaw(path,spec,v,report){
 if(typeof v!=='number'||!Number.isFinite(v)){report.errors.push({path,message:'invalid numeric value'});return;}
 if(spec.min!==undefined&&v<spec.min)report.errors.push({path,message:'value below hard envelope minimum '+spec.min});
 if(spec.max!==undefined&&v>spec.max)report.errors.push({path,message:'value above hard envelope maximum '+spec.max});
 if(spec.plausMin!==undefined&&v<spec.plausMin)report.warnings.push({path,message:'value below the physical-plausibility band (accepted, warned)'});
 if(spec.plausMax!==undefined&&v>spec.plausMax)report.warnings.push({path,message:'value above the physical-plausibility band (accepted, warned)'});
}

function checkArray(path,special,rows,report,ctx){
 if(special==='primeMovers'){
  const ids=new Set();
  rows.forEach((row,i)=>{
   const p=path+'/primeMovers/'+i;
   if(row===null||typeof row!=='object'||Array.isArray(row)){report.errors.push({path:p,message:'invalid prime mover record'});return;}
   const id=typeof row.id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(row.id)&&row.id.length<=64;
   if(!id)report.errors.push({path:p+'/id',message:'prime mover id must match [A-Za-z0-9][A-Za-z0-9._-]*'});
   else if(ids.has(row.id))report.errors.push({path:p+'/id',message:'duplicate prime mover id '+row.id});
   else ids.add(row.id);
   const type=row.type;
   if(!['ice','electric'].includes(type)){report.errors.push({path:p+'/type',message:'prime mover type must be ice or electric'});return;}
   ctx.primeMovers.push({id:id?row.id:'invalid-'+i,type});
   if(type==='ice'){
    if(!FUELS.includes(row.fuel))report.errors.push({path:p+'/fuel',message:'ICE prime mover requires a declared fuel from '+FUELS.join('/')});
    checkRaw(p+'/displacementL',{min:0.4,max:16,plausMin:0.8,plausMax:13},row.displacementL,report);
    checkRaw(p+'/maxPowerKw',{min:3,max:2000,plausMin:5,plausMax:800},row.maxPowerKw,report);
    checkRaw(p+'/maxTorqueNm',{min:10,max:6000,plausMin:20,plausMax:3500},row.maxTorqueNm,report);
   }else{
    checkRaw(p+'/peakPowerKw',{min:3,max:2000,plausMin:5,plausMax:600},row.peakPowerKw,report);
    checkRaw(p+'/peakTorqueNm',{min:10,max:6000,plausMin:20,plausMax:2000},row.peakTorqueNm,report);
    checkRaw(p+'/maxSpeedRpm',{min:500,max:40000,plausMin:3000,plausMax:25000},row.maxSpeedRpm,report);
    checkRaw(p+'/peakEfficiencyPct',{min:50,max:100,plausMin:80,plausMax:98},row.peakEfficiencyPct,report);
   }
  });
  return;
 }
 if(special==='ratios'){
  rows.forEach((v,i)=>{
   if(typeof v!=='number'||!Number.isFinite(v)||v<0.05||v>15)report.errors.push({path:path+'/'+i,message:'gear ratio must be a finite number in 0.05..15'});
   else if(v<0.2||v>15)report.warnings.push({path:path+'/'+i,message:'gear ratio outside the plausibility band (accepted, warned)'});
  });
  return;
 }
 if(special==='connectors'){
  rows.forEach((v,i)=>{if(!CHARGING_CONNECTORS.includes(v))report.errors.push({path:path+'/'+i,message:'unknown charging connector standard'});});
  return;
 }
 if(special==='sensors'){
  const ids=new Set();
  rows.forEach((row,i)=>{
   const p=path+'/'+i;
   if(row===null||typeof row!=='object'||Array.isArray(row)){report.errors.push({path:p,message:'invalid sensor record'});return;}
   const id=typeof row.id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(row.id)&&row.id.length<=64;
   if(!id)report.errors.push({path:p+'/id',message:'sensor id must match [A-Za-z0-9][A-Za-z0-9._-]*'});
   else if(ids.has(row.id))report.errors.push({path:p+'/id',message:'duplicate sensor id '+row.id});
   else ids.add(row.id);
   if(!SENSOR_TYPES.includes(row.type))report.errors.push({path:p+'/type',message:'unknown sensor type'});
   checkPosition(p+'/positionM',row.positionM,report,ctx);
   if(row.fovDeg!==undefined&&row.fovDeg!==null)checkLeaf(p+'/fovDeg',{type:'number',unit:'deg',min:1,max:360,plausMin:20,plausMax:180,optional:true},{value:row.fovDeg,unit:'deg',provenance:row.fovProvenance??'authored'},report,ctx);
   if(row.rangeM!==undefined&&row.rangeM!==null)checkLeaf(p+'/rangeM',{type:'number',unit:'m',min:0.1,max:2000,plausMin:0.5,plausMax:500,optional:true},{value:row.rangeM,unit:'m',provenance:row.rangeProvenance??'authored'},report,ctx);
  });
  return;
 }
 if(special==='ecus'){
  const ids=new Set();
  rows.forEach((row,i)=>{
   const p=path+'/'+i;
   if(row===null||typeof row!=='object'||Array.isArray(row)){report.errors.push({path:p,message:'invalid ECU record'});return;}
   const id=typeof row.id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(row.id)&&row.id.length<=64;
   if(!id)report.errors.push({path:p+'/id',message:'ECU id must match [A-Za-z0-9][A-Za-z0-9._-]*'});
   else if(ids.has(row.id))report.errors.push({path:p+'/id',message:'duplicate ECU id '+row.id});
   else ids.add(row.id);
   ctx.ecuIds.add(id?row.id:'invalid-'+i);
   if(typeof row.name!=='string'||!row.name.length||row.name.length>120)report.errors.push({path:p+'/name',message:'invalid ECU name'});
   if(!ECU_ROLES.includes(row.role))report.errors.push({path:p+'/role',message:'unknown ECU role'});
   checkPosition(p+'/positionM',row.positionM,report,ctx);
  });
  ctx.ecuRoleById=new Map(rows.filter(r=>r&&typeof r==='object').map(r=>[r.id,r.role]));
  return;
 }
 if(special==='network'){
  const ids=new Set();
  rows.forEach((row,i)=>{
   const p=path+'/'+i;
   if(row===null||typeof row!=='object'||Array.isArray(row)){report.errors.push({path:p,message:'invalid network record'});return;}
   const id=typeof row.id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(row.id)&&row.id.length<=64;
   if(!id)report.errors.push({path:p+'/id',message:'network id must match [A-Za-z0-9][A-Za-z0-9._-]*'});
   else if(ids.has(row.id))report.errors.push({path:p+'/id',message:'duplicate network id '+row.id});
   else ids.add(row.id);
   if(!NETWORK_TYPES.includes(row.type))report.errors.push({path:p+'/type',message:'unknown network type'});
   checkLeaf(p+'/bitrateMbps',{type:'number',unit:'Mbps',min:0.01,max:600000,plausMin:0.1,plausMax:10000},{value:row.bitrateMbps,unit:'Mbps',provenance:row.bitrateProvenance??'authored'},report,ctx);
   if(typeof row.terminated!=='boolean')report.errors.push({path:p+'/terminated',message:'network termination must be a declared boolean'});
   checkLeaf(p+'/nodeCount',{type:'integer',unit:'count',min:1,max:512,plausMin:1,plausMax:200},{value:row.nodeCount,unit:'count',provenance:row.nodeCountProvenance??'authored'},report,ctx);
  });
  return;
 }
 if(special==='software'){
  rows.forEach((row,i)=>{
   const p=path+'/'+i;
   if(row===null||typeof row!=='object'||Array.isArray(row)){report.errors.push({path:p,message:'invalid software record'});return;}
   const id=typeof row.id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(row.id)&&row.id.length<=64;
   if(!id)report.errors.push({path:p+'/id',message:'software id must match [A-Za-z0-9][A-Za-z0-9._-]*'});
   if(typeof row.name!=='string'||!row.name.length||row.name.length>120)report.errors.push({path:p+'/name',message:'invalid software name'});
   if(typeof row.version!=='string'||!/^[0-9A-Za-z._+-]{1,32}$/.test(row.version))report.errors.push({path:p+'/version',message:'invalid software version token'});
   if(!ctx.ecuIds.has(row.targetEcu))report.errors.push({path:p+'/targetEcu',message:'software target does not reference a declared ECU: '+JSON.stringify(row.targetEcu)});
   if(!DEPLOYMENTS.includes(row.deployment))report.errors.push({path:p+'/deployment',message:'unknown deployment topology'});
  });
  return;
 }
 report.errors.push({path,message:'unsupported array spec '+special});
}

function checkPosition(path,pos,report,ctx){
 if(pos===null||typeof pos!=='object'||Array.isArray(pos)||typeof pos.xM!=='number'||typeof pos.yM!=='number'||typeof pos.zM!=='number'||![pos.xM,pos.yM,pos.zM].every(Number.isFinite)){
  report.errors.push({path,message:'position must declare finite xM, yM, zM in metres (ISO 8855)'});
  return;
 }
 const dims=ctx.dimensions;
 if(dims){
  if(pos.xM< -2||pos.xM>dims.lengthM+4)report.warnings.push({path:path+'/xM',message:'placement outside the declared body extent along x (accepted, warned)'});
  if(Math.abs(pos.yM)>dims.widthM/2+0.5)report.warnings.push({path:path+'/yM',message:'placement outside the declared body width (accepted, warned)'});
  if(pos.zM<-0.2||pos.zM>dims.heightM+0.5)report.warnings.push({path:path+'/zM',message:'placement outside the declared body height (accepted, warned)'});
 }
}

function crossCheck(document,report,ctx){
 const g=document.parameters;
 const dims=g.dimensions?{lengthM:g.dimensions.lengthM?.value,widthM:g.dimensions.widthM?.value,heightM:g.dimensions.heightM?.value}:null;
 ctx.dimensions=dims&&Object.values(dims).every(v=>typeof v==='number')?dims:null;
 const mass=g.mass;
 if(mass&&mass.grossMassKg&&mass.curbMassKg&&mass.grossMassKg.value<mass.curbMassKg.value)report.errors.push({path:'parameters/mass/grossMassKg',message:'gross mass must be at least the curb mass'});
 const wheels=g.wheels;
 if(wheels&&g.dimensions){
  if(wheels.wheelbaseM&&g.dimensions.lengthM&&wheels.wheelbaseM.value>g.dimensions.lengthM.value)report.errors.push({path:'parameters/wheels/wheelbaseM',message:'wheelbase exceeds declared vehicle length'});
  for(const [key,track] of [['frontTrackM',wheels.frontTrackM],['rearTrackM',wheels.rearTrackM]]){
   if(track&&g.dimensions.widthM&&track.value>g.dimensions.widthM.value+0.4)report.warnings.push({path:'parameters/wheels/'+key,message:'track width exceeds body width by more than 0.4 m (accepted, warned)'});
  }
  if(wheels.wheelCount&&wheels.axleCount&&wheels.axleCount.value*2>wheels.wheelCount.value)report.errors.push({path:'parameters/wheels/axleCount',message:'every axle requires at least two wheels; axle count exceeds the wheel configuration'});
 }
 const cog=g.centerOfGravity;
 if(cog&&g.dimensions){
  const h=g.dimensions.heightM;
  if(cog.zM&&h&&cog.zM.value>h.value)report.errors.push({path:'parameters/centerOfGravity/zM',message:'CoG height exceeds declared vehicle height'});
  else if(cog.zM&&h&&cog.zM.value>h.value/2)report.warnings.push({path:'parameters/centerOfGravity/zM',message:'CoG above half the vehicle height; unusual for road vehicles (accepted, warned)'});
  if(cog.yM&&g.dimensions.widthM&&Math.abs(cog.yM.value)>g.dimensions.widthM.value/2)report.errors.push({path:'parameters/centerOfGravity/yM',message:'lateral CoG outside the declared body width'});
 }
 const aero=g.aerodynamics;
 if(aero&&aero.cdA&&aero.dragCoefficientCd&&aero.frontalAreaM2){
  const expected=aero.dragCoefficientCd.value*aero.frontalAreaM2.value;
  if(Math.abs(aero.cdA.value-expected)>1e-6)report.errors.push({path:'parameters/aerodynamics/cdA',message:'derived cdA must equal dragCoefficientCd × frontalAreaM2 (got '+aero.cdA.value+', expected '+expected+')'});
 }
 const drive=g.drivetrain;
 if(drive&&g.wheels){
  const count=g.wheels.wheelCount.value;
  if(drive.drivenWheelCount&&drive.drivenWheelCount.value>count)report.errors.push({path:'parameters/drivetrain/drivenWheelCount',message:'driven wheel count exceeds total wheel count'});
  if(drive.layout==='awd'&&count<4)report.warnings.push({path:'parameters/drivetrain/layout',message:'AWD declared on fewer than four wheels (accepted, warned)'});
  if((drive.layout==='single-track-front'||drive.layout==='single-track-rear')&&count!==2)report.errors.push({path:'parameters/drivetrain/layout',message:'single-track layout requires exactly two wheels'});
 }
 const hasElectric=ctx.primeMovers.some(p=>p.type==='electric');
 if(hasElectric&&!g.battery)report.errors.push({path:'parameters/battery',message:'an electric prime mover requires a declared battery group'});
 if(g.battery&&g.battery.moduleCount&&g.battery.capacityKwh&&g.battery.capacityKwh.value/g.battery.moduleCount.value>50)report.warnings.push({path:'parameters/battery/moduleCount',message:'more than 50 kWh per battery module is outside the plausibility band (accepted, warned)'});
 const networks=g.network;
 if(networks&&networks.length>1){
  const gateway=[...ctx.ecuRoleById.values()].includes('gateway');
  if(!gateway)report.warnings.push({path:'parameters/ecus',message:'multiple communication buses declared without any ECU taking the gateway role (accepted, warned)'});
 }
 if(g.sensors&&g.sensors.length===0)report.warnings.push({path:'parameters/sensors',message:'no sensors declared; sensor-framework workstreams receive an empty placement set'});
}

function walk(spec,node,path,report,ctx){
 for(const [key,child] of Object.entries(spec)){
  if(child.group){
   if(child.optionalGroup&&(node?.[key]===undefined||node?.[key]===null))continue;
   walk(child.group,node?.[key]??{},path+'/'+key,report,ctx);
  }else checkLeaf(path+'/'+key,child,node?.[key],report,ctx);
 }
}

export function validateVehicleParameters(input){
 const report={errors:[],warnings:[]};
 const ctx={primeMovers:[],ecuIds:new Set(),ecuRoleById:new Map(),dimensions:null};
 if(input===null||typeof input!=='object'||Array.isArray(input)){report.errors.push({path:'$',message:'parameter document must be a JSON object'});return {valid:false,...report};}
 if(input.schema!==PARAMETER_SCHEMA)report.errors.push({path:'schema',message:'expected '+PARAMETER_SCHEMA});
 if(typeof input.datasetId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:%/-]*$/.test(input.datasetId)||input.datasetId.length>200)report.errors.push({path:'datasetId',message:'invalid dataset identity'});
 if(typeof input.revision!=='string'||!input.revision.length||input.revision.length>200)report.errors.push({path:'revision',message:'invalid revision token'});
 if(!PROVENANCE_KINDS.includes(input.origin))report.errors.push({path:'origin',message:'document origin must be authored, imported or derived'});
 if(input.coordinateConvention!==undefined&&JSON.stringify(input.coordinateConvention)!==JSON.stringify(COORDINATE_CONVENTION))report.errors.push({path:'coordinateConvention',message:'coordinate convention must match the declared ISO 8855 convention verbatim'});
 if(input.parameters===undefined||input.parameters===null||typeof input.parameters!=='object')report.errors.push({path:'parameters',message:'missing parameter tree'});
 else walk(PARAMETER_SPEC,input.parameters,'parameters',report,ctx);
 if(input.parameters)crossCheck(input,report,ctx);
 report.errors.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 report.warnings.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 return {valid:report.errors.length===0,...report};
}

function deepFreeze(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const v of Object.values(value))deepFreeze(v);}
 return value;
}

export function createVehicleParameters(input){
 const report=validateVehicleParameters(input);
 need(report.valid,'Invalid vehicle parameter document: '+report.errors.map(e=>e.path+': '+e.message).join('; '));
 const document=clone(input);
 if(document.coordinateConvention===undefined)document.coordinateConvention=clone(COORDINATE_CONVENTION);
 const leafAt=path=>{
  const rows=path.split('/');let node=document;
  for(const row of rows){if(node===null||node===undefined||typeof node!=='object')return undefined;node=node[row];}
  return node;
 };
 const derived=()=>{
  const out={};
  const num=path=>{const l=leafAt(path);return l&&typeof l.value==='number'?l.value:null;};
  const rim=num('parameters/tire/rimDiameterM'),width=num('parameters/tire/tireWidthM'),aspect=num('parameters/tire/tireAspectRatio');
  if(rim!==null&&width!==null&&aspect!==null)out.wheelRadiusM={value:Math.round((rim/2+width*aspect)*1e6)/1e6,unit:'m',derivation:'rimDiameterM/2 + tireWidthM × tireAspectRatio',provenance:'derived'};
  const cd=num('parameters/aerodynamics/dragCoefficientCd'),area=num('parameters/aerodynamics/frontalAreaM2');
  if(cd!==null&&area!==null)out.cdA={value:Math.round(cd*area*1e6)/1e6,unit:'m',derivation:'dragCoefficientCd × frontalAreaM2',provenance:'derived'};
  const curb=num('parameters/mass/curbMassKg');
  const peak=leafAt('parameters/powertrain/primeMovers')?.value?.filter(m=>m&&typeof m==='object');
  if(Array.isArray(peak)&&peak.length&&curb!==null&&curb>0){
   const total=peak.reduce((sum,m)=>sum+(typeof m.peakPowerKw==='number'?m.peakPowerKw:0),0);
   if(total>0)out.peakPowerToMassKwPerKg={value:Math.round(total/curb*1e6)/1e6,unit:'kW/kg',derivation:'Σ electric peak power / curb mass (ICE power excluded; honest limitation)',provenance:'derived'};
  }
  const cap=num('parameters/battery/capacityKwh'),bmass=num('parameters/battery/massKg');
  if(cap!==null&&bmass!==null&&bmass>0)out.batterySpecificEnergyKwhPerKg={value:Math.round(cap/bmass*1e6)/1e6,unit:'kWh/kg',derivation:'battery capacityKwh / battery massKg',provenance:'derived'};
  return deepFreeze(out);
 };
 return Object.freeze({
  schema:PARAMETER_SCHEMA,
  document:()=>clone(document),
  report:()=>clone(validateVehicleParameters(document)),
  parameter:path=>{const l=leafAt(path);return l===undefined?null:clone(l);},
  derived,
  coordinateConvention:()=>clone(document.coordinateConvention??COORDINATE_CONVENTION)
 });
}

export function serializeVehicleParameters(model){
 const text=JSON.stringify(model.document(),null,1);
 need(byteSize(text)<=MAX_PARAMETER_BYTES,'parameter document exceeds the portable byte limit');
 return text;
}

export function parseVehicleParameters(text){
 need(typeof text==='string'&&text.length<=MAX_PARAMETER_BYTES&&byteSize(text)<=MAX_PARAMETER_BYTES,'parameter document exceeds the portable byte limit');
 let parsed;
 try{parsed=JSON.parse(text);}catch{throw Error('Malformed vehicle parameter JSON');}
 return createVehicleParameters(parsed);
}