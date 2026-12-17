// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFleetManagementService,FLEET_SCHEMA,FLEET_MODE,FLEET_GATES,FLEET_COMMANDS} from '../services/fleet-management-surface.mjs';

const ADMIN={subject:'fleet-admin',role:'administrator'};
const REVIEWER={subject:'fleet-reviewer',role:'reviewer'};
const VIEWER={subject:'fleet-viewer',role:'viewer'};

const fleet=()=>{
 const service=createFleetManagementService({now:()=>1000});
 for(const targetId of ['target-1','target-2','target-3'])assert.equal(service.registerTarget(CONTRIB_OR_REVIEWER(),{targetId}).ok,true);
 return service;
};
const CONTRIB_OR_REVIEWER=()=>REVIEWER;

test('the surface is labelled loopback-synthetic and virtual-only',()=>{
 const service=createFleetManagementService();
 assert.equal(service.schema,FLEET_SCHEMA);
 assert.equal(service.mode,FLEET_MODE);
 assert.equal(service.virtualOnly,true);
});

test('the fleet inventory and per-target state track commands',()=>{
 const service=fleet();
 assert.equal(service.inventory().length,3);
 assert.deepEqual(service.inventory().map(entry=>entry.state),['IDLE','IDLE','IDLE']);
 const applied=service.admitCommand(REVIEWER,{targetId:'target-1',command:'snapshot'});
 assert.equal(applied.ok,true);
 assert.equal(applied.state,'ACTIVE');
 const state=service.getTarget('target-1');
 assert.equal(state.commandCount,1);
 assert.equal(state.lastCommand,'snapshot');
 assert.equal(service.getTarget('target-2').commandCount,0);
 assert.equal(service.getTarget('ghost').ok,false);
});

test('command authorization refuses viewer and unregistered actors with a reason',()=>{
 const service=fleet();
 const refusal=service.admitCommand(VIEWER,{targetId:'target-1',command:'reset'});
 assert.equal(refusal.ok,false);
 assert.equal(refusal.code,'COMMAND_REFUSED');
 assert.match(refusal.reason,/'viewer' may not perform admitCommand/);
 assert.equal(service.admitCommand(null,{targetId:'target-1',command:'reset'}).ok,false);
 assert.equal(service.admitCommand(REVIEWER,{targetId:'target-1',command:'format'}).ok,false);
 assert.match(service.ledgerEntries().at(-1).reason,/outside the admitted command set/);
 assert.deepEqual(FLEET_COMMANDS,['query-state','snapshot','reset']);
});

test('real fleet targets are refused: only virtual targets are admitted',()=>{
 const service=createFleetManagementService();
 const refusal=service.registerTarget(REVIEWER,{targetId:'ecu-9',kind:'physical'});
 assert.equal(refusal.ok,false);
 assert.match(refusal.reason,/real fleet targets are not admitted/);
 assert.equal(service.registerTarget(VIEWER,{targetId:'ecu-1'}).code,'TARGET_REFUSED');
});

test('bounded batch operations are atomic: one unknown target applies nothing',()=>{
 const service=fleet();
 const before=service.inventory().map(entry=>entry.commandCount??0);
 const refusal=service.runBatch(REVIEWER,{targetIds:['target-1','ghost'],command:'snapshot'});
 assert.equal(refusal.ok,false);
 assert.match(refusal.reason,/unknown target\(s\): ghost/);
 assert.deepEqual(service.inventory().map(entry=>entry.state),['IDLE','IDLE','IDLE']);
 const ok=service.runBatch(REVIEWER,{targetIds:['target-1','target-2','target-3'],command:'snapshot'});
 assert.equal(ok.ok,true);
 assert.equal(ok.applied,3);
 assert.equal(service.getTarget('target-2').state,'ACTIVE');
 const oversize=service.runBatch(REVIEWER,{targetIds:Array.from({length:17},(_,index)=>'target-'+(index%3+1)),command:'snapshot'});
 assert.equal(oversize.ok,false);
 assert.match(oversize.reason,/between 1 and 16/);
 const repeated=service.runBatch(REVIEWER,{targetIds:['target-1','target-1'],command:'snapshot'});
 assert.equal(repeated.ok,false);
 assert.match(repeated.reason,/must not repeat/);
 assert.deepEqual(before,[0,0,0]);
});

test('offline targets refuse commands and only administrators mark offline',()=>{
 const service=fleet();
 assert.equal(service.markOffline(VIEWER,{targetId:'target-1'}).code,'OFFLINE_REFUSED');
 assert.equal(service.markOffline(ADMIN,{targetId:'target-1'}).ok,true);
 const refusal=service.admitCommand(REVIEWER,{targetId:'target-1',command:'query-state'});
 assert.equal(refusal.ok,false);
 assert.match(refusal.reason,/OFFLINE/);
 assert.equal(service.markOffline(ADMIN,{targetId:'target-1'}).ok,false);
});

test('refusals are recorded in the decision ledger',()=>{
 const service=fleet();
 service.admitCommand(VIEWER,{targetId:'target-1',command:'reset'});
 const refusals=service.ledgerEntries().filter(entry=>entry.decision==='REFUSED');
 assert.ok(refusals.length>=1);
 assert.ok(refusals.every(entry=>typeof entry.reason==='string'&&entry.reason.length>0));
 assert.deepEqual(FLEET_GATES.admitCommand,['reviewer','administrator']);
});