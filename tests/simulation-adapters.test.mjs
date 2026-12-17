// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {FIDELITIES,CAPABILITIES,RUNTIMES,admitSimulationAdapter,admitAdapterCatalog} from '../lab/simulation-adapters.mjs';
const sil={id:'sil-reference',fidelity:'SIL',runtime:'reference-provider',capabilities:['signal-injection','stimulus-recording']};
const mil={id:'mil-fixture',fidelity:'MIL',runtime:'synthetic-behavioural',capabilities:['model-execution','stimulus-recording']};
const hil={id:'hil-observation',fidelity:'HIL',runtime:'p01-native-emulated',capabilities:['read-only-observation']};
test('all three fidelity levels admit frozen declaration-only descriptors',()=>{
 const a=admitSimulationAdapter(sil),b=admitSimulationAdapter(mil),c=admitSimulationAdapter(hil);
 assert.deepEqual(FIDELITIES,['SIL','MIL','HIL']);
 assert.equal(a.fidelity,'SIL');assert.equal(a.access,'simulate');assert.ok(a.classification.includes('simulated provider only'));
 assert.equal(b.runtime,'synthetic-behavioural');assert.ok(b.classification.includes('synthetic behavioural'));
 assert.equal(c.access,'read-only');assert.ok(c.classification.includes('no physical qualification'));
 assert.ok(Object.isFrozen(a)&&Object.isFrozen(a.capabilities)&&Object.isFrozen(c));
 assert.equal(admitSimulationAdapter(sil).access,a.access);
 assert.deepEqual(admitSimulationAdapter(sil),a);
 const before=JSON.stringify(sil);admitSimulationAdapter(sil);assert.equal(JSON.stringify(sil),before);
 assert.deepEqual(Object.keys(RUNTIMES),['SIL','MIL','HIL']);assert.ok(Object.isFrozen(CAPABILITIES.HIL));
});
test('HIL never admits actuation, write access or physical qualification claims',()=>{
 for(const bad of [{...hil,capabilities:['actuation']},{...hil,capabilities:['physical-qualification']},{...hil,capabilities:['read-only-observation','write']},{...hil,access:'write'},{...hil,script:'run'},{...hil,qualification:'ASIL-D'},{...hil,runtime:'physical-harness'},{...hil,runtime:'renode-capture'}])assert.throws(()=>admitSimulationAdapter(bad));
 assert.equal(admitSimulationAdapter({...hil,access:'read-only'}).access,'read-only');
 assert.equal(admitSimulationAdapter({...hil,limitations:'emulated observation; not measured harness'}).limitations.length>0,true);
 for(const bad of [sil,mil])assert.throws(()=>admitSimulationAdapter({...bad,access:'read-only'}));
});
test('capabilities and runtimes stay inside the closed per-fidelity vocabulary',()=>{
 for(const bad of [{...sil,capabilities:['model-execution']},{...sil,capabilities:[]},{...sil,capabilities:['signal-injection','signal-injection']},{...mil,capabilities:['read-only-observation']},{...mil,runtime:'p01-native-emulated'},{...sil,runtime:'synthetic-fixture'},{...hil,runtime:'reference-provider'},{...sil,capabilities:'signal-injection'}])assert.throws(()=>admitSimulationAdapter(bad));
 for(const bad of [null,{},[],[sil],'sil'])assert.throws(()=>admitSimulationAdapter(bad));
 assert.throws(()=>admitSimulationAdapter({...sil,fidelity:'HIL'}));
 assert.throws(()=>admitSimulationAdapter({...sil,id:'bad id!'}));
});
test('catalog admits the SIL, MIL and HIL set together and refuses duplicates or gaps',()=>{
 const catalog=admitAdapterCatalog([sil,mil,hil]);
 assert.deepEqual(Object.keys(catalog),['sil-reference','mil-fixture','hil-observation']);
 assert.equal(catalog['hil-observation'].access,'read-only');
 assert.ok(Object.isFrozen(catalog));
 for(const bad of [[sil,mil],[mil,hil],[sil,hil],[sil,sil,mil],[sil,mil,hil,{...sil,id:'sil-reference'}],[],null,[null],Array.from({length:65},(_,i)=>({...hil,id:'h'+i}))])assert.throws(()=>admitAdapterCatalog(bad));
});