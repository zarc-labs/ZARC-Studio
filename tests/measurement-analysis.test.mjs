/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deriveSeries,frequencySpectrum,deriveMeasurement,measurementSpectrum,validateCalibration,editCalibration,compareCalibration,measurementReport,calibrationTable,createArchive,calibrationGeometry,measurementCursor,createMeasurementCursor,measurementCadence,filterMeasurement} from '../lab/measurement-analysis.mjs';
import {MeasurementSession,signalKey} from '../lab/measurement.mjs';

function testPure(){
 const series=(values,step=10)=>({identity:{workspaceId:'w',projectId:'p',sessionId:'s'},provenance:{origin:'fixture'},definition:{type:'number',clockDomain:'logical',unit:'V'},points:values.map((v,i)=>({sequence:i,timestamp:{clockDomain:'logical',timeMs:i*step},quality:v===null?'missing':'valid',value:v}))});
 const a=series([0,1,0,-1,0,1,0,-1]),s=frequencySpectrum(a);
 assert.ok(Math.abs(s.bins[2].frequencyHz-25)<1e-10&&Math.abs(s.bins[2].amplitude-1)<1e-10,'Sine spectrum');
 assert.ok(Math.abs(frequencySpectrum(series([3,3,3,3])).bins[0].amplitude-3)<1e-10,'DC spectrum');
 assert.throws(()=>frequencySpectrum(series([1,2,null,4])));
 const irregular=series([1,2,3,4]);irregular.points[3].timestamp.timeMs=31;assert.throws(()=>frequencySpectrum(irregular));
 const derived=deriveSeries(series([1,2,null,4]),series([2,0,3]),'ratio');
 assert.ok(derived.points[0].value===0.5&&derived.points[1].quality==='invalid'&&derived.points[2].quality==='invalid'&&derived.points[3].quality==='missing','Derived quality');
 const wrong=series([1,2]);wrong.definition.unit='A';assert.throws(()=>deriveSeries(a,wrong,'add'));
 const d={schema:'zarc-studio.offline-calibration/1',datasetId:'fixture',revision:1,parameters:[{id:'map',unit:'V',min:0,max:10,axes:[{unit:'s',points:[0,1]},{unit:'K',points:[270,280]}],values:[1,2,3,4]}]};
 const e=editCalibration(d,'map',2,5);
 assert.ok(d.parameters[0].values[2]===3&&e.revision===2&&compareCalibration(d,e).rows[0].right===5,'Calibration immutable edit/diff');
 assert.throws(()=>editCalibration(d,'map',2,11));assert.throws(()=>editCalibration(d,'map',4,1));
 const bad=JSON.parse(JSON.stringify(d));bad.parameters[0].axes[0].points=[1,1];assert.throws(()=>validateCalibration(bad));
}
test('offline analysis and calibration positive and rejection vectors',testPure);
test('real measurement session adapters preserve declared clock and provenance',()=>{
 const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
 const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic test fixture; no native execution'};
 const a={namespace:'zarc',schemaVersion:1,localId:'a',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'V',min:-10,max:10,staleAfterMs:10};
 const b={...a,localId:'b'};
 const s=new MeasurementSession({identity,provenance,catalog:[a,b],capacity:16});
 for(let i=0;i<4;i++)for(const [j,d] of [a,b].entries())s.append({version:1,identity,sequence:i*2+j,timestamp:{clockDomain:'simulation',timeMs:i*10},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value:j===0?[0,1,0,-1][i]:1}});
 const record=s.export();
 const fft=measurementSpectrum(record,signalKey(a));
 assert.equal(fft.bins[1].frequencyHz,25);
 assert.ok(Math.abs(fft.bins[1].amplitude-1)<1e-10);
 assert.deepEqual(fft.identity,identity);
 assert.deepEqual(deriveMeasurement(record,signalKey(a),signalKey(b),'add').points.map(p=>p.value),[1,2,1,0]);
 assert.throws(()=>measurementSpectrum(record,'unknown'));
});

test('annotation reporting, strict retained archive and offline lookup table',()=>{
 const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
 const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic fixture'};
 const d={namespace:'zarc',schemaVersion:1,localId:'a',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'V',min:0,max:10,staleAfterMs:10};
 const s=new MeasurementSession({identity,provenance,catalog:[d],capacity:2});
 const append=i=>s.append({version:1,identity,sequence:i,timestamp:{clockDomain:'simulation',timeMs:i*10},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value:i}});
 const archive=createArchive({maxEvents:4});
 append(0);append(1);assert.equal(archive.append(s.export()),2);
 append(2);append(3);assert.equal(archive.append(s.export()),4);
 assert.deepEqual(archive.page(1,2).events.map(e=>e.sequence),[1,2]);
 assert.equal(archive.append(s.export()),4);
 assert.throws(()=>createArchive().append(s.export()),/missed retained/);
 const report=measurementReport(s.export(),[{id:'note-1',sequence:2,text:'Synthetic note'}]);
 assert.equal(report.evictedEvents,2);assert.equal(report.signals[0].min,2);
 assert.equal(report.annotations[0].timestamp.timeMs,20);
 assert.throws(()=>measurementReport(s.export(),[{id:'note-1',sequence:0,text:'Missing'}]),/retained/);
 append(4);assert.throws(()=>archive.append(s.export()),/capacity/);assert.equal(archive.length,4);
 const data={schema:'zarc-studio.offline-calibration/1',datasetId:'test',revision:1,parameters:[{id:'map',unit:'V',min:0,max:10,axes:[{unit:'s',points:[0,1]},{unit:'K',points:[270,280]}],values:[1,2,3,4]}]};
 assert.deepEqual(calibrationTable(data,'map').rows[1].cells.map(c=>c.value),[3,4]);
 assert.throws(()=>calibrationTable(data,'missing'));
});

test('calibration geometry preserves cell indices, nonuniform coordinates and limits',()=>{
 const d={schema:'zarc-studio.offline-calibration/1',datasetId:'test',revision:1,parameters:[{id:'map',unit:'V',min:0,max:10,axes:[{unit:'s',points:[0,1,4]},{unit:'K',points:[270,280]}],values:[0,2,4,6,8,10]}]};
 const g=calibrationGeometry(d,'map');
 assert.equal(g.kind,'surface');assert.equal(g.points.length,6);assert.equal(g.lines.length,7);
 assert.deepEqual(g.points[2],{index:2,x:.25,y:0,z:.4});
 assert.deepEqual(g.points[5],{index:5,x:1,y:1,z:1});
 assert.throws(()=>calibrationGeometry(d,'missing'));
 const c={...d,parameters:[{...d.parameters[0],axes:[{unit:'s',points:[0,1,4]}],values:[0,5,10]}]};
 assert.deepEqual(calibrationGeometry(c,'map').lines,[[0,1],[1,2]]);
 const s={...d,parameters:[{...d.parameters[0],axes:[],values:[5]}]};
 assert.equal(calibrationGeometry(s,'map').points[0].z,.5);
});

test('calibration geometry handles extreme finite ranges without nonfinite coordinates',()=>{
 const d={schema:'zarc-studio.offline-calibration/1',datasetId:'test',revision:1,parameters:[{id:'map',unit:'V',min:-Number.MAX_VALUE,max:Number.MAX_VALUE,axes:[{unit:'s',points:[0,Number.MIN_VALUE]}],values:[-Number.MAX_VALUE,Number.MAX_VALUE]}]};
 assert.deepEqual(calibrationGeometry(d,'map').points.map(p=>[p.x,p.z]),[[0,0],[1,1]]);
});

test('retained cursor, filter and declared cadence preserve quality, loss and clock boundaries',()=>{
 const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
 const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic cursor fixture'};
 const d={namespace:'zarc',schemaVersion:1,localId:'a',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'V',min:0,max:10,staleAfterMs:10};
 const other={...d,localId:'b',clockDomain:'other'};
 const s=new MeasurementSession({identity,provenance,catalog:[d,other],capacity:4});
 const append=(i,definition,timeMs,value)=>s.append({version:1,identity,sequence:i,timestamp:{clockDomain:definition.clockDomain,timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(definition),quality:'valid',value}});
 append(0,d,0,1);append(1,d,10,2);append(2,other,5,3);append(3,d,30,4);append(4,d,40,5);
 const r=s.export(),k=signalKey(d);
 assert.equal(measurementCursor(r,'simulation',0).signals[0].quality,'unknown');
 assert.equal(measurementCursor(r,'simulation',10).signals[0].value,2);
 assert.equal(measurementCursor(r,'simulation',25).signals[0].quality,'stale');
 assert.throws(()=>measurementCursor(r,'simulation',25,[signalKey(other)]));
 assert.equal(measurementCadence(r,k,10).missingPositions,1);
 assert.throws(()=>measurementCadence(r,k,7),/off-grid/);
 assert.deepEqual(filterMeasurement(r,k,{fromMs:20,toMs:40}).points.map(p=>p.sequence),[3,4]);
 assert.equal(filterMeasurement(r,k,{quality:'invalid'}).points.length,0);
 assert.throws(()=>filterMeasurement(r,k,{fromMs:50,toMs:10}));
 assert.equal(r.droppedSignals,1);
});


test('reusable cursor retains isolated snapshot and last equal-timestamp sample',()=>{
 const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
 const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic cursor fixture'};
 const d={namespace:'zarc',schemaVersion:1,localId:'a',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'V',min:0,max:10,staleAfterMs:10};
 const s=new MeasurementSession({identity,provenance,catalog:[d],capacity:4});
 for(let i=0;i<4;i++)s.append({version:1,identity,sequence:i,timestamp:{clockDomain:'simulation',timeMs:Math.floor(i/2)*10},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value:i}});
 const r=s.export(),query=createMeasurementCursor(r);
 assert.equal(query('simulation',0).signals[0].sequence,1);
 assert.equal(query('simulation',10).signals[0].sequence,3);
 assert.equal(query('simulation',21).signals[0].quality,'stale');
 assert.deepEqual(query('simulation',5),measurementCursor(r,'simulation',5));
 const view=query('simulation',0);view.signals[0].value=99;
 r.events[1].payload.value=99;
 assert.equal(query('simulation',0).signals[0].value,1);
 assert.throws(()=>query('simulation',0,['unknown']));
});

 test('binary derived series bounds the union of disjoint retained timestamps',()=>{
 const series=(offset,count)=>({identity:{workspaceId:'w',projectId:'p',sessionId:'s'},provenance:{origin:'fixture'},definition:{type:'number',clockDomain:'logical',unit:'V'},points:Array.from({length:count},(_,i)=>({sequence:i,timestamp:{clockDomain:'logical',timeMs:i*2+offset},quality:'valid',value:1}))});
 const left=series(0,5000),right=series(1,5000);
 const result=deriveSeries(left,right,'add');
 assert.equal(result.points.length,10000);
 assert.ok(result.points.every(p=>p.quality==='missing'&&p.value===null));
 assert.throws(()=>deriveSeries(left,series(1,5001),'add'),/retained output budget/);
 assert.equal(deriveSeries(series(0,10000),series(0,10000),'add').points.length,10000);
 });
