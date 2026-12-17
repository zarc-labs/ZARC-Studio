/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTopologyWorkspace} from '../lab/topology-workspace.mjs';
import {template} from '../lab/domain.mjs';
test('configuration changes are reversible and report declared paths only',()=>{
 const w=createTopologyWorkspace(template('EV','distributed')),before=w.snapshot();
 w.disconnect('ecu-0','ecu-1','network');
 assert.equal(w.report().networkComponents.length,2);
 assert.ok(w.comparison().links.removed.length===1);
 assert.ok(w.undo());assert.deepEqual(w.snapshot(),before);
 assert.ok(w.redo());w.setBaseline();assert.equal(w.comparison().links.removed.length,0);
});
test('failed edits and rejected replacement preserve the active configuration',()=>{
 const w=createTopologyWorkspace(),before=w.snapshot(),token=w.beginImport();
 assert.throws(()=>w.connect('ecu-0','unknown','network'));
 assert.deepEqual(w.snapshot(),before);
 assert.equal(w.installImport(token,JSON.stringify(template('ICE','centralized')),()=>false),false);
 assert.deepEqual(w.snapshot(),before);
 assert.throws(()=>w.installImport(token,'{',()=>true));
 assert.deepEqual(w.snapshot(),before);
});
test('stale import cannot replace later edits or newer projects',()=>{
 const w=createTopologyWorkspace(),token=w.beginImport();
 w.disconnect('ecu-0','ecu-1','network');
 assert.equal(w.installImport(token,JSON.stringify(template('ICE','centralized')),()=>true),false);
 const next=w.beginImport();
 w.newTemplate('Commercial','hybrid');
 assert.equal(w.installImport(next,JSON.stringify(template()),()=>true),false);
 assert.equal(w.snapshot().kind,'Commercial');
});
test('successful import round trips and starts a fresh comparison and history',()=>{
 const w=createTopologyWorkspace(),p=template('Hybrid','domain'),token=w.beginImport();
 assert.ok(w.installImport(token,JSON.stringify(p),()=>true));
 assert.deepEqual(JSON.parse(w.exportProject()),{...p,environment:null});
 assert.equal(w.undo(),false);
 assert.deepEqual(w.comparison().ecus,{added:[],removed:[],changed:[]});
});
