/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {template} from '../lab/domain.mjs';
import {discoverCalibrationParameters,authorize,ROLES,validateActor} from '../lab/calibration-parameters.mjs';
import {createCalibrationDataset,editCalibrationParameter,editCalibrationMapCell,snapshotCalibrationDataset,restoreCalibrationDataset,compareCalibrationDatasets,exportCalibrationDatasetJSON,importCalibrationDatasetJSON,validateCalibrationDataset} from '../lab/calibration-datasets.mjs';
import {interpolateMap,characteristicCurve,calibrationTable,INTERPOLATION_POLICIES} from '../lab/calibration-maps.mjs';
import {simulateProbe,runClosedLoopCalibration,PLANT_MAP_ID,PLANT_GAIN_ID} from '../lab/calibration-simulation.mjs';
import {describeExternalCalibrationInterfaces,recordA2lCompatibility,authorizePhysicalCalibrationOperation} from '../lab/calibration-external.mjs';
import {inspectLegacyFormat} from '../lab/legacy-format-metadata.mjs';

const scalar=(id,value,min=0,max=100,unit='%')=>({id,kind:'scalar',label:id,unit,min,max,value});
const torqueMap=()=>({id:PLANT_MAP_ID,unit:'Nm',min:0,max:400,
 axes:[{unit:'rpm',points:[500,1000,2000]},{unit:'load',points:[0,0.5,1]}],
 values:[100,150,200,120,180,240,140,210,280]});
function dataset(){
 return createCalibrationDataset({datasetId:'cal-1',label:'Test calibration',parameters:[scalar(PLANT_GAIN_ID,100,1,200)],maps:[torqueMap()]});
}

test('parameter discovery reads declared vehicle model parameters only',()=>{
 const project=template('EV','zonal');
 const discovery=discoverCalibrationParameters(project);
 assert.equal(discovery.informationClass,'SYNTHETIC');
 const ids=discovery.parameters.map(p=>p.id);
 assert.deepEqual(ids,['vehicle.mass','vehicle.drag','vehicle.traction']);
 assert.equal(discovery.parameters[0].unit,'kg');
 assert.equal(discovery.context.ecuCount,project.ecus.length);
 assert.throws(()=>discoverCalibrationParameters({version:2}),/project/i);
});

test('virtual roles gate every calibration action',()=>{
 assert.deepEqual([...ROLES],['viewer','engineer','lead']);
 assert.equal(authorize('viewer','read').admitted,true);
 assert.equal(authorize('viewer','edit').admitted,false);
 assert.equal(authorize('engineer','edit').admitted,true);
 assert.equal(authorize('engineer','snapshot').admitted,false);
 assert.equal(authorize('lead','restore').admitted,true);
 assert.throws(()=>authorize('root','read'),/role/i);
 assert.throws(()=>validateActor('not valid!'),/actor/i);
});

test('parameter editing enforces range, unit and role with honest change tracking',()=>{
 let data=dataset();
 assert.throws(()=>editCalibrationParameter(data,{parameterId:PLANT_GAIN_ID,value:500,actor:'op-1',role:'engineer',timeMs:0}),/range/i);
 assert.throws(()=>editCalibrationParameter(data,{parameterId:PLANT_GAIN_ID,value:110,actor:'op-1',role:'viewer',timeMs:0}),/role|permit/i);
 data=editCalibrationParameter(data,{parameterId:PLANT_GAIN_ID,value:110,actor:'op-1',role:'engineer',timeMs:10});
 assert.equal(data.version,2);
 assert.equal(data.changes.length,1);
 assert.equal(data.changes[0].from,100);
 assert.equal(data.changes[0].to,110);
 assert.match(data.changes[0].note,/not authenticated/);
 // Unit validation: the declared unit is authoritative and cannot be retyped.
 assert.throws(()=>editCalibrationParameter(data,{parameterId:PLANT_GAIN_ID,value:'120',actor:'op-1',role:'engineer',timeMs:20}),/finite/i);
 // Map cell editing validates range and index.
 assert.throws(()=>editCalibrationMapCell(data,{parameterId:PLANT_MAP_ID,index:0,value:5000,actor:'op-1',role:'engineer',timeMs:30}),/range/i);
 assert.throws(()=>editCalibrationMapCell(data,{parameterId:PLANT_MAP_ID,index:99,value:10,actor:'op-1',role:'engineer',timeMs:30}),/index/i);
 data=editCalibrationMapCell(data,{parameterId:PLANT_MAP_ID,index:0,value:110,actor:'op-1',role:'engineer',timeMs:40});
 assert.equal(data.version,3);
 assert.equal(data.changes.length,2);
});

test('snapshots and restoration are exact and append-only',()=>{
 let data=dataset();
 data=editCalibrationParameter(data,{parameterId:PLANT_GAIN_ID,value:120,actor:'op-1',role:'engineer',timeMs:0});
 data=snapshotCalibrationDataset(data,{label:'baseline',actor:'op-1',role:'lead',timeMs:10});
 data=editCalibrationParameter(data,{parameterId:PLANT_GAIN_ID,value:150,actor:'op-1',role:'engineer',timeMs:20});
 assert.equal(data.parameters.find(p=>p.id===PLANT_GAIN_ID).value,150);
 const restored=restoreCalibrationDataset(data,data.snapshots[0].version,{actor:'op-1',role:'lead',timeMs:30});
 assert.equal(restored.parameters.find(p=>p.id===PLANT_GAIN_ID).value,120);
 assert.equal(restored.version,data.version+1);
 assert.equal(restored.snapshots.length,1); // the snapshot itself is never rewritten
 assert.throws(()=>restoreCalibrationDataset(data,99,{actor:'op-1',role:'lead',timeMs:30}),/version/i);
 assert.throws(()=>restoreCalibrationDataset(data,data.snapshots[0].version,{actor:'op-1',role:'engineer',timeMs:30}),/permit/i);
});

test('datasets compare exactly and round-trip through JSON',()=>{
 const a=dataset(),b=editCalibrationParameter(a,{parameterId:PLANT_GAIN_ID,value:101,actor:'op-1',role:'engineer',timeMs:0});
 const comparison=compareCalibrationDatasets(a,b);
 assert.equal(comparison.rows.length,1);
 assert.equal(comparison.leftVersion,1);
 assert.equal(comparison.rightVersion,2);
 const text=exportCalibrationDatasetJSON(b);
 const reloaded=importCalibrationDatasetJSON(text);
 assert.deepEqual(reloaded,b);
 assert.throws(()=>importCalibrationDatasetJSON('{"schema":"wrong"}'),/dataset/i);
 assert.throws(()=>validateCalibrationDataset({...a,version:0}),/version/i);
});

test('1D/2D/3D interpolation honours the declared extrapolation policy',()=>{
 assert.deepEqual([...INTERPOLATION_POLICIES],['clamped','nearest','reject']);
 const curve={id:'curve',unit:'1',min:0,max:10,axes:[{unit:'x',points:[0,10]}],values:[0,10]};
 assert.equal(interpolateMap(curve,[5]).value,5);
 assert.equal(interpolateMap(curve,[-5]).value,0);
 assert.equal(interpolateMap(curve,[-5]).extrapolation,'CLAMPED_BOUNDARY');
 assert.equal(interpolateMap(curve,[-5],{policy:'nearest'}).value,0);
 assert.throws(()=>interpolateMap(curve,[15],{policy:'reject'}),/extrapolation refused/i);
 const map=torqueMap();
 // Bilinear at (750,0.25): corners 100/150 (rpm 500) and 120/180 (rpm 1000),
 // both blended at load fraction 0.5 -> 125/150, then rpm fraction 0.5 -> 137.5.
 const mid=interpolateMap(map,[750,0.25]);
 assert.equal(mid.method,'bilinear');
 assert.equal(mid.value,137.5);
 assert.equal(interpolateMap(map,[2500,0.5]).extrapolation,'CLAMPED_BOUNDARY');
 const map3={id:'map3',unit:'1',min:0,max:8,axes:[{unit:'a',points:[0,1]},{unit:'b',points:[0,1]},{unit:'c',points:[0,1]}],values:[0,1,2,3,4,5,6,7]};
 const tri=interpolateMap(map3,[0.5,0.5,0.5]);
 assert.equal(tri.method,'trilinear');
 assert.equal(tri.value,3.5);
 assert.throws(()=>interpolateMap(map3,[0.5,0.5,2],{policy:'reject'}),/refused/i);
 assert.throws(()=>interpolateMap(map,[750]),/coordinate count/i);
});

test('characteristic curves and tables project declared data only',()=>{
 const curve={id:'curve',unit:'1',min:0,max:10,axes:[{unit:'x',points:[0,5,10]}],values:[1,2,4]};
 const projected=characteristicCurve(curve);
 assert.equal(projected.points.length,3);
 assert.equal(projected.points[2].value,4);
 assert.throws(()=>characteristicCurve(torqueMap()),/one axis/i);
 const table=calibrationTable(torqueMap());
 assert.equal(table.rows.length,3);
 assert.equal(table.rows[0].cells.length,3);
 assert.throws(()=>calibrationTable({id:'m3',unit:'1',min:0,max:8,axes:[{unit:'a',points:[0,1]},{unit:'b',points:[0,1]},{unit:'c',points:[0,1]}],values:[0,1,2,3,4,5,6,7]}),/two axes/i);
});

test('simulated calibration closes the loop between edit and response',()=>{
 const data=dataset();
 const before=simulateProbe(data,{rpm:1000,load:0.5});
 assert.equal(before.informationClass,'SIMULATED');
 assert.equal(before.response,180*100/100);
 const result=runClosedLoopCalibration(data,{parameterId:PLANT_GAIN_ID,newValue:150,actor:'op-1',role:'engineer',timeMs:0,probes:[{rpm:1000,load:0.5}]});
 assert.equal(result.editApplied,true);
 assert.equal(result.observations.after[0].response,180*150/100);
 assert.equal(result.responseDelta[0].delta,180*50/100);
 // A rejected edit (out of range) never reaches the plant.
 assert.throws(()=>runClosedLoopCalibration(data,{parameterId:PLANT_GAIN_ID,newValue:5000,actor:'op-1',role:'engineer',timeMs:0,probes:[{rpm:1000,load:0.5}]}),/range/i);
 assert.throws(()=>simulateProbe(data,{rpm:1e9,load:0.5}),/refused/i);
});

test('external interface boundaries are recorded honestly and physical ops are gated',()=>{
 const description=describeExternalCalibrationInterfaces();
 const byName=Object.fromEntries(description.interfaces.map(i=>[i.interface,i]));
 // A2L carries bounded content parsing (lab/comm-a2l.mjs, inventory S29-05); the record
 // must stay consistent with FORMAT_REGISTRY instead of claiming metadata-only parsing.
 assert.equal(byName['A2L'].support,'BOUNDED');
 assert.match(byName['A2L'].detail,/lab\/comm-a2l\.mjs/);
 assert.equal(byName['XCP'].support,'NOT_SUPPORTED');
 assert.equal(byName['physical-calibration-operations'].support,'GATED_DEFERRED');
 const inspection=inspectLegacyFormat('ASAP2_VERSION 1 61\n','A2L');
 const record=recordA2lCompatibility(inspection);
 assert.equal(record.contentConsumed,false);
 assert.equal(record.characteristicsExtracted,false);
 assert.equal(record.declaredVersion,'1.61');
 const refusal=authorizePhysicalCalibrationOperation({operation:'write-ecu',target:'ecu-0',authorized:true});
 assert.equal(refusal.authorized,false);
 assert.ok(refusal.reasons.length>=3);
 assert.equal(refusal.acceptance,'NOT RUN');
});