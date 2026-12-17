// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveExpression,deriveMeasurementExpression} from '../lab/measurement-analysis.mjs';
import {MeasurementSession,signalKey} from '../lab/measurement.mjs';
const series=(values,unit='V',times=values.map((_,i)=>i*10))=>({identity:{workspaceId:'w',projectId:'p',sessionId:'s'},provenance:{origin:'fixture'},definition:{type:'number',clockDomain:'logical',unit},points:values.map((value,i)=>({sequence:i,timestamp:{clockDomain:'logical',timeMs:times[i]},quality:value===null?'missing':'valid',value}))});
const A={signal:'A'},B={signal:'B'},c=constant=>({constant}),op=(op,left,right)=>({op,left,right});
test('nested typed expressions retain identity, exact timestamps and input qualities',()=>{
 const a=series([2,4,null,8]),b=series([1,0,2],'V',[0,10,20]),before=JSON.stringify([a,b]);
 const expression=op('multiply',op('ratio',A,B),c(2)),r=deriveExpression(a,b,expression);
 assert.equal(r.unit,'1');assert.deepEqual(r.points.map(p=>p.value),[4,null,null,null]);
 assert.deepEqual(r.points.map(p=>p.quality),['valid','invalid','invalid','missing']);
 assert.deepEqual(r.points[3].inputSequences,[3,null]);assert.deepEqual(r.points[2].inputQualities,['missing','valid']);
 assert.deepEqual(r.expression,expression);assert.deepEqual(r.identity,a.identity);assert.equal(JSON.stringify([a,b]),before);
});
test('unit-safe single-signal and dimensionless operations, no fabricated samples',()=>{
 const a=series([1,2]),b=series([2,3],'1');
 assert.deepEqual(deriveExpression(a,b,op('multiply',A,B)).points.map(p=>p.value),[2,6]);
 assert.equal(deriveExpression(a,b,op('ratio',A,B)).unit,'V');
 assert.deepEqual(deriveExpression(a,null,op('multiply',A,c(3))).points.map(p=>p.value),[3,6]);
 assert.equal(deriveExpression(a,null,A).inputs.length,1);
 assert.equal(deriveExpression(series([]),null,A).points.length,0);
 assert.equal(deriveExpression(series([Number.MAX_VALUE]),null,op('multiply',A,c(2))).points[0].quality,'invalid');
});
test('reject invalid operations, incompatible units/clocks, duplicate times and oversized trees',()=>{
 const a=series([1,2]),b=series([2,3],'A');
 for(const expression of [op('add',A,B),op('multiply',A,B),op('ratio',A,B),{signal:'C'},c(Infinity),c(2),{op:'eval',left:A,right:B},{signal:'A',script:'x'},null])assert.throws(()=>deriveExpression(a,b,expression));
 const other=series([1,2]);other.identity.sessionId='other';assert.throws(()=>deriveExpression(a,other,op('add',A,B)));
 const clock=series([1,2]);clock.definition.clockDomain='other';clock.points.forEach(p=>p.timestamp.clockDomain='other');assert.throws(()=>deriveExpression(a,clock,op('add',A,B)));
 assert.throws(()=>deriveExpression(series([1,2],'V',[0,0]),null,A));
 let deep=A;for(let i=0;i<10;i++)deep=op('multiply',deep,c(1));assert.throws(()=>deriveExpression(a,null,deep));
 let wide=A;for(let i=0;i<5;i++)wide=op('add',wide,wide);assert.throws(()=>deriveExpression(a,null,wide));
});
test('typed expression uses admitted recording adapter and original namespace',()=>{
 const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
 const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic fixture'};
 const a={namespace:'vendor.a',schemaVersion:1,localId:'signal',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'V',min:0,max:10,staleAfterMs:10},b={...a,namespace:'vendor.b'};
 const s=new MeasurementSession({identity,provenance,catalog:[a,b],capacity:8});
 for(const [i,d] of [a,b].entries())s.append({version:1,identity,sequence:i,timestamp:{clockDomain:'simulation',timeMs:0},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value:i+1}});
 const r=deriveMeasurementExpression(s.export(),signalKey(a),signalKey(b),op('add',A,B));
 assert.equal(r.points[0].value,3);assert.deepEqual(r.inputs.map(x=>x.definition.namespace),['vendor.a','vendor.b']);assert.deepEqual(r.provenance,provenance);
});
