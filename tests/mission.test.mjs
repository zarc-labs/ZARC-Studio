// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {Mission,runSuite,runInstalledSuite,AaosDemo,admitAaosTelemetry} from '../studio/mission.mjs';
import bridge from '../examples/aaos-central/bridge.cjs';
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
  assert.equal(bridge.parseFloatValue('floatValues: [12.5]'),12.5);
  assert.equal(bridge.parseFloatValue('failed to read property'),null);
  assert.equal(bridge.parseIntValue('int32Values: [1]'),1);
  assert.equal(bridge.validateCommand({schema:'zarc.aaos.commands/1',sessionId:'s',sequence:1,property:'headlights',value:0.5},'s',0),false);
  assert.equal(bridge.validateCommand({schema:'zarc.aaos.commands/1',sessionId:'s',sequence:1,property:'speed',value:8},'s',0),true);
  assert.equal(bridge.validateCommand({schema:'zarc.aaos.commands/1',sessionId:'s',sequence:1,property:'speed',value:100},'s',0),false);
  assert.throws(()=>bridge.parseArgs(['--serial','physical-device','--dir','x']));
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
