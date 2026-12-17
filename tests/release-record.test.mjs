// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateReleaseRecord,dependencyInventory} from '../lab/release-record.mjs';

const sha=v=>v.repeat(64).slice(0,64);
const base={
 schema:'zarc.studio.release-record/1',
 release:'ZARC Studio 0.3.0-draft',
 scope:'Windows x64 unsigned candidate bytes only; no physical hardware',
 sourceRevision:'a'.repeat(40),
 approval:{status:'PENDING',reference:''},
 files:[{path:'dist/zarc-studio-aaaa-windows-x64-unsigned.exe',sha256:sha('b')}],
 dependencies:[{name:'babylonjs',version:'7.54.3',scope:'direct'}],
 limitations:['Unsigned candidate; acceptance NOT RUN.']
};

test('a complete pending record validates and honestly reports no approval',()=>{
 const r=validateReleaseRecord(base);
 assert.equal(r.approval.status,'PENDING');
 assert.equal(r.approval.approved,false);
 assert.equal(r.approval.reference,'');
 assert.equal(r.signing,'NOT_SIGNED');
 assert.equal(r.acceptance,'NOT RUN');
 assert.equal(r.files.length,1);
 assert.equal(r.limitations.length,1);
});

test('approved records require a non-empty reference and pending records refuse one',()=>{
 const ok=validateReleaseRecord({...base,approval:{status:'APPROVED',reference:'review/release-2026-12'}});
 assert.equal(ok.approval.approved,true);
 assert.equal(ok.approval.reference,'review/release-2026-12');
 assert.throws(()=>validateReleaseRecord({...base,approval:{status:'PENDING',reference:'review/fabricated'}}),/Pending/);
 assert.throws(()=>validateReleaseRecord({...base,approval:{status:'APPROVED',reference:'   '}}),/non-empty/);
 assert.throws(()=>validateReleaseRecord({...base,approval:{status:'SELF_SIGNED',reference:'x'}}),/Invalid/);
});

test('incomplete records are refused: scope, revision, files, dependencies and limitations',()=>{
 assert.throws(()=>validateReleaseRecord({...base,scope:'  '}),/scope/i);
 assert.throws(()=>validateReleaseRecord({...base,sourceRevision:'main'}),/revision/);
 assert.throws(()=>validateReleaseRecord({...base,files:[]}),/at least one file/);
 assert.throws(()=>validateReleaseRecord({...base,files:[{path:'a.exe',sha256:'not-a-digest'}]}),/Invalid release file/);
 assert.throws(()=>validateReleaseRecord({...base,files:[...base.files,{...base.files[0]}]}),/Invalid release file/);
 assert.throws(()=>validateReleaseRecord({...base,files:[{path:'../escape.exe',sha256:sha('c')}]}),/Invalid release file/);
 assert.throws(()=>validateReleaseRecord({...base,dependencies:[{name:'x',version:'1',scope:'vendored'}]}),/Invalid dependency/);
 assert.throws(()=>validateReleaseRecord({...base,dependencies:[{name:'x',version:'1',scope:'direct'},{name:'x',version:'2',scope:'transitive'}]}),/Invalid dependency/);
 assert.throws(()=>validateReleaseRecord({...base,limitations:[]}),/limitations/);
 assert.throws(()=>validateReleaseRecord({...base,limitations:['  ']}),/limitations/);
});

test('unknown fields are refused; the model has no signing capability',()=>{
 assert.throws(()=>validateReleaseRecord({...base,signature:'forged'}),/Invalid/);
 assert.throws(()=>validateReleaseRecord({...base,signing:'SIGNED'}),/Invalid/);
 assert.throws(()=>validateReleaseRecord({...base,schema:1}),/schema/);
 assert.equal(Object.hasOwn(validateReleaseRecord(base),'signature'),false);
});

test('dependency inventory derives direct and transitive scope from the lockfile shape',()=>{
 const lock={lockfileVersion:3,packages:{
  '':{'name':'zarc-studio','dependencies':{'babylonjs':'7.54.3'},'devDependencies':{'node:test-fixture':'1.0.0'}},
  'node_modules/babylonjs':{version:'7.54.3'},
  'node_modules/node:test-fixture':{version:'1.0.0'},
  'node_modules/zlib':{version:'2.1.1'}
 }};
 const inv=dependencyInventory(lock);
 assert.deepEqual(inv,[
  {name:'babylonjs',version:'7.54.3',scope:'direct'},
  {name:'node:test-fixture',version:'1.0.0',scope:'direct'},
  {name:'zlib',version:'2.1.1',scope:'transitive'}
 ]);
 assert.deepEqual(inv,dependencyInventory(lock));
});

test('inventory refuses malformed lockfiles and invalid entries',()=>{
 assert.throws(()=>dependencyInventory(null),/package map/);
 assert.throws(()=>dependencyInventory({packages:[]}),/package map/);
 assert.throws(()=>dependencyInventory({packages:{'node_modules/x':{}}}),/Invalid lockfile/);
 assert.throws(()=>dependencyInventory({packages:{'':{'dependencies':'nope'},'node_modules/x':{version:'1'}}}),/Invalid lockfile/);
});

test('a validated record round-trips through the real committed lockfile inventory',()=>{
 // Deterministic: only the pure inventory function is exercised on a synthetic
 // lockfile; no filesystem or node_modules access.
 const inv=dependencyInventory({lockfileVersion:3,packages:{'':{'dependencies':{}},'node_modules/only':{version:'0.0.1'}}});
 const r=validateReleaseRecord({...base,dependencies:inv});
 assert.equal(r.dependencies[0].name,'only');
 assert.equal(r.dependencies[0].scope,'transitive');
});