// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {MeasurementSession,signalKey} from '../lab/measurement.mjs';
import {searchSignals,eventMarkers,createSignalView} from '../lab/signal-views.mjs';

const identity={version:1,workspaceId:'w',projectId:'p',sessionGeneration:1,sessionId:'s',providerId:'synthetic-fixture',mode:'synthetic'};
const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Test fixture'};
const A={namespace:'demo.a',schemaVersion:1,localId:'speed',sourceId:'drive-ecu',clockDomain:'logical',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:1000};
const B={namespace:'demo.b',schemaVersion:1,localId:'throttle',sourceId:'body-ecu',clockDomain:'logical',type:'number',unit:'1',min:0,max:1,staleAfterMs:null};
const C={namespace:'demo.a',schemaVersion:1,localId:'temp',sourceId:'sensor-ecu',clockDomain:'other',type:'number',unit:'degC',min:-40,max:150,staleAfterMs:null};
const signal=(key,quality,value)=>({version:1,identity,timestamp:{clockDomain:'logical',timeMs:0},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:key,quality,value}});
function build(){
 const s=new MeasurementSession({identity,provenance,catalog:[A,B,C],capacity:64});
 const keyA=signalKey(A),keyB=signalKey(B),keyC=signalKey(C);
 const at=(sequence,clockDomain,timeMs)=>({version:1,identity,sequence,timestamp:{clockDomain,timeMs}});
 s.append({...at(0,'logical',0),type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyA,quality:'valid',value:10}});
 s.append({...at(1,'logical',10),type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyB,quality:'valid',value:.5}});
 s.append({...at(2,'logical',20),type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyA,quality:'valid',value:12}});
 s.append({...at(3,'logical',25),type:'lifecycle',payload:{schema:'zarc-studio.observed-event/1',kind:'task',sourceId:'body-ecu',eventId:'task-1',quality:'valid',sender:null,receiver:null,channel:null,label:'Ignition on'}});
 s.append({...at(4,'logical',30),type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyB,quality:'valid',value:.8}});
 s.append({...at(5,'logical',40),type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyA,quality:'missing',value:null}});
 s.append({...at(6,'logical',45),type:'diagnostic',payload:{schema:'zarc-studio.observed-event/1',kind:'communication',sourceId:'body-ecu',eventId:'comm-1',quality:'valid',sender:'body-ecu',receiver:'drive-ecu',channel:'can0',label:'Frame received'}});
 s.append({...at(7,'logical',50),type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyA,quality:'valid',value:15}});
 s.append({...at(8,'other',0),type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyC,quality:'valid',value:21}});
 return s.export();
}

test('synchronized view shares one domain-local window and exact retained samples',()=>{
 const record=build(),before=JSON.stringify(record);
 const view=createSignalView(record,{clockDomain:'logical',fromMs:10,toMs:40});
 assert.deepEqual(view.window,{clockDomain:'logical',fromMs:10,toMs:40});
 assert.equal(view.tracks.length,2);
 assert.ok(view.tracks.every(t=>t.definition.clockDomain==='logical'));
 const [a,b]=view.tracks;
 assert.equal(a.key,signalKey(A));
 assert.deepEqual(a.points.map(p=>[p.sequence,p.timestamp.timeMs,p.quality,p.value]),[[2,20,'valid',12],[5,40,'missing',null]]);
 assert.equal(a.retainedSamples,4);assert.equal(a.windowSamples,2);
 assert.deepEqual(b.points.map(p=>[p.sequence,p.timestamp.timeMs,p.value]),[[1,10,.5],[4,30,.8]]);
 assert.deepEqual(view.markers.map(m=>m.sequence),[3]);
 assert.equal(view.retainedEvents,record.events.length);
 assert.equal(JSON.stringify(record),before);
});

test('quality filter and explicit keys restrict the synchronized view or are rejected',()=>{
 const record=build();
 const view=createSignalView(record,{clockDomain:'logical',fromMs:0,toMs:1000,quality:'valid'});
 const a=view.tracks.find(t=>t.key===signalKey(A));
 assert.deepEqual(a.points.map(p=>p.sequence),[0,2,7]);
 const keyed=createSignalView(record,{clockDomain:'logical',keys:[signalKey(B)]});
 assert.equal(keyed.tracks.length,1);assert.equal(keyed.tracks[0].key,signalKey(B));
 for(const keys of [[signalKey(A),signalKey(A)],[signalKey(C)],['nope'],[]])assert.throws(()=>createSignalView(record,{clockDomain:'logical',keys}));
 assert.throws(()=>createSignalView(record,{clockDomain:'logical',fromMs:40,toMs:10}));
 assert.throws(()=>createSignalView(record,{clockDomain:'logical',quality:'valid-ish'}));
 assert.throws(()=>createSignalView(record,{clockDomain:'',fromMs:0}));
 assert.throws(()=>createSignalView(record,{clockDomain:'logical',query:''}));
});

test('search matches catalog identity substrings with bounded results',()=>{
 const record=build();
 const all=searchSignals(record,'demo.a');
 assert.equal(all.total,2);
 assert.deepEqual(all.matches.map(m=>m.key),[signalKey(A),signalKey(C)]);
 assert.equal(all.matches[0].retainedSamples,4);
 assert.equal(searchSignals(record,'SPEED').matches[0].key,signalKey(A));
 const bounded=searchSignals(record,'a',{limit:1});
 assert.equal(bounded.total,3);assert.equal(bounded.matches.length,1);assert.equal(bounded.truncated,true);
 assert.equal(searchSignals(record,'nothing-here').total,0);
 assert.throws(()=>searchSignals(record,''));
 assert.throws(()=>searchSignals(record,'x',{limit:0}));
 assert.throws(()=>searchSignals(record,'x',{limit:257}));
});

test('event markers are deterministically ordered by time then sequence within one domain',()=>{
 const record=build();
 const first=eventMarkers(record,'logical'),second=eventMarkers(record,'logical');
 assert.deepEqual(first,second);
 assert.equal(first.total,2);
 assert.deepEqual(first.markers.map(m=>[m.sequence,m.timestamp.timeMs,m.kind]),[[3,25,'task'],[6,45,'communication']]);
 assert.deepEqual(first.markers[0].timestamp,{clockDomain:'logical',timeMs:25});
 assert.equal(eventMarkers(record,'logical',{kind:'task'}).total,1);
 assert.equal(eventMarkers(record,'logical',{limit:1}).markers.length,1);
 assert.deepEqual(eventMarkers(record,'other').markers,[]);
 assert.throws(()=>eventMarkers(record,'logical',{kind:'signal'}));
 assert.throws(()=>eventMarkers(record,'logical',{limit:0}));
 assert.throws(()=>eventMarkers(record,''));
});