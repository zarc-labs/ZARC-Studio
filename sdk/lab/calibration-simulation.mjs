/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Simulated calibration execution (mission §31): a small closed-loop virtual
// plant in which a calibration edit produces an observable simulation
// response. Deterministic and fully virtual — the response is computed by a
// documented model, never measured on hardware and never a physical claim.
import {validateCalibrationDataset,editCalibrationParameter} from './calibration-datasets.mjs';
import {interpolateMap} from './calibration-maps.mjs';

const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const finite=value=>typeof value==='number'&&Number.isFinite(value);

// Virtual plant model (documented, deterministic):
//   response(rpm, load) = torqueMap(rpm, load) * gainScale / 100
// The dataset must provide the 2D map 'plant.torque-map' (axes: rpm, load)
// and the scalar 'plant.gain-scale' (percent). This is an educational model,
// not any vehicle's behaviour.
export const PLANT_MAP_ID='plant.torque-map';
export const PLANT_GAIN_ID='plant.gain-scale';

export function simulateProbe(dataset,{rpm,load}={}){
 const data=validateCalibrationDataset(dataset);
 const map=data.maps.find(m=>m.id===PLANT_MAP_ID),gain=data.parameters.find(p=>p.id===PLANT_GAIN_ID);
 check(map&&gain,'Dataset lacks the virtual plant parameters');
 check(finite(rpm)&&finite(load),'Invalid probe coordinates');
 const torque=interpolateMap(map,[rpm,load],{policy:'reject'});
 const response=torque.value*gain.value/100;
 check(Number.isFinite(response),'Plant response is not finite');
 return copy({schema:'zarc-studio.simulated-calibration-probe/1',informationClass:'SIMULATED',
  probe:{rpm,load},torque:torque.value,gainScale:gain.value,response,
  model:'response = torqueMap(rpm, load) * gainScale / 100; virtual deterministic plant',
  interpretation:'Simulated calibration response; not a physical measurement',acceptance:'NOT RUN'});
}

// Closed-loop calibration step: edit a scalar calibration parameter under the
// virtual permission model, then observe the simulated plant response before
// and after the edit at identical probe points.
export function runClosedLoopCalibration(dataset,{parameterId,newValue,actor,role,timeMs,probes}){
 const before=validateCalibrationDataset(dataset);
 check(Array.isArray(probes)&&probes.length>=1&&probes.length<=64&&probes.every(p=>p&&Object.keys(p).length===2&&finite(p.rpm)&&finite(p.load)),'Invalid probe population');
 const observationsBefore=probes.map(probe=>simulateProbe(before,probe));
 const after=editCalibrationParameter(before,{parameterId,value:newValue,actor,role,timeMs});
 const changed=JSON.stringify(before.parameters)!==JSON.stringify(after.parameters);
 const observationsAfter=changed?probes.map(probe=>simulateProbe(after,probe)):copy(observationsBefore);
 return copy({schema:'zarc-studio.simulated-calibration/1',informationClass:'SIMULATED',
  parameterId,role,actor,timeMs,editApplied:changed,
  beforeVersion:before.version,afterVersion:after.version,
  observations:{before:observationsBefore,after:observationsAfter},
  responseDelta:changed?observationsAfter.map((row,index)=>({rpm:probes[index].rpm,load:probes[index].load,delta:row.response-observationsBefore[index].response})):[],
  model:'Virtual closed loop: calibration edit -> deterministic plant re-evaluation',
  interpretation:'Simulated calibration execution; observable response only inside the virtual environment',
  acceptance:'NOT RUN'});
}