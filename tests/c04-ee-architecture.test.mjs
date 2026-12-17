/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {template,architectures,types,ecu} from '../lab/domain.mjs';
import {createTopologyWorkspace} from '../lab/topology-workspace.mjs';
import {inspectArchitecture,buildVariantMatrix,compareArchitectureTradeoffs,referenceArchitectureReview,portableTopology} from '../lab/architecture-model.mjs';

test('workspace ECU placement is a validated undoable edit',()=>{
 const w=createTopologyWorkspace(template('EV','zonal')),before=w.snapshot();
 w.reposition('ecu-0',[1.5,.9,-2]);
 const after=w.snapshot();
 assert.deepEqual(after.ecus.find(e=>e.id==='ecu-0').xyz,[1.5,.9,-2]);
 assert.ok(w.comparison().ecus.changed.includes('ecu-0'));
 assert.ok(w.undo());assert.deepEqual(w.snapshot(),before);
 assert.ok(w.redo());assert.deepEqual(w.snapshot(),after);
 for(const [id,xyz] of [['missing',[0,0,0]],['ecu-0',[0,0]],['ecu-0',[0,0,NaN]],['ecu-0',[21,0,0]],['ecu-0','flat']]){
  assert.throws(()=>w.reposition(id,xyz));
  assert.deepEqual(w.snapshot(),after);
 }
 w.setBaseline();assert.deepEqual(w.comparison().ecus,{added:[],removed:[],changed:[]});
});

test('workspace service allocation rejects unavailable hosts and stays reversible',()=>{
 const w=createTopologyWorkspace(template('EV','distributed')),before=w.snapshot();
 w.assign('drive','ecu-3');
 const after=w.snapshot();
 assert.equal(after.services.find(s=>s.id==='drive').ecu,'ecu-3');
 assert.ok(w.comparison().services.changed.includes('drive'));
 assert.ok(w.undo());assert.deepEqual(w.snapshot(),before);
 assert.ok(w.redo());assert.deepEqual(w.snapshot(),after);
 const cramped=template('EV','distributed');cramped.ecus.push(ecu('small','Small',0,0,1));
 const w2=createTopologyWorkspace(cramped);
 assert.throws(()=>w2.assign('drive','small'),/CPU budget exceeded/);
 assert.throws(()=>w2.assign('drive','missing'),/Unavailable target or unknown service/);
 assert.throws(()=>w2.assign('missing','ecu-1'),/Unavailable target or unknown service/);
 assert.equal(w2.snapshot().services.find(s=>s.id==='drive').ecu,'ecu-1');
 const disabled=structuredClone(after);disabled.ecus.find(e=>e.id==='ecu-3').enabled=false;
 const w3=createTopologyWorkspace(disabled);
 assert.throws(()=>w3.assign('drive','ecu-3'),/Unavailable target or unknown service/);
 assert.deepEqual(w3.snapshot(),disabled);
});

test('all five architecture templates flow from the single shared domain list',()=>{
 for(const kind of Object.keys(types)){
  assert.deepEqual(buildVariantMatrix(kind).map(r=>r.architecture),architectures);
  assert.deepEqual(compareArchitectureTradeoffs(template(kind,'zonal')).slice(1).map(r=>r.architecture),architectures);
  assert.deepEqual(referenceArchitectureReview(template(kind,'zonal')).map(r=>r.architecture),architectures);
 }
 assert.equal(architectures.length,5);
});

test('duplicate declared links are surfaced by validation without changing availability',()=>{
 const p=template('Hybrid','domain');
 assert.deepEqual(inspectArchitecture(p).warnings,[]);
 p.links.push({...p.links[0]});
 const report=inspectArchitecture(p);
 assert.equal(report.warnings.filter(w=>w.code==='DUPLICATE_DECLARED_LINK').length,1);
 assert.ok(report.services.every(s=>s.available));
 assert.deepEqual(report,inspectArchitecture({...p,links:[...p.links].reverse()}));
 // The portable export still refuses the ambiguity instead of guessing.
 assert.throws(()=>portableTopology(p,'a'.repeat(40)),/Duplicate declared link/);
 // Workspace edits cannot create a duplicate: connect refuses the second edge.
 const w=createTopologyWorkspace(p);
 assert.throws(()=>w.connect(p.links[0].from,p.links[0].to,'network'),/Duplicate link/);
 assert.equal(w.report().warnings.filter(x=>x.code==='DUPLICATE_DECLARED_LINK').length,1);
});