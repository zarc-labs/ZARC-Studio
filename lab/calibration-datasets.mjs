/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Versioned calibration datasets (mission §31): scalar parameters and
// 1D/2D/3D maps with range/unit validation, change tracking, snapshot and
// restoration, bounded version history and JSON import/export. Virtual only;
// persistence is explicit JSON round-trips (a tooling-layer file store may
// persist them) — this module holds no filesystem authority.
import {validateMapParameter} from './calibration-maps.mjs';
import {authorize,validateActor,actorNote} from './calibration-parameters.mjs';

const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const clock=value=>Number.isSafeInteger(value)&&value>=0;
const MAX_FILE=4000000,MAX_SNAPSHOTS=64,MAX_CHANGES=1024,MAX_PARAMETERS=256;

function validateScalar(parameter){
 check(fields(parameter,['id','kind','label','unit','min','max','value'])&&identifier(parameter.id)&&parameter.kind==='scalar'&&typeof parameter.label==='string'&&parameter.label.length>0&&parameter.label.length<=200&&typeof parameter.unit==='string'&&parameter.unit.length>0&&parameter.unit.length<=40&&finite(parameter.min)&&finite(parameter.max)&&parameter.min<=parameter.max&&finite(parameter.value)&&parameter.value>=parameter.min&&parameter.value<=parameter.max,'Invalid scalar calibration parameter');
 return copy(parameter);
}

export function validateCalibrationDataset(dataset){
 check(fields(dataset,['schema','datasetId','version','label','parameters','maps','changes','snapshots'])&&dataset.schema==='zarc-studio.calibration-dataset/1'&&identifier(dataset.datasetId)&&typeof dataset.label==='string'&&dataset.label.length>0&&dataset.label.length<=200&&Array.isArray(dataset.parameters)&&dataset.parameters.length<=MAX_PARAMETERS&&Array.isArray(dataset.maps)&&dataset.maps.length<=MAX_PARAMETERS&&Array.isArray(dataset.changes)&&dataset.changes.length<=MAX_CHANGES&&Array.isArray(dataset.snapshots)&&dataset.snapshots.length<=MAX_SNAPSHOTS,'Invalid calibration dataset');
 check(Number.isSafeInteger(dataset.version)&&dataset.version>=1,'Invalid calibration dataset version');
 const ids=new Set();
 for(const parameter of dataset.parameters){
  validateScalar(parameter);
  check(!ids.has(parameter.id),'Duplicate calibration parameter id');
  ids.add(parameter.id);
 }
 for(const map of dataset.maps){
  validateMapParameter(map);
  check(!ids.has(map.id),'Duplicate calibration parameter id');
  ids.add(map.id);
 }
 for(const change of dataset.changes){
  check(fields(change,['changeId','parameterId','from','to','actor','role','timeMs','note'])&&identifier(change.changeId)&&(change.parameterId==='*'||ids.has(change.parameterId))&&typeof change.note==='string'&&clock(change.timeMs),'Invalid change-tracking record');
 }
 for(const snapshot of dataset.snapshots){
  check(fields(snapshot,['version','label','actor','timeMs','parameters','maps'])&&Number.isSafeInteger(snapshot.version)&&snapshot.version>=1&&typeof snapshot.label==='string'&&snapshot.label.length>0&&snapshot.label.length<=200&&clock(snapshot.timeMs)&&Array.isArray(snapshot.parameters)&&Array.isArray(snapshot.maps),'Invalid snapshot record');
  for(const parameter of snapshot.parameters)validateScalar(parameter);
  for(const map of snapshot.maps)validateMapParameter(map);
 }
 return copy(dataset);
}

export function createCalibrationDataset({datasetId,label,parameters=[],maps=[]}){
 const dataset=validateCalibrationDataset({schema:'zarc-studio.calibration-dataset/1',datasetId,label,version:1,parameters:parameters.map(p=>p.kind==='scalar'?p:{...p}),maps,changes:[],snapshots:[]});
 return dataset;
}

function findParameter(dataset,id){
 return dataset.parameters.find(p=>p.id===id)??dataset.maps.find(m=>m.id===id)??null;
}

// Parameter editing with range and unit validation, virtual role enforcement
// and honest change tracking. Unit validation: the declared unit of the
// parameter definition is authoritative; a caller may not retype it here.
export function editCalibrationParameter(dataset,{parameterId,value,actor,role,timeMs}){
 const next=validateCalibrationDataset(dataset);
 const admission=authorize(role,'edit');
 check(admission.admitted,admission.reason);
 validateActor(actor);
 check(clock(timeMs),'Explicit caller-declared clock time required');
 const parameter=findParameter(next,parameterId);
 check(parameter,'Unknown calibration parameter');
 check(parameter.kind==='scalar','Only scalar parameters are edited directly; maps are edited per cell');
 check(typeof value==='number'&&Number.isFinite(value),'Calibration value must be finite');
 check(value>=parameter.min&&value<=parameter.max,'Value outside the declared range for unit '+parameter.unit);
 if(parameter.value===value)return next;
 const from=parameter.value;
 parameter.value=value;
 next.version++;
 next.changes.push({changeId:'change-'+next.changes.length,parameterId,from,to:value,actor,role,timeMs,note:actorNote()});
 next.changes.length<=MAX_CHANGES||next.changes.shift();
 return validateCalibrationDataset(next);
}

// Map cell editing with range validation and change tracking per cell index.
export function editCalibrationMapCell(dataset,{parameterId,index,value,actor,role,timeMs}){
 const next=validateCalibrationDataset(dataset);
 const admission=authorize(role,'edit');
 check(admission.admitted,admission.reason);
 validateActor(actor);
 check(clock(timeMs),'Explicit caller-declared clock time required');
 const map=next.maps.find(m=>m.id===parameterId);
 check(map,'Unknown calibration map');
 check(Number.isSafeInteger(index)&&index>=0&&index<map.values.length,'Map cell index out of range');
 check(typeof value==='number'&&Number.isFinite(value)&&value>=map.min&&value<=map.max,'Value outside the declared range for unit '+map.unit);
 if(map.values[index]===value)return next;
 const from=map.values[index];
 map.values[index]=value;
 next.version++;
 next.changes.push({changeId:'change-'+next.changes.length,parameterId,from,to:value,actor,role,timeMs,note:actorNote()+'; cell '+index});
 next.changes.length<=MAX_CHANGES||next.changes.shift();
 return validateCalibrationDataset(next);
}

export function snapshotCalibrationDataset(dataset,{label,actor,role,timeMs}){
 const next=validateCalibrationDataset(dataset);
 const admission=authorize(role,'snapshot');
 check(admission.admitted,admission.reason);
 validateActor(actor);
 check(clock(timeMs),'Explicit caller-declared clock time required');
 check(next.snapshots.length<MAX_SNAPSHOTS,'Snapshot history exhausted');
 // A snapshot carries the full bounded parameter state, so restoration is
 // exact and never reconstructed by replay.
 next.snapshots.push({version:next.version,label,actor,timeMs,parameters:copy(next.parameters),maps:copy(next.maps)});
 return validateCalibrationDataset(next);
}

// Restoration appends a new version derived from the snapshot state; history
// and the snapshot itself are never rewritten.
export function restoreCalibrationDataset(dataset,version,{actor,role,timeMs}){
 const next=validateCalibrationDataset(dataset);
 const admission=authorize(role,'restore');
 check(admission.admitted,admission.reason);
 validateActor(actor);
 check(clock(timeMs),'Explicit caller-declared clock time required');
 const snapshot=next.snapshots.find(s=>s.version===version);
 check(snapshot,'Unknown snapshot version');
 const restored={...next,version:next.version+1,parameters:copy(snapshot.parameters),maps:copy(snapshot.maps)};
 restored.changes=[...next.changes,{changeId:'change-'+next.changes.length,parameterId:'*',from:null,to:null,actor,role,timeMs,note:actorNote()+'; restored snapshot version '+version}];
 return validateCalibrationDataset(restored);
}

export function compareCalibrationDatasets(left,right){
 const a=validateCalibrationDataset(left),b=validateCalibrationDataset(right);
 check(a.datasetId===b.datasetId,'Incompatible dataset identity');
 const rows=[];
 const allIds=new Set([...a.parameters,...a.maps].map(p=>p.id).concat([...b.parameters,...b.maps].map(p=>p.id)));
 for(const id of [...allIds].sort()){
  const pa=findParameter(a,id),pb=findParameter(b,id);
  check(pa&&pb,'Parameter definition present on one side only: '+id);
  check(pa.unit===pb.unit&&pa.min===pb.min&&pa.max===pb.max,'Incompatible parameter definition for '+id);
  if(JSON.stringify(pa)!==JSON.stringify(pb))rows.push({parameterId:id,left:pa,right:pb});
 }
 return copy({schema:'zarc-studio.calibration-dataset-comparison/1',datasetId:a.datasetId,leftVersion:a.version,rightVersion:b.version,rows,
  interpretation:'Exact value comparison; no interpolation or tolerance applied'});
}

export function exportCalibrationDatasetJSON(dataset){
 const output=JSON.stringify(validateCalibrationDataset(dataset));
 check(output.length<=MAX_FILE,'Calibration dataset exceeds the exchange limit');
 return output;
}
export function importCalibrationDatasetJSON(text){
 check(typeof text==='string'&&text.length<=MAX_FILE,'Invalid or oversized calibration dataset JSON');
 return validateCalibrationDataset(JSON.parse(text));
}