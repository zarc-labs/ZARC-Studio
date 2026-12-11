/* SPDX-License-Identifier: MIT */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCommunicationChannels,createVirtualCommunication,openRecordedCommunication,validateCanDataFrameMetadata} from '../lab/network-observations.mjs';

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'fixture',providerId:'synthetic-fixture',mode:'synthetic'};
const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic network observation test; no bus access'};
const channels=[{channel:'link',clockDomain:'simulation'},{channel:'link',clockDomain:'other'},{channel:'unused',clockDomain:'simulation'}];
const row=(timeMs,clockDomain='simulation',extra={})=>({channel:'link',clockDomain,timeMs,sourceId:'observer',sender:'ecu-a',receiver:'ecu-b',eventId:'message',quality:'valid',label:'Synthetic observation',...extra});

test('explicit bounded channel declarations and synthetic-only admission',()=>{
 assert.deepEqual(createCommunicationChannels(channels),channels);
 for(const invalid of [[],[channels[0],channels[0]],[{channel:'link',clockDomain:'bad clock'}],[{...channels[0],bitrate:1000}],Array.from({length:65},(_,i)=>({channel:'link'+i,clockDomain:'simulation'}))])assert.throws(()=>createCommunicationChannels(invalid));
 for(const mode of ['recorded','native-host','emulated'])assert.throws(()=>createVirtualCommunication({identity:{...identity,mode},provenance,channels}));
 const v=createVirtualCommunication({identity,provenance,channels});
 assert.deepEqual(v.open().describe().channels.map(c=>c.observations),[0,0,0]);
 assert.equal(v.open().read('unused','simulation').complete,true);
 assert.equal(v.send,undefined);assert.equal(v.open().send,undefined);
});

test('virtual admission is atomic and clock-isolated; reads preserve envelopes and retention',()=>{
 const v=createVirtualCommunication({identity,provenance,channels,capacity:3});
 v.observe(row(0));v.observe(row(2));
 const before=v.recording();
 for(const bad of [row(1),row(3,'unknown'),row(3,'simulation',{quality:'bad'}),row(3,'simulation',{sender:null}),{...row(3),bytes:[1]}]){
  assert.throws(()=>v.observe(bad));assert.deepEqual(v.recording(),before);
 }
 v.observe(row(0,'other',{quality:'unverified'}));
 v.observe(row(3,'simulation',{sender:'ecu-b',receiver:'ecu-a'}));
 const r=v.recording(),a=v.open(),d=a.describe();
 assert.equal(d.access,'offline-read-only');assert.deepEqual(d.identity,identity);assert.deepEqual(d.provenance,provenance);
 assert.deepEqual(d.retention,{capacity:3,retained:3,dropped:1,droppedSignals:0,firstSequence:1,lastSequence:3});
 assert.equal(d.observedEvents,3);assert.equal(d.unconfiguredEvents,0);assert.deepEqual(d.channels.map(c=>c.observations),[2,1,0]);
 const first=a.read('link','simulation',0,1),second=a.read('link','simulation',1,1);
 assert.deepEqual(first.events,[r.events[0]]);assert.equal(first.nextPosition,1);assert.equal(first.complete,false);
 assert.deepEqual(second.events,[r.events[2]]);assert.equal(second.complete,true);assert.equal(second.nextPosition,2);
 assert.deepEqual(a.read('link','other').events,[r.events[1]]);
 first.events[0].payload.sender='changed';d.channels[0].observations=999;r.events[0].payload.sender='changed';
 assert.equal(a.read('link','simulation').events[0].payload.sender,'ecu-a');assert.equal(a.describe().channels[0].observations,2);
 assert.deepEqual(a.read('link','simulation',2,1).events,[]);
 for(const args of [['link','simulation',3,1],['link','simulation',-1,1],['link','simulation',0,0],['link','simulation',0,1001],['missing','simulation'],[{},'simulation']])assert.throws(()=>a.read(...args));
});

test('recorded admission validates complete source and discloses unconfigured observations',()=>{
 const v=createVirtualCommunication({identity,provenance,channels});
 v.observe(row(1));v.observe(row(1,'other'));
 const r=v.recording();
 r.identity.mode='recorded';for(const e of r.events)e.identity.mode='recorded';
 const a=openRecordedCommunication(r,[channels[0]]);
 assert.equal(a.describe().unconfiguredEvents,1);assert.equal(a.describe().observedEvents,2);
 assert.equal(a.describe().identity.mode,'recorded');assert.deepEqual(a.read('link','simulation').events,[r.events[0]]);
 const malformed=JSON.parse(JSON.stringify(r));malformed.events[1].sequence=9;
 assert.throws(()=>openRecordedCommunication(malformed,[channels[0]]));
 const live=JSON.parse(JSON.stringify(r));live.identity.mode='native-host';for(const e of live.events)e.identity.mode='native-host';
 assert.throws(()=>openRecordedCommunication(live,[channels[0]]));
});

test('CAN data metadata validates format-specific boundaries without raw bytes or transmission',()=>{
 const base={schema:'zarc-studio.can-data-metadata/1',protocol:'classical-can',identifierFormat:'standard',identifier:0x7ff,payloadLength:8,bitRateSwitch:false};
 const valid=validateCanDataFrameMetadata(base);assert.deepEqual(valid,base);
 valid.identifier=0;assert.equal(base.identifier,0x7ff);
 assert.deepEqual(validateCanDataFrameMetadata({...base,identifierFormat:'extended',identifier:0x1fffffff,payloadLength:0}),{...base,identifierFormat:'extended',identifier:0x1fffffff,payloadLength:0});
 for(const payloadLength of [0,1,2,3,4,5,6,7,8,12,16,20,24,32,48,64]){
  const frame={...base,protocol:'can-fd',payloadLength,bitRateSwitch:true};assert.deepEqual(validateCanDataFrameMetadata(frame),frame);
 }
 for(const change of [{schema:'other'},{protocol:'can-xl'},{identifierFormat:'unknown'},{identifier:0x800},{identifier:-1},{identifier:1.5},{identifierFormat:'extended',identifier:0x20000000},{payloadLength:9},{bitRateSwitch:true},{bitRateSwitch:0},{protocol:'can-fd',payloadLength:9},{protocol:'can-fd',payloadLength:63},{protocol:'can-fd',payloadLength:65},{payloadLength:-1},{payloadLength:'8'},{bytes:[1]},{remote:true},{error:true}]){
  assert.throws(()=>validateCanDataFrameMetadata({...base,...change}));
 }
});

test('quality report separates channels, explicitly unknown wire metrics and full-record export',()=>{
 const v=createVirtualCommunication({identity,provenance,channels,capacity:3});
 v.observe(row(0));v.observe(row(1,'simulation',{quality:'invalid'}));
 v.observe(row(7,'other',{quality:'unverified'}));v.observe(row(2,'simulation',{quality:'valid'}));
 const r=v.recording(),a=v.open(),q=a.qualityReport();
 assert.equal(q.observedEvents,3);assert.equal(q.unconfiguredEvents,0);assert.equal(q.retention.dropped,1);
 assert.deepEqual(q.channels.map(c=>[c.observations,c.quality.valid,c.quality.invalid,c.quality.unverified,c.firstTimeMs,c.lastTimeMs]),[[2,1,1,0,1,2],[1,0,0,1,7,7],[0,0,0,0,null,null]]);
 assert.equal(q.busLoad.status,'unavailable');assert.equal(q.clockSynchronization.status,'unknown');
 q.channels[0].quality.valid=99;assert.equal(a.qualityReport().channels[0].quality.valid,1);
 assert.deepEqual(JSON.parse(a.exportRecording('json')),r);
 assert.equal(typeof a.exportRecording('csv'),'string');assert.throws(()=>a.exportRecording('pcap'));
 const narrow=openRecordedCommunication(r,[channels[0]]);
 assert.equal(narrow.qualityReport().unconfiguredEvents,1);
 assert.deepEqual(JSON.parse(narrow.exportRecording('json')),r);
});
