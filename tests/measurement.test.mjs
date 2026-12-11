/* SPDX-License-Identifier: MIT */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MeasurementSession,signalKey,createSignalCatalog,exportMeasurementJSON,importMeasurementJSON,exportMeasurementCSV,importMeasurementCSV,playback,signalSeries,eventTimeline,correlate,compareRuns,groupSignals,createReferenceMeasurement,importNativeQueueMeasurement,importVendorMeasurement} from '../lab/measurement.mjs';
import {mountInstrumentation} from '../lab/instruments.mjs';
import {createReferenceSimulation,REFERENCE_DESCRIPTOR} from '../lab/simulation-reference.mjs';

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
const origin={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic test fixture; no native execution'};
const speed={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-1',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:10};
const status={...speed,localId:'ready',type:'boolean',unit:'1',min:null,max:null};
const other={...speed,sourceId:'ecu-2',clockDomain:'other'};
const session=(overrides={})=>new MeasurementSession({identity,provenance:origin,catalog:[speed,status,other],capacity:3,...overrides});
const signal=(seq,time,value,options={})=>({version:1,identity:options.identity??identity,sequence:seq,timestamp:{clockDomain:options.clockDomain??'simulation',timeMs:time},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:options.key??signalKey(speed),quality:options.quality??'valid',value}});
const communication=(seq,time,clockDomain='simulation')=>({version:1,identity,sequence:seq,timestamp:{clockDomain,timeMs:time},type:'diagnostic',payload:{schema:'zarc-studio.observed-event/1',kind:'communication',sourceId:'ecu-1',eventId:'message-1',quality:'valid',sender:'ecu-1',receiver:'ecu-2',channel:'virtual-link',label:'Fixture observation only'}});
test('typed catalog and strict session, sequence, clock, range and quality admission',()=>{
 const s=session();
 assert.throws(()=>createSignalCatalog([speed,speed]));
 assert.throws(()=>s.append(signal(0,0,91)));
 assert.throws(()=>s.append(signal(0,0,'10')));
 assert.throws(()=>s.append(signal(0,0,1,{quality:'invalid'})));
 assert.throws(()=>s.append(signal(0,0,1,{identity:{...identity,projectId:'other'}})));
 assert.throws(()=>s.append(signal(0,0,1,{identity:{...identity,sessionId:'other'}})));
 assert.throws(()=>s.append(signal(0,0,1,{clockDomain:'other'})));
 assert.throws(()=>s.append(signal(1,0,1)));
 assert.throws(()=>s.append(signal(0,0,1,{key:'unknown'})));
 s.append(signal(0,2,1));
 assert.throws(()=>s.append(signal(1,1,1)));
 s.append(signal(1,2,true,{key:signalKey(status)}));
 s.append(signal(2,3,null,{quality:'invalid'}));
 assert.equal(s.monitor({clockDomain:'simulation',nowMs:3})[0].quality,'invalid');
 assert.equal(s.export().events.length,3);
});
test('bounded suffix, exact replay and validated CSV/JSON exchange',()=>{
 const s=session();for(let i=0;i<5;i++)s.append(signal(i,i*10,i));
 const r=s.export();assert.equal(r.dropped,2);assert.equal(r.droppedSignals,2);assert.deepEqual(r.events.map(e=>e.sequence),[2,3,4]);
 assert.deepEqual(importMeasurementJSON(exportMeasurementJSON(r)),r);
 const csv=exportMeasurementCSV(r);assert.deepEqual(importMeasurementCSV(csv),r);
 assert.throws(()=>importMeasurementCSV(csv.replace('"event","2"','"event","9"')));
 const bad=structuredClone(r);bad.events[1].identity.projectId='wrong';
 assert.throws(()=>importMeasurementJSON(JSON.stringify(bad)));
 const p=playback(r),read=()=>[p.next(),p.next(),p.next(),p.next()];
 const first=read();p.reset();assert.deepEqual(read(),first);assert.equal(first.at(-1),null);
 first[0].payload.value=99;assert.equal(s.export().events[0].payload.value,2);
});
test('explicit missing, stale, disconnected and retained source provenance',()=>{
 const s=session();assert.equal(s.monitor({clockDomain:'simulation',nowMs:0})[0].quality,'missing');
 s.append(signal(0,0,10));const r=s.monitor({clockDomain:'simulation',nowMs:10})[0];
 assert.equal(r.value,10);assert.equal(r.identity.providerId,identity.providerId);
 assert.equal(r.definition.sourceId,'ecu-1');assert.equal(r.timestamp.timeMs,0);
 assert.equal(s.monitor({clockDomain:'simulation',nowMs:11})[0].quality,'stale');
 assert.equal(s.monitor({clockDomain:'simulation',nowMs:11,connected:false})[0].quality,'disconnected');
 assert.throws(()=>s.monitor({clockDomain:'simulation',nowMs:-1}));
});
test('communication and time correlation refuse cross-domain joins',()=>{
 const s=session();s.append(signal(0,10,5));s.append(communication(1,10));s.append(communication(2,5,'other'));
 const r=s.export();assert.equal(eventTimeline(r,'simulation',{kind:'communication'}).length,1);
 assert.equal(correlate(r,signalKey(speed),1,0).points.length,1);
 assert.throws(()=>correlate(r,signalKey(speed),2,100));
 assert.equal(signalSeries(r,signalKey(speed)).points[0].value,5);
 assert.equal(groupSignals(r,[signalKey(speed)])[0].sourceId,'ecu-1');
 assert.throws(()=>groupSignals(r,['unknown']));
});
test('comparison retains separate run identities and requires clock alignment',()=>{
 const a=session(),id={...identity,sessionId:'run-2'},b=session({identity:id});
 a.append(signal(0,0,3));b.append(signal(0,0,4,{identity:id}));
 assert.throws(()=>compareRuns(a.export(),b.export(),signalKey(speed)));
 const c=compareRuns(a.export(),b.export(),signalKey(speed),{aligned:true});
 assert.equal(c.rows[0].delta,1);assert.equal(c.left.identity.sessionId,'run-1');assert.equal(c.right.identity.sessionId,'run-2');
});
test('vendor adapter retains declarative authorization boundary and namespace',()=>{
 const pkg={apiVersion:1,id:'vendor.example',version:'1.0.0',permissions:[],dependencies:[],capabilities:['signal-definitions'],signals:[{id:'rpm',unit:'rpm',schemaVersion:1,type:'number'}]};
 const data={version:1,packageId:pkg.id,packageVersion:pkg.version,clockDomain:'vendor.clock',frames:[{timestampMs:1,values:{rpm:10}},{timestampMs:2,values:{}}]};
 const id={...identity,providerId:pkg.id,mode:'recorded'};
 const s=importVendorMeasurement([pkg],data,id),r=s.export();
 assert.equal(r.catalog[0].namespace,pkg.id);assert.equal(r.events[1].payload.quality,'unavailable');
 assert.throws(()=>importVendorMeasurement([pkg],data,identity));
 assert.throws(()=>importVendorMeasurement([pkg],{...data,frames:[{timestampMs:1,values:{unknown:4}}]},id));
});
test('mountable panel displays provenance, values and communication without HTML injection',()=>{
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.textContent='';}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  setAttribute(k,v){this.attributes[k]=v;}
 }
 const document={createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),createDocumentFragment:()=>new Element('fragment')};
 const root=new Element('root');root.ownerDocument=document;
 const s=session();s.append(signal(0,0,10));s.append(communication(1,0));
 const ui=mountInstrumentation(root,s);ui.setGroup([signalKey(speed)]);ui.refresh({clockDomain:'simulation',nowMs:0});
 const out=JSON.stringify(root);assert.match(out,/synthetic-fixture/);assert.match(out,/virtual-link/);assert.match(out,/10 m\/s/);assert.match(out,/"tag":"meter"/);
 ui.dispose();assert.equal(root.children.length,0);assert.throws(()=>ui.refresh({clockDomain:'simulation',nowMs:0}));
});

test('actual reference engine snapshots feed the measurement adapter without clock reconstruction',()=>{
 const engine=createReferenceSimulation(),id={...identity,providerId:'synthetic-virtual-hardware'};
 const adapter=createReferenceMeasurement(id,engine.snapshot());
 engine.start();
 const frame=engine.step({throttle:.5});
 adapter.appendSnapshot(frame);
 const r=adapter.export(),d=r.catalog.find(x=>x.localId==='speed');
 assert.equal(r.identity.mode,'synthetic');assert.equal(r.provenance.providerVersion,REFERENCE_DESCRIPTOR.version);
 assert.equal(signalSeries(r,signalKey(d)).points.at(-1).value,frame.model.vehicle.speed);
 assert.equal(signalSeries(r,signalKey(d)).points.at(-1).timestamp.timeMs,100);
 assert.throws(()=>adapter.appendSnapshot(frame));
 engine.stop();engine.reset();assert.throws(()=>adapter.appendSnapshot(engine.snapshot()));engine.close();
});
test('native report adapter admits only carried queue timestamp and pins, not untimed lifecycle',()=>{
 const id={...identity,providerId:'native-core-scenario',mode:'native-host'};
 const report={version:1,profile:'native-core-scenario',mode:'native-host',origin:'fresh-native-core-scenario',acceptance:'NOT RUN',sourceRevision:'a'.repeat(40),studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),frames:[{event:'composed'},{event:'started'},{event:'request-admitted'},{event:'request-repeated'},{event:'queue-delivery',code:42,sequence:1,epoch:1,timestamp_ms:12},{event:'faulted'},{event:'stopped'}]};
 const r=importNativeQueueMeasurement(id,report,'1.0.0');
 assert.equal(r.events.length,4);assert.ok(r.events.every(e=>e.timestamp.timeMs===12));
 assert.equal(r.provenance.artifactSha256,report.providerSha256);
 assert.equal(r.events[3].payload.sender,null);assert.equal(r.events[3].payload.eventId,'queue-delivery');
 assert.throws(()=>importNativeQueueMeasurement(id,{...report,providerSha256:null},'1.0.0'));
 assert.throws(()=>importNativeQueueMeasurement(id,{...report,profile:'native-service'},'1.0.0'));
});

test('configured reference peripheral measurements retain actual ECU source and declared range',()=>{
 const engine=createReferenceSimulation(undefined,{hardware:{ports:[{id:'pwm-test',ecu:'ecu-0',kind:'pwm',direction:'output',initial:0}]}}),id={...identity,providerId:REFERENCE_DESCRIPTOR.id};
 const adapter=createReferenceMeasurement(id,engine.snapshot());engine.start();adapter.appendSnapshot(engine.step({ports:{'pwm-test':1000}}));
 const r=adapter.export(),d=r.catalog.find(x=>x.localId==='peripheral.pwm-test');
 assert.equal(d.sourceId,'ecu-0');assert.equal(d.type,'integer');assert.equal(d.max,10000);assert.equal(signalSeries(r,signalKey(d)).points.at(-1).value,1000);engine.close();
});

test('seekable replay preserves recorded identity, consumed prefix and lost-sample uncertainty',()=>{
 const s=session({capacity:3});s.append(signal(0,0,1));s.append(signal(1,10,2));s.append(communication(2,15,'other'));s.append(signal(3,20,3));s.append(signal(4,30,4));
 const original=s.export(),p=playback(original);
 assert.equal(p.length,3);assert.equal(p.position,0);
 const initial=p.inspect({clockDomain:'simulation',nowMs:0});
 assert.equal(initial.rows[0].quality,'unknown');assert.equal(initial.rows[0].value,null);assert.equal(initial.droppedSignals,2);assert.equal(initial.firstRetainedSequence,2);assert.equal(initial.lastConsumedSequence,null);
 assert.equal(p.seek(2),2);
 const partial=p.inspect({clockDomain:'simulation',nowMs:20});
 assert.deepEqual(partial.identity,identity);assert.deepEqual(partial.provenance,origin);
 assert.equal(partial.rows[0].value,3);assert.equal(partial.rows[0].sequence,3);assert.deepEqual(partial.events.map(e=>e.sequence),[3]);assert.equal(partial.lastConsumedSequence,3);
 assert.deepEqual(p.inspect({clockDomain:'other',nowMs:15}).events.map(e=>e.sequence),[2]);
 assert.throws(()=>p.inspect({clockDomain:'simulation',nowMs:19}),/predates/);
 assert.equal(p.inspect({clockDomain:'simulation',nowMs:31}).rows[0].quality,'stale');
 assert.equal(p.next().sequence,4);assert.equal(p.next(),null);assert.equal(p.inspect({clockDomain:'simulation',nowMs:30}).rows[0].value,4);
 partial.events[0].payload.value=90;partial.rows[0].definition.unit='changed';p.seek(2);assert.equal(p.inspect({clockDomain:'simulation',nowMs:20}).rows[0].value,3);
 assert.throws(()=>p.seek(-1));assert.throws(()=>p.seek(4));assert.throws(()=>p.seek(1.5));assert.equal(p.position,2);
 p.reset();assert.equal(p.position,0);assert.deepEqual(s.export(),original);
 const empty=playback(session().export());assert.equal(empty.inspect({clockDomain:'simulation',nowMs:0}).rows[0].quality,'missing');
 assert.equal(empty.length,0);assert.equal(empty.next(),null);
});
