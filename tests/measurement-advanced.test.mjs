/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {MeasurementSession,signalKey,exportMeasurementJSON,importMeasurementJSON} from '../lab/measurement.mjs';
import {measurementHistogram,measurementScatter,filterSeries,thresholdCrossings,measurementEventMarkers,synchronizeSignals,compareSessionSummaries,overlayAgainstSimulation,aggregateTimeSeries} from '../lab/measurement-advanced.mjs';

const identity=sessionId=>({version:1,workspaceId:'w1',projectId:'p1',sessionGeneration:0,sessionId,providerId:'adv-test',mode:'synthetic'});
const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Advanced measurement test fixture; synthetic only'};
const DEF={namespace:'zarc.adv',schemaVersion:1,localId:'speed',sourceId:'src',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:100,staleAfterMs:null};
const DEF2={...DEF,localId:'throttle'};
const KEY=signalKey(DEF),KEY2=signalKey(DEF2);

function record(sessionId,values,{withThrottle=false}={}){
 const catalog=withThrottle?[DEF,DEF2]:[DEF];
 const session=new MeasurementSession({identity:identity(sessionId),provenance,catalog,capacity:1000});
 let sequence=0;
 values.forEach((value,index)=>{
  session.append({version:1,identity:identity(sessionId),sequence:sequence++,timestamp:{clockDomain:'simulation',timeMs:index*100},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:KEY,quality:'valid',value}});
  if(withThrottle)session.append({version:1,identity:identity(sessionId),sequence:sequence++,timestamp:{clockDomain:'simulation',timeMs:index*100},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:KEY2,quality:'valid',value:value/2}});
 });
 return importMeasurementJSON(exportMeasurementJSON(session.export()));
}

test('histograms bin valid samples with explicit edges',()=>{
 const rec=record('h1',[0,10,20,30,40,50,60,70,80,90]);
 const histogram=measurementHistogram(rec,KEY,{binCount:4});
 assert.equal(histogram.binCount,4);
 assert.equal(histogram.validSamples,10);
 assert.equal(histogram.bins.reduce((sum,b)=>sum+b.count,0),10);
 assert.equal(histogram.binEdges[0],0);
 assert.equal(histogram.binEdges.at(-1),90);
 // Constant series collapses to one honest bin.
 const flat=record('h2',[5,5,5]);
 const single=measurementHistogram(flat,KEY);
 assert.equal(single.bins.length,1);
 assert.equal(single.bins[0].count,3);
 assert.throws(()=>measurementHistogram(rec,KEY,{binCount:1}),/bin count/i);
 assert.throws(()=>measurementHistogram(rec,KEY,{binCount:65}),/bin count/i);
});

test('scatter joins exact same-domain timestamps only',()=>{
 const rec=record('s1',[1,2,3,4],{withThrottle:true});
 const scatter=measurementScatter(rec,KEY,KEY2);
 assert.equal(scatter.count,4);
 assert.equal(scatter.points[1].x,2);
 assert.equal(scatter.points[1].y,1);
 assert.match(scatter.method,/exact same-domain/);
});

test('moving-average filter marks non-valid windows invalid, never fills',()=>{
 const rec=record('f1',[10,20,30,40,50]);
 const filtered=filterSeries({definition:DEF,identity:rec.identity,provenance:rec.provenance,points:rec.events.filter(e=>e.type==='signal').map(e=>({sequence:e.sequence,timestamp:e.timestamp,quality:e.payload.quality,value:e.payload.value}))},{kind:'moving-average',window:3});
 assert.equal(filtered.points.length,5);
 assert.equal(filtered.points[2].value,30);
 assert.equal(filtered.points[0].value,15); // edge window averages what is retained
 assert.throws(()=>filterSeries({definition:DEF,identity:rec.identity,provenance:rec.provenance,points:rec.events.map(e=>({sequence:e.sequence,timestamp:e.timestamp,quality:e.payload.quality,value:e.payload.value}))},{window:0}),/window/i);
});

test('threshold crossings are deterministic and directional',()=>{
 const rec=record('t1',[10,60,20,80,5]);
 const crossings=thresholdCrossings(rec,KEY,{thresholds:[{id:'high',limit:50,operator:'at-or-above'},{id:'low',limit:50,operator:'below'}]});
 const high=crossings.crossings.filter(c=>c.thresholdId==='high');
 assert.deepEqual(high.map(c=>c.timeMs),[100,300]);
 assert.deepEqual(high.map(c=>c.direction),['entered','re-entered']);
 const low=crossings.crossings.filter(c=>c.thresholdId==='low');
 assert.deepEqual(low.map(c=>c.timeMs),[0,200,400]);
 assert.throws(()=>thresholdCrossings(rec,KEY,{thresholds:[{id:'x',limit:50,operator:'sideways'}]}),/threshold/i);
});

test('event markers bind to recording clock domains only',()=>{
 const rec=record('m1',[1,2,3]);
 const markers=measurementEventMarkers(rec,[{id:'start',label:'Run start',clockDomain:'simulation',timeMs:0},{id:'end',label:'Run end',clockDomain:'simulation',timeMs:200}]);
 assert.equal(markers.markers.length,2);
 assert.equal(markers.markers[0].declared,true);
 assert.throws(()=>measurementEventMarkers(rec,[{id:'x',label:'x',clockDomain:'other',timeMs:0}]),/clock domain/i);
 assert.throws(()=>measurementEventMarkers(rec,[{id:'x',label:'x',clockDomain:'simulation',timeMs:-1}]),/marker/i);
});

test('synchronization reports same-domain coverage without filling gaps',()=>{
 const rec=record('y1',[1,2,3,4],{withThrottle:true});
 const sync=synchronizeSignals(rec,[KEY,KEY2],KEY);
 assert.equal(sync.rows.length,2);
 assert.equal(sync.rows[0].offsetFromAnchorMs,0);
 assert.equal(sync.rows[1].withinAnchorSpan,true);
 assert.throws(()=>synchronizeSignals(rec,[KEY,KEY2],'missing'),/signal set/i);
});

test('session summaries compare with an explicit alignment attestation',()=>{
 const a=record('c1',[10,20,30]),b=record('c2',[10,20,40]);
 assert.throws(()=>compareSessionSummaries(a,b,KEY),/attestation/i);
 const comparison=compareSessionSummaries(a,b,KEY,{aligned:true,note:'caller declares comparable elapsed origins'});
 assert.ok(Math.abs(comparison.deltas.mean-10/3)<1e-9);
 assert.equal(comparison.alignment.includes('caller-declared'),true);
});

test('overlay keeps measured and simulated classes distinct per row',()=>{
 const measured=record('o1',[10,20,30]);
 const simulated=record('o2',[10,22,30]);
 const overlay=overlayAgainstSimulation(measured,simulated,KEY,{clockAligned:true,note:'declared comparable origins; simulated counterpart'});
 assert.equal(overlay.summary.joinedRows,3);
 assert.equal(overlay.summary.comparedRows,3);
 assert.ok(Math.abs(overlay.summary.meanAbsoluteDelta-2/3)<1e-9);
 assert.equal(overlay.rows[1].simulatedValue,22);
 assert.throws(()=>overlayAgainstSimulation(measured,simulated,KEY),/attestation/i);
});

test('aggregation indexes large retained series without resampling',()=>{
 const values=Array.from({length:1000},(_,i)=>i%100);
 const rec=record('a1',values);
 const aggregation=aggregateTimeSeries(rec,KEY,{bucketCount:10});
 assert.equal(aggregation.retainedSamples,1000);
 assert.equal(aggregation.buckets.length>0,true);
 assert.equal(aggregation.buckets.reduce((sum,b)=>sum+b.count,0),1000);
 assert.equal(aggregation.bucketForTimeMs(0),0);
 assert.equal(aggregation.bucketForTimeMs(99900),9);
 assert.throws(()=>aggregateTimeSeries(rec,KEY,{bucketCount:1}),/bucket count/i);
 assert.throws(()=>aggregateTimeSeries(rec,KEY,{bucketCount:257}),/bucket count/i);
});