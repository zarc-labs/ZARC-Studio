import {ReferenceProvider, Project, availability, samples, validate} from './domain.mjs';
import {CODES, expect} from '../core/errors.mjs';
import {SimulationEngine} from './simulation-engine.mjs';
import {MODEL_KIND, COMPONENTS, CONNECTIONS, PERIPHERAL_LIMITS, initialHardware, normalizeInput, hardwareTick} from './virtual-hardware.mjs';

// The current shared provider record (core/contracts.mjs) is a host descriptor;
// the model methods below follow docs/simulation.md's execution contract.
export const REFERENCE_DESCRIPTOR = Object.freeze({
  id:'synthetic-virtual-hardware', version:'1.0.0',
  capabilities:Object.freeze(['deterministic','fixed-step','functional-peripherals','scenario-replay','synthetic-faults']),
  unsupported:Object.freeze([
    Object.freeze({capability:'native-execution',reason:'No firmware, host runtime or CPU emulation'}),
    Object.freeze({capability:'physical-qualification',reason:'Uncalibrated educational behavioural fixture'}),
    Object.freeze({capability:'network-timing',reason:'Logical connection availability only'})
  ]),authorization:Object.freeze({state:'not-requested',grantId:null}),health:'ok'
});
export const REFERENCE_METADATA = Object.freeze({modelKind:MODEL_KIND,sourceKind:'simulated',deterministic:true,stepMs:100,
  fidelity:'Educational point-mass vehicle and logical virtual hardware',
  limitations:Object.freeze(['Not actual ZARC execution or hardware qualification','No CPU, electrical circuit, network or PWM waveform timing emulation','No calibration, safety evidence or validated vehicle dynamics','Fixed illustrative 13-component peripheral inventory; not mapped to arbitrary project ECUs','Sensor speed uses prior tick; fixture power and actuator estimates are not a physical energy balance']),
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
  #project; #seed; #hardware; #vehicle; #projectAvailability; #closed=false;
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
    this.#seed=seed; this.#projectAvailability=availability(this.#project); this.#vehicle=new ReferenceProvider();
    return this.reset();
  }
  #admit(){expectInput(this.#project&&!this.#closed,'Provider is not open');}
  validateInput(input){this.#admit(); normalizeInput(input);}
  reset(){this.#admit();this.#vehicle.reset();this.#hardware=initialHardware(this.#seed);return this.snapshot();}
  step(dtMs,input){
    this.#admit();expectInput(dtMs===100,'Reference model requires a 100 ms logical step');
    const values=normalizeInput(input);
    const next=hardwareTick(this.#hardware,{...values,throttle:this.#projectAvailability.drive?values.throttle:0},this.#vehicle.state.speed,dtMs);
    this.#vehicle.step(this.#project,{throttle:next.throttle,brake:values.brake,steering:values.steering,friction:values.friction});
    this.#hardware=next.state;
    return this.snapshot();
  }
  snapshot(){
    this.#admit();const timeMs=this.#vehicle.state.timeMs;
    const hardwareSamples=Object.entries(this.#hardware.signals).map(([id,s])=>({id:'hw.'+id,source:sourceFor(id),unit:s.unit,value:s.value,quality:s.quality,sourceKind:'simulated',clockDomain:'simulation',timestampMs:timeMs}));
    return structuredClone({metadata:REFERENCE_METADATA,vehicle:this.#vehicle.state,hardware:this.#hardware,
      projectAvailability:this.#projectAvailability,projectSamples:samples(this.#project,this.#vehicle.state),hardwareSamples});
  }
  close(){this.#closed=true;this.#project=null;this.#vehicle=null;this.#hardware=null;this.#projectAvailability=null;}
}
export function createReferenceSimulation(project=new Project(),{seed=1}={}){
  return new SimulationEngine(new BehaviouralReferenceProvider(),project instanceof Project?project.snapshot():project,{seed,stepMs:100});
}
