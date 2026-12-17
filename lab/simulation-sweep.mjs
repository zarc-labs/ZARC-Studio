// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {Project} from './domain.mjs';
import {MAX_SCENARIO_STEPS,replayScenario} from './simulation-engine.mjs';
import {createReferenceSimulation,REFERENCE_DESCRIPTOR} from './simulation-reference.mjs';

// Offline reference-model sweeps only. No transport, firmware or physical target.
export const SWEEP_LIMITS=Object.freeze({runs:32,totalSteps:10000,axisValues:32});
const bounds=Object.freeze({mass:[100,50000],drag:[0,2],traction:[0,15]});
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const require=(condition,message)=>{if(!condition)throw new Error(message);};

export function runParameterSweep({project=new Project(),seed=1,hardware={},inputs,axes,vehicleModel='legacy'}={}){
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
    const engine=createReferenceSimulation(candidate,{seed,hardware,vehicleModel});
    try{
      const result=replayScenario(engine,inputs,{captureLimit:0});
      runs.push({parameters:{...candidate.parameters},logicalTimeMs:result.final.clock.elapsedMs,ticks:result.final.clock.ticks,vehicle:result.final.model.vehicle});
    }finally{engine.close();}
  }
  return {version:1,sourceKind:'simulated',provider:{id:REFERENCE_DESCRIPTOR.id,version:REFERENCE_DESCRIPTOR.version},vehicleModel,seed,axisOrder:keys,axes:Object.fromEntries(keys.map(key=>[key,[...axes[key]]])),inputCount:inputs.length,units:{mass:'kg',drag:'ratio',traction:'model parameter',speed:'m/s',position:'m',energy:'kWh (estimate)',logicalTimeMs:'ms'},runs,limitations:['Educational reference model; not measured vehicle performance or physical validation.','No network timing, hardware execution or target communication.']};
}
