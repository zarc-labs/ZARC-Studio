// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN §10 — Vehicle component representation.
// Deterministic instantiation of a configurable component inventory from the
// §9 parameter contract. Every component carries: unique engineering identity
// within the dataset, a procedural geometry reference, metadata, physical
// properties, electrical properties, communication interfaces, software
// association, live engineering state, fault state, and requirement/
// verification link slots.
//
// Honesty rules:
//  - Masses and voltages are only stated where a declared parameter supports
//    them; otherwise the field is explicitly null with a stated reason.
//  - Communication and software associations are derived from declared
//    parameter placements only; nothing is inferred as physical wiring.
//  - All geometry references are author-original procedural primitives
//    (lab/twin/component-geometry.mjs); no proprietary vehicle models.

import {componentGeometryRecord} from './twin-component-geometry.mjs';

export const COMPONENT_SCHEMA='studio.twin-components/1';
export const MAX_COMPONENT_BYTES=4000000;
export const COMPONENT_CATEGORIES=Object.freeze(['mechanical','powertrain','energy','electrical','sensing','eeu','cabin']);
export const COMPONENT_KINDS=Object.freeze([
 'chassis','vehicle-body','wheel','tire','suspension','steering','brake','door','window','seat-restraint',
 'engine','electric-motor','transmission','differential',
 'battery-pack','battery-module','inverter','onboard-charger','dc-dc-converter','charging-port','thermal-management',
 'wiring-harness',
 'sensor','actuator',
 'ecu','central-computer','zonal-controller','domain-controller','gateway',
 'display','infotainment','lighting'
]);
const CATEGORY_OF=Object.freeze({
 chassis:'mechanical','vehicle-body':'mechanical',wheel:'mechanical',tire:'mechanical',suspension:'mechanical',steering:'mechanical',brake:'mechanical',door:'mechanical',window:'mechanical','seat-restraint':'mechanical',
 engine:'powertrain','electric-motor':'powertrain',transmission:'powertrain',differential:'powertrain',
 'battery-pack':'energy','battery-module':'energy',inverter:'energy','onboard-charger':'energy','dc-dc-converter':'energy','charging-port':'energy','thermal-management':'energy',
 'wiring-harness':'electrical',
 sensor:'sensing',actuator:'sensing',
 ecu:'eeu','central-computer':'eeu','zonal-controller':'eeu','domain-controller':'eeu',gateway:'eeu',
 display:'cabin',infotainment:'cabin',lighting:'cabin'
});
const ECU_ROLE_KIND=Object.freeze({'central-computer':'central-computer','zonal-controller':'zonal-controller','domain-controller':'domain-controller',gateway:'gateway'});
const AC_CONNECTORS=new Set(['acs-type-1','acs-type-2','nacs-type-2']);
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const clone=v=>JSON.parse(JSON.stringify(v));
const encoder=new TextEncoder();
const idRe=/^[a-z0-9][a-z0-9._:/-]*$/;

function cornersFor(params){
 const count=params.parameter('parameters/wheels/wheelCount').value;
 const axles=params.parameter('parameters/wheels/axleCount').value;
 if(count===2)return ['front','rear'];
 if(count===4&&axles===2)return ['front-left','front-right','rear-left','rear-right'];
 // Multi-wheel configurations: axle-ordered corners (axle 0 is the front axle).
 const out=[];
 let remaining=count;
 for(let axle=0;axle<axles&&remaining>0;axle++){
  const slotsLeft=axles-axle;
  const take=Math.min(2,Math.ceil(remaining/slotsLeft));
  for(let s=0;s<take&&remaining>0;s++){out.push('axle'+axle+'-'+(s===0?'left':'right'));remaining--;}
 }
 if(out.length!==count){
  const generic=[];
  for(let i=0;i<count;i++)generic.push('corner-'+String(i+1).padStart(2,'0'));
  return generic;
 }
 return out;
}

function baseComponent(id,kind,name,extra={}){
 const c={
  id,kind,name,
  category:CATEGORY_OF[kind],
  classification:'synthetic-reference',
  placement:null,
  geometry:null,
  metadata:{datasetId:null,revision:null,vehicleClass:null,sourceProvenance:null,generator:'lab/twin/components.mjs · studio.twin-components/1'},
  physical:{massKg:null,massSource:null,notes:null},
  electrical:{nominalVoltageV:null,system:null,notes:'voltage domain not declared in the parameter set'},
  communication:{buses:[],notes:'per-node bus allocation is not declared in the parameter set; no physical wiring is asserted'},
  software:{deployed:[]},
  liveState:{state:'nominal',values:{}},
  faultState:{fault:null,code:null},
  requirementLinks:[],
  verificationLinks:[],
  ...extra
 };
 return c;
}

export function instantiateComponents(paramsModel,options={}){
 const doc=paramsModel.document();
 const datasetId=options.datasetId??doc.datasetId;
 const revision=options.revision??doc.revision;
 const p=path=>paramsModel.parameter(path);
 const num=(path)=>{const l=p(path);return l&&typeof l.value==='number'?l.value:null;};
 const components=[];
 const push=(id,kind,name,extra)=>{
  need(idRe.test(id),'invalid component id: '+id);
  const existing=components.find(c=>c.id===id);
  need(!existing,'duplicate component id: '+id);
  components.push(baseComponent(id,kind,name,extra));
 };
 const vehicleClass=p('parameters/identification/vehicleClass').value;
 const vehicleName=p('parameters/identification/name').value;
 const doorCount=p('parameters/body/doorCount').value;
 const windowCount=p('parameters/body/windowCount').value;
 const seatCount=p('parameters/body/seatCount').value;
 const wheelCount=p('parameters/wheels/wheelCount').value;
 const corners=cornersFor(paramsModel);
 const hvVoltage=num('parameters/battery/nominalVoltageV');
 const primeMovers=p('parameters/powertrain/primeMovers').value;
 const hasElectric=primeMovers.some(m=>m.type==='electric');
 const hasIce=primeMovers.some(m=>m.type==='ice');
 const battery=p('parameters/battery');
 const connectors=battery?battery.chargingConnectors.value:[];

 push('chassis','chassis','Chassis structure',{physical:{massKg:null,massSource:null,notes:'chassis mass is not separately declared; use curb mass at vehicle level'}});
 push('vehicle-body','vehicle-body','Vehicle body',{physical:{massKg:null,massSource:null,notes:'body mass is not separately declared'}});
 push('steering','steering','Steering system');
 push('transmission','transmission','Transmission');
 if(num('parameters/drivetrain/drivenWheelCount')>=2)push('differential/main','differential','Drive differential');

 for(const corner of corners){
  push('wheel/'+corner,'wheel','Wheel — '+corner,{physical:{massKg:num('parameters/tire/wheelMassKg'),massSource:'parameter tire.wheelMassKg',notes:null}});
  push('tire/'+corner,'tire','Tire — '+corner,{physical:{massKg:null,massSource:null,notes:'tire carcass mass is not separately declared'}});
  push('suspension/'+corner,'suspension','Suspension corner — '+corner);
  push('brake/'+corner,'brake','Brake corner — '+corner);
  push('actuator/brake-'+corner,'actuator','Brake actuator — '+corner,{electrical:{nominalVoltageV:null,system:'lv',notes:'actuator supply domain not declared'}});
 }
 push('actuator/steering','actuator','Steering actuator',{electrical:{nominalVoltageV:null,system:'lv',notes:'actuator supply domain not declared'}});

 for(const mover of primeMovers){
  if(mover.type==='ice')push('engine/'+mover.id,'engine','Engine — '+mover.id);
  else push('electric-motor/'+mover.id,'electric-motor','Electric motor — '+mover.id,{electrical:{nominalVoltageV:hvVoltage,system:'hv',notes:'declared from the battery nominal voltage; isolation and domain details are not declared'}});
 }
 if(hasElectric){
  for(const mover of primeMovers.filter(m=>m.type==='electric'))push('inverter/'+mover.id,'inverter','Traction inverter — '+mover.id,{electrical:{nominalVoltageV:hvVoltage,system:'hv',notes:null}});
  push('dc-dc-converter/main','dc-dc-converter','DC-DC converter',{electrical:{nominalVoltageV:hvVoltage,system:'hv',notes:'low-voltage output domain is not declared'}});
  if(connectors.some(c=>AC_CONNECTORS.has(c)))push('onboard-charger/main','onboard-charger','Onboard charger',{electrical:{nominalVoltageV:hvVoltage,system:'hv',notes:null}});
 }
 if(battery){
  push('battery-pack/main','battery-pack','Battery pack',{
   physical:{massKg:battery.massKg.value,massSource:'parameter battery.massKg',notes:null},
   electrical:{nominalVoltageV:hvVoltage,system:'hv',notes:null}
  });
  const moduleCount=battery.moduleCount.value;
  for(let i=1;i<=moduleCount;i++)push('battery-module/'+String(i).padStart(3,'0'),'battery-module','Battery module '+i,{
   physical:{massKg:Math.round(battery.massKg.value/moduleCount*1e4)/1e4,massSource:'derived: battery.massKg / moduleCount',notes:'uniform module mass assumption; stated, not measured'}
  });
  for(const connector of connectors)push('charging-port/'+connector,'charging-port','Charging port — '+connector,{electrical:{nominalVoltageV:hvVoltage,system:'hv',notes:null}});
  push('thermal-management/main','thermal-management',hasIce?'Thermal management — engine and battery cooling':'Thermal management — battery and power electronics cooling');
 }else if(hasIce){
  push('thermal-management/main','thermal-management','Thermal management — engine cooling');
 }

 for(const bus of p('parameters/network').value)push('wiring-harness/'+bus.id,'wiring-harness','Wiring harness bundle — '+bus.id,{communication:{buses:[bus.id],notes:'bundle declared for bus '+bus.id+'; conductor-level detail is not declared'}});

 for(const sensor of p('parameters/sensors').value){
  push('sensor/'+sensor.id,'sensor','Sensor — '+sensor.id,{
   placement:{xM:sensor.positionM.xM,yM:sensor.positionM.yM,zM:sensor.positionM.zM},
   electrical:{nominalVoltageV:null,system:null,notes:'sensor supply domain not declared'}
  });
 }
 for(const ecu of p('parameters/ecus').value){
  const kind=ECU_ROLE_KIND[ecu.role]??'ecu';
  push('ecu/'+ecu.id,kind,(kind==='ecu'?'ECU':kind.replace(/-/g,' '))+' — '+ecu.id,{
   placement:{xM:ecu.positionM.xM,yM:ecu.positionM.yM,zM:ecu.positionM.zM},
   communication:{buses:ecu.role==='gateway'?p('parameters/network').value.map(b=>b.id):[],notes:ecu.role==='gateway'?'gateway role: declared attachment to every declared bus; routing policy is not asserted':'per-node bus allocation is not declared in the parameter set'}
  });
 }

 const software=p('parameters/software').value;
 const swByEcu=new Map();
 for(const sw of software){if(!swByEcu.has(sw.targetEcu))swByEcu.set(sw.targetEcu,[]);swByEcu.get(sw.targetEcu).push(sw.id);}
 for(const component of components){
  const ecuMatch=component.id.startsWith('ecu/')?component.id.slice(4):null;
  if(ecuMatch&&swByEcu.has(ecuMatch))component.software.deployed=[...swByEcu.get(ecuMatch)];
 }
 const infotainmentEcus=p('parameters/ecus').value.filter(e=>e.role==='infotainment').map(e=>'ecu/'+e.id);
 if(windowCount>0){
  push('display/instrument-cluster','display','Instrument cluster display');
  push('display/infotainment','display','Infotainment display');
  push('infotainment/unit','infotainment','Infotainment head unit',{software:{deployed:[...software.filter(sw=>infotainmentEcus.includes(sw.targetEcu)).map(sw=>sw.id)]}});
 }else{
  push('display/instrument-cluster','display','Instrument cluster display');
 }

 for(let i=0;i<Math.min(seatCount,90);i++)push(i===0?'seat/driver':'seat/passenger-'+String(i).padStart(2,'0'),'seat-restraint',(i===0?'Driver':'Passenger')+' seat and restraint '+(i===0?'':String(i).padStart(2,'0')));
 for(let i=1;i<=doorCount;i++)push('door/'+String(i).padStart(2,'0'),'door','Door '+i);
 for(let i=1;i<=windowCount;i++)push('window/'+String(i).padStart(2,'0'),'window','Window '+i);

 const lights=[['head-left','Headlight left'],['head-right','Headlight right'],['brake-left','Brake light left'],['brake-right','Brake light right'],['indicator-left','Indicator left'],['indicator-right','Indicator right'],['hazard','Hazard light assembly'],['interior','Interior lighting assembly']];
 for(const [key,name] of lights)push('lighting/'+key,'lighting',name);

 for(const component of components){
  component.metadata={datasetId,revision,vehicleClass,sourceProvenance:doc.origin,generator:'lab/twin/components.mjs · studio.twin-components/1'};
  component.geometry=componentGeometryRecord(component,paramsModel,{sensorTypes:new Map(p('parameters/sensors').value.map(s=>[s.id,s.type]))});
 }
 return createComponentModel({schema:COMPONENT_SCHEMA,datasetId,revision,vehicleName,vehicleClass,components});
}

function validateDocument(d){
 const errors=[];
 if(d.schema!==COMPONENT_SCHEMA)errors.push('schema mismatch');
 if(typeof d.datasetId!=='string'||!d.datasetId.length||d.datasetId.length>200)errors.push('invalid datasetId');
 if(typeof d.revision!=='string'||!d.revision.length||d.revision.length>200)errors.push('invalid revision');
 if(!Array.isArray(d.components)||!d.components.length||d.components.length>5000)errors.push('invalid component inventory');
 else{
  const seen=new Set();
  for(const c of d.components){
   if(!c||typeof c!=='object')errors.push('invalid component record');
   else if(!idRe.test(c.id??''))errors.push('invalid component id');
   else if(seen.has(c.id))errors.push('duplicate component id '+c.id);
   else{
    seen.add(c.id);
    if(!COMPONENT_KINDS.includes(c.kind))errors.push('unknown component kind '+c.kind);
    if(!CATEGORY_OF[c.kind])errors.push('unknown category for '+c.kind);
    if(!['synthetic-reference','declared-configuration','user-supplied','unavailable'].includes(c.classification))errors.push('invalid classification '+c.id);
    for(const group of ['metadata','physical','electrical','communication','software','liveState','faultState'])if(!c[group]||typeof c[group]!=='object')errors.push('missing '+group+' on '+c.id);
    if(!Array.isArray(c.requirementLinks)||!Array.isArray(c.verificationLinks))errors.push('missing link arrays on '+c.id);
    const scalar=v=>v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=512;
    // 'displayed' carries the instrument-cluster snapshot object (scalar members only).
    for(const [k,v] of Object.entries(c.liveState?.values??{})){
     if(k==='displayed'){if(!(v===null||(typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(scalar))))errors.push('invalid displayed snapshot on '+c.id);}
     else if(!scalar(v))errors.push('non-scalar live state value on '+c.id);
    }
   }
  }
 }
 return errors;
}

export function createComponentModel(input){
 const errors=validateDocument(input);
 need(errors.length===0,'Invalid component model: '+errors.join('; '));
 const document=clone(input);
 const byId=new Map(document.components.map(c=>[c.id,c]));
 const get=id=>{const c=byId.get(id);need(c,'Unknown component: '+id);return c;};
 const scalar=v=>v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=512;
 return Object.freeze({
  schema:COMPONENT_SCHEMA,
  document:()=>clone(document),
  components:()=>clone(document.components),
  component:id=>clone(get(id)),
  byKind:kind=>clone(document.components.filter(c=>c.kind===kind)),
  count:()=>document.components.length,
  setLiveState(id,values){
   const c=get(id);
   need(values&&typeof values==='object'&&!Array.isArray(values),'live state patch must be an object');
   for(const [k,v] of Object.entries(values)){
    if(k==='displayed')need(v===null||(typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(scalar)),'displayed must be null or a snapshot object of scalar values');
    else need(scalar(v),'non-scalar live state value for '+k);
   }
   c.liveState.values={...c.liveState.values,...clone(values)};
   c.liveState.state=values.state??c.liveState.state;
  },
  setFaultState(id,fault,code=null){
   const c=get(id);
   need(fault===null||(typeof fault==='string'&&fault.length>0&&fault.length<=256),'fault must be null or a short string');
   need(code===null||(typeof code==='string'&&/^[A-Z0-9][A-Z0-9._-]*$/.test(code)&&code.length<=64),'fault code must be null or an uppercase token');
   c.faultState={fault,code};
  },
  addLink(id,link){
   const c=get(id);
   need(link&&['requirement','verification'].includes(link.kind),'link kind must be requirement or verification');
   need(typeof link.id==='string'&&link.id.length>0&&link.id.length<=512,'link id required');
   need(typeof link.revision==='string'&&link.revision.length>0&&link.revision.length<=200,'link revision required');
   const target=link.kind==='requirement'?c.requirementLinks:c.verificationLinks;
   need(target.length<64,'link capacity reached');
   need(!target.some(l=>l.id===link.id&&l.revision===link.revision),'duplicate link');
   target.push(clone(link));
  },
  report:()=>({components:document.components.length,byCategory:Object.fromEntries(COMPONENT_CATEGORIES.map(k=>[k,document.components.filter(c=>c.category===k).length]))})
 });
}

export function serializeComponentModel(model){
 const text=JSON.stringify(model.document(),null,1);
 need(encoder.encode(text).length<=MAX_COMPONENT_BYTES,'component model exceeds the portable byte limit');
 return text;
}

export function parseComponentModel(text){
 need(typeof text==='string'&&encoder.encode(text).length<=MAX_COMPONENT_BYTES,'component model exceeds the portable byte limit');
 let parsed;
 try{parsed=JSON.parse(text);}catch{throw Error('Malformed component model JSON');}
 return createComponentModel(parsed);
}