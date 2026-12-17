/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Read-only physical adapter boundary declarations: frozen offline descriptors
// for future virtual verification. Physical compatibility, certification,
// live access, transmit and write authority are never claimed or representable.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {declareReadOnlyAdapterBoundary} from '../lab/network-observations.mjs';

const declaration=()=>({schema:'zarc-studio.physical-adapter-boundary/1',adapterId:'fixture-adapter',interface:'read-only-observation',capabilities:['observe','record','decode-metadata','inspect-history','export-metadata'],declaredFor:'virtual-verification'});

test('adapter boundary descriptors are frozen, offline and never claim physical compatibility',()=>{
 const boundary=declareReadOnlyAdapterBoundary(declaration());
 assert.equal(boundary.schema,'zarc-studio.physical-adapter-boundary/1');
 assert.equal(boundary.adapterId,'fixture-adapter');
 assert.equal(boundary.interface,'read-only-observation');
 assert.deepEqual(boundary.capabilities,declaration().capabilities);
 assert.equal(boundary.physicalCompatibility,'NOT CLAIMED');
 assert.equal(boundary.adapterCertification,'NOT CLAIMED');
 assert.equal(boundary.liveAccess,false);
 assert.equal(boundary.transmitAuthority,false);
 assert.equal(boundary.writeAuthority,false);
 assert.equal(boundary.acceptance,'NOT RUN');
 assert.deepEqual(boundary.endpoints,[]);
 assert.ok(Object.isFrozen(boundary));
 for(const operation of ['observe','record','send','transmit','connect','write','close'])assert.equal(boundary[operation],undefined);
 assert.throws(()=>{boundary.adapterId='mutated';});
 assert.throws(()=>{boundary.capabilities.push('transmit');});
 assert.throws(()=>{Object.defineProperty(boundary,'transmitAuthority',{value:true});});
 assert.throws(()=>{boundary.capabilities[0]='inspect-history';});
 assert.throws(()=>{boundary.endpoints.push('socket://fixture');});
 assert.equal(declareReadOnlyAdapterBoundary(declaration()).capabilities[0],'observe');
});

test('adapter boundary admits only read-only capabilities and strict declarations',()=>{
 for(const bad of [
  {...declaration(),schema:'other'},
  {...declaration(),adapterId:''},
  {...declaration(),adapterId:'bad id'},
  {...declaration(),interface:'read-write'},
  {...declaration(),interface:'transmit-only'},
  {...declaration(),capabilities:[]},
  {...declaration(),capabilities:['observe','observe']},
  {...declaration(),capabilities:['transmit']},
  {...declaration(),capabilities:['send']},
  {...declaration(),capabilities:['write-frame']},
  {...declaration(),capabilities:Array(17).fill('observe')},
  {...declaration(),declaredFor:''},
  {...declaration(),declaredFor:'x'.repeat(129)},
  {...declaration(),transport:'can'},
  {...declaration(),physicalCompatibility:true},
  (()=>{const d=declaration();delete d.declaredFor;return d;})()
 ])assert.throws(()=>declareReadOnlyAdapterBoundary(bad));
 const minimal=declareReadOnlyAdapterBoundary({...declaration(),capabilities:['observe']});
 assert.deepEqual(minimal.capabilities,['observe']);
 assert.throws(()=>declareReadOnlyAdapterBoundary(null));
 assert.throws(()=>declareReadOnlyAdapterBoundary('read-only'));
});