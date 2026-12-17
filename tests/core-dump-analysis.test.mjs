/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCoreDump,analyzeCoreDump,CORE_DUMP_SCHEMA,CORE_DUMP_LIMITS} from '../lab/core-dump.mjs';

const dumpText=sections=>JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'SYNTHETIC',dumpId:'dbg-028',
 metadata:{producedBy:'virtual-crash-surface',targetClass:'virtual',recordedAtMs:1000,note:'Synthetic bounded fixture'},
 sections:sections??[{name:'ram',baseAddress:0x20000000,bytesHex:'00ff10'},{name:'stack',baseAddress:0x30000000,bytesHex:'aabbccdd'}]});

test('DBG-028 a bounded synthetic core dump parses into an inventory analysis',()=>{
 const dump=parseCoreDump(dumpText());
 assert.equal(dump.schema,CORE_DUMP_SCHEMA);
 assert.equal(dump.origin,'SYNTHETIC');
 assert.equal(dump.acceptance,'NOT RUN');
 const analysis=analyzeCoreDump(dump);
 assert.equal(analysis.schema,'zarc-studio.core-dump-analysis/1');
 assert.equal(analysis.dumpId,'dbg-028');
 assert.equal(analysis.totalBytes,7);
 assert.equal(analysis.sectionCount,2);
 assert.equal(analysis.statistics.nonZeroBytes,6);
 assert.equal(analysis.statistics.ffBytes,1);
 assert.equal(analysis.statistics.zeroBytes,1);
 assert.equal(analysis.interpretation,'INVENTORY_AND_BYTE_STATISTICS_ONLY');
 assert.deepEqual(analysis.regions.map(r=>r.name),['ram','stack']);
});

test('DBG-028 address lookup reports presence and honest absence',()=>{
 const analysis=analyzeCoreDump(parseCoreDump(dumpText()));
 const hit=analysis.lookupBytes({sectionName:'ram',address:0x20000001,length:2});
 assert.equal(hit.present,true);
 assert.equal(hit.bytesHex,'ff10');
 const unknown=analysis.lookupBytes({sectionName:'flash',address:0x20000000});
 assert.equal(unknown.present,false);
 assert.equal(unknown.reason,'UNKNOWN_SECTION');
 const outside=analysis.lookupBytes({sectionName:'ram',address:0x20000002,length:2});
 assert.equal(outside.present,false);
 assert.equal(outside.reason,'ADDRESS_OUTSIDE_SECTION');
 assert.throws(()=>analysis.lookupBytes({sectionName:'ram',address:-1}),/address/);
 assert.throws(()=>analysis.lookupBytes({sectionName:'ram',address:0,length:0}),/length/);
});

test('DBG-028 malformed, unadmitted or oversized core dumps are refused with a stated reason',()=>{
 assert.throws(()=>parseCoreDump(''),/missing or exceeds/);
 assert.throws(()=>parseCoreDump('{'),/not valid JSON/);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:'elf.core/1',origin:'SYNTHETIC',dumpId:'d',metadata:{},sections:[]})),/schema or origin/);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'RECORDED',dumpId:'d',metadata:{producedBy:'x',targetClass:'virtual',recordedAtMs:1,note:''},sections:[{name:'ram',baseAddress:0,bytesHex:'00'}]})),/schema or origin/);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'SYNTHETIC',dumpId:'d',metadata:{producedBy:'x',targetClass:'physical',recordedAtMs:1,note:''},sections:[{name:'ram',baseAddress:0,bytesHex:'00'}]})),/target class must be virtual/);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'SYNTHETIC',dumpId:'d',metadata:{producedBy:'x',targetClass:'virtual',recordedAtMs:1},sections:[{name:'ram',baseAddress:0,bytesHex:'00'}]})),/metadata must be exactly/);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'SYNTHETIC',dumpId:'d',metadata:{producedBy:'x',targetClass:'virtual',recordedAtMs:1,note:''},sections:[{name:'ram',baseAddress:0,bytesHex:'0g1'}]})),/malformed or oversized/);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'SYNTHETIC',dumpId:'d',metadata:{producedBy:'x',targetClass:'virtual',recordedAtMs:1,note:''},sections:[{name:'ram',baseAddress:0,bytesHex:'0'}]})),/even-length hex/);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'SYNTHETIC',dumpId:'d',metadata:{producedBy:'x',targetClass:'virtual',recordedAtMs:1,note:''},sections:[{name:'ram',baseAddress:8,bytesHex:'0000'},{name:'stack',baseAddress:0,bytesHex:'00'}]})),/ordered and non-overlapping/);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'SYNTHETIC',dumpId:'d',metadata:{producedBy:'x',targetClass:'virtual',recordedAtMs:1,note:''},sections:[{name:'ram',baseAddress:0,bytesHex:'00'},{name:'ram',baseAddress:16,bytesHex:'00'}]})),/Duplicate section name/);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'SYNTHETIC',dumpId:'d',metadata:{producedBy:'x',targetClass:'virtual',recordedAtMs:1,note:''},sections:[]})),/section population/);
 // per-section byte limit
 const oversized='ab'.repeat(CORE_DUMP_LIMITS.maxSectionBytes+1);
 assert.throws(()=>parseCoreDump(JSON.stringify({schema:CORE_DUMP_SCHEMA,origin:'SYNTHETIC',dumpId:'d',metadata:{producedBy:'x',targetClass:'virtual',recordedAtMs:1,note:''},sections:[{name:'ram',baseAddress:0,bytesHex:oversized}]})),/oversized/);
});