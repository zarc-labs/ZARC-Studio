// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEcuUpdateService,syntheticPackageSignature,ECU_UPDATE_SCHEMA,ECU_UPDATE_MODE,ECU_UPDATE_GATES} from '../services/ecu-update-provider.mjs';

const ADMIN={subject:'diag-admin',role:'administrator'};
const REVIEWER={subject:'diag-reviewer',role:'reviewer'};
const VIEWER={subject:'diag-viewer',role:'viewer'};
const CONTRIB={subject:'diag-contrib',role:'contributor'};
const KEY='a'.repeat(64);
const PKG='b'.repeat(64);
const sig=(providerId= 'synthetic-ecu-provider',verificationKey=KEY,packageSha256=PKG)=>
 syntheticPackageSignature({providerId,verificationKey,packageSha256});

const registration=overrides=>({providerId:'synthetic-ecu-provider',providerClass:'synthetic',verificationKey:KEY,...overrides});
const request=overrides=>({sessionId:'session-1',providerId:'synthetic-ecu-provider',targetId:'virtual-ecu-1',targetKind:'virtual',
 package:{sha256:PKG,signature:sig()},fromFirmware:'1.0.0',toFirmware:'1.1.0',...overrides});

const admittedProvider=service=>{
 assert.equal(service.registerProvider(CONTRIB,registration()).ok,true);
 assert.equal(service.authorizeProvider(ADMIN,'synthetic-ecu-provider').ok,true);
};
const openDraft=service=>{
 admittedProvider(service);
 assert.equal(service.openSession(CONTRIB,request()).ok,true);
};

test('the surface is labelled virtual-synthetic and virtual-only',()=>{
 const service=createEcuUpdateService();
 assert.equal(service.schema,ECU_UPDATE_SCHEMA);
 assert.equal(service.mode,ECU_UPDATE_MODE);
 assert.equal(service.virtualOnly,true);
});

test('a declared synthetic provider runs the full authorized update lifecycle',()=>{
 const service=createEcuUpdateService({now:()=>1000});
 openDraft(service);
 assert.equal(service.authorizeSession(ADMIN,'session-1').ok,true);
 const installed=service.installSession(REVIEWER,'session-1');
 assert.equal(installed.ok,true);
 assert.equal(installed.state,'COMPLETED');
 const session=service.getSession('session-1');
 assert.equal(session.state,'COMPLETED');
 assert.equal(session.targetKind,'virtual');
 assert.deepEqual(session.history,[{from:'1.0.0',to:'1.1.0',at:1000}]);
 const rolled=service.rollbackSession(ADMIN,'session-1',{reason:'synthetic regression observed'});
 assert.equal(rolled.ok,true);
 assert.equal(rolled.state,'ROLLED_BACK');
 assert.equal(rolled.firmware,'1.0.0');
 assert.equal(service.getSession('session-1').state,'ROLLED_BACK');
});

test('unauthorized providers are refused with a stated reason and the refusal is recorded',()=>{
 const service=createEcuUpdateService();
 const unknown=service.openSession(CONTRIB,request());
 assert.equal(unknown.ok,false);
 assert.equal(unknown.code,'PROVIDER_REFUSED');
 assert.match(unknown.reason,/not an admitted synthetic ECU update provider/);
 service.registerProvider(CONTRIB,registration());
 const declaredOnly=service.openSession(CONTRIB,request());
 assert.equal(declaredOnly.ok,false);
 assert.equal(declaredOnly.code,'PROVIDER_REFUSED');
 const logged=service.ledgerEntries().filter(entry=>entry.decision==='REFUSED');
 assert.equal(logged.length,2);
 assert.equal(logged[0].code,'PROVIDER_REFUSED');
 assert.ok(logged[0].reason.length>0);
});

test('only declared synthetic providers are admitted; other classes are refused',()=>{
 const service=createEcuUpdateService();
 const fleet=service.registerProvider(CONTRIB,registration({providerClass:'real-fleet'}));
 assert.equal(fleet.ok,false);
 assert.equal(fleet.code,'PROVIDER_REFUSED');
 assert.match(fleet.reason,/providerClass must be 'synthetic'/);
 assert.match(fleet.reason,/no real fleet, cloud or vehicle deployment is claimed/);
 const badKey=service.registerProvider(CONTRIB,registration({providerId:'p2',verificationKey:'nope'}));
 assert.equal(badKey.ok,false);
 assert.match(badKey.reason,/64-hexadecimal/);
 assert.equal(service.registerProvider(CONTRIB,registration()).ok,true);
 const duplicate=service.registerProvider(CONTRIB,registration());
 assert.equal(duplicate.ok,false);
 assert.match(duplicate.reason,/duplicate providerId/);
});

test('physical-target updates are refused with the stated owner-decision reason',()=>{
 const service=createEcuUpdateService();
 openDraft(service);
 const physical=service.openSession(CONTRIB,request({sessionId:'session-2',targetKind:'physical'}));
 assert.equal(physical.ok,false);
 assert.equal(physical.code,'PHYSICAL_TARGET_REFUSED');
 assert.match(physical.reason,/owner decision 12/);
 assert.match(physical.reason,/STU-SAFE-001 constrains physical targets to read-only defaults/);
 assert.equal(physical.virtualOnly,true);
 const unknownKind=service.openSession(CONTRIB,request({sessionId:'session-3',targetKind:'cloud-ecu'}));
 assert.equal(unknownKind.ok,false);
 assert.match(unknownKind.reason,/only 'virtual' and 'physical' exist/);
 const logged=service.ledgerEntries().filter(entry=>entry.code==='PHYSICAL_TARGET_REFUSED');
 assert.equal(logged.length,1);
 assert.equal(logged[0].reason,physical.reason);
});

test('unsigned and unverified packages are refused at open and at authorization',()=>{
 const service=createEcuUpdateService();
 admittedProvider(service);
 const unsigned=service.openSession(CONTRIB,request({package:{sha256:PKG,signature:''}}));
 assert.equal(unsigned.ok,false);
 assert.equal(unsigned.code,'PACKAGE_UNVERIFIED');
 assert.match(unsigned.reason,/unsigned; this surface admits signed, verified packages only/);
 const missing=service.openSession(CONTRIB,request({package:{sha256:PKG}}));
 assert.equal(missing.ok,false);
 assert.equal(missing.code,'PACKAGE_UNVERIFIED');
 assert.match(missing.reason,/unsigned/);
 const wrongKey=service.openSession(CONTRIB,request({package:{sha256:PKG,signature:sig('other-provider','c'.repeat(64))}}));
 assert.equal(wrongKey.ok,false);
 assert.equal(wrongKey.code,'PACKAGE_UNVERIFIED');
 assert.match(wrongKey.reason,/does not verify against the provider verification key/);
 assert.equal(service.openSession(CONTRIB,request()).ok,true);
 assert.equal(service.authorizeSession(ADMIN,'session-1').ok,true);
});

test('out-of-bounds inputs are refused with stated reasons',()=>{
 const service=createEcuUpdateService();
 admittedProvider(service);
 const longId=service.openSession(CONTRIB,request({sessionId:'x'.repeat(65)}));
 assert.equal(longId.ok,false);
 assert.equal(longId.code,'SESSION_REFUSED');
 assert.match(longId.reason,/bounded identifier/);
 const badDigest=service.openSession(CONTRIB,request({package:{sha256:'nope',signature:sig()}}));
 assert.equal(badDigest.ok,false);
 assert.match(badDigest.reason,/64-hexadecimal/);
 const extraKey=service.openSession(CONTRIB,{...request(),force:true});
 assert.equal(extraKey.ok,false);
 assert.match(extraKey.reason,/must carry exactly sessionId/);
 const duplicate=service.openSession(CONTRIB,request());
 assert.equal(duplicate.ok,true);
 const again=service.openSession(CONTRIB,request());
 assert.equal(again.ok,false);
 assert.match(again.reason,/duplicate sessionId/);
 const empty=service.openSession(CONTRIB);
 assert.equal(empty.ok,false);
 assert.match(empty.reason,/must carry exactly/);
});

test('role gates admit only the declared roles; every role may refuse with a reason',()=>{
 const service=createEcuUpdateService();
 openDraft(service);
 const viewerOpen=service.openSession(VIEWER,request({sessionId:'session-2'}));
 assert.equal(viewerOpen.ok,false);
 assert.match(viewerOpen.reason,/'viewer' may not perform openSession/);
 const viewerAuth=service.authorizeSession(VIEWER,'session-1');
 assert.equal(viewerAuth.ok,false);
 assert.equal(viewerAuth.code,'SESSION_REFUSED');
 assert.match(viewerAuth.reason,/'viewer' may not perform authorizeSession/);
 const contribInstall=service.installSession(CONTRIB,'session-1');
 assert.equal(contribInstall.ok,false);
 assert.match(contribInstall.reason,/'contributor' may not perform installSession/);
 assert.deepEqual(ECU_UPDATE_GATES.authorizeProvider,['administrator']);
 const refused=service.refuseSession(VIEWER,'session-1','viewer raised a concern');
 assert.equal(refused.ok,true);
 assert.equal(refused.state,'REFUSED');
 assert.equal(service.openSession(CONTRIB,request({sessionId:'session-2'})).ok,true);
 const noReason=service.refuseSession(REVIEWER,'session-2','  ');
 assert.equal(noReason.ok,false);
 assert.match(noReason.reason,/stated reason/);
});

test('lifecycle state guards hold and every refusal lands in the bounded ledger',()=>{
 const service=createEcuUpdateService({now:()=>5});
 openDraft(service);
 const draftInstall=service.installSession(REVIEWER,'session-1');
 assert.equal(draftInstall.ok,false);
 assert.equal(draftInstall.code,'INSTALL_REFUSED');
 assert.match(draftInstall.reason,/only AUTHORIZED sessions may install/);
 assert.equal(service.authorizeSession(ADMIN,'session-1').ok,true);
 const twice=service.authorizeSession(ADMIN,'session-1');
 assert.equal(twice.ok,false);
 assert.match(twice.reason,/only DRAFT may be authorized/);
 assert.equal(service.installSession(REVIEWER,'session-1').ok,true);
 const terminal=service.refuseSession(REVIEWER,'session-1','too late');
 assert.equal(terminal.ok,false);
 assert.match(terminal.reason,/terminal session cannot be refused/);
 const unknown=service.installSession(REVIEWER,'session-404');
 assert.equal(unknown.ok,false);
 assert.match(unknown.reason,/unknown session/);
 const ledger=service.ledgerEntries();
 assert.ok(ledger.length>=6);
 assert.ok(ledger.every(entry=>typeof entry.reason==='string'&&entry.reason.length>0));
 assert.ok(ledger.every(entry=>typeof entry.at==='number'));
 assert.deepEqual(service.inventory(),[{sessionId:'session-1',state:'COMPLETED',targetId:'virtual-ecu-1'}]);
 assert.deepEqual(service.providers(),[{providerId:'synthetic-ecu-provider',state:'AUTHORIZED'}]);
});