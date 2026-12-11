/* SPDX-License-Identifier: MIT */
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
