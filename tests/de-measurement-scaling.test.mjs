/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §30 independent scaling pipeline: declared unit scaling over signal
   catalog units and calibration-map axis units, never a silent re-basing. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MeasurementSession,signalKey,signalSeries,createScalingPipeline,SCALING_SCHEMA,MAX_SCALING_RULES} from '../lab/measurement.mjs';

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'scale-1',providerId:'synthetic-fixture',mode:'synthetic'};
const origin={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic test fixture; no native execution'};
const speed={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-1',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:null};
const key=signalKey(speed);

function recording(){
 const session=new MeasurementSession({identity,provenance:origin,catalog:[speed],capacity:8});
 let sequence=0;
 for(const [timeMs,value] of [[0,0],[100,10],[200,null]]){
  session.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:'simulation',timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:key,quality:value===null?'invalid':'valid',value}});
 }
 return session.export();
}
const rule=overrides=>({signalKey:key,factor:3.6,offset:0,sourceUnit:'m/s',targetUnit:'km/h',...overrides});

test('scaling pipeline derives scaled values while the recording keeps declared units',()=>{
 assert.equal(MAX_SCALING_RULES,256);
 const record=recording();
 const pipeline=createScalingPipeline({rules:[rule()]});
 assert.equal(pipeline.rules().length,1);
 assert.deepEqual(pipeline.rule(key),{signalKey:key,factor:3.6,offset:0,sourceUnit:'m/s',targetUnit:'km/h'});
 assert.equal(pipeline.rule('["other"]'),null);
 const derived=pipeline.scaleSeries(record,key);
 assert.equal(derived.schema,SCALING_SCHEMA+'-series');
 assert.equal(derived.definition.unit,'m/s');
 assert.equal(derived.sourceUnit,'m/s');
 assert.equal(derived.targetUnit,'km/h');
 assert.equal(derived.derivation,'declared-scaling-not-measured');
 assert.deepEqual(derived.points.map(p=>[p.timeMs,p.value,p.scaledValue]),[[0,0,0],[100,10,36],[200,null,null]]);
 // The retained recording is untouched by a derivation.
 assert.deepEqual(signalSeries(record,key).points.map(p=>p.value),[0,10,null]);
 assert.equal(pipeline.scale(speed,10).value,36);
 assert.equal(pipeline.scale(speed,10).schema,SCALING_SCHEMA);
 assert.equal(pipeline.scale(speed,null,'invalid').value,null);
 assert.equal(pipeline.scale({...speed,localId:'other'},10),null);
 assert.equal(pipeline.scale(speed,null,'disconnected').value,null);
});

test('scaling rules are bounded, declared and unit-enforced',()=>{
 assert.throws(()=>createScalingPipeline({rules:[rule(),rule()]}),/Duplicate scaling rule/);
 assert.throws(()=>createScalingPipeline({rules:[rule({factor:0})]}),/factor/);
 assert.throws(()=>createScalingPipeline({rules:[rule({factor:1e7})]}),/factor/);
 assert.throws(()=>createScalingPipeline({rules:[rule({offset:'0'})]}),/offset/);
 assert.throws(()=>createScalingPipeline({rules:[rule({offset:1e10})]}),/offset/);
 assert.throws(()=>createScalingPipeline({rules:[{signalKey:key,factor:2,sourceUnit:'m/s',targetUnit:'km/h'}]}),/Unsupported scaling rule field/);
 assert.throws(()=>createScalingPipeline({rules:[rule({targetUnit:''})]}),/units/);
 assert.throws(()=>createScalingPipeline({rules:Array.from({length:257},(_,i)=>rule({signalKey:key+i}))}),/rule inventory/);
 const pipeline=createScalingPipeline({rules:[rule({sourceUnit:'km/h'})]});
 assert.throws(()=>pipeline.scaleSeries(recording(),key),/source unit does not match/);
 assert.throws(()=>pipeline.scaleSeries(recording(),'["unknown"]'),/No declared scaling rule/);
 assert.throws(()=>createScalingPipeline({rules:[rule()]}).scale(speed,10,'unknown-quality'),/quality/);
});

test('calibration axis scaling enforces unit agreement and stays a declared derivation',()=>{
 const parameter={id:'torque-speed',unit:'Nm',min:0,max:100,axes:[{unit:'m/s',points:[0,10,20]}],values:[0,50,100]};
 const pipeline=createScalingPipeline({rules:[rule()]});
 const scaled=pipeline.scaleCalibrationAxis(parameter,key);
 assert.deepEqual(scaled.axes,[{unit:'km/h',points:[0,36,72]}]);
 assert.equal(scaled.unit,'Nm');
 assert.deepEqual(scaled.values,[0,50,100]);
 assert.deepEqual(parameter.axes,[{unit:'m/s',points:[0,10,20]}]);
 const offsetPipeline=createScalingPipeline({rules:[rule({factor:1,offset:273.15,sourceUnit:'degC',targetUnit:'K'})]});
 const other={...parameter,axes:[{unit:'degC',points:[0,10,20]}]};
 assert.deepEqual(offsetPipeline.scaleCalibrationAxis(other,key).axes,[{unit:'K',points:[273.15,283.15,293.15]}]);
 assert.throws(()=>pipeline.scaleCalibrationAxis(parameter,'["unknown"]'),/declared scaling rule/);
 assert.throws(()=>pipeline.scaleCalibrationAxis({...parameter,values:[0,100],axes:[{unit:'rpm',points:[0,1000]}]},key),/axis unit does not match/);
 assert.throws(()=>createScalingPipeline({rules:[rule({factor:-1})]}).scaleCalibrationAxis(parameter,key),/positive factor/);
});