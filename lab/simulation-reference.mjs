import {ReferenceProvider, Project, availability, samples, validate} from './domain.mjs';
import {CODES, expect} from '../core/errors.mjs';
import {SimulationEngine, MAX_SCENARIO_STEPS, replayScenario} from './simulation-engine.mjs';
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
const expectInput=(c,m)=>expect(c,CODES.INVALID_INPUT,m);
const sourceFor = id => ({relay:'relay',lamp:'lamp',motor:'motor',fan:'fan',batterySoc:'battery',supplyVoltage:'supply',current:'supply',speedSensor:'speed-sensor',temperatureSensor:'temperature-sensor',voltageSensor:'voltage-sensor'}[id] ?? 'body-ecu');

/** Extension of the existing ReferenceProvider by composition, not replacement.
 * Configuration is frozen for a run; project edits require a fresh session.
 * Only the fields consumed by the legacy provider are retained after validation.
 */
export class BehaviouralReferenceProvider {
  #project; #seed; #hardware; #vehicle; #projectAvailability; #closed=false; #options; #config; #peripherals; #roleEnabled; #history=[]; #historyBytes=0; #checkpointable=true;
  constructor(options={}){this.#options=options;}
  get fidelity(){return REFERENCE_METADATA.fidelity;}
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
    const used=new Set([...this.#project.services.map(s=>s.ecu),...Object.values(this.#config.roles),...this.#config.ports.map(p=>p.ecu)]);
    this.#project.ecus=this.#project.ecus.filter(e=>used.has(e.id));
    this.#options=null;this.#seed=seed; this.#projectAvailability=availability(this.#project);
    const enabled=new Map(this.#project.ecus.map(e=>[e.id,e.enabled]));
    this.#roleEnabled=Object.fromEntries(Object.entries(this.#config.roles).map(([role,ecu])=>[role,enabled.get(ecu)]));
    this.#vehicle=new ReferenceProvider();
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
    const vehicle=new ReferenceProvider();vehicle.state.speed=this.#config.initial.speed;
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
  #identity(){return JSON.stringify({provider:REFERENCE_DESCRIPTOR.version,seed:this.#seed,project:this.#project,hardware:this.#config});}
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
    return structuredClone({metadata:REFERENCE_METADATA,vehicle:this.#vehicle.state,hardware:this.#hardware,
      projectAvailability:this.#projectAvailability,projectSamples:samples(this.#project,this.#vehicle.state),hardwareSamples,peripherals:this.#peripherals,hardwareConfig:this.#config,peripheralSamples:Object.entries(this.#peripherals.signals).map(([id,s])=>({id:'peripheral.'+id,source:this.#config.ports.find(p=>p.id===id).ecu,unit:s.unit,value:s.value,quality:s.quality,sourceKind:'simulated',clockDomain:'simulation',timestampMs:timeMs}))});
  }
  close(){this.#closed=true;this.#project=null;this.#vehicle=null;this.#hardware=null;this.#projectAvailability=null;this.#history=[];this.#peripherals=null;this.#config=null;}
}
export function createReferenceSimulation(project=new Project(),{seed=1,hardware={}}={}){
  return new SimulationEngine(new BehaviouralReferenceProvider(hardware),project instanceof Project?project.snapshot():project,{seed,stepMs:100});
}

// Offline reference-model sweeps only. No transport, firmware or physical target.
export const SWEEP_LIMITS=Object.freeze({runs:32,totalSteps:10000,axisValues:32});
const bounds=Object.freeze({mass:[100,50000],drag:[0,2],traction:[0,15]});
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const require=(condition,message)=>{if(!condition)throw new Error(message);};

export function runParameterSweep({project=new Project(),seed=1,hardware={},inputs,axes}={}){
  require(plain(axes),'Sweep axes must be an object');
  const keys=Object.keys(axes).sort();
  require(keys.length>0&&keys.length<=3&&keys.every(key=>Object.hasOwn(bounds,key)),'Unsupported sweep axis');
  require(Array.isArray(inputs)&&inputs.length>0&&inputs.length<=MAX_SCENARIO_STEPS,'Invalid sweep scenario length');
  require(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid sweep seed');
  let count=1;
  for(const key of keys){
    const values=axes[key], [min,max]=bounds[key];
    require(Array.isArray(values)&&values.length>0&&values.length<=SWEEP_LIMITS.axisValues,'Invalid sweep axis length: '+key);
    require([...values].every(value=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max),'Invalid sweep axis value: '+key);
    require(new Set(values).size===values.length,'Duplicate sweep axis value: '+key);
    count*=values.length;
    require(count<=SWEEP_LIMITS.runs,'Sweep run limit exceeded');
  }
  require(count*inputs.length<=SWEEP_LIMITS.totalSteps,'Sweep total step limit exceeded');
  const baseline=project instanceof Project?project.snapshot():new Project(project).snapshot();
  let combinations=[{}];
  for(const key of keys)combinations=combinations.flatMap(row=>axes[key].map(value=>({...row,[key]:value})));
  const runs=[];
  for(const parameters of combinations){
    const candidate=structuredClone(baseline);
    Object.assign(candidate.parameters,parameters);
    const engine=createReferenceSimulation(candidate,{seed,hardware});
    try{
      const result=replayScenario(engine,inputs,{captureLimit:0});
      runs.push({parameters:{...candidate.parameters},logicalTimeMs:result.final.clock.elapsedMs,ticks:result.final.clock.ticks,vehicle:result.final.model.vehicle});
    }finally{engine.close();}
  }
  return {version:1,sourceKind:'simulated',provider:{id:REFERENCE_DESCRIPTOR.id,version:REFERENCE_DESCRIPTOR.version},seed,axisOrder:keys,axes:Object.fromEntries(keys.map(key=>[key,[...axes[key]]])),inputCount:inputs.length,units:{mass:'kg',drag:'ratio',traction:'model parameter',speed:'m/s',position:'m',energy:'kWh (estimate)',logicalTimeMs:'ms'},runs,limitations:['Educational reference model; not measured vehicle performance or physical validation.','No network timing, hardware execution or target communication.']};
}
