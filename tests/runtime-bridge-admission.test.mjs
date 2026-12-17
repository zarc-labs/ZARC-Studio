/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Trusted-host admission rules of runtime/bridge.mjs, exercised without any
// emulator, native toolchain or ZARC checkout: the RuntimeSession constructor
// validates the fixed profile contract synchronously and never spawns.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RuntimeSession} from '../runtime/bridge.mjs';
import {VIRTUAL_BOARD_TARGETS} from '../lab/virtual-hardware.mjs';

const abs=name=>process.platform==='win32'?'C:\\zarc-c08\\'+name:'/zarc-c08/'+name;
const commit='ab'.repeat(20);
const digest='cd'.repeat(32);
const base={source:abs('source'),commit,output:abs('run')};
const session=config=>new RuntimeSession(config);

const firmwareConfig=(profile,extra={})=>({
 ...base,profile,workspace:abs('workspace'),sdk:abs('sdk'),binarySha256:digest,...extra});

test('unknown profiles, untrusted paths and short revisions are refused',()=>{
 assert.throws(()=>session({...base,profile:'renode-anything'}),/Fixed profile/);
 assert.throws(()=>session({...base,profile:'native-core',source:'relative/source'}),/Trusted absolute source/);
 assert.throws(()=>session({...base,profile:'native-core',commit:'abc123'}),/Trusted absolute source/);
 assert.throws(()=>session({...base,profile:'native-core',output:'run'}),/Fixed profile/);
 assert.throws(()=>session({...base,profile:'native-core',python:'python3'}),/Python path/);
 assert.throws(()=>session({...base,profile:'native-core',timeout:0}),/Invalid timeout/);
 assert.throws(()=>session({...base,profile:'native-core',timeout:1801}),/Invalid timeout/);
});

test('batch request value is admitted only for native-core-scenario',()=>{
 assert.throws(()=>session({...base,profile:'native-core',value:5}),/Batch request value/);
 assert.throws(()=>session({...base,profile:'native-core-scenario',value:101}),/Batch request value/);
 assert.throws(()=>session({...base,profile:'native-core-scenario',value:1.5}),/Batch request value/);
 const ok=session({...base,profile:'native-core-scenario',value:17});
 assert.equal(ok.observe().profile,'native-core-scenario');
});

test('emulator and P01 profiles demand their pinned trusted inputs',()=>{
 assert.throws(()=>session({...base,profile:'qemu-vectors',output:abs('run')}),/Pinned emulator digests/);
 assert.throws(()=>session({...base,profile:'qemu-vectors',output:abs('run'),arm:digest}),/Pinned emulator digests/);
 const vectors=session({...base,profile:'qemu-vectors',output:abs('run'),arm:digest,riscv:digest});
 assert.equal(vectors.observe().state,'CONFIGURED');
 assert.throws(()=>session(firmwareConfig('runtime-qemu-grant')),/Trusted grant toolchain/);
 assert.throws(()=>session({...firmwareConfig('runtime-lockstep'),grantConfig:'grant.json'}),/Trusted grant toolchain/);
 assert.throws(()=>session({...base,profile:'p01-native',output:abs('run'),p01Project:abs('project.json')}),/Trusted pinned P01 project/);
 assert.throws(()=>session({...base,profile:'p01-native',output:abs('run'),p01Project:'project.json',p01ProjectSha256:digest}),/Trusted pinned P01 project/);
 assert.throws(()=>session({...base,profile:'renode-capture',output:abs('run'),capture:'capture.json',pins:'pins.json'}),/Trusted capture, pins and variant/);
 assert.throws(()=>session({...base,profile:'renode-capture',output:abs('run'),capture:abs('capture.json'),pins:abs('pins.json'),variant:'nightly'}),/Supported Renode variant|Trusted capture/);
});

test('virtual board targets satisfy the bridge admission contract for their fixed profile',()=>{
 for(const [id,board] of Object.entries(VIRTUAL_BOARD_TARGETS)){
  const config=firmwareConfig(board.bridgeProfile,board.bridgeProfile==='qemu-zephyr-native'?{binary:abs('qemu-system-arm'),board:board.emulatorBoard}:{variant:'baseline'});
  const selected=session(config);
  assert.equal(selected.observe().profile,board.bridgeProfile,id);
  assert.deepEqual(selected.observe(),{state:'CONFIGURED',profile:board.bridgeProfile,acceptance:'NOT RUN'},id);
  // Each trusted input beyond the defaulted ones is genuinely required.
  for(const input of board.trustedInputs){
   if((board.bridgeProfile==='qemu-zephyr-native'&&input==='board')||(board.bridgeProfile==='renode-native'&&input==='variant'))continue;
   const missing={...config};delete missing[input];
   assert.throws(()=>session(missing),undefined,id+': '+input);
  }
  if(board.bridgeProfile==='qemu-zephyr-native')assert.throws(()=>session({...config,board:'qemu_avocado'}),undefined,id);
  else assert.throws(()=>session({...config,variant:'nightly'}),undefined,id);
 }
});

test('configured sessions publish a cloned NOT RUN snapshot and refuse cancellation',()=>{
 const selected=session({...base,profile:'native-core'});
 const snapshot=selected.observe();
 assert.equal(snapshot.state,'CONFIGURED');
 assert.equal(snapshot.acceptance,'NOT RUN');
 snapshot.state='TAMPERED';
 assert.equal(selected.observe().state,'CONFIGURED');
 assert.equal(selected.cancel(),false);
});