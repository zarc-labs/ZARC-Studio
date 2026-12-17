/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,truncateSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {MeasurementSession,signalKey,exportMeasurementJSON,exportMeasurementCSV,importMeasurementCSV} from '../lab/measurement.mjs';
import {inspect,readRecording} from '../tools/measurement-inspect.mjs';

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic CLI test fixture; no native execution'};
const definition={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-1',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:10};
const key=signalKey(definition);
function record(id='run-1',offset=0,capacity=3,eventClock='other'){
 const who={...identity,sessionId:id};
 const s=new MeasurementSession({identity:who,provenance,catalog:[definition],capacity});
 const append=(sequence,timeMs,type,payload,clockDomain='simulation')=>s.append({version:1,identity:who,sequence,timestamp:{clockDomain,timeMs},type,payload});
 const sample=(sequence,timeMs,value,quality='valid')=>append(sequence,timeMs,'signal',{schema:'zarc-studio.measurement/1',signalKey:key,quality,value});
 sample(0,0,1+offset);sample(1,10,2+offset);
 append(2,3,'diagnostic',{schema:'zarc-studio.observed-event/1',kind:'communication',sourceId:'ecu-1',eventId:'message-1',quality:'valid',sender:'ecu-1',receiver:'ecu-2',channel:'virtual-link',label:'Fixture observation only'},eventClock);
 sample(3,20,null,'unavailable');
 return s.export();
}
const cli=fileURLToPath(new URL('../tools/measurement-inspect.mjs',import.meta.url));
const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
test('summary preserves retained loss, identity, quality and separate clock domains',()=>{
 const r=record(),data=JSON.parse(inspect(['summary','fixture.json'],()=>r));
 assert.equal(data.retained,3);assert.equal(data.dropped,1);assert.equal(data.droppedSignals,1);
 assert.equal(data.firstSequence,1);assert.equal(data.lastSequence,3);
 assert.deepEqual(data.identity,identity);assert.deepEqual(data.provenance,provenance);
 assert.deepEqual(data.clocks,[{clockDomain:'simulation',firstTimeMs:10,lastTimeMs:20,count:2},{clockDomain:'other',firstTimeMs:3,lastTimeMs:3,count:1}]);
 assert.deepEqual(data.quality,{valid:2,unavailable:1});assert.equal(data.catalog[0].key,key);
 assert.match(data.interpretation,/not live execution/);
});
test('series, filtered timeline, explicit comparison and cross-clock refusal',()=>{
 const a=record(),b=record('run-2',1),read=p=>p==='b.json'?b:a;
 const series=JSON.parse(inspect(['series','a.json',key],read));
 assert.deepEqual(series.points.map(p=>p.value),[2,null]);
 assert.deepEqual(series.retention,{capacity:3,retained:3,dropped:1,droppedSignals:1,firstSequence:1,lastSequence:3});
 const timeline=JSON.parse(inspect(['timeline','a.json','other','communication'],read));
 assert.equal(timeline.events[0].event.sequence,2);assert.equal(timeline.dropped,1);assert.deepEqual(timeline.retention,series.retention);
 assert.throws(()=>inspect(['correlate','a.json',key,'2','100'],read));
 assert.throws(()=>inspect(['correlate','a.json',key,'-1','10'],read));
 assert.throws(()=>inspect(['compare','a.json','b.json',key],read));
 const comparison=JSON.parse(inspect(['compare','a.json','b.json',key,'--aligned'],read));
 assert.deepEqual(comparison.rows.map(r=>r.delta),[1,null]);
 assert.equal(comparison.left.identity.sessionId,'run-1');assert.equal(comparison.right.identity.sessionId,'run-2');
 assert.deepEqual(comparison.left.retention,series.retention);
 assert.deepEqual(comparison.right.retention,series.retention);
});
test('real CLI reads both exchange formats, converts without data loss and fails closed',()=>{
 const dir=mkdtempSync(join(tmpdir(),'zarc-measurement-inspect-'));
 try{
  const json=join(dir,'record.json'),csv=join(dir,'record.csv'),bad=join(dir,'invalid.json'),huge=join(dir,'huge.json');
  const r=record();writeFileSync(json,exportMeasurementJSON(r));writeFileSync(csv,exportMeasurementCSV(r));
  assert.deepEqual(readRecording(json),r);assert.deepEqual(readRecording(csv),r);
  const summary=run('summary',json);assert.equal(summary.status,0,summary.stderr);assert.equal(JSON.parse(summary.stdout).dropped,1);
  const out=run('convert',json,'csv');assert.equal(out.status,0,out.stderr);assert.deepEqual(importMeasurementCSV(out.stdout),r);
  const back=run('convert',csv,'json');assert.equal(back.status,0,back.stderr);assert.deepEqual(JSON.parse(back.stdout),r);
  writeFileSync(bad,Buffer.from([0xff]));const invalid=run('summary',bad);
  assert.equal(invalid.status,1);assert.equal(invalid.stdout,'');assert.match(invalid.stderr,/inspection failed/);
  writeFileSync(huge,'');truncateSync(huge,16_000_001);
  assert.throws(()=>readRecording(huge),/bounded/);
  assert.throws(()=>readRecording(join(dir,'unsupported.mdf')),/Expected .json or .csv/);
  const missing=run('summary',join(dir,'missing.json'));assert.equal(missing.status,1);assert.equal(missing.stdout,'');
  assert.equal(run('--help').status,0);assert.equal(run('compare',json,csv,key).status,1);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('inspection discloses distinct loss windows and valid correlation retention',()=>{
 const a=record(),b=record('run-2',1,4),read=p=>p==='b.json'?b:a;
 const c=JSON.parse(inspect(['compare','a.json','b.json',key,'--aligned'],read));
 assert.equal(c.left.retention.dropped,1);assert.equal(c.right.retention.dropped,0);
 assert.equal(c.left.retention.droppedSignals,1);assert.equal(c.right.retention.droppedSignals,0);
 assert.equal(c.left.retention.firstSequence,1);assert.equal(c.right.retention.firstSequence,0);
 assert.equal(c.rows[0].left,null);assert.equal(c.rows[0].delta,null);
 // The fixture uses an independent clock by default. Move the diagnostic to
 // the sample domain at a monotonic timestamp to exercise a positive join.
 const r=record();r.events[1].timestamp={clockDomain:'simulation',timeMs:10};
 const joined=JSON.parse(inspect(['correlate','a.json',key,'2','0'],()=>r));
 assert.equal(joined.event.sequence,2);assert.equal(joined.points[0].sequence,1);
 assert.equal(joined.retention.dropped,1);assert.equal(joined.retention.firstSequence,1);
});

test('communication flows preserve direction, source, quality, clock and retained sequence references',()=>{
 const s=new MeasurementSession({identity,provenance,catalog:[definition],capacity:6});
 const append=(sequence,timeMs,clockDomain,sourceId,sender,receiver,channel,quality='valid')=>s.append({version:1,identity,sequence,timestamp:{clockDomain,timeMs},type:'diagnostic',payload:{schema:'zarc-studio.observed-event/1',kind:'communication',sourceId,eventId:'message-'+sequence,quality,sender,receiver,channel,label:'Synthetic observation'}});
 append(0,0,'simulation','observer-1','ecu-a','ecu-b','bus-a');
 append(1,1,'simulation','observer-1','ecu-a','ecu-b','bus-a');
 append(2,2,'simulation','observer-1','ecu-a','ecu-b','bus-a','unverified');
 append(3,3,'simulation','observer-1','ecu-b','ecu-a','bus-a');
 append(4,4,'simulation','observer-2','ecu-a','ecu-b','bus-a');
 append(5,1,'other','observer-1','ecu-a','ecu-b','bus-a');
 append(6,5,'simulation','observer-1','ecu-a','ecu-b','bus-b','invalid');
 const r=s.export(),read=()=>r;
 const data=JSON.parse(inspect(['flows','fixture.json','simulation'],read));
 assert.deepEqual(data.identity,identity);assert.deepEqual(data.provenance,provenance);
 assert.equal(data.observedEvents,5);assert.equal(data.flows.length,4);
 assert.deepEqual(data.retention,{capacity:6,retained:6,dropped:1,firstSequence:1,lastSequence:6,droppedSignals:0});
 assert.deepEqual(data.flows[0],{sourceId:'observer-1',sender:'ecu-a',receiver:'ecu-b',channel:'bus-a',observations:2,quality:{valid:1,unverified:1},firstSequence:1,lastSequence:2,firstTimeMs:1,lastTimeMs:2,sequences:[1,2]});
 assert.deepEqual(data.flows.slice(1).map(f=>[f.sourceId,f.sender,f.receiver,f.channel,f.sequences]),[['observer-1','ecu-b','ecu-a','bus-a',[3]],['observer-2','ecu-a','ecu-b','bus-a',[4]],['observer-1','ecu-a','ecu-b','bus-b',[6]]]);
 assert.deepEqual(data.flows[3].quality,{invalid:1});
 assert.match(data.interpretation,/not packet counts/);
 const other=JSON.parse(inspect(['flows','fixture.json','other'],read));assert.equal(other.observedEvents,1);assert.deepEqual(other.flows[0].sequences,[5]);
 const empty=JSON.parse(inspect(['flows','fixture.json','unknown'],read));assert.deepEqual(empty.flows,[]);assert.equal(empty.observedEvents,0);assert.equal(empty.retention.dropped,1);
 assert.throws(()=>inspect(['flows','fixture.json','bad domain'],read));assert.throws(()=>inspect(['flows','fixture.json'],read));
 const dir=mkdtempSync(join(tmpdir(),'zarc-flow-inspect-'));
 try{
  const path=join(dir,'record.csv');writeFileSync(path,exportMeasurementCSV(r));
  const result=run('flows',path,'simulation');assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(result.stdout),data);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('signal eviction counts are distinct from event eviction and preserved across inspection',()=>{
 const r=record('run-1',0,1),read=()=>r;
 assert.equal(r.dropped,3);assert.equal(r.droppedSignals,2);
 const summary=JSON.parse(inspect(['summary','fixture.json'],read));
 assert.equal(summary.dropped,3);assert.equal(summary.droppedSignals,2);
 const series=JSON.parse(inspect(['series','fixture.json',key],read));
 assert.deepEqual(series.retention,{capacity:1,retained:1,dropped:3,droppedSignals:2,firstSequence:3,lastSequence:3});
 const timeline=JSON.parse(inspect(['timeline','fixture.json','other','communication'],read));
 assert.equal(timeline.events.length,0);assert.deepEqual(timeline.retention,series.retention);
});

test('bounded retained replay is deterministic, clock-preserving and loss-aware',()=>{
 const r=record(),before=JSON.stringify(r),read=()=>r;
 const first=JSON.parse(inspect(['replay','fixture.json','0','2'],read));
 assert.deepEqual(first.identity,identity);assert.deepEqual(first.provenance,provenance);
 assert.deepEqual(first.retention,{capacity:3,retained:3,dropped:1,droppedSignals:1,firstSequence:1,lastSequence:3});
 assert.equal(first.startPosition,0);assert.equal(first.nextPosition,2);assert.equal(first.complete,false);
 assert.deepEqual(first.events,r.events.slice(0,2));assert.deepEqual(first.events.map(e=>e.timestamp.clockDomain),['simulation','other']);
 const tail=JSON.parse(inspect(['replay','fixture.json','2','1000'],read));
 assert.equal(tail.complete,true);assert.equal(tail.nextPosition,3);assert.deepEqual(tail.events,r.events.slice(2));
 const all=JSON.parse(inspect(['replay','fixture.json','0','3'],read));
 assert.deepEqual([...first.events,...tail.events],all.events);assert.deepEqual(all.events,r.events);
 assert.equal(JSON.stringify(r),before);assert.deepEqual(JSON.parse(inspect(['replay','fixture.json','0','2'],read)),first);
 const end=JSON.parse(inspect(['replay','fixture.json','3','1'],read));assert.equal(end.complete,true);assert.deepEqual(end.events,[]);
 const empty=new MeasurementSession({identity,provenance,catalog:[definition],capacity:3}).export();
 const none=JSON.parse(inspect(['replay','fixture.json','0','1'],()=>empty));assert.equal(none.complete,true);assert.equal(none.retention.firstSequence,null);
 for(const args of [['4','1'],['-1','1'],['0','0'],['0','1001'],['0','1.5'],['0','9007199254740992']])assert.throws(()=>inspect(['replay','fixture.json',...args],read));
 const dir=mkdtempSync(join(tmpdir(),'zarc-replay-inspect-'));
 try{
  const path=join(dir,'record.csv');writeFileSync(path,exportMeasurementCSV(r));
  const result=run('replay',path,'0','2');assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(result.stdout),first);
  const invalid=run('replay',path,'4','1');assert.equal(invalid.status,1);assert.equal(invalid.stdout,'');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('message inspection exact filters preserve original envelopes and retention',()=>{
 const r=record(),read=()=>r,cmd=['messages','fixture.json','other'];
 const all=JSON.parse(inspect(cmd,read));
 assert.deepEqual(all.events,[r.events[1]]);assert.equal(all.observedEvents,1);assert.equal(all.matchedEvents,1);
 assert.deepEqual(all.identity,identity);assert.deepEqual(all.provenance,provenance);
 assert.deepEqual(all.retention,{capacity:3,retained:3,dropped:1,droppedSignals:1,firstSequence:1,lastSequence:3});
 const filtered=JSON.parse(inspect([...cmd,'--sender','ecu-1','--receiver','ecu-2','--source','ecu-1','--channel','virtual-link','--event','message-1','--quality','valid'],read));
 assert.deepEqual(filtered.events,all.events);assert.equal(filtered.matchedEvents,1);
 for(const args of [['--sender','ecu-2'],['--event','message'],['--quality','invalid']]){
  const none=JSON.parse(inspect([...cmd,...args],read));assert.equal(none.observedEvents,1);assert.equal(none.matchedEvents,0);assert.deepEqual(none.events,[]);assert.deepEqual(none.retention,all.retention);
 }
 assert.equal(JSON.parse(inspect(['messages','fixture.json','simulation'],read)).observedEvents,0);
 for(const args of [['--sender'],['--unknown','x'],['--quality','bogus'],['--sender',''],['--sender','a','--sender','b'],['--channel','x'.repeat(97)],['--source','--receiver']])assert.throws(()=>inspect([...cmd,...args],read));
 assert.throws(()=>inspect(['messages','fixture.json','bad domain'],read));
 const dir=mkdtempSync(join(tmpdir(),'zarc-message-inspect-'));
 try{
  const path=join(dir,'record.csv');writeFileSync(path,exportMeasurementCSV(r));
  const result=run('messages',path,'other','--sender','ecu-1');assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).events,all.events);
  const bad=run('messages',path,'other','--quality','bogus');assert.equal(bad.status,1);assert.equal(bad.stdout,'');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
