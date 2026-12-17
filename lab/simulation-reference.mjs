// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {ReferenceProvider, Project, availability, samples, validate} from './domain.mjs';
import {CODES, expect} from '../core/errors.mjs';
import {SimulationEngine} from './simulation-engine.mjs';
import {SIMotionProvider, SI_MODEL, SI_LIMITS} from './si-motion.mjs';
import {MODEL_KIND, COMPONENTS, CONNECTIONS, PERIPHERAL_LIMITS, initialHardware, normalizeInput, hardwareTick, normalizeHardwareConfig, normalizePeripheralInput, initialPeripherals, peripheralTick} from './virtual-hardware.mjs';

// The current shared provider record (core/contracts.mjs) is a host descriptor;
// the model methods below follow docs/simulation.md's execution contract.
export const REFERENCE_DESCRIPTOR = Object.freeze({
  id:'synthetic-virtual-hardware', version:'1.1.0',
  capabilities:Object.freeze(['deterministic','fixed-step','functional-peripherals','scenario-replay','synthetic-faults','configurable-peripherals','replay-checkpoint']),
  unsupported:Object.freeze([
    Object.freeze({capability:'native-execution',reason:'No firmware, host runtime or CPU emulation'}),
    Object.freeze({capability:'physical-qualification',reason:'Uncalibrated educational behavioural fixture'}),
    Object.freeze({capability:'network-timing',reason:'Logical connection availability only'})
  ]),authorization:Object.freeze({state:'not-requested',grantId:null}),health:'ok'
});
export const REFERENCE_METADATA = Object.freeze({modelKind:MODEL_KIND,sourceKind:'simulated',deterministic:true,stepMs:100,
  fidelity:'Educational point-mass vehicle and logical virtual hardware',
  limitations:Object.freeze(['Not actual ZARC execution or hardware qualification','No CPU, electrical circuit, network or PWM waveform timing emulation','No calibration, safety evidence or validated vehicle dynamics','Illustrative 13-component plant fixture plus bounded declarative peripheral inventory and optional role mappings','Sensor speed uses prior tick; fixture power and actuator estimates are not a physical energy balance']),
  vehicleUnits:Object.freeze({timeMs:'ms',speed:'m/s',acceleration:'m/s²',steering:'ratio',brake:'ratio',position:'m',heading:'illustrative angular quantity',energy:'kWh (estimate)'}),
  peripheralLimits:PERIPHERAL_LIMITS,components:COMPONENTS,connections:CONNECTIONS
});
export const SI_METADATA=Object.freeze({...REFERENCE_METADATA,vehicleModel:SI_MODEL,
  fidelity:'Uncalibrated SI point-mass and grip-limited kinematic bicycle',
  limitations:Object.freeze([...REFERENCE_METADATA.limitations,
    '15 m/s cap; fixed 2.7 m wheelbase; project drag interpreted as effective area m²; not calibrated',
    'Energy is positive mechanical traction work, not battery or fuel consumption',
    'No tire-force dynamics, suspension, validated high-speed handling or real bus timing']),
  vehicleUnits:Object.freeze({...REFERENCE_METADATA.vehicleUnits,heading:'rad',x:'m',y:'m',yawRate:'rad/s',energy:'kWh (mechanical traction work)'}),
  motionLimits:SI_LIMITS});
const expectInput=(c,m)=>expect(c,CODES.INVALID_INPUT,m);
const sourceFor = id => ({relay:'relay',lamp:'lamp',motor:'motor',fan:'fan',batterySoc:'battery',supplyVoltage:'supply',current:'supply',speedSensor:'speed-sensor',temperatureSensor:'temperature-sensor',voltageSensor:'voltage-sensor'}[id] ?? 'body-ecu');

/** Extension of the existing ReferenceProvider by composition, not replacement.
 * Configuration is frozen for a run; project edits require a fresh session.
 * Only the fields consumed by the legacy provider are retained after validation.
 */
export class BehaviouralReferenceProvider {
  #project; #seed; #hardware; #vehicle; #projectAvailability; #closed=false; #options; #config; #peripherals; #roleEnabled; #history=[]; #historyBytes=0; #checkpointable=true; #vehicleModel;
  constructor(options={},vehicleModel='legacy'){expectInput(['legacy',SI_MODEL].includes(vehicleModel),'Unknown motion model');this.#options=options;this.#vehicleModel=vehicleModel;}
  get fidelity(){return (this.#vehicleModel===SI_MODEL?SI_METADATA:REFERENCE_METADATA).fidelity;}
  initialize(config,seed){
    expectInput(!this.#closed&&!this.#project,'Provider already initialized or closed');
    expectInput(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid seed');
    expectInput(config && Array.isArray(config.ecus) && config.ecus.length<=128 && Array.isArray(config.services) && config.services.length<=256 && Array.isArray(config.links) && config.links.length<=512 && Array.isArray(config.packages) && config.packages.length<=32,'Invalid project inventory');
    expectInput(config.ecus.every(e=>e&&Array.isArray(e.capabilities)&&e.capabilities.length<=64)&&config.services.every(s=>s&&Array.isArray(s.requires)&&s.requires.length<=256),'Project dependency limit exceeded');
    validate(config);
    this.#project={parameters:{mass:config.parameters.mass,drag:config.parameters.drag,traction:config.parameters.traction},
      ecus:config.ecus.map(({id,enabled})=>({id,enabled})),
      services:config.services.map(({id,ecu,signal,unit,requires})=>({id,ecu,signal,unit,requires:[...requires]}))};
    this.#config=normalizeHardwareConfig(this.#options,this.#project);
    expectInput(this.#vehicleModel!=='si-motion/1'||this.#config.initial.speed<=SI_LIMITS.maxSpeedMps,'Initial speed outside SI motion domain');
    const used=new Set([...this.#project.services.map(s=>s.ecu),...Object.values(this.#config.roles),...this.#config.ports.map(p=>p.ecu)]);
    this.#project.ecus=this.#project.ecus.filter(e=>used.has(e.id));
    this.#options=null;this.#seed=seed; this.#projectAvailability=availability(this.#project);
    const enabled=new Map(this.#project.ecus.map(e=>[e.id,e.enabled]));
    this.#roleEnabled=Object.fromEntries(Object.entries(this.#config.roles).map(([role,ecu])=>[role,enabled.get(ecu)]));
    return this.reset();
  }
  #admit(){expectInput(this.#project&&!this.#closed,'Provider is not open');}
  #normalize(input){
    expectInput(input!==null&&typeof input==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(input)),'Invalid input object');
    const {ports,peripheralFaults,...fixture}=input;
    return {...normalizeInput(fixture),...normalizePeripheralInput({ports,peripheralFaults},this.#config)};
  }
  validateInput(input){this.#admit();this.#normalize(input);}
  #initial(){
    const vehicle=this.#vehicleModel===SI_MODEL?new SIMotionProvider():new ReferenceProvider();vehicle.state.speed=this.#config.initial.speed;
    return {vehicle,hardware:initialHardware(this.#seed,this.#config.initial,this.#roleEnabled),peripherals:initialPeripherals(this.#config,this.#project)};
  }
  reset(){
    this.#admit();const s=this.#initial();this.#vehicle=s.vehicle;this.#hardware=s.hardware;this.#peripherals=s.peripherals;
    this.#history=[];this.#historyBytes=0;this.#checkpointable=true;return this.snapshot();
  }
  #advance(vehicle,hardware,peripherals,values,dtMs){
    const next=hardwareTick(hardware,{...values,throttle:this.#projectAvailability.drive?values.throttle:0},vehicle.state.speed,dtMs,this.#roleEnabled);
    const extra=peripheralTick(peripherals,values,this.#config,this.#project,dtMs);
    vehicle.step(this.#project,{throttle:next.throttle,brake:values.brake,steering:values.steering,friction:values.friction});
    return {hardware:next.state,peripherals:extra};
  }
  #identity(){return JSON.stringify({provider:REFERENCE_DESCRIPTOR.version,seed:this.#seed,project:this.#project,hardware:this.#config,...(this.#vehicleModel===SI_MODEL?{vehicleModel:SI_MODEL}:{})});}
  #bytes(value){return new TextEncoder().encode(JSON.stringify(value)).length;}
  step(dtMs,input){
    this.#admit();expectInput(dtMs===100,'Reference model requires a 100 ms logical step');
    const values=this.#normalize(input),next=this.#advance(this.#vehicle,this.#hardware,this.#peripherals,values,dtMs);
    this.#hardware=next.hardware;this.#peripherals=next.peripherals;
    if(this.#checkpointable){
      const size=this.#bytes(values)+1;
      if(this.#history.length>=10000||this.#historyBytes+size>1000000){this.#checkpointable=false;this.#history=[];this.#historyBytes=0;}
      else{this.#history.push(values);this.#historyBytes+=size;}
    }
    return this.snapshot();
  }
  checkpoint(){
    this.#admit();expectInput(this.#checkpointable,'Checkpoint input history limit exceeded; reset required');
    const identity=this.#identity();expectInput(new TextEncoder().encode(identity).length<=250000,'Checkpoint configuration limit exceeded');
    return structuredClone({version:1,identity,inputs:this.#history});
  }
  restore(checkpoint,ticks){
    this.#admit();
    expectInput(checkpoint&&Object.keys(checkpoint).length===3&&checkpoint.version===1&&checkpoint.identity===this.#identity()&&Array.isArray(checkpoint.inputs)&&checkpoint.inputs.length===ticks&&ticks<=10000,'Incompatible checkpoint');
    // Replay into detached models, committing only after complete validation.
    const s=this.#initial(),history=[];let bytes=0;
    for(const input of checkpoint.inputs){
      const values=this.#normalize(input);bytes+=this.#bytes(values)+1;
      expectInput(bytes<=1000000,'Checkpoint history exceeds byte limit');
      const next=this.#advance(s.vehicle,s.hardware,s.peripherals,values,100);
      s.hardware=next.hardware;s.peripherals=next.peripherals;history.push(values);
    }
    this.#vehicle=s.vehicle;this.#hardware=s.hardware;this.#peripherals=s.peripherals;
    this.#history=history;this.#historyBytes=bytes;this.#checkpointable=true;
  }
  snapshot(){
    this.#admit();const timeMs=this.#vehicle.state.timeMs;
    const hardwareSamples=Object.entries(this.#hardware.signals).map(([id,s])=>({id:'hw.'+id,source:sourceFor(id),unit:s.unit,value:s.value,quality:s.quality,sourceKind:'simulated',clockDomain:'simulation',timestampMs:timeMs}));
    return structuredClone({metadata:this.#vehicleModel===SI_MODEL?SI_METADATA:REFERENCE_METADATA,vehicle:this.#vehicle.state,hardware:this.#hardware,
      projectAvailability:this.#projectAvailability,projectSamples:samples(this.#project,this.#vehicle.state),hardwareSamples,peripherals:this.#peripherals,hardwareConfig:this.#config,peripheralSamples:Object.entries(this.#peripherals.signals).map(([id,s])=>({id:'peripheral.'+id,source:this.#config.ports.find(p=>p.id===id).ecu,unit:s.unit,value:s.value,quality:s.quality,sourceKind:'simulated',clockDomain:'simulation',timestampMs:timeMs}))});
  }
  close(){this.#closed=true;this.#project=null;this.#vehicle=null;this.#hardware=null;this.#projectAvailability=null;this.#history=[];this.#peripherals=null;this.#config=null;}
}
export function createReferenceSimulation(project=new Project(),{seed=1,hardware={},vehicleModel='legacy'}={}){
  return new SimulationEngine(new BehaviouralReferenceProvider(hardware,vehicleModel),project instanceof Project?project.snapshot():project,{seed,stepMs:100});
}
