// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Mission,runSuite,runInstalledSuite,AaosDemo,admitAaosTelemetry,MIXED_PRESET,applyMixedPreset,MixedLogView} from '../studio/mission.mjs';
import {LogBuffer,parseCollectorArgs,admitLogSnapshot,collect} from '../tools/ecu-log-collector.mjs';
import {publishLogFile} from '../tools/atomic-log-publication.mjs';
import {parseFloatValue,parseIntValue,validateCommand,parseArgs} from '../core/aaos-commands.mjs';
import {configureBoard,retainNativeCapture,getNativeCapture,clearNativeCapture,retainLiveCapture,getLiveCapture,clearLiveCapture} from '../studio/mission-board.mjs';

test('all demonstration requirements pass and replay deterministically',()=>{
  const results=runSuite();
  assert.equal(results.length,13);
  const aaos=new AaosDemo();aaos.implementation('gateway','VENDOR');aaos.setCentralZarc(true);
  aaos.attachZarc({profile:'p01-native',mode:'native-host',sourceRevision:'a'.repeat(40),studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),operationId:'op-1',frames:[{sequence:1,logical_ms:1000,front_output:1}]});
  aaos.start();aaos.drive(12);aaos.temperature(23);aaos.step();
  assert.equal(aaos.view().implementations.infotainment,'AAOS');
  assert.equal(aaos.view().properties.HEADLIGHTS_STATE,1);
  assert.ok(aaos.view().events.some(e=>e.kind==='zarc-adapter'));
  assert.ok(aaos.view().events.some(e=>e.kind==='ecu-traffic'&&e.sourceFirmware==='VENDOR'));
  assert.throws(()=>aaos.implementation('gateway','ZARC'));aaos.park();aaos.step();aaos.stop();
  const now=Date.now(),frame={schema:'zarc.aaos.telemetry/1',sessionId:'a'.repeat(36),serial:'emulator-5554',
    source:'AAOS_REFERENCE_VHAL_DEBUG',timestampMs:now,writesEnabled:true,ack:null,
    properties:{speed:{value:8,status:'AVAILABLE',area:0},temperatureSet:{value:22,status:'AVAILABLE',area:1},headlights:{value:0,status:'AVAILABLE',area:0}}};
  assert.equal(admitAaosTelemetry(frame,now).properties.speed.value,8);
  assert.throws(()=>admitAaosTelemetry({...frame,serial:'physical-device'},now));
  assert.equal(parseFloatValue('floatValues: [12.5]'),12.5);
  assert.equal(parseFloatValue('failed to read property'),null);
  assert.equal(parseIntValue('int32Values: [1]'),1);
  assert.equal(parseIntValue('int32Values: [-2147483648]'),-2147483648);
  assert.equal(parseIntValue('int32Values: [2147483647]'),2147483647);
  assert.equal(parseIntValue('int32Values: ['+'9'.repeat(400)+']'),null,
    'a dump that cannot be an int32 is a failed read, as it is for the float sibling');
  assert.equal(parseFloatValue('floatValues: ['+'9'.repeat(400)+']'),null);
  assert.equal(parseIntValue('int32Values: [failed to read property]'),null);
  assert.equal(validateCommand({schema:'zarc.aaos.commands/1',sessionId:'s',sequence:1,property:'headlights',value:0.5},'s',0),false);
  assert.equal(validateCommand({schema:'zarc.aaos.commands/1',sessionId:'s',sequence:1,property:'speed',value:8},'s',0),true);
  assert.equal(validateCommand({schema:'zarc.aaos.commands/1',sessionId:'s',sequence:1,property:'speed',value:100},'s',0),false);
  assert.throws(()=>parseArgs(['--serial','physical-device','--dir','x']));
  const installed=new Mission();
  for(const r of runInstalledSuite(installed.lab.assembly))assert.equal(r.status,'PASS',JSON.stringify(r));
  for(const r of results)assert.equal(r.status,'PASS',r.id+': '+(r.error??''));
});
test('delayed frames are not delivered early and faults discard queued frames',()=>{
  const m=new Mission();m.command('start');m.command('tick');
  m.command('delay',{bus:'CAN',ms:500});
  const seq=m.lab.sequence;m.command('tick');
  assert.ok(m.lab.log.some(r=>r.seq>seq&&r.bus==='CAN'&&r.action==='QUEUED'));
  assert.ok(!m.lab.log.some(r=>r.seq>seq&&r.bus==='CAN'&&r.action==='RECEIVE'));
  m.command('bus',{bus:'CAN',enabled:true});m.command('tick',{steps:5});
  assert.ok(m.lab.log.some(r=>r.seq>seq&&r.bus==='CAN'&&r.action==='DROP'));
});
test('replacement and OTA reject unsafe transitions',()=>{
  const candidate=new Mission();candidate.command('start');candidate.command('tick');
  candidate.command('replace',{ecu:'infotainment',vendor:'alternate'});
  for(const r of runInstalledSuite(candidate.lab.assembly))assert.equal(r.status,'PASS',JSON.stringify(r));
  const m=new Mission();m.command('start');m.command('tick');
  assert.throws(()=>m.command('replace',{ecu:'gateway',vendor:'alternate'}));
  assert.throws(()=>m.command('ota-activate'));
  m.command('ota-stage',{version:'2.0.0'});m.command('ota-validate',{passed:false});
  assert.throws(()=>m.command('ota-activate'));
});
test('board pin admission and attachment enforce compatible devices and power state',()=>{
  assert.throws(()=>configureBoard('virtual-gateway',{fan:'fan'},'climate'));
  assert.throws(()=>configureBoard('virtual-body',{temperature:'temperature',fan:'fan'},'configurable',{input:'temperature',output:'fan',gain:Infinity,offset:0}));
  const custom=new Mission();
  custom.command('board-attach',{board:'virtual-body',bindings:{temperature:'temperature',fan:'fan'},program:'configurable',configuration:{input:'temperature',output:'fan',gain:0.1,offset:-2}});
  custom.command('start');custom.command('sensor',{sensor:'temperature',enabled:true,value:25});custom.command('tick');
  assert.equal(custom.lab.boardOutputs.fan,0.5);
  const report={profile:'p01-native',mode:'native-host',sourceRevision:'a'.repeat(40),studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),acceptance:'NOT RUN',frames:[{sequence:1,logical_ms:1000,front_output:1},{sequence:2,logical_ms:2000,front_output:0}]};
  assert.equal(retainNativeCapture(report,'operation-1'),true);
  const native=new Mission();native.command('native-attach',{board:'virtual-body',capture:getNativeCapture()});
  native.command('start');native.command('tick');assert.equal(native.lab.boardOutputs.lamp,1);
  native.command('tick',{steps:10});assert.equal(native.lab.boardOutputs.lamp,0);
  native.command('tick',{steps:10});assert.deepEqual(native.lab.boardOutputs,{});
  assert.deepEqual(native.replay().view(),native.view());
  assert.throws(()=>native.command('native-attach',{board:'virtual-body',capture:getNativeCapture()}));
  clearNativeCapture();assert.equal(getNativeCapture(),null);
  const live={projectInputSha256:'d'.repeat(64),frames:report.frames.slice(0,1)};
  retainLiveCapture(live,'operation-2');
  const streaming=new Mission();streaming.command('native-live-attach',{board:'virtual-body',capture:getLiveCapture()});
  streaming.command('start');streaming.command('tick');assert.equal(streaming.lab.boardOutputs.lamp,1);
  retainLiveCapture({...live,frames:report.frames},'operation-2');
  streaming.command('native-live-update',{capture:getLiveCapture()});streaming.command('tick');
  assert.equal(streaming.lab.boardOutputs.lamp,0);
  assert.throws(()=>streaming.command('native-live-update',{capture:{...getLiveCapture(),operationId:'other'}}));
  streaming.command('native-live-disconnect');streaming.command('tick');assert.deepEqual(streaming.lab.boardOutputs,{});
  assert.deepEqual(streaming.replay().view(),streaming.view());clearLiveCapture();assert.equal(getLiveCapture(),null);
  const m=new Mission();m.command('board-attach',{board:'virtual-body',program:'climate',bindings:{temperature:'temperature',fan:'fan'}});
  m.command('start');m.command('sensor',{sensor:'temperature',enabled:true,value:30});m.command('tick');
  assert.equal(m.lab.boardOutputs.fan,1);
  assert.throws(()=>m.command('board-detach'));
});
test('closed loop responds to sensor input and replay is isolated',()=>{
  const m=new Mission();m.command('start');m.command('tick');m.command('drive');m.command('target',{speed:10});
  m.command('sensor',{sensor:'speed',enabled:true,value:45});m.command('tick');
  assert.equal(m.lab.throttle,0);
  const old=m.replay(2);assert.notEqual(old.lab.mode,'PARKED');assert.notEqual(old.lab,m.lab);
  assert.throws(()=>m.replay(-1));
});

test('mixed preset and observed ECU logs preserve source and reject stale or corrupt data',()=>{
  const aaos=new AaosDemo();applyMixedPreset(aaos);
  assert.equal(MIXED_PRESET.roles.gateway.platform,'LINUX');
  assert.equal(aaos.view().implementations.body,'ZARC');
  aaos.start();assert.throws(()=>applyMixedPreset(aaos));aaos.stop();
  const buffer=new LogBuffer('a'.repeat(36),2),view=new MixedLogView(),now=Date.now();
  buffer.add('AAOS','boot',now);buffer.add('LINUX','gateway',now);
  buffer.add('ZEPHYR','{"event":"body-state","speed":3,"door":0,"fault":0,"lamp":1,"powerState":"ACTIVE"}',now);
  const snapshot=buffer.snapshot(now);admitLogSnapshot(snapshot,now);view.accept(snapshot,now);
  assert.equal(view.view('LINUX').rows.length,1);assert.equal(view.signals().lamp,1);assert.equal(view.gaps,1);
  view.accept(snapshot,now);assert.equal(view.rows.length,2);
  assert.throws(()=>view.accept({...snapshot,rows:[{...snapshot.rows[0],sequence:99}]},now));
  assert.throws(()=>view.accept(snapshot,now+16000));
  assert.throws(()=>parseCollectorArgs(['--dir','out','--aaos-serial','physical-device']));
  assert.equal(parseCollectorArgs(['--dir','out','--aaos-serial','emulator-5554'])['--aaos-serial'],'emulator-5554');
});

test('collector archives real file lines and publishes a live snapshot',async()=>{
  const root=await mkdtemp(join(tmpdir(),'zarc-mixed-')),controller=new AbortController();
  try{
    const linux=join(root,'linux.log'),zephyr=join(root,'zephyr.log'),out=join(root,'capture');
    await writeFile(linux,'linux boot\n');await writeFile(zephyr,'zephyr boot\n');
    const running=collect(parseCollectorArgs(['--dir',out,'--linux-file',linux,'--zephyr-file',zephyr]),controller.signal);
    const deadline=Date.now()+10000;
    while(Date.now()<deadline){
      try{if(JSON.parse(await readFile(join(out,'ecu-logs.json'),'utf8')).sequence===2)break;}catch{}
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    controller.abort();
    const {archive}=await running;
    const rows=(await readFile(archive,'utf8')).trim().split('\n').map(JSON.parse);
    assert.ok(rows.some(r=>r.source==='LINUX'&&r.message==='linux boot'));
    assert.ok(rows.some(r=>r.source==='ZEPHYR'&&r.message==='zephyr boot'));
    const snapshot=JSON.parse(await readFile(join(out,'ecu-logs.json'),'utf8'));
    assert.equal(snapshot.sequence,2);admitLogSnapshot(snapshot);
  }finally{controller.abort();await rm(root,{recursive:true,force:true});}
});

test('snapshot publication retries sharing failures and preserves other errors',async()=>{
  let attempts=0,waits=0;
  await publishLogFile('temporary','destination',{
    move:async()=>{if(++attempts<3)throw Object.assign(Error('sharing'),{code:'EPERM'});},
    sleep:async()=>{waits++;}
  });
  assert.equal(attempts,3);assert.equal(waits,2);
  await assert.rejects(publishLogFile('temporary','destination',{
    move:async()=>{throw Object.assign(Error('missing'),{code:'ENOENT'});},
    sleep:async()=>{throw Error('unexpected retry');}
  }),{code:'ENOENT'});
});


import {analyzeFleet,generateFleetDemo,mountFleetIntelligence} from '../studio/mission.mjs';

test('paired synthetic cohorts expose staged improvement and unchanged control',()=>{
  const base=analyzeFleet(generateFleetDemo(100,false),{fault:'signal-timeout'});
  const fix=analyzeFleet(generateFleetDemo(100,true),{fault:'signal-timeout'});
  assert.equal(base.vehicles,100);
  assert.equal(base.comparisons.length,2);
  assert.equal(fix.comparisons.find(c=>c.hardware==='zone-a').delta,-0.1);
  assert.equal(fix.comparisons.find(c=>c.hardware==='zone-b').delta,0);
  assert.deepEqual(base,analyzeFleet(generateFleetDemo(100,false),{fault:'signal-timeout'}));
});
test('missing observations and small samples cannot approve a candidate',()=>{
  const rows=generateFleetDemo(20,true);rows[0].observed=false;
  const r=analyzeFleet(rows,{fault:'signal-timeout'});
  assert.equal(r.missing,1);
  assert.equal(r.comparisons.find(c=>c.hardware==='zone-a').verdict,'INSUFFICIENT_DATA');
  assert.equal(r.comparisons.find(c=>c.hardware==='zone-b').verdict,'WITHIN_THRESHOLD');
});
test('invalid, duplicate, inconsistent and oversized populations are refused',()=>{
  const rows=generateFleetDemo(20);
  assert.throws(()=>analyzeFleet([...rows,rows[0]],{fault:'signal-timeout'}),/Duplicate/);
  const conflict=structuredClone(rows);conflict[1].hardware='other';
  assert.throws(()=>analyzeFleet(conflict,{fault:'signal-timeout'}),/Conflicting/);
  assert.throws(()=>analyzeFleet([{...rows[0],timeMs:-1}],{fault:'signal-timeout'}));
  assert.throws(()=>analyzeFleet(Array(50001).fill(rows[0]),{fault:'signal-timeout'}));
  assert.throws(()=>analyzeFleet(rows,{fault:'signal-timeout',minSample:0}));
});
test('increased fault rate is a regression and absent observations have null rate',()=>{
  const rows=generateFleetDemo(100,true);
  for(const r of rows)if(r.phase==='candidate')r.fault='signal-timeout';
  assert.ok(analyzeFleet(rows,{fault:'signal-timeout'}).comparisons.every(c=>c.verdict==='REGRESSION'));
  const r=analyzeFleet(rows.map(x=>({...x,observed:false})),{fault:'signal-timeout'});
  assert.ok(r.cohorts.every(c=>c.rate===null));
});
test('panel requires a browser host',()=>assert.throws(()=>mountFleetIntelligence(null)));

test('fleet discovers recurring fault codes by distinct vehicle',()=>{
  const rows=generateFleetDemo(100,true);
  rows.push({vehicle:'extra-1',hardware:'zone-b',version:'1.0.0',phase:'baseline',fault:'power-drop',timeMs:0,observed:true});
  rows.push({vehicle:'extra-2',hardware:'zone-b',version:'1.0.0',phase:'baseline',fault:'power-drop',timeMs:0,observed:true});
  const result=analyzeFleet(rows,{fault:'signal-timeout'});
  assert.equal(result.recurringFaults[0].fault,'signal-timeout');
  assert.equal(result.recurringFaults.find(f=>f.fault==='power-drop').vehicles,2);
});
