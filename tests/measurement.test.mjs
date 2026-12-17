/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';
import {exportTriggerWindowJSON,importTriggerWindowJSON,replayTriggerWindow,createTriggeredCapture,measurementStatistics,MeasurementSession,signalKey,createSignalCatalog,exportMeasurementJSON,importMeasurementJSON,exportMeasurementCSV,importMeasurementCSV,playback,signalSeries,eventTimeline,correlate,compareRuns,groupSignals,createReferenceMeasurement,importNativeQueueMeasurement,importVendorMeasurement,importRenodeMeasurement,runtimeMeasurementViews,importP01Campaign,importP01NativeMeasurement} from '../lab/measurement.mjs';
import {mountInstrumentation} from '../lab/instruments.mjs';
import {createReferenceSimulation,REFERENCE_DESCRIPTOR} from '../lab/simulation-reference.mjs';
import {inspectArchitecture} from '../lab/architecture-model.mjs';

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
test('comparison accepts reordered definition fields but rejects semantic differences',()=>{
 const id={...identity,sessionId:'run-2'};
 const a=session({catalog:[speed]});a.append(signal(0,0,3));
 const recording=a.export(),key=signalKey(speed);
 const run=definition=>{
  const b=session({identity:id,catalog:[definition]});
  b.append(signal(0,0,4,{identity:id}));
  return b.export();
 };
 const reordered=Object.fromEntries(Object.entries(speed).reverse());
 const result=compareRuns(recording,run(reordered),key,{aligned:true});
 assert.equal(result.rows[0].delta,1);
 assert.throws(()=>compareRuns(recording,run(reordered),key),/Incompatible comparison scope/);
 for(const definition of [
  {...speed,unit:'km/h'},{...speed,max:100},{...speed,min:-1},
  {...speed,staleAfterMs:11},{...speed,type:'integer'}
 ]){
  assert.throws(()=>compareRuns(recording,run(definition),key,{aligned:true}),/Incompatible comparison scope/);
 }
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


// Explicit test fixture only, not a native execution report.
const renodeRoles=['sensor','gateway','body','observer'];
const renodeIdentity=(run,recorded=false)=>({...identity,sessionId:'renode-'+run,providerId:recorded?'renode-capture':'renode-native',mode:recorded?'recorded':'emulated'});
const renodeFixture=(recorded=false)=>({version:1,profile:recorded?'renode-capture':'renode-native',mode:recorded?'recorded':'emulated',origin:recorded?'recorded-replay':'fresh-native-firmware-fixture',sourceRevision:'a'.repeat(40),studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),acceptance:'NOT RUN',omissionReason:null,frames:(recorded?['recorded']:['a','b']).flatMap((run,r)=>renodeRoles.flatMap((role,i)=>[0,1,2].map(sequence=>({run,role,sequence,device_uptime_ms:1000-i*200+sequence*25+r*3,button:sequence===1,duty:sequence===1?50:0,captureSha256:String(i+r+1).repeat(64)}))))});
test('Renode measurements preserve independent clocks, captured role identity and distinct runs',()=>{
 const p=renodeFixture(),a=importRenodeMeasurement(renodeIdentity('a'),p,'1.0.0',{run:'a'}),b=importRenodeMeasurement(renodeIdentity('b'),p,'1.0.0',{run:'b'});
 assert.equal(a.events.length,48);assert.equal(a.catalog.length,12);assert.equal(a.dropped,0);
 assert.equal(new Set(a.catalog.map(d=>d.clockDomain)).size,4);
 assert.equal(a.provenance.artifactSha256,p.providerSha256);assert.notEqual(a.identity.sessionId,b.identity.sessionId);
 const duty=a.catalog.find(d=>d.clockDomain==='renode.body.device-uptime'&&d.localId==='duty');
 assert.ok(duty.sourceId.endsWith(p.frames.find(f=>f.role==='body').captureSha256));
 assert.deepEqual(signalSeries(a,signalKey(duty)).points.map(x=>[x.timestamp.timeMs,x.value,x.quality]),[[600,0,'valid'],[625,50,'valid'],[650,0,'valid']]);
 assert.equal(eventTimeline(a,duty.clockDomain,{kind:'communication'}).length,0);
 assert.equal(eventTimeline(a,duty.clockDomain,{kind:'runtime'}).length,3);
 assert.throws(()=>correlate(a,signalKey(duty),3,2000),/common clock/);
 assert.deepEqual(importMeasurementJSON(exportMeasurementJSON(a)),a);
 assert.deepEqual(importMeasurementCSV(exportMeasurementCSV(a)),a);
 const replay=playback(a);assert.deepEqual(replay.next(),a.events[0]);
 assert.deepEqual(a.events.map(e=>e.sequence),Array.from({length:48},(_,i)=>i));
});
test('Renode measurement rejects tampered populations and refuses inferred or untimed data',()=>{
 const p=renodeFixture(),id=renodeIdentity('a');
 for(const mutate of [
  x=>x.frames.pop(),x=>x.frames[1].device_uptime_ms=x.frames[0].device_uptime_ms,
  x=>x.frames[1].sequence=2,x=>x.frames[1].duty=101,x=>x.frames[1].captureSha256='f'.repeat(64),
  x=>x.frames[23].role='other',x=>x.frames[1].path='/private',x=>x.origin='recorded-replay',
  x=>x.providerSha256='wrong',x=>x.acceptance='PASS',x=>delete x.frames[1].device_uptime_ms
 ]){const bad=structuredClone(p);mutate(bad);assert.throws(()=>importRenodeMeasurement(id,bad,'1.0.0',{run:'a'}));}
 assert.throws(()=>importRenodeMeasurement(id,p,'1.0.0',{run:'recorded'}));
 assert.throws(()=>importRenodeMeasurement({...id,mode:'recorded'},p,'1.0.0',{run:'a'}));
 const recorded=importRenodeMeasurement(renodeIdentity('recorded',true),renodeFixture(true),'1.0.0',{run:'recorded'});
 assert.ok(recorded.events.every(e=>e.payload.quality==='unverified'));
 assert.equal(recorded.events.find(e=>e.type==='signal'&&e.payload.value===50).payload.value,50);
});
test('actual retained authorized Renode evidence converts without timestamp or signal invention',{skip:!process.env.ZARC_RENODE_MEASUREMENT_EVIDENCE},async()=>{
 const root=process.env.ZARC_RENODE_MEASUREMENT_EVIDENCE,dir=join(root,'authorized-renode-native');
 const providerRaw=await readFile(join(dir,'provider.json')),provider=JSON.parse(providerRaw);
 const report=JSON.parse(await readFile(join(dir,'projection.json'),'utf8'));
 const session=JSON.parse(await readFile(join(dir,'session.json'),'utf8'));
 const hash=createHash('sha256').update(providerRaw).digest('hex');
 assert.equal(hash,report.providerSha256);assert.equal(hash,session.provider_sha256);
 assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);assert.equal(session.source_revision,report.sourceRevision);
 assert.equal(session.state,'COMPLETED');assert.equal(report.studioRevision,session.studio_revision);
 assert.equal(provider.batch_report.replay.logical_state,'MATCH');
 for(const run of ['a','b']){
  const recording=importRenodeMeasurement(renodeIdentity(run),report,'1.0.0',{run});
  assert.equal(recording.events.length,48);
  for(const role of renodeRoles){
   const actual=provider.batch_report.observations[run].nodes[role];
   assert.equal(provider.batch_report.capture_sha256[run][role],actual.sha256);
   const frames=report.frames.filter(f=>f.run===run&&f.role===role);
   assert.deepEqual(frames.map(({run,captureSha256,...event})=>event),actual.events);
   assert.ok(frames.every(f=>f.captureSha256===actual.sha256));
   const duty=recording.catalog.find(d=>d.clockDomain==='renode.'+role+'.device-uptime'&&d.localId==='duty');
   assert.ok(duty.sourceId.endsWith(actual.sha256));
   assert.deepEqual(signalSeries(recording,signalKey(duty)).points.map(p=>[p.timestamp.timeMs,p.value]),actual.events.map(f=>[f.device_uptime_ms,f.duty]));
  }
  assert.deepEqual(importMeasurementJSON(exportMeasurementJSON(recording)),recording);
  assert.deepEqual(importMeasurementCSV(exportMeasurementCSV(recording)),recording);
  if(process.env.ZARC_RENODE_MEASUREMENT_OUTPUT){
   const output=process.env.ZARC_RENODE_MEASUREMENT_OUTPUT;await mkdir(output,{recursive:true});
   await writeFile(join(output,'renode-'+run+'.json'),exportMeasurementJSON(recording));
   await writeFile(join(output,'renode-'+run+'.csv'),exportMeasurementCSV(recording));
  }
 }
});

test('trigger capture preserves exact pre/post events and does not invent source loss',()=>{
 const capture=createTriggeredCapture({identity,provenance:origin,catalog:[speed,status,other],trigger:{signalKey:signalKey(speed),operator:'rising',threshold:10},preEvents:2,postEvents:2});
 capture.append(signal(0,0,3));capture.append(communication(1,1,'other'));capture.append(signal(2,2,9));
 assert.equal(capture.append(signal(3,3,10)),'triggered');
 assert.equal(capture.append(communication(4,4)),'triggered');assert.equal(capture.append(signal(5,5,11)),'completed');
 const result=capture.exportWindow();assert.equal(result.triggerSequence,3);assert.equal(result.omittedBefore,1);assert.equal(result.omittedBeforeSignals,1);assert.equal(result.seen,6);assert.equal(result.postCount,2);
 assert.deepEqual(result.events.map(e=>e.sequence),[1,2,3,4,5]);assert.deepEqual(result.identity,identity);assert.deepEqual(result.provenance,origin);
 assert.equal(result.events[0].timestamp.clockDomain,'other');assert.throws(()=>capture.append(signal(6,6,12)));
 result.events[0].payload.label='changed';assert.equal(capture.exportWindow().events[0].payload.label,'Fixture observation only');
});
test('trigger crossing refuses bad quality gaps, foreign sessions and invalid windows',()=>{
 const config={identity,provenance:origin,catalog:[speed],trigger:{signalKey:signalKey(speed),operator:'rising',threshold:10},preEvents:0,postEvents:0};
 assert.throws(()=>createTriggeredCapture({...config,preEvents:10000}));
 assert.throws(()=>createTriggeredCapture({...config,trigger:{...config.trigger,threshold:91}}));
 const capture=createTriggeredCapture(config);
 capture.append(signal(0,0,5));capture.append(signal(1,1,null,{quality:'invalid'}));
 assert.equal(capture.append(signal(2,2,12)),'armed');
 assert.throws(()=>capture.append(signal(3,3,3,{identity:{...identity,sessionId:'foreign'}})));
 capture.append(signal(3,3,3));assert.equal(capture.append(signal(4,4,10)),'completed');
 assert.deepEqual(capture.exportWindow().events.map(e=>e.sequence),[4]);
 assert.equal(capture.exportWindow().omittedBefore,4);
});
test('trigger capture distinguishes incomplete and not-triggered windows',()=>{
 const config={identity,provenance:origin,catalog:[speed],trigger:{signalKey:signalKey(speed),operator:'at-or-above',threshold:10},preEvents:1,postEvents:2};
 const a=createTriggeredCapture(config);a.append(signal(0,0,3));assert.equal(a.finish(),'not-triggered');assert.equal(a.exportWindow().triggerSequence,null);assert.throws(()=>a.append(signal(1,1,11)));
 const b=createTriggeredCapture(config);b.append(signal(0,0,11));b.append(signal(1,1,12));assert.equal(b.finish(),'incomplete');assert.equal(b.exportWindow().postCount,1);
 const falling=createTriggeredCapture({...config,trigger:{...config.trigger,operator:'falling'},postEvents:0});falling.append(signal(0,0,11));assert.equal(falling.append(signal(1,1,10)),'completed');
 const below=createTriggeredCapture({...config,trigger:{...config.trigger,operator:'at-or-below'},postEvents:0});assert.equal(below.append(signal(0,0,10)),'completed');
});
test('measurement statistics are quality-aware, retention-aware and bounded',()=>{
 const s=session({capacity:3});s.append(signal(0,0,8));s.append(signal(1,1,3));s.append(signal(2,2,4));s.append(signal(3,3,null,{quality:'stale'}));
 const result=measurementStatistics(s.export(),signalKey(speed));
 assert.equal(result.recordingDroppedEvents,1);assert.equal(result.recordingDroppedSignalSamples,1);assert.equal(result.validSamples,2);assert.equal(result.retainedSamples,3);
 assert.equal(result.qualityCounts.stale,1);assert.equal(result.min,3);assert.equal(result.max,4);assert.equal(result.mean,3.5);assert.equal(result.populationStdDev,.5);assert.ok(Math.abs(result.rms-Math.sqrt(12.5))<1e-12);
 assert.deepEqual(result.identity,identity);assert.equal(measurementStatistics(s.export(),signalKey(other)).mean,null);assert.throws(()=>measurementStatistics(s.export(),signalKey(status)));
 const wide={...speed,min:null,max:null};const huge=session({catalog:[wide]});huge.append(signal(0,0,Number.MAX_VALUE));huge.append(signal(1,1,-Number.MAX_VALUE));
 const stats=measurementStatistics(huge.export(),signalKey(wide));assert.equal(stats.mean,0);assert.equal(stats.rms,Number.MAX_VALUE);assert.equal(stats.populationStdDev,Number.MAX_VALUE);
});

test('trigger window JSON and replay retain selection, identity and original sequence',()=>{
 const capture=createTriggeredCapture({identity,provenance:origin,catalog:[speed],trigger:{signalKey:signalKey(speed),operator:'rising',threshold:10},preEvents:1,postEvents:1});
 capture.append(signal(0,0,1));capture.append(signal(1,1,5));capture.append(signal(2,2,10));capture.append(signal(3,3,11));
 const w=capture.exportWindow(),json=exportTriggerWindowJSON(w);assert.deepEqual(importTriggerWindowJSON(json),w);
 const replay=replayTriggerWindow(w);assert.equal(replay.omittedBefore,1);assert.equal(replay.triggerSequence,2);assert.equal(replay.state,'completed');
 const read=()=>[replay.next(),replay.next(),replay.next(),replay.next()];const first=read();assert.deepEqual(first.map(e=>e?.sequence??null),[1,2,3,null]);replay.reset();assert.deepEqual(read(),first);
 assert.throws(()=>importMeasurementJSON(json));
 for(const bad of [{...w,seen:5},{...w,omittedBeforeSignals:2},{...w,postCount:0},{...w,state:'incomplete'},{...w,triggerSequence:1},{...w,events:w.events.map((e,i)=>i===1?{...e,identity:{...e.identity,sessionId:'foreign'}}:e)},{...w,events:w.events.map((e,i)=>i===0?{...e,payload:{...e.payload,value:11}}:e)}]){
  assert.throws(()=>importTriggerWindowJSON(JSON.stringify(bad)));
 }
});
test('trigger window accepts deliberately omitted edge prefix and closed partial capture',()=>{
 const config={identity,provenance:origin,catalog:[speed],trigger:{signalKey:signalKey(speed),operator:'rising',threshold:10},preEvents:0,postEvents:2};
 const c=createTriggeredCapture(config);c.append(signal(0,0,1));c.append(signal(1,1,10));c.finish();
 const w=importTriggerWindowJSON(exportTriggerWindowJSON(c.exportWindow()));assert.equal(w.state,'incomplete');assert.equal(w.omittedBefore,1);assert.equal(w.events[0].sequence,1);
 const a=createTriggeredCapture({...config,preEvents:2});a.append(signal(0,0,1));a.finish();assert.equal(importTriggerWindowJSON(exportTriggerWindowJSON(a.exportWindow())).state,'not-triggered');
});

test('actual reference adapter captures a threshold crossing without interrupting ordinary acquisition',()=>{
 const engine=createReferenceSimulation(),id={...identity,providerId:REFERENCE_DESCRIPTOR.id};
 const initial=engine.snapshot(),definition=createReferenceMeasurement(id,initial).export().catalog.find(d=>d.localId==='speed');
 const key=signalKey(definition),config={trigger:{signalKey:key,operator:'rising',threshold:.01},preEvents:64,postEvents:2};
 const adapter=createReferenceMeasurement(id,initial,{capacity:1200,triggerCapture:config});
 assert.equal(adapter.triggerWindow().state,'armed');
 engine.start();const frame=engine.step({throttle:1});adapter.appendSnapshot(frame);
 const window=adapter.triggerWindow();
 assert.equal(window.state,'completed');assert.equal(window.postCount,2);assert.equal(window.identity.mode,'synthetic');
 assert.equal(window.provenance.providerVersion,REFERENCE_DESCRIPTOR.version);
 const trigger=window.events.find(e=>e.sequence===window.triggerSequence);
 assert.equal(trigger.payload.signalKey,key);assert.equal(trigger.payload.value,frame.model.vehicle.speed);assert.equal(trigger.timestamp.timeMs,frame.clock.elapsedMs);
 const second=engine.step({throttle:1});adapter.appendSnapshot(second);
 assert.deepEqual(adapter.triggerWindow(),window);assert.ok(adapter.export().events.at(-1).sequence>window.events.at(-1).sequence);
 assert.deepEqual(importTriggerWindowJSON(exportTriggerWindowJSON(window)),window);
 engine.stop();engine.reset();assert.throws(()=>adapter.appendSnapshot(engine.snapshot()));assert.deepEqual(adapter.triggerWindow(),window);engine.close();
});
test('reference trigger can end early without ending the underlying measurement session',()=>{
 const engine=createReferenceSimulation(),id={...identity,providerId:REFERENCE_DESCRIPTOR.id},initial=engine.snapshot();
 const key=signalKey(createReferenceMeasurement(id,initial).export().catalog.find(d=>d.localId==='speed'));
 const adapter=createReferenceMeasurement(id,initial,{triggerCapture:{trigger:{signalKey:key,operator:'rising',threshold:90},preEvents:2,postEvents:2}});
 assert.equal(adapter.finishTrigger(),'not-triggered');const closed=adapter.triggerWindow();
 engine.start();adapter.appendSnapshot(engine.step({throttle:1}));assert.deepEqual(adapter.triggerWindow(),closed);
 assert.ok(adapter.export().events.length>closed.events.length);engine.close();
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

test('runtime measurement views keep repeated Renode runs and device clocks separate',()=>{
 const p=renodeFixture(),id=renodeIdentity('operation'),views=runtimeMeasurementViews(id,p,'1.0.0');
 assert.deepEqual(views.map(v=>v.run),['a','b']);
 assert.notEqual(views[0].record.identity.sessionId,views[1].record.identity.sessionId);
 for(const view of views){
  assert.equal(view.record.events.length,48);assert.equal(view.clocks.length,4);
  for(const clock of view.clocks)assert.equal(clock.nowMs,Math.max(...view.record.events.filter(e=>e.timestamp.clockDomain===clock.clockDomain).map(e=>e.timestamp.timeMs)));
  assert.deepEqual(importMeasurementJSON(exportMeasurementJSON(view.record)),view.record);
  assert.deepEqual(importMeasurementCSV(exportMeasurementCSV(view.record)),view.record);
 }
 assert.equal(views[0].clocks.find(c=>c.clockDomain==='renode.body.device-uptime').nowMs,650);
 assert.equal(views[1].clocks.find(c=>c.clockDomain==='renode.body.device-uptime').nowMs,653);
 const recorded=runtimeMeasurementViews(renodeIdentity('operation',true),renodeFixture(true),'1.0.0');
 assert.equal(recorded.length,1);assert.equal(recorded[0].run,'recorded');
 assert.ok(recorded[0].record.events.every(e=>e.payload.quality==='unverified'));
 assert.throws(()=>runtimeMeasurementViews(id,renodeFixture(true),'1.0.0'),/provider mismatch/);
 const bad=structuredClone(p);bad.frames.pop();
 assert.throws(()=>runtimeMeasurementViews(id,bad,'1.0.0'));
 assert.deepEqual(runtimeMeasurementViews({...id,providerId:'native-service',mode:'native-host'},{profile:'native-service',mode:'native-host'},'1.0.0'),[]);
});


// Explicit synthetic upstream-format fixture: no native run is claimed.
function p01CampaignFixture(count=2){
 const roles=['front','rear','body','power','hpc'];
 const captures=Object.fromEntries(['hpc-evidence/hpc-uart.log','hpc-evidence/plant-hpc-uart.log','hpc-evidence/renode-console.log','hpc-evidence/plant-console.log','plant-evidence/hpc/grants.jsonl',...roles.slice(0,4).map(r=>'plant-evidence/hpc/'+r+'.uart')].map(p=>[p,'c'.repeat(64)]));
 const nodes=Object.fromEntries(roles.map(r=>[r,{capture:'AVAILABLE',boot_marker_observed:true}]));
 const frames=[],logical=[],endpoints=[];
 for(let sequence=1;sequence<=count;sequence++){
  const front={adc:100,demand:1,output:1,seq:sequence},rear={adc:200,demand:0,output:0,seq:sequence};
  const inputs={front:{model_adc_input_uv:1000},rear:{model_adc_input_uv:2000}},end_ms=sequence*1000;
  const edge=(demand)=>({demand,epoch:1,tx_seq:sequence,matched_zone_rx_seq:sequence});
  frames.push({sequence,end_ms,inputs,outputs:{front,rear,body:edge(1),power:edge(0),hpc:{grant_observed:true,front_seq:sequence,rear_seq:sequence,bits:1}}});
  logical.push({sequence,end_ms,inputs,hpc_bits:1,outputs:{front:{adc:100,demand:1,output:1},rear:{adc:200,demand:0,output:0}},edge_demands:{body:1,power:0}});
  for(const [zone,source,value] of [['front','body',1],['rear','power',0]])endpoints.push({sequence,logical_ms:end_ms,source,destination:zone,signal:'native demand',value,declared_protocol:'CAN FD',network:zone+'bus',hop:0,route:source+'-to-'+zone,actual_transport:'matched native CAN send/receive UART records',verification:'MATCHED_ENDPOINTS',epoch:1,tx_seq:sequence,rx_seq:sequence});
 }
 return {schema:'zarc.studio-p01-demo/1',source_commit:'a'.repeat(40),run_id:'b'.repeat(32),state:'COMPLETED',native_execution:'PASS_SCOPED',network_cleanup:'LOOPBACK_ONLY',acceptance:'NOT RUN',physical_timing:'NOT ASSERTED',source_authentication:'NOT VERIFIED',scenario:'P01_NETWORK_AND_CONFIGURED_DEMAND',scenario_sha256:'d'.repeat(64),
 observations:{captures,nodes,frame_count:count,logical_observations:logical,projection:{schema:'zarc.reference-studio/1',quality:'NATIVE_CAPTURE_MATCHED',transport_mode:'P01_NATIVE_UART_AND_PLANT_GRANTS',reverse_authority:false,acceptance:'NOT RUN',target_execution:'NOT CLAIMED',wire_execution:'NOT RUN',frames,steps:count,delivery:{capture_nodes:nodes},topology_basis:'P01_DECLARED_FIXTURE_NOT_WIRE_OBSERVATIONS',topology:{networks:[{id:'frontbus',protocol:'CAN FD',members:['front','body']},{id:'rearbus',protocol:'CAN FD',members:['rear','power']},{id:'p01switch',protocol:'Ethernet',members:['front','rear','hpc']}]},communication:{report:{schema:'zarc.p01-native-endpoint-observations/1',provider_campaign:'MATCHED_SELECTED_GRANTS',cross_clock_synchronization:'NOT ASSERTED',wire_execution:'NOT RUN',acceptance:'NOT RUN',observations:endpoints}}}}};
}
const p01Bytes=report=>new TextEncoder().encode(JSON.stringify(report));
const p01Options=bytes=>({expectedSourceRevision:'a'.repeat(40),expectedSha256:createHash('sha256').update(bytes).digest('hex'),subtle:webcrypto.subtle});
test('retained P01 replay admits full grant population with exact byte pin and unverified provenance',async()=>{
 const report=p01CampaignFixture(3600),bytes=p01Bytes(report),options=p01Options(bytes),value=await importP01Campaign(bytes,options);
 assert.equal(value.frames.length,3600);assert.equal(value.frames.at(-1).end_ms,3600000);
 assert.equal(value.quality,'unverified');assert.equal(value.rawCaptureVerification,'NOT RUN');assert.equal(value.sourceAuthentication,'NOT VERIFIED');
 assert.equal(value.acceptance,'NOT RUN');assert.equal(value.artifactSha256,options.expectedSha256);
 assert.deepEqual(value.frames[0],report.observations.projection.frames[0]);
 assert.equal(value.frames[0].inputs.front.model_adc_input_uv,1000);
 assert.equal(value.frames[0].outputs.front.adc,100);
 await assert.rejects(importP01Campaign(bytes,{...options,expectedSha256:'0'.repeat(64)}),/digest mismatch/);
 await assert.rejects(importP01Campaign(bytes,{...options,expectedSourceRevision:'f'.repeat(40)}),/identity/);
});
test('P01 replay rejects contradictory grants, endpoint and retained report inventories even with matching byte pins',async()=>{
 const cases=[
  [p=>p.state='CANCELLED',/identity/],
  [p=>p.acceptance='PASS',/identity/],
  [p=>p.observations.frame_count=1,/frame inventory/],
  [p=>p.observations.projection.frames[1].end_ms=1000,/application grant/],
  [p=>p.observations.projection.frames[1].outputs.front.seq=1,/native zone/],
  [p=>p.observations.projection.frames[0].outputs.body.demand=0,/CAN endpoint/],
  [p=>p.observations.projection.frames[0].outputs.hpc.bits=3,/HPC report/],
  [p=>p.observations.logical_observations[0].edge_demands.body=0,/Logical observation/],
  [p=>p.observations.projection.communication.report.observations[0].value=0,/Endpoint report/],
  [p=>delete p.observations.captures['plant-evidence/hpc/front.uart'],/capture digest/],
  [p=>p.observations.nodes.body.boot_marker_observed=false,/boot marker/],
  [p=>p.observations.projection.topology.networks[0].members.push('hpc'),/topology/],
  [p=>p.observations.projection.reverse_authority=true,/projection/]
 ];
 for(const [change,reason] of cases){
  const report=p01CampaignFixture();change(report);const bytes=p01Bytes(report);
  await assert.rejects(importP01Campaign(bytes,p01Options(bytes)),reason);
 }
});


function nativeP01MeasurementFixture(count=2){
 const frames=[];
 for(let sequence=1;sequence<=count;sequence++){
  const f={sequence,logical_ms:sequence*1000,clockBasis:'application-logical-grant',projectSha256:'d'.repeat(64),campaignSha256:'e'.repeat(64)};
  for(const [zone,edge,adc,output] of [['front','body',100,1],['rear','power',200,0]]){
   Object.assign(f,{[zone+'_adc']:adc,[zone+'_demand']:output,[zone+'_output']:output,[zone+'_seq']:sequence,[zone+'_model_input_uv']:adc*100,
    [edge+'_demand']:output,[edge+'_epoch']:1,[edge+'_tx_seq']:sequence,[edge+'_matched_zone_rx_seq']:sequence});
  }
  Object.assign(f,{hpc_grant_observed:true,hpc_front_seq:sequence,hpc_rear_seq:sequence,hpc_bits:1});
  frames.push(f);
 }
 return {version:1,profile:'p01-native',mode:'emulated',origin:'fresh-native-p01-campaign',sourceRevision:'a'.repeat(40),
  studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),acceptance:'NOT RUN',frames,omissionReason:null};
}
test('completed native P01 report becomes a bounded logical-grant measurement and endpoint recording',()=>{
 const id={...identity,providerId:'p01-native',mode:'emulated'},report=nativeP01MeasurementFixture(32);
 const [view]=runtimeMeasurementViews(id,report,'1.0.0'),r=view.record;
 assert.equal(view.run,'p01');assert.deepEqual(view.clocks,[{clockDomain:'p01.application-grant',nowMs:32000}]);
 assert.equal(r.catalog.length,19);assert.equal(r.events.length,672);assert.equal(r.dropped,0);
 assert.equal(r.provenance.artifactSha256,report.providerSha256);assert.equal(r.provenance.sourceRevision,report.sourceRevision);
 assert.match(r.provenance.origin,new RegExp(report.frames[0].projectSha256));assert.match(r.provenance.origin,new RegExp(report.frames[0].campaignSha256));
 assert.equal(r.catalog.some(d=>d.localId.includes('model')),false);
 const front=r.catalog.find(d=>d.sourceId==='p01.front.application-grant'&&d.localId==='adc');
 assert.deepEqual(r.events.filter(e=>e.payload.signalKey===signalKey(front)).map(e=>e.payload.value),Array(32).fill(100));
 assert.equal(r.events.filter(e=>e.type==='diagnostic'&&e.payload.sender==='body'&&e.payload.receiver==='front').length,32);
 assert.equal(r.events.filter(e=>e.type==='diagnostic'&&e.payload.channel==='rearbus').length,32);
 assert.ok(r.events.every(e=>e.timestamp.clockDomain==='p01.application-grant'));
 assert.deepEqual(importMeasurementJSON(exportMeasurementJSON(r)),r);
 assert.deepEqual(importMeasurementCSV(exportMeasurementCSV(r)),r);
});
test('native P01 measurement refuses incompatible provenance, mixed pins and contradictory grants',()=>{
 const id={...identity,providerId:'p01-native',mode:'emulated'};
 for(const change of [r=>r.acceptance='PASS',r=>r.origin='recorded-replay',r=>r.frames[1].projectSha256='f'.repeat(64),
  r=>r.frames[1].campaignSha256='f'.repeat(64),r=>r.frames[1].logical_ms=1000,r=>r.frames[0].hpc_bits=0,
  r=>r.frames[0].body_demand=0,r=>r.frames[1].front_seq=1,r=>r.frames[0].rear_model_input_uv=-1,
  r=>r.frames[0].front_adc=65536,r=>r.frames[0].hpc_grant_observed=false,r=>r.frames[0].extra=0,r=>r.frames=[]]){
  const report=nativeP01MeasurementFixture();change(report);
  assert.throws(()=>importP01NativeMeasurement(id,report,'1.0.0'));
 }
 assert.throws(()=>importP01NativeMeasurement({...id,mode:'recorded'},nativeP01MeasurementFixture(),'1.0.0'));
 assert.throws(()=>importP01NativeMeasurement(id,nativeP01MeasurementFixture(33),'1.0.0'));
});


// Actual composition-root handlers with a fixture renderer; this is not GPU
// or native execution. The same admitted P01 report is used by measurement.
// The architecture below is the composition-root's loaded project: the twin
// structure must be read from it, never from a constant.
const p01TwinProject={version:1,name:'P01 twin architecture',kind:'EV',architecture:'zonal',parameters:{mass:1850,drag:.29,traction:4.1},
 ecus:[{id:'front',name:'Front controller',xyz:[1.35,.8,-.52],cpu:20,cost:120,enabled:true,capabilities:['simulation']},
  {id:'rear',name:'Rear controller',xyz:[-1.35,.8,.52],cpu:20,cost:120,enabled:true,capabilities:['simulation']},
  {id:'body',name:'Body controller',xyz:[.8,.72,.72],cpu:20,cost:120,enabled:true,capabilities:['simulation']},
  {id:'power',name:'Power controller',xyz:[-.8,.72,-.72],cpu:20,cost:120,enabled:true,capabilities:['simulation']},
  {id:'hpc',name:'HPC',xyz:[0,1.05,0],cpu:20,cost:120,enabled:true,capabilities:['simulation']}],
 services:[{id:'motion',name:'Motion coordinator',signal:'speed',unit:'m/s',cpu:2,ecu:'front',version:'1.0.0',requires:[]},
  {id:'pose',name:'Position model',signal:'position',unit:'m',cpu:1,ecu:'hpc',version:'1.0.0',requires:['motion']}],
 links:[{from:'body',to:'front',kind:'network'},{from:'power',to:'rear',kind:'network'},{from:'front',to:'hpc',kind:'network'},{from:'rear',to:'hpc',kind:'network'}],packages:[]};
test('completed P01 3D presentation follows selected grants and disposes stale renderer',async()=>{
 const source=await readFile(new URL('../studio/runtime.mjs',import.meta.url),'utf8');
 const start=source.indexOf('let twinRenderer=null'),end=source.indexOf('function clearMeasurements(',start);
 assert.ok(start>=0&&end>start);
 // The retained composition root builds the role panel with real DOM calls, so the
 // stub nodes carry the few methods that slice uses. Text is read back from the
 // rendered children because the grant lines are now elements, not one string.
 const node=()=>({value:'1',hidden:true,textContent:'',disabled:true,children:[],append(...kids){this.children.push(...kids)},replaceChildren(...kids){this.children=kids;this.textContent=''},after(){},contains(target){return this.children.includes(target)},querySelectorAll(){return[]},setAttribute(){},focus(){}});
 const rendered=n=>[n.textContent,...n.children.map(rendered)].join(' ');
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 const documentStub={createElement:node,activeElement:null};
 let calls=[],disposed=0,syncedModel=null,make=async()=>({backend:'fixture',setFlows(v){calls.push(['flows',v])},sync(p){syncedModel=p;calls.push(['topology',p.ecus.length])},motion(v){calls.push(['motion',v])},setView(){},stats(){return{}},indicateNativeGrant(v){calls.push(['indicate',v])},dispose(){disposed++}});
 const api=new Function('$','document','notify','measurements','makeRenderer','inspectArchitecture','nativeArchitecture',source.slice(start,end)+'\nreturn {clearTwin,showTwin,renderTwin};')($,documentStub,()=>{},[],(...args)=>make(...args),inspectArchitecture,()=>structuredClone(p01TwinProject));
 const report=nativeP01MeasurementFixture(2);
 api.clearTwin();assert.equal($('nativeTwinPanel').hidden,true);
 api.showTwin(report.frames);assert.equal($('nativeTwinFrame').value,'2');
 await $('nativeTwinOpen').onclick();
 assert.deepEqual(calls.slice(0,3),[['flows',false],['topology',5],['motion',null]]);
 // The renderer receives the loaded project topology, not a constant: ECU identity,
 // anchor position, declared links and hosted services all come from p01TwinProject.
 assert.equal(syncedModel.kind,'EV');
 assert.deepEqual(syncedModel.ecus.map(e=>e.id),['body','front','hpc','power','rear']);
 assert.deepEqual(syncedModel.ecus.find(e=>e.id==='front').xyz,[1.35,.8,-.52]);
 assert.deepEqual(syncedModel.links.map(l=>[l.from,l.to,l.kind]),[['body','front','network'],['front','hpc','network'],['power','rear','network'],['rear','hpc','network']]);
 assert.deepEqual(syncedModel.services.map(s=>[s.id,s.ecu]),[['motion','front'],['pose','hpc']]);
 assert.match(rendered($('nativeTwinValues')),/3D structure from loaded project P01 twin architecture/);
 assert.deepEqual(calls.at(-1),['indicate',{front:1,rear:0,body:1,power:0,hpc:1}]);
 $('nativeTwinFrame').value='1';api.renderTwin();assert.match(rendered($('nativeTwinValues')),/Grant 1 \/ 2/);
 api.clearTwin();assert.equal(disposed,1);assert.equal($('nativeTwinPanel').hidden,true);
 api.showTwin(report.frames);let complete;make=()=>new Promise(resolve=>complete=resolve);
 const pending=$('nativeTwinOpen').onclick();api.clearTwin();complete({dispose(){disposed++}});await pending;
 assert.equal(disposed,2);assert.equal($('nativeTwinPanel').hidden,true);
});

test('statistics and series preserve the same validated snapshot and refuse invalid recordings',()=>{
 const s=session({capacity:3});s.append(signal(0,0,3));s.append(signal(1,1,7));s.append(signal(2,2,null,{quality:'missing'}));
 const record=s.export(),before=JSON.stringify(record),key=signalKey(speed);
 const series=signalSeries(record,key),stats=measurementStatistics(record,key);
 assert.deepEqual(stats.definition,series.definition);assert.deepEqual(stats.provenance,series.provenance);
 assert.equal(stats.retainedSamples,series.points.length);assert.equal(stats.mean,5);assert.equal(stats.qualityCounts.missing,1);
 stats.definition.localId='changed';series.points[0].value=99;
 assert.equal(JSON.stringify(record),before);
 const invalid=JSON.parse(before);invalid.events[1].sequence=0;
 assert.throws(()=>measurementStatistics(invalid,key));assert.throws(()=>signalSeries(invalid,key));
 assert.throws(()=>measurementStatistics(record,'unknown'));assert.throws(()=>signalSeries(record,'unknown'));
});


test('circular retention preserves sequence, evicted signal count and latest observations across many wraps',()=>{
 for(const capacity of [1,3,10]){
  const s=session({capacity});const events=[];
  for(let i=0;i<53;i++){
   const e=i%3===0?communication(i,i):signal(i,i,i);
   events.push(e);s.append(e);
   const r=s.export(),dropped=Math.max(0,events.length-capacity);
   assert.deepEqual(r.events,events.slice(dropped));
   assert.equal(r.dropped,dropped);
   assert.equal(r.droppedSignals,events.slice(0,dropped).filter(e=>e.type==='signal').length);
   const latest=events.filter(e=>e.type==='signal').at(-1);
   const row=s.monitor({clockDomain:'simulation',nowMs:i})[0];
   assert.equal(row.sequence,latest?.sequence??null);
   assert.equal(row.retained,Boolean(latest&&latest.sequence>=dropped));
   if(r.events.length)r.events[0].payload.quality='invalid';
   assert.deepEqual(s.export().events,events.slice(dropped));
  }
  const r=s.export();assert.deepEqual(importMeasurementJSON(exportMeasurementJSON(r)),r);
 }
});


test('indexed replay matches full prefix across clock domains, seeks and bounded event tails',()=>{
 const s=session({capacity:100});
 for(let i=0;i<60;i++)s.append(i%4===0?communication(i,i,'other'):i%4===1?signal(i,i,i,{clockDomain:'other',key:signalKey(other)}):signal(i,i,i));
 const r=s.export(),p=playback(r);
 for(const position of [0,1,59,60,14,2,60,0]){
  p.seek(position);
  for(const clockDomain of ['simulation','other','absent']){
   const prefix=r.events.slice(0,position).filter(e=>e.timestamp.clockDomain===clockDomain);
   const nowMs=prefix.at(-1)?.timestamp.timeMs??0;
   assert.equal(p.clockTime(clockDomain),nowMs);
   const full=p.inspect({clockDomain,nowMs}),tail=p.inspect({clockDomain,nowMs,eventLimit:3});
   assert.deepEqual(full.events,prefix);assert.deepEqual(tail.events,prefix.slice(-3));assert.deepEqual(tail.rows,full.rows);
   assert.deepEqual(p.inspect({clockDomain,nowMs,eventLimit:0}).events,[]);
   for(const row of full.rows){const latest=prefix.filter(e=>e.type==='signal'&&e.payload.signalKey===signalKey(row.definition)).at(-1);assert.equal(row.sequence,latest?.sequence??null);}
   if(nowMs>0)assert.throws(()=>p.inspect({clockDomain,nowMs:nowMs-1,eventLimit:0}),/predates/);
  }
 }
 assert.throws(()=>p.inspect({clockDomain:'simulation',nowMs:0,eventLimit:-1}),/limit/);
});
