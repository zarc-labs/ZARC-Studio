// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN §11 — Interactive vehicle functions with explicit ownership.
// Every mission function is declared with an owning service, signal contract,
// state machine or simulation model — or is explicitly marked UNCONNECTED.
// There are no cosmetic controls: a function either actuates against a declared
// owner (a virtual service definition in this module, or a simulation contract
// that exists in the repository) or actuation is refused with an honest error.
//
// Connection vocabulary:
//  - CONTRACT:      an owning model/contract exists in this repository and is
//                   named by reference (e.g. lab/si-motion.mjs steering input,
//                   scenario throttle/brake stimuli). The twin declares and
//                   validates the command surface; runtime execution lives in
//                   the named model.
//  - VIRTUAL:       an explicitly declared virtual service definition inside
//                   this module. No physical runtime exists; the linkage is a
//                   stated simulation-only contract, never a claim that real
//                   engineering functions operate.
//  - UNCONNECTED:   no owning model exists yet. The function is declared and
//                   visible, actuation is refused, and the gap is stated.
//
// Determinism: no clock, no randomness. Transitions are synchronous, guarded
// and logged. All states, guards and interlocks are simplified simulation
// models; nothing here is a certification or safety claim.

import {SUSPENSION_LIMITS} from './physics-suspension.mjs';
import {CLIMATE_LIMITS} from './physics-climate.mjs';

export const FUNCTION_SCHEMA='studio.twin-functions/1';
export const MAX_FUNCTION_BYTES=2000000;
export const CONNECTION_KINDS=Object.freeze(['CONTRACT','VIRTUAL','UNCONNECTED']);
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const clone=v=>JSON.parse(JSON.stringify(v));
const encoder=new TextEncoder();
const scalar=v=>v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=512;
const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;

const CONTRACT_SI_MOTION='simulation-contract: lab/si-motion.mjs si-motion/1 steering input';
const CONTRACT_SCENARIO_INPUTS='simulation-contract: scenario throttle/brake stimuli (lab/domain.mjs provider inputs)';
const CONTRACT_PROVIDER_SNAPSHOT='simulation-contract: simulation provider snapshot (lab/simulation-engine.mjs provider contract)';
const VIRTUAL_BODY='virtual-service: vehicle-function/body-control (declared here; no physical runtime exists)';
const VIRTUAL_LIGHTING='virtual-service: vehicle-function/lighting-control (declared here; no physical runtime exists)';
const VIRTUAL_GEAR='virtual-service: vehicle-function/gear-selector (declared here; no physical runtime exists)';
const VIRTUAL_CHARGING='virtual-service: vehicle-function/charging-control (declared here; no physical runtime exists)';
const VIRTUAL_DRIVE_MODE='virtual-service: vehicle-function/drive-mode (declared here; no physical runtime exists)';
const VIRTUAL_VEHICLE_STATE='virtual-service: vehicle-function/vehicle-state (declared here; no physical runtime exists)';
const VIRTUAL_INFOTAINMENT='virtual-service: vehicle-function/infotainment (declared here; no physical runtime exists)';
const VIRTUAL_BATTERY_STATE='virtual-service: vehicle-function/battery-state (declared here; the runtime energy model that would produce SoC is W1-PHYSICS scope and not present)';
const CONTRACT_SUSPENSION='simulation-contract: lab/physics-suspension.mjs suspension-quarter-car/1 quarter-car suspension model';
const CONTRACT_CLIMATE='simulation-contract: lab/physics-climate.mjs cabin-hvac/1 cabin HVAC thermal model';

// Each definition: {id, name, missionRef, category, owningModel, connection,
// states, initial, transitions, effects, applicability(params)->{available,reason}}
const all=()=>({available:true,reason:null});
const notApplicable=reason=>({available:false,reason});

export const FUNCTION_CATALOG=Object.freeze([
 {id:'doors',name:'Door opening and closing',missionRef:'S11-01',category:'body',
  owningModel:VIRTUAL_BODY,connection:'VIRTUAL',
  states:['closed','open','locked'],initial:'closed',
  transitions:[
   {from:'closed',event:'open',to:'open',guard:'stationary-and-unlocked'},
   {from:'open',event:'close',to:'closed',guard:'stationary'},
   {from:'closed',event:'lock',to:'locked'},
   {from:'locked',event:'unlock',to:'closed'}
  ],
  effects:[{targets:'door/',patch:ctx=>({open:ctx.state==='open',locked:ctx.state==='locked'})}],
  applicability:p=>p.parameter('parameters/body/doorCount').value>0?all():notApplicable('no doors declared in the parameter set')},
 {id:'windows',name:'Window operation',missionRef:'S11-02',category:'body',
  owningModel:VIRTUAL_BODY,connection:'VIRTUAL',
  states:['closed','open'],initial:'closed',
  transitions:[{from:'closed',event:'open',to:'open'},{from:'open',event:'close',to:'closed'}],
  effects:[{targets:'window/',patch:ctx=>({positionPct:ctx.state==='open'?100:0})}],
  applicability:p=>p.parameter('parameters/body/windowCount').value>0?all():notApplicable('no windows declared in the parameter set')},
 {id:'hood',name:'Hood operation',missionRef:'S11-03',category:'body',
  owningModel:VIRTUAL_BODY,connection:'VIRTUAL',
  states:['closed','open'],initial:'closed',
  transitions:[{from:'closed',event:'open',to:'open',guard:'stationary'},{from:'open',event:'close',to:'closed',guard:'stationary'}],
  effects:[],
  applicability:p=>p.parameter('parameters/body/doorCount').value>0?all():notApplicable('no hood on a body without doors')},
 {id:'trunk',name:'Trunk operation',missionRef:'S11-04',category:'body',
  owningModel:VIRTUAL_BODY,connection:'VIRTUAL',
  states:['closed','open'],initial:'closed',
  transitions:[{from:'closed',event:'open',to:'open',guard:'stationary'},{from:'open',event:'close',to:'closed',guard:'stationary'}],
  effects:[],
  applicability:p=>p.parameter('parameters/body/doorCount').value>0?all():notApplicable('no trunk on a body without doors')},
 {id:'steering',name:'Steering movement',missionRef:'S11-05',category:'chassis',
  owningModel:CONTRACT_SI_MOTION,connection:'CONTRACT',
  states:['active'],initial:'active',
  transitions:[],
  effects:[{targets:'steering',patch:ctx=>({angleDeg:ctx.values.angleDeg??0})}],
  applicability:all},
 {id:'wheel-rotation',name:'Wheel rotation',missionRef:'S11-06',category:'chassis',
  owningModel:CONTRACT_PROVIDER_SNAPSHOT,connection:'CONTRACT',
  states:['active'],initial:'active',
  transitions:[],
  effects:[{targets:'wheel/',patch:ctx=>({rotationDeg:ctx.values.rotationDeg??0})}],
  applicability:all},
 {id:'brakes',name:'Brake operation',missionRef:'S11-07',category:'chassis',
  owningModel:CONTRACT_SCENARIO_INPUTS,connection:'CONTRACT',
  states:['active'],initial:'active',
  transitions:[],
  effects:[{targets:'brake/',patch:ctx=>({pedalFraction:ctx.values.pedalFraction??0})}],
  applicability:all},
 {id:'accelerator',name:'Accelerator input',missionRef:'S11-08',category:'powertrain',
  owningModel:CONTRACT_SCENARIO_INPUTS,connection:'CONTRACT',
  states:['active'],initial:'active',
  transitions:[],
  effects:[{targets:'electric-motor/',patch:ctx=>({commandFraction:ctx.values.pedalFraction??0})},{targets:'engine/',patch:ctx=>({commandFraction:ctx.values.pedalFraction??0})}],
  applicability:all},
 {id:'gear-selection',name:'Gear selection',missionRef:'S11-09',category:'powertrain',
  owningModel:VIRTUAL_GEAR,connection:'VIRTUAL',
  statesFor:p=>p.parameter('parameters/wheels/wheelCount').value===2?['N','R','1','2','3','4','5','6']:['P','R','N','D'],
  initial:null,
  transitions:[{from:'*',event:'select',to:'payload',guard:'stationary-for-drive-gears'}],
  effects:[{targets:'transmission',patch:ctx=>({selectedGear:ctx.values.selectedGear??null})}],
  applicability:all},
 {id:'suspension',name:'Suspension movement',missionRef:'S11-10',category:'chassis',
  owningModel:CONTRACT_SUSPENSION,connection:'CONTRACT',
  states:['comfort','standard','sport'],initial:'standard',
  transitions:[{from:'*',event:'set-mode',to:'payload'}],
  effects:[{targets:'suspension/',patch:ctx=>({dampingMode:ctx.values.mode??'standard',rideHeightOffsetM:ctx.values.rideHeightOffsetM??0})}],
  applicability:all,
  note:'Actuation is validated against the published limits of the owning suspension-quarter-car/1 model (lab/physics-suspension.mjs); the model itself steps deterministically per corner on the admitted quarter-car suspension fixture.'},
 {id:'headlights',name:'Headlights',missionRef:'S11-11',category:'lighting',
  owningModel:VIRTUAL_LIGHTING,connection:'VIRTUAL',
  states:['off','on'],initial:'off',
  transitions:[{from:'off',event:'on',to:'on'},{from:'on',event:'off',to:'off'}],
  effects:[{targets:'lighting/head-',patch:ctx=>({illuminated:ctx.state==='on'})}],
  applicability:all},
 {id:'brake-lights',name:'Brake lights',missionRef:'S11-12',category:'lighting',
  owningModel:CONTRACT_SCENARIO_INPUTS,connection:'CONTRACT',
  states:['off','on'],initial:'off',
  transitions:[{from:'off',event:'on',to:'on'},{from:'on',event:'off',to:'off'}],
  effects:[{targets:'lighting/brake-',patch:ctx=>({illuminated:ctx.state==='on'})}],
  applicability:all},
 {id:'indicators',name:'Indicators',missionRef:'S11-13',category:'lighting',
  owningModel:VIRTUAL_LIGHTING,connection:'VIRTUAL',
  states:['off','left','right'],initial:'off',
  transitions:[{from:'*',event:'set',to:'payload'}],
  effects:[{targets:'lighting/indicator-',patch:ctx=>({active:ctx.state!=='off'&&(ctx.id.endsWith('left')?ctx.state==='left':ctx.state==='right')})}],
  applicability:all},
 {id:'hazard-lights',name:'Hazard lights',missionRef:'S11-14',category:'lighting',
  owningModel:VIRTUAL_LIGHTING,connection:'VIRTUAL',
  states:['off','on'],initial:'off',
  transitions:[{from:'off',event:'on',to:'on'},{from:'on',event:'off',to:'off'}],
  effects:[{targets:'lighting/hazard',patch:ctx=>({active:ctx.state==='on'})}],
  applicability:all},
 {id:'interior-lighting',name:'Interior lighting',missionRef:'S11-15',category:'lighting',
  owningModel:VIRTUAL_LIGHTING,connection:'VIRTUAL',
  states:['off','on'],initial:'off',
  transitions:[{from:'off',event:'on',to:'on'},{from:'on',event:'off',to:'off'}],
  effects:[{targets:'lighting/interior',patch:ctx=>({illuminated:ctx.state==='on'})}],
  applicability:all},
 {id:'instrument-cluster',name:'Instrument cluster',missionRef:'S11-16',category:'cabin',
  owningModel:CONTRACT_PROVIDER_SNAPSHOT,connection:'CONTRACT',
  states:['off','on'],initial:'off',
  transitions:[{from:'off',event:'on',to:'on'},{from:'on',event:'off',to:'off'}],
  effects:[{targets:'display/instrument-cluster',patch:ctx=>({powered:ctx.state==='on',displayed:ctx.values.displayed??null})}],
  applicability:all},
 {id:'infotainment',name:'Infotainment',missionRef:'S11-17',category:'cabin',
  owningModel:VIRTUAL_INFOTAINMENT,connection:'VIRTUAL',
  states:['off','on'],initial:'off',
  transitions:[{from:'off',event:'on',to:'on'},{from:'on',event:'off',to:'off'}],
  effects:[{targets:'infotainment/',patch:ctx=>({powered:ctx.state==='on',volumePct:ctx.values.volumePct??null})}],
  applicability:p=>p.parameter('parameters/body/windowCount').value>0?all():notApplicable('no infotainment head unit instantiated for this body')},
 {id:'climate',name:'Climate controls',missionRef:'S11-18',category:'cabin',
  owningModel:CONTRACT_CLIMATE,connection:'CONTRACT',
  states:['off','auto'],initial:'off',
  transitions:[{from:'off',event:'enable',to:'auto'},{from:'auto',event:'disable',to:'off'}],
  effects:[{targets:'thermal-management/',patch:ctx=>({powered:ctx.state!=='off',setpointC:ctx.values.setpointC??null,blowerPct:ctx.values.blowerPct??null})}],
  applicability:all,
  note:'Actuation is validated against the published limits of the owning cabin-hvac/1 model (lab/physics-climate.mjs); cabin temperature integrates deterministically on the admitted thermal fixture.'},
 {id:'charging',name:'Charging connection',missionRef:'S11-19',category:'energy',
  owningModel:VIRTUAL_CHARGING,connection:'VIRTUAL',
  states:['unplugged','negotiating','charging','complete','fault'],initial:'unplugged',
  transitions:[
   {from:'unplugged',event:'plug-in',to:'negotiating'},
   {from:'negotiating',event:'start-charging',to:'charging'},
   {from:'negotiating',event:'abort',to:'unplugged'},
   {from:'charging',event:'charging-complete',to:'complete'},
   {from:'charging',event:'fault',to:'fault'},
   {from:'negotiating',event:'fault',to:'fault'},
   {from:'complete',event:'unplug',to:'unplugged'},
   {from:'fault',event:'unplug',to:'unplugged'}
  ],
  effects:[
   {targets:'charging-port/',patch:ctx=>({connected:ctx.state!=='unplugged',charging:ctx.state==='charging'})},
   {targets:'battery-pack/',patch:ctx=>({charging:ctx.state==='charging'})}
  ],
  applicability:p=>{
   const battery=p.parameter('parameters/battery');
   if(!battery)return notApplicable('no battery declared in the parameter set');
   return battery.chargingConnectors.value.length>0?all():notApplicable('no charging connector declared');
  },
  note:'State of charge is deliberately NOT advanced here: no energy model exists, so charging state is a declared connection state only.'},
 {id:'battery-state',name:'Battery-state visualization',missionRef:'S11-20',category:'energy',
  owningModel:VIRTUAL_BATTERY_STATE,connection:'VIRTUAL',
  states:['active'],initial:'active',
  transitions:[],
  effects:[{targets:'battery-pack/',patch:ctx=>({socPct:ctx.values.socPct??null})}],
  applicability:p=>p.parameter('parameters/battery')?all():notApplicable('no battery declared in the parameter set'),
  note:'Visualizes a declared battery-state signal only. The runtime energy model that would produce SoC is W1-PHYSICS scope and not present.'},
 {id:'drive-modes',name:'Vehicle drive modes',missionRef:'S11-21',category:'powertrain',
  owningModel:VIRTUAL_DRIVE_MODE,connection:'VIRTUAL',
  states:['eco','comfort','sport','individual'],initial:'comfort',
  transitions:[{from:'*',event:'select',to:'payload'}],
  effects:[],
  applicability:all,
  note:'Mode selection state only. Applying a mode to powertrain/torque maps is deferred to the W1-PHYSICS contract; no cosmetic power claim is made here.'},
 {id:'vehicle-state',name:'Simulated vehicle-state transitions',missionRef:'S11-22',category:'vehicle',
  owningModel:VIRTUAL_VEHICLE_STATE,connection:'VIRTUAL',
  states:['parked','accessory','preparing','driving','charging','maintenance','fault'],initial:'parked',
  transitions:[
   {from:'parked',event:'ignition-accessory',to:'accessory'},
   {from:'parked',event:'plug-in-charge',to:'charging'},
   {from:'parked',event:'enter-service',to:'maintenance'},
   {from:'accessory',event:'ignition-off',to:'parked'},
   {from:'accessory',event:'prepare-drive',to:'preparing'},
   {from:'preparing',event:'abort-drive',to:'accessory'},
   {from:'preparing',event:'engage-drive',to:'driving'},
   {from:'driving',event:'come-to-rest',to:'parked',guard:'stationary'},
   {from:'charging',event:'unplug',to:'parked'},
   {from:'maintenance',event:'service-complete',to:'parked'},
   {from:'parked',event:'fault',to:'fault'},
   {from:'accessory',event:'fault',to:'fault'},
   {from:'preparing',event:'fault',to:'fault'},
   {from:'driving',event:'fault',to:'fault'},
   {from:'charging',event:'fault',to:'fault'},
   {from:'maintenance',event:'fault',to:'fault'},
   {from:'fault',event:'clear-fault',to:'parked'}
  ],
  effects:[],
  applicability:all}
]);

const BY_ID=new Map(FUNCTION_CATALOG.map(f=>[f.id,f]));
export function functionDefinition(id){const f=BY_ID.get(id);need(f,'Unknown vehicle function: '+id);return clone(f);}
export function functionCatalog(){return clone(FUNCTION_CATALOG);}

function statesFor(definition,params){
 return definition.statesFor?definition.statesFor(params):definition.states;
}

export function createFunctionRuntime(paramsModel,componentModel,options={}){
 const datasetId=options.datasetId??paramsModel.document().datasetId;
 const revision=options.revision??paramsModel.document().revision;
 const restore=options.restore??null;
 const wheelRadius=paramsModel.derived().wheelRadiusM?.value??null;
 const maxSteerAngle=paramsModel.parameter('parameters/steering/maxAngleDeg').value;
 const entries=new Map();
 for(const definition of FUNCTION_CATALOG){
  const applicability=definition.applicability(paramsModel);
  const states=applicability.available?statesFor(definition,paramsModel):[];
  const initial=applicability.available?(definition.statesFor?states[0]:definition.initial):null;
  const entry={
   id:definition.id,name:definition.name,missionRef:definition.missionRef,category:definition.category,
   owningModel:definition.owningModel,connection:definition.connection,note:definition.note??null,
   availability:applicability,states,initial,state:initial,values:{},log:[]
  };
  if(restore&&restore[definition.id]&&entry.availability.available){
   const saved=restore[definition.id];
   need(entry.initial===null||entry.states.includes(saved.state),'restored state outside declared states for '+definition.id);
   entry.state=saved.state;
   for(const [k,v] of Object.entries(saved.values??{})){
    if(definition.id==='instrument-cluster'&&k==='displayed'){
     need(v&&typeof v==='object'&&!Array.isArray(v),'non-scalar restored value displayed for instrument-cluster');
     for(const [dk,dv] of Object.entries(v))need(scalar(dv),'non-scalar displayed snapshot value '+dk+' for instrument-cluster');
    }else need(scalar(v),'non-scalar restored value '+k+' for '+definition.id);
   }
   entry.values=clone(saved.values??{});
   entry.log=clone(saved.log??[]);
  }
  entries.set(definition.id,entry);
 }
 const record=(entry,event,from,to,summary)=>{
  entry.log.push({seq:entry.log.length,event,from,to,summary});
  if(entry.log.length>256)entry.log.splice(0,entry.log.length-256);
 };
 function applyEffects(entry,context){
  const definition=BY_ID.get(entry.id);
  const missing=[];
  for(const effect of definition.effects??[]){
   const patch=effect.patch?effect.patch({state:entry.state,values:entry.values,id:effect.targets}):{};
   const targets=componentModel.components().filter(c=>c.id.startsWith(effect.targets)).map(c=>c.id);
   if(!targets.length)missing.push(effect.targets);
   for(const id of targets)componentModel.setLiveState(id,patch);
  }
  return missing;
 }
 function actuate(id,event,payload={},context={}){
  const entry=entries.get(id);
  need(entry,'Unknown vehicle function: '+id);
  need(entry.availability.available,'Function '+id+' is not applicable to this vehicle: '+entry.availability.reason);
  need(entry.connection!=='UNCONNECTED','Function '+id+' is UNCONNECTED: no owning service, signal, state machine or simulation model exists yet ('+(entry.note??'owner not declared')+') — actuation refused rather than faked');
  need(typeof event==='string'&&event.length>0&&event.length<=64,'invalid event');
  const speed=context.speedMps??0;
  need(finite(speed,0,200),'context.speedMps must be a finite number in 0..200');
  let to=entry.state;
  void to;
  if(id==='steering'){
   need(event==='set-angle'||event==='center','steering events: set-angle | center');
   if(event==='center')entry.values.angleDeg=0;
   else{
    need(payload&&finite(payload.angleDeg,-maxSteerAngle,maxSteerAngle),'angleDeg must be finite and within the declared ±'+maxSteerAngle+'° steering envelope');
    entry.values.angleDeg=payload.angleDeg;
   }
   record(entry,event,entry.state,entry.state,'angleDeg='+(entry.values.angleDeg??0));
   const missing=applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values),missingEffectTargets:missing};
  }
  if(id==='wheel-rotation'){
   need(event==='advance','wheel-rotation events: advance');
   need(wheelRadius!==null,'wheel radius is not derivable from the parameter set');
   need(payload&&finite(payload.distanceM,0,100000),'distanceM must be finite and in 0..100000');
   entry.values.rotationDeg=((entry.values.rotationDeg??0)+payload.distanceM/(2*Math.PI*wheelRadius)*360)%360;
   record(entry,event,entry.state,entry.state,'distanceM='+payload.distanceM+' rotationDeg='+Math.round(entry.values.rotationDeg*1e3)/1e3);
   const missing=applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values),missingEffectTargets:missing};
  }
  if(id==='brakes'||id==='accelerator'){
   need(event==='set-pedal','events: set-pedal');
   need(payload&&finite(payload.fraction,0,1),'pedal fraction must be finite and in 0..1');
   entry.values.pedalFraction=payload.fraction;
   record(entry,event,entry.state,entry.state,'pedalFraction='+payload.fraction);
   applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values)};
  }
  if(id==='gear-selection'){
   need(event==='select','events: select');
   const gear=payload?.gear;
   need(typeof gear==='string'&&entry.states.includes(gear),'gear must be one of '+entry.states.join('/'));
   const driveGears=entry.states.filter(g=>!['P','N'].includes(g));
   if(driveGears.includes(gear))need(speed===0,'gear '+gear+' requires a stationary vehicle (simplified interlock)');
   const from=entry.state;
   entry.state=gear;entry.values.selectedGear=gear;
   record(entry,event,from,gear,'gear='+gear);
   applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values)};
  }
  if(id==='indicators'){
   need(event==='set','events: set');
   const side=payload?.side;
   need(['off','left','right'].includes(side),'side must be off | left | right');
   const from=entry.state;
   entry.state=side;
   record(entry,event,from,side,'side='+side);
   applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values)};
  }
  if(id==='instrument-cluster'){
   need(event==='on'||event==='off'||event==='refresh','events: on | off | refresh');
   const from=entry.state;
   if(event==='refresh'){
    need(entry.state==='on','cluster must be on to refresh');
    const snap=payload?.snapshot;
    need(snap&&typeof snap==='object'&&!Array.isArray(snap),'refresh requires a snapshot object');
    const displayed={};
    for(const [k,v] of Object.entries(snap)){need(scalar(v),'snapshot values must be scalar');displayed[k]=v;}
    entry.values.displayed=displayed;
    record(entry,event,from,from,'refreshed keys='+Object.keys(displayed).sort().join(','));
   }else{entry.state=event;record(entry,event,from,event,null);}
   applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values)};
  }
  if(id==='infotainment'){
   need(event==='on'||event==='off'||event==='set-volume','events: on | off | set-volume');
   const from=entry.state;
   if(event==='set-volume'){
    need(finite(payload?.volumePct,0,100),'volumePct must be finite and in 0..100');
    entry.values.volumePct=payload.volumePct;
    record(entry,event,from,from,'volumePct='+payload.volumePct);
   }else{entry.state=event;record(entry,event,from,event,null);}
   applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values)};
  }
  if(id==='battery-state'){
   need(event==='set-soc','events: set-soc');
   need(payload&&finite(payload.socPct,0,100),'socPct must be finite and in 0..100');
   entry.values.socPct=payload.socPct;
   record(entry,event,entry.state,entry.state,'socPct='+payload.socPct);
   applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values)};
  }
  if(id==='drive-modes'){
   need(event==='select','events: select');
   const mode=payload?.mode;
   need(entry.states.includes(mode),'mode must be one of '+entry.states.join('/'));
   const from=entry.state;
   entry.state=mode;
   record(entry,event,from,mode,'mode='+mode);
   return {function:id,state:entry.state,values:clone(entry.values),note:'mode-to-powertrain-map application is deferred to the W1-PHYSICS contract'};
  }
  if(id==='suspension'){
   need(event==='set-mode'||event==='set-ride-height','suspension events: set-mode | set-ride-height');
   const from=entry.state;
   if(event==='set-mode'){
    const mode=payload?.mode;
    need(entry.states.includes(mode),'mode must be one of '+entry.states.join('/'));
    entry.state=mode;entry.values.mode=mode;
    record(entry,event,from,mode,'mode='+mode);
   }else{
    const [lo,hi]=SUSPENSION_LIMITS.rideHeightCommandM;
    need(payload&&finite(payload.offsetM,lo,hi),'offsetM must be finite and within the published ride-height command range '+lo+'..'+hi+' m');
    entry.values.rideHeightOffsetM=payload.offsetM;
    record(entry,event,entry.state,entry.state,'offsetM='+payload.offsetM);
   }
   const missing=applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values),missingEffectTargets:missing};
  }
  if(id==='climate'){
   need(['enable','disable','set-setpoint','set-blower'].includes(event),'climate events: enable | disable | set-setpoint | set-blower');
   const from=entry.state;
   if(event==='enable'||event==='disable'){
    const transition=definitionTransitions(id).find(t=>t.from===entry.state&&t.event===event);
    need(transition,'event '+event+' is not allowed from state '+JSON.stringify(entry.state));
    entry.state=transition.to;
    record(entry,event,from,transition.to,null);
   }else if(event==='set-setpoint'){
    need(entry.state!=='off','climate must be enabled to set a setpoint');
    const [lo,hi]=CLIMATE_LIMITS.setpointC;
    need(payload&&finite(payload.setpointC,lo,hi),'setpointC must be finite and within the published range '+lo+'..'+hi+' C');
    entry.values.setpointC=payload.setpointC;
    record(entry,event,entry.state,entry.state,'setpointC='+payload.setpointC);
   }else{
    need(entry.state!=='off','climate must be enabled to set the blower');
    need(payload&&finite(payload.blowerPct,CLIMATE_LIMITS.blowerPct[0],CLIMATE_LIMITS.blowerPct[1]),'blowerPct must be finite and in 0..100');
    entry.values.blowerPct=payload.blowerPct;
    record(entry,event,entry.state,entry.state,'blowerPct='+payload.blowerPct);
   }
   const missing=applyEffects(entry,{state:entry.state,values:entry.values});
   return {function:id,state:entry.state,values:clone(entry.values),missingEffectTargets:missing};
  }
  // Generic state-machine functions.
  const transition=entry.state===null?null:definitionTransitions(id).find(t=>t.from===entry.state&&t.event===event);
  need(transition,'event '+JSON.stringify(event)+' is not allowed from state '+JSON.stringify(entry.state));
  if(transition.guard==='stationary'||transition.guard==='stationary-and-unlocked')need(speed===0,'function '+id+' requires a stationary vehicle (simplified interlock)');
  if(transition.guard==='stationary-and-unlocked')need(entry.state!=='locked','function '+id+' is locked');
  const from=entry.state;
  entry.state=transition.to;
  record(entry,event,from,transition.to,null);
  applyEffects(entry,{state:entry.state,values:entry.values});
  return {function:id,state:entry.state,values:clone(entry.values)};
 }
 function definitionTransitions(id){return BY_ID.get(id).transitions;}
 function snapshot(){
  const functions={};
  for(const [id,e] of entries)functions[id]={state:e.state,values:clone(e.values),availability:e.availability,log:clone(e.log)};
  return {schema:FUNCTION_SCHEMA,datasetId,revision,functions:clone(functions)};
 }
 return Object.freeze({
  schema:FUNCTION_SCHEMA,
  functions:()=>clone([...entries.values()].map(({log,...e})=>({...e,logLength:log.length}))),
  function:id=>{const e=entries.get(id);need(e,'Unknown vehicle function: '+id);return clone({...e,log:clone(e.log)});},
  actuate,
  snapshot,
  document:snapshot
 });
}

export function parseFunctionSnapshot(text,paramsModel,componentModel){
 need(typeof text==='string'&&encoder.encode(text).length<=MAX_FUNCTION_BYTES,'function snapshot exceeds the portable byte limit');
 let parsed;
 try{parsed=JSON.parse(text);}catch{throw Error('Malformed function snapshot JSON');}
 need(parsed&&parsed.schema===FUNCTION_SCHEMA,'expected '+FUNCTION_SCHEMA);
 const functions=parsed.functions??{};
 // Validate every saved entry against the catalog before restoring anything.
 for(const [id,saved] of Object.entries(functions)){
  const entry=BY_ID.get(id);
  need(entry,'unknown function in snapshot: '+id);
  need(saved&&typeof saved==='object','invalid saved entry for '+id);
  for(const step of saved.log??[])need(step&&typeof step.event==='string'&&Number.isInteger(step.seq),'invalid log step for '+id);
 }
 const runtime=createFunctionRuntime(paramsModel,componentModel,{datasetId:parsed.datasetId,revision:parsed.revision,restore:functions});
 const document=runtime.snapshot();
 need(document.datasetId===parsed.datasetId&&document.revision===parsed.revision,'snapshot dataset identity mismatch');
 // Re-verification: the restored runtime must serialize back to the saved snapshot.
 need(JSON.stringify(document)===JSON.stringify({schema:FUNCTION_SCHEMA,datasetId:parsed.datasetId,revision:parsed.revision,functions}), 'restored snapshot does not match the saved snapshot');
 return {runtime,snapshot:clone(document)};
}