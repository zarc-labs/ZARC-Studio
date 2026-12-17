/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captureCrashContext,classifyCrashCause,projectCrashReport,analyzeVirtualCrash,CRASH_REGISTER_SET,CRASH_CAUSES} from '../lab/crash-analysis.mjs';

const baseContext=overrides=>{
 const registers={r0:0,r1:1,r2:2,r3:3,r12:4,lr:0x20001000,pc:0x08001234,sp:0x20007000,xpsr:0x01000000};
 return {faultId:'f1',ecu:'ecu-1',faultCode:'VIRTUAL-HALT',registers,stack:{base:0x20008000,limit:0x20006000},memorySnapshot:[{name:'ram',baseAddress:0x20000000,bytesHex:'deadbeef00ff'}],...overrides};
};

test('DBG-027 a complete virtual crash context is captured with pinned register set',()=>{
 const context=captureCrashContext(baseContext());
 assert.equal(context.schema,'zarc-studio.crash-context/1');
 assert.equal(context.origin,'VIRTUAL');
 assert.equal(context.acceptance,'NOT RUN');
 assert.deepEqual(Object.keys(context.registers),CRASH_REGISTER_SET);
 assert.equal(context.memorySnapshot.length,1);
 assert.equal(context.memorySnapshot[0].bytesHex,'deadbeef00ff');
});

test('DBG-027 documented rules classify pc-null, stack overflow and unaligned stack pointer',()=>{
 const nullPc=analyzeVirtualCrash(baseContext({registers:{r0:0,r1:1,r2:2,r3:3,r12:4,lr:0x20001000,pc:0,sp:0x20007000,xpsr:0}}));
 assert.equal(nullPc.cause,'null-pointer-dereference');
 assert.equal(nullPc.rule,'pc-null');
 assert.equal(nullPc.classification.classification,'RULE_MATCHED');
 const overflow=analyzeVirtualCrash(baseContext({registers:{r0:0,r1:1,r2:2,r3:3,r12:4,lr:0x20001000,pc:0x08001234,sp:0x20005ff0,xpsr:0},declaredCause:'stack-overflow'}));
 assert.equal(overflow.cause,'stack-overflow');
 assert.equal(overflow.rule,'sp-below-stack-limit');
 assert.equal(overflow.classification.agreement,true);
 const unaligned=analyzeVirtualCrash(baseContext({registers:{r0:0,r1:1,r2:2,r3:3,r12:4,lr:0x20001000,pc:0x08001234,sp:0x20007003,xpsr:0}}));
 assert.equal(unaligned.cause,'unaligned-access');
 assert.equal(unaligned.rule,'sp-unaligned');
 const unknown=analyzeVirtualCrash(baseContext());
 assert.equal(unknown.cause,'unknown');
 assert.equal(unknown.rule,'no-matching-rule');
 assert.equal(unknown.classification.classification,'INCONCLUSIVE');
 assert.ok(CRASH_CAUSES.includes('stack-overflow'));
});

test('DBG-027 a declared cause that disagrees with the rules is visible, never overridden',()=>{
 const report=analyzeVirtualCrash(baseContext({declaredCause:'stack-overflow'}));
 assert.equal(report.cause,'unknown');
 assert.equal(report.declaredCause,'stack-overflow');
 assert.equal(report.classification.agreement,false);
 assert.equal(report.classification.classification,'INCONCLUSIVE');
});

test('DBG-027 the report projection is bounded, virtual-only and does not overclaim',()=>{
 const context=captureCrashContext(baseContext({memorySnapshot:[{name:'ram',baseAddress:0x20000000,bytesHex:'ab'.repeat(200)}]}));
 const report=projectCrashReport(context,classifyCrashCause(context));
 assert.equal(report.schema,'zarc-studio.crash-analysis-report/1');
 assert.equal(report.targetClass,'virtual');
 assert.equal(report.interpretation,'RULE_BASED_VIRTUAL_CRASH_ANALYSIS_ONLY');
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.memorySnapshotPreview[0].sizeBytes,200);
 assert.equal(report.memorySnapshotPreview[0].previewHex.length,64);
 assert.match(report.note,/correlation, not proof/);
});

test('DBG-027 incomplete or malformed crash contexts are refused fail-closed',()=>{
 assert.throws(()=>captureCrashContext(baseContext({registers:undefined})),/INCOMPLETE_CRASH_CONTEXT: register set is missing/);
 const missing={...baseContext().registers};delete missing.pc;
 assert.throws(()=>captureCrashContext(baseContext({registers:missing})),/INCOMPLETE_CRASH_CONTEXT/);
 const extra={...baseContext().registers,r4:0};
 assert.throws(()=>captureCrashContext(baseContext({registers:extra})),/exactly/);
 assert.throws(()=>captureCrashContext(baseContext({stack:{base:1,limit:2}})),/base > limit/);
 assert.throws(()=>captureCrashContext(baseContext({stack:undefined})),/stack window is missing/);
 assert.throws(()=>captureCrashContext(baseContext({memorySnapshot:[{name:'ram',baseAddress:0,bytesHex:'abc'}]})),/even-length hex/);
 assert.throws(()=>captureCrashContext(baseContext({memorySnapshot:[{name:'ram',baseAddress:0,bytesHex:'zz'}]})),/lowercase/);
 assert.throws(()=>captureCrashContext(baseContext({memorySnapshot:[{name:'ram',baseAddress:0,bytesHex:''}]})),/nonempty/);
 assert.throws(()=>captureCrashContext({...baseContext(),faultId:'..'}),/identity/);
 assert.throws(()=>classifyCrashCause({schema:'other'}),/Invalid crash context/);
 assert.throws(()=>projectCrashReport({schema:'other'},{}),/Invalid crash context/);
 // too many snapshot sections is refused with a stated reason
 const big=[{name:'ram',baseAddress:0x20000000,bytesHex:'ab'.repeat(4096)}];
 for(let i=1;i<9;i++)big.push({name:'s'+i,baseAddress:0x30000000+i*0x10000,bytesHex:'cd'.repeat(64)});
 assert.throws(()=>captureCrashContext(baseContext({memorySnapshot:big})),/snapshot population/);
});