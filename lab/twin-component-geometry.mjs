// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN §10 — Procedural parametric component geometry references.
// Author-original primitive envelopes (boxes/cylinders) derived from declared
// parameters only. These are illustrative engineering envelopes for layout,
// inspection and scene composition — NOT production geometry, NOT scan data,
// and NOT proprietary vehicle models. Every record states its derivation and
// honestly reports 'unspecified' where the parameter set declares no envelope.
//
// Coordinate contract: ISO 8855 (x forward, y left, z up), metres — the same
// convention as lab/twin/vehicle-parameters.mjs. Components whose placement is
// declared in the parameter set (sensors, ECUs) carry a placement record; all
// other components are explicitly 'unplaced' for the consumer to place.

export const GEOMETRY_GENERATOR='zarc-component-primitives/1';
const UNPLACED='unplaced: no placement parameter declared for this component';

const box=(dx,dy,dz,note)=>({generator:GEOMETRY_GENERATOR,shape:'box',dimensionsM:{x:dx,y:dy,z:dz},placementNote:'declared',provenance:'derived-heuristic',note});
const cylinder=(diameterM,lengthM,axis,note)=>({generator:GEOMETRY_GENERATOR,shape:'cylinder',dimensionsM:{diameterM,lengthM,axis},placementNote:'declared',provenance:'derived-heuristic',note});
const unspecified=note=>({generator:GEOMETRY_GENERATOR,shape:'unspecified',dimensionsM:null,placementNote:'declared',provenance:'unavailable',note:'envelope not declared in the parameter set — '+note});
const r6=v=>Math.round(v*1e6)/1e6;

function withPlacement(record,component){
 const p=component.placement;
 if(p&&typeof p.xM==='number')return {...record,placement:{xM:p.xM,yM:p.yM,zM:p.zM},placementNote:'declared from parameter placement (ISO 8855)'};
 return {...record,placement:null,placementNote:UNPLACED};
}

export function componentGeometryRecord(component,paramsModel,context={}){
 const num=path=>{const l=paramsModel.parameter(path);return l&&typeof l.value==='number'?l.value:null;};
 const lengthM=num('parameters/dimensions/lengthM'),widthM=num('parameters/dimensions/widthM'),heightM=num('parameters/dimensions/heightM');
 const wheelRadius=paramsModel.derived().wheelRadiusM?.value??null;
 const tireWidth=num('parameters/tire/tireWidthM');
 let record;
 switch(component.kind){
  case 'chassis':
   record=lengthM&&widthM?box(r6(lengthM*0.98),r6(widthM*0.9),0.12,'chassis envelope ≈ declared body footprint at 0.12 m rail depth; illustrative'):unspecified('chassis');
   break;
  case 'vehicle-body':
   record=lengthM&&widthM&&heightM?box(lengthM,widthM,heightM,'body envelope taken verbatim from declared dimensions'):unspecified('body');
   break;
  case 'wheel':
   record=wheelRadius&&tireWidth?cylinder(r6(wheelRadius*2),tireWidth,'y','wheel envelope from derived wheel radius and declared tire width'):unspecified('wheel');
   break;
  case 'tire':
   record=wheelRadius&&tireWidth?cylinder(r6(wheelRadius*2),tireWidth,'y','tire envelope from derived wheel radius and declared tire width'):unspecified('tire');
   break;
  case 'brake':
   record=wheelRadius?cylinder(r6(Math.max(0.1,wheelRadius*1.4)),0.06,'y','brake disc envelope ≈ 1.4 × wheel radius; illustrative heuristic'):unspecified('brake');
   break;
  case 'suspension':
   record=cylinder(0.12,r6(Math.min(0.9,(heightM??1)*0.4)),'z','damper envelope heuristic; declared spring/damper rates carry no geometric envelope');
   break;
  case 'steering':
   record=cylinder(0.05,0.8,'x','steering column envelope heuristic');
   break;
  case 'door':case 'window':
   record=widthM&&heightM?box(0.05,r6(widthM*0.4),r6(heightM*0.5),'door/window leaf envelope heuristic from declared body dimensions'):unspecified(component.kind);
   break;
  case 'seat-restraint':
   record=box(0.5,0.5,0.9,'seat envelope heuristic');
   break;
  case 'engine':
   record=cylinder(0.5,0.7,'x','engine envelope heuristic; declared displacement has no direct geometric envelope');
   break;
  case 'electric-motor':
   record=cylinder(0.35,0.4,'x','motor envelope heuristic');
   break;
  case 'transmission':
   record=box(0.8,0.4,0.4,'transmission envelope heuristic');
   break;
  case 'differential':
   record=cylinder(0.25,0.3,'z','differential envelope heuristic');
   break;
  case 'battery-pack':{
   const l=num('parameters/battery/packLengthM'),w=num('parameters/battery/packWidthM'),h=num('parameters/battery/packHeightM');
   record=l&&w&&h?box(l,w,h,'pack envelope taken verbatim from declared pack dimensions'):unspecified('battery pack envelope not declared');
   break;
  }
  case 'battery-module':
   record=unspecified('module envelope is not declared; only the module count is declared');
   break;
  case 'inverter':
   record=box(0.4,0.3,0.15,'inverter envelope heuristic');
   break;
  case 'onboard-charger':
   record=box(0.35,0.25,0.12,'onboard charger envelope heuristic');
   break;
  case 'dc-dc-converter':
   record=box(0.25,0.2,0.1,'DC-DC converter envelope heuristic');
   break;
  case 'charging-port':
   record=cylinder(0.12,0.08,'x','charging port envelope heuristic');
   break;
  case 'thermal-management':
   record=box(0.5,0.4,0.2,'thermal management envelope heuristic');
   break;
  case 'wiring-harness':
   record=unspecified('harness routing is not declared; only the bus bundle identity exists');
   break;
  case 'sensor':{
   const type=context.sensorTypes?.get(component.id.slice('sensor/'.length))??'';
   if(type.startsWith('lidar'))record=cylinder(0.12,0.1,'z','lidar envelope heuristic');
   else if(type.startsWith('radar'))record=box(0.12,0.08,0.05,'radar envelope heuristic');
   else if(type.startsWith('camera'))record=box(0.08,0.12,0.06,'camera envelope heuristic');
   else record=box(0.06,0.06,0.04,'sensor envelope heuristic');
   break;
  }
  case 'actuator':
   record=cylinder(0.1,0.15,'x','actuator envelope heuristic');
   break;
  case 'ecu':case 'central-computer':case 'zonal-controller':case 'domain-controller':case 'gateway':
   record=box(0.3,0.2,0.1,'controller box envelope heuristic');
   break;
  case 'display':
   record=box(0.4,0.02,0.25,'display envelope heuristic');
   break;
  case 'infotainment':
   record=box(0.25,0.2,0.15,'head unit envelope heuristic');
   break;
  case 'lighting':
   record=box(0.3,0.15,0.1,'lighting assembly envelope heuristic');
   break;
  default:
   record=unspecified('no geometry rule for kind '+component.kind);
 }
 return withPlacement(record,component);
}