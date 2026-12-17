/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VIRTUAL_BOARD_TARGETS,VIRTUAL_TARGET_LIMITS,normalizeVirtualTarget,virtualFirmwareDeploymentPlan,initialHardware,hardwareTick} from '../lab/virtual-hardware.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws=fn=>assert.throws(fn,error=>isStudioError(error)&&error.code==='invalid-input');

test('board vocabulary mirrors the fixed runtime-bridge profiles',()=>{
 assert.deepEqual(Object.keys(VIRTUAL_BOARD_TARGETS),['qemu-cortex-m3','qemu-riscv32','renode-four-role']);
 assert.ok(Object.isFrozen(VIRTUAL_BOARD_TARGETS)&&Object.isFrozen(VIRTUAL_BOARD_TARGETS['qemu-cortex-m3']));
 for(const [id,board] of Object.entries(VIRTUAL_BOARD_TARGETS)){
  assert.ok(['qemu-zephyr-native','renode-native'].includes(board.bridgeProfile),id);
  assert.ok(['arm32','riscv32','multi-role'].includes(board.processorProfile.isa),id);
  assert.equal(board.processorProfile.acceleration,'none',id);
  assert.ok(Array.isArray(board.trustedInputs)&&board.trustedInputs.length>0,id);
 }
 assert.equal(VIRTUAL_BOARD_TARGETS['qemu-cortex-m3'].emulatorBoard,'qemu_cortex_m3');
 assert.equal(VIRTUAL_BOARD_TARGETS['qemu-riscv32'].emulatorBoard,'qemu_riscv32');
 assert.equal(VIRTUAL_BOARD_TARGETS['renode-four-role'].emulatorBoard,null);
 assert.deepEqual(VIRTUAL_BOARD_TARGETS['renode-four-role'].roles,['sensor','gateway','body','observer']);
 assert.equal(VIRTUAL_BOARD_TARGETS['qemu-cortex-m3'].roles,null);
 assert.deepEqual(VIRTUAL_TARGET_LIMITS.ramKib,[64,262144]);
 assert.ok(Object.isFrozen(VIRTUAL_TARGET_LIMITS.ramKib)&&Object.isFrozen(VIRTUAL_TARGET_LIMITS.flashKib));
});

test('valid selections normalize with explicit defaults and freeze',()=>{
 const normalized=normalizeVirtualTarget({board:'qemu-cortex-m3',memory:{ramKib:1024,flashKib:2048}});
 assert.equal(normalized.board,'qemu-cortex-m3');
 assert.equal(normalized.bridgeProfile,'qemu-zephyr-native');
 assert.deepEqual(normalized.processorProfile,{isa:'arm32',core:'cortex-m3',acceleration:'none'});
 assert.deepEqual(normalized.memory,{ramKib:1024,flashKib:2048});
 assert.deepEqual(normalized.operatingSystem,{kind:'zephyr'});
 assert.deepEqual(normalized.ecus,{});
 assert.ok(Object.isFrozen(normalized)&&Object.isFrozen(normalized.memory)&&Object.isFrozen(normalized.ecus));
 const bare=normalizeVirtualTarget({board:'renode-four-role'});
 assert.deepEqual(bare.memory,{ramKib:null,flashKib:null});
 assert.deepEqual(bare.operatingSystem,{kind:'zephyr'});
 const roles=normalizeVirtualTarget({board:'renode-four-role',ecus:{sensor:'ecu-sensor',gateway:'ecu-gateway'}});
 assert.deepEqual(roles.ecus,{sensor:'ecu-sensor',gateway:'ecu-gateway'});
});

test('invalid boards and selection shapes are refused',()=>{
 throws(()=>normalizeVirtualTarget());
 throws(()=>normalizeVirtualTarget({}));
 throws(()=>normalizeVirtualTarget({board:'qemu-unknown'}));
 for(const board of ['constructor','__proto__','toString',null,7])throws(()=>normalizeVirtualTarget({board}));
 throws(()=>normalizeVirtualTarget(['qemu-cortex-m3']));
 throws(()=>normalizeVirtualTarget(null));
 throws(()=>normalizeVirtualTarget({board:'qemu-cortex-m3',extra:1}));
 throws(()=>normalizeVirtualTarget({board:'qemu-cortex-m3',memory:{ramMb:1}}));
 throws(()=>normalizeVirtualTarget({board:'qemu-cortex-m3',memory:'1024'}));
});

test('memory bounds are logical planning limits, not hardware truths',()=>{
 for(const ramKib of [63,262145,1.5,'1024',null,-1])throws(()=>normalizeVirtualTarget({board:'qemu-riscv32',memory:{ramKib}}));
 for(const flashKib of [0,262145,1024.5])throws(()=>normalizeVirtualTarget({board:'qemu-riscv32',memory:{flashKib}}));
 const ok=normalizeVirtualTarget({board:'qemu-riscv32',memory:{ramKib:64,flashKib:262144}});
 assert.deepEqual(ok.memory,{ramKib:64,flashKib:262144});
});

test('only the upstream pinned Zephyr operating-system profile is admitted',()=>{
 throws(()=>normalizeVirtualTarget({board:'qemu-cortex-m3',operatingSystem:{kind:'freertos'}}));
 throws(()=>normalizeVirtualTarget({board:'qemu-cortex-m3',operatingSystem:{kind:'zephyr',board:'extra'}}));
 throws(()=>normalizeVirtualTarget({board:'qemu-cortex-m3',operatingSystem:{}}));
 throws(()=>normalizeVirtualTarget({board:'qemu-cortex-m3',operatingSystem:null}));
 assert.deepEqual(normalizeVirtualTarget({board:'qemu-cortex-m3',operatingSystem:{kind:'zephyr'}}).operatingSystem,{kind:'zephyr'});
});

test('virtual ECU roles must match the selected board',()=>{
 throws(()=>normalizeVirtualTarget({board:'qemu-cortex-m3',ecus:{sensor:'ecu-sensor'}}));
 throws(()=>normalizeVirtualTarget({board:'renode-four-role',ecus:{driver:'ecu-driver'}}));
 throws(()=>normalizeVirtualTarget({board:'renode-four-role',ecus:{sensor:'bad id'}}));
 throws(()=>normalizeVirtualTarget({board:'renode-four-role',ecus:{sensor:'constructor'}}));
 throws(()=>normalizeVirtualTarget({board:'renode-four-role',ecus:'sensor'}));
 throws(()=>normalizeVirtualTarget({board:'renode-four-role',ecus:{sensor:'same-ecu',gateway:'same-ecu'}}));
 const all=normalizeVirtualTarget({board:'renode-four-role',ecus:{sensor:'a',gateway:'b',body:'c',observer:'d'}});
 assert.equal(Object.keys(all.ecus).length,VIRTUAL_TARGET_LIMITS.ecus);
});

test('deployment plan stays NOT RUN and binds one fixed bridge profile',()=>{
 const plan=virtualFirmwareDeploymentPlan({board:'qemu-cortex-m3'});
 assert.equal(plan.schema,'zarc-studio.virtual-firmware-deployment-plan/1');
 assert.equal(plan.bridgeProfile,'qemu-zephyr-native');
 assert.deepEqual(plan.processorProfile,{isa:'arm32',core:'cortex-m3',acceleration:'none'});
 for(const field of ['execution','emulator','physicalHardware','acceptance'])assert.equal(plan[field],'NOT RUN',field);
 assert.deepEqual(plan.trustedInputs,VIRTUAL_BOARD_TARGETS['qemu-cortex-m3'].trustedInputs);
 assert.ok(plan.trustedInputs.includes('binary')&&plan.trustedInputs.includes('binarySha256'));
 assert.match(plan.reuse,/runtime\/bridge\.py/);
 assert.ok(Object.isFrozen(plan));
 const renode=virtualFirmwareDeploymentPlan({board:'renode-four-role',ecus:{body:'ecu-body'}});
 assert.equal(renode.bridgeProfile,'renode-native');
 assert.ok(renode.trustedInputs.includes('variant'));
 assert.deepEqual(renode.ecus,{body:'ecu-body'});
 throws(()=>virtualFirmwareDeploymentPlan({board:'qemu-unknown'}));
 throws(()=>virtualFirmwareDeploymentPlan({}));
});

test('existing fixture simulation remains unaffected by the new selection layer',()=>{
 // The declarative selection must not leak into the behavioural fixture ticks.
 const state=initialHardware(7);
 const next=hardwareTick(state,{throttle:0,brake:0,steering:0,friction:1,switch:0,button:0,analogV:0,pwm:0,charge:0,ambientC:20,powerEnabled:1,faults:[]},0,100);
 assert.equal(next.state.tick,1);
 assert.equal(next.state.signals.lamp.quality,'valid');
 assert.deepEqual(Object.keys(next.state).includes('board'),false);
});