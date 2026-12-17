/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCommunicationChannels,createVirtualCommunication,openRecordedCommunication,validateCanDataFrameMetadata,createSyntheticMessageDatabase,summarizeSyntheticOccupancy,validateSyntheticTopology,recordSyntheticScenario,compareSyntheticServiceInterfaces} from '../lab/network-observations.mjs';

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


test('synthetic message database decodes only explicit nonoverlapping byte-aligned fixture fields',()=>{
 const field={id:'fixture-a',offset:0,width:2,byteOrder:'little',signed:true,scale:0.5,bias:1,unit:'1'};
 const second={...field,id:'fixture-b',offset:2,width:4,byteOrder:'big',signed:false,scale:1,bias:0};
 const db={schema:'zarc-studio.synthetic-message-database/1',messages:[{id:'example',length:6,signals:[field,second]}]};
 const d=createSyntheticMessageDatabase(db);
 assert.deepEqual(d.describe(),db);
 const result=d.decode('example',[254,255,255,255,255,255]);
 assert.deepEqual(result.signals,[{id:'fixture-a',raw:-2,value:0,unit:'1'},{id:'fixture-b',raw:4294967295,value:4294967295,unit:'1'}]);
 assert.deepEqual(d.decode('example',[0,0,0,0,0,0]).signals.map(s=>s.value),[1,0]);
 d.describe().messages[0].signals[0].scale=99;
 assert.equal(d.decode('example',[2,0,0,0,0,0]).signals[0].value,2);
 for(const bytes of [[1],Array(6),[0,0,0,0,0,256],[0,0,0,0,0,-1],[0,0,0,0,0,1.5],new Uint8Array(6)])assert.throws(()=>d.decode('example',bytes));
 assert.throws(()=>d.decode('unknown',[0,0,0,0,0,0]));
 for(const change of [{offset:1},{id:'fixture-a'},{offset:6},{width:3},{byteOrder:'native'},{signed:1},{scale:0},{bias:Infinity},{unit:''}]){
  assert.throws(()=>createSyntheticMessageDatabase({...db,messages:[{...db.messages[0],signals:[field,{...second,...change}]}]}));
 }
 assert.throws(()=>createSyntheticMessageDatabase({...db,messages:[db.messages[0],db.messages[0]]}));
 assert.throws(()=>createSyntheticMessageDatabase({...db,schema:'other'}));
 const huge=createSyntheticMessageDatabase({...db,messages:[{...db.messages[0],signals:[{...field,scale:Number.MAX_VALUE}]}]});
 assert.throws(()=>huge.decode('example',[2,0,0,0,0,0]));
});

test('synthetic occupancy unions overlaps and keeps incomplete coverage explicitly unknown',()=>{
 const fixture={schema:'zarc-studio.synthetic-occupancy/1',channel:'virtual-link',clockDomain:'simulation',startUs:0,endUs:100,complete:true,intervals:[{startUs:40,endUs:60},{startUs:10,endUs:30},{startUs:20,endUs:40},{startUs:80,endUs:90}]};
 const before=JSON.stringify(fixture),r=summarizeSyntheticOccupancy(fixture);
 assert.equal(r.observedBusyUs,60);assert.equal(r.durationUs,100);assert.equal(r.utilization,0.6);assert.equal(r.lowerBound,0.6);
 assert.equal(JSON.stringify(fixture),before);
 assert.deepEqual(summarizeSyntheticOccupancy({...fixture,intervals:[...fixture.intervals].reverse()}),r);
 const partial=summarizeSyntheticOccupancy({...fixture,complete:false});
 assert.equal(partial.utilization,null);assert.equal(partial.lowerBound,0.6);
 assert.equal(summarizeSyntheticOccupancy({...fixture,intervals:[]}).utilization,0);
 assert.equal(summarizeSyntheticOccupancy({...fixture,complete:false,intervals:[]}).utilization,null);
 for(const change of [{clockDomain:'bad clock'},{endUs:0},{complete:'yes'},{intervals:[{startUs:0,endUs:101}]},{intervals:[{startUs:30,endUs:20}]},{intervals:[{startUs:-1,endUs:20}]},{intervals:[{startUs:0.1,endUs:2}]},{intervals:Array(1)}])assert.throws(()=>summarizeSyntheticOccupancy({...fixture,...change}));
});


test('synthetic topology validates declared nodes, link membership and gateway references',()=>{
 const topology={schema:'zarc-studio.synthetic-topology/1',nodes:['left','fixture-gateway','right'],links:[{id:'a',members:['left','fixture-gateway']},{id:'b',members:['fixture-gateway','right']}],gateways:[{node:'fixture-gateway',links:['a','b']}]};
 const result=validateSyntheticTopology(topology);assert.deepEqual(result,topology);
 result.nodes.pop();assert.equal(topology.nodes.length,3);
 for(const change of [{nodes:['left','left']},{nodes:[]},{links:[{id:'a',members:['left','missing']}]},{links:[{id:'a',members:['left','left']}]},{links:[topology.links[0],topology.links[0]]},{gateways:[{node:'left',links:['a','b']}]},{gateways:[{node:'fixture-gateway',links:['a','a']}]},{gateways:[{node:'missing',links:['a','b']}]},{gateways:[topology.gateways[0],topology.gateways[0]]}])assert.throws(()=>validateSyntheticTopology({...topology,...change}));
});

test('synthetic scenarios reproduce explicit ordered observations and reject invalid fixtures',()=>{
 const options={identity,provenance,channels,capacity:2,observations:[row(0),row(1,'other'),row(1)]};
 const result=recordSyntheticScenario(options);
 assert.deepEqual(result,recordSyntheticScenario(options));
 assert.equal(result.dropped,1);assert.deepEqual(result.events.map(e=>e.sequence),[1,2]);
 assert.deepEqual(result.events.map(e=>e.timestamp.clockDomain),['other','simulation']);
 assert.equal(recordSyntheticScenario({...options,observations:[]}).events.length,0);
 assert.throws(()=>recordSyntheticScenario({...options,observations:[row(2),row(1)]}));
 assert.throws(()=>recordSyntheticScenario({...options,observations:[row(0),row(1,'missing')]}));
 assert.throws(()=>recordSyntheticScenario({...options,identity:{...identity,mode:'recorded'}}));
 assert.throws(()=>recordSyntheticScenario({...options,observations:Array(10001)}));
});

test('strict synthetic service interface comparison separates field and operation mismatch',()=>{
 const field={id:'fixture-value',type:'number',unit:'1'};
 const first={id:'first',input:[field],output:[]},second={id:'second',input:[],output:[field]};
 const a={schema:'zarc-studio.synthetic-service-interface/1',id:'example',version:1,operations:[first,second]};
 assert.equal(compareSyntheticServiceInterfaces(a,{...a,operations:[second,first]}).compatible,true);
 assert.deepEqual(compareSyntheticServiceInterfaces(a,{...a,version:2,operations:[{...first,input:[{...field,type:'integer'}]},{id:'third',input:[],output:[]}]}).differences,[{kind:'interface-version'},{kind:'field-contract-mismatch',operation:'first',direction:'input'},{kind:'missing-operation',operation:'second'},{kind:'unexpected-operation',operation:'third'}]);
 assert.deepEqual(compareSyntheticServiceInterfaces(a,{...a,id:'different'}).differences,[{kind:'interface-id'}]);
 assert.throws(()=>compareSyntheticServiceInterfaces(a,{...a,operations:[first,first]}));
 assert.throws(()=>compareSyntheticServiceInterfaces(a,{...a,operations:[{...first,input:[field,field]}]}));
 assert.throws(()=>compareSyntheticServiceInterfaces(a,{...a,operations:[{...first,input:[{...field,type:'any'}]}]}));
 assert.throws(()=>compareSyntheticServiceInterfaces(a,{...a,operations:[{...first,input:[{...field,unit:''}]}]}));
 assert.throws(()=>compareSyntheticServiceInterfaces(a,{...a,version:0}));
});
