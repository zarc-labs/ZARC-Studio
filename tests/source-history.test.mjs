/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DEV-027 tests: source history tracks a per-file revision lineage over
   caller-supplied retained digests, distinct from terminal command history.
   History entries, digest-identity diffs and staleness refusal are covered;
   content is not retained and no physical qualification is claimed. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSourceHistory,SOURCE_HISTORY_SCHEMA,SOURCE_DIFF_SCHEMA,MAX_HISTORY_ENTRIES,MAX_FILE_ID_LENGTH} from '../lab/source-history.mjs';

const d1='a'.repeat(64),d2='b'.repeat(64),d3='c'.repeat(64);
const history=()=>createSourceHistory({file:'src/main.c'});

test('revision lineage records ordered entries with parents and messages',()=>{
 const h=history();
 assert.equal(h.file,'src/main.c');
 assert.equal(h.head(),null);
 assert.deepEqual(h.entries(),[]);
 h.record({revision:1,digest:d1,message:'initial'});
 h.record({revision:2,digest:d2,parent:1,message:'change',timestampMs:10});
 assert.equal(h.head(),2);
 assert.deepEqual(h.entries().map(e=>e.revision),[1,2]);
 assert.equal(h.entries()[1].parent,1);
 assert.equal(h.entries()[1].message,'change');
 assert.equal(h.entries()[1].timestampMs,10);
 // Records may be appended out of order; the view stays sorted.
 h.record({revision:3,digest:d3,parent:2});
 assert.deepEqual(h.entries().map(e=>e.revision),[1,2,3]);
 assert.equal(h.head(),3);
});

test('digest-identity diffs report identical, changed and unknown revisions',()=>{
 const h=history();
 h.record({revision:1,digest:d1});
 h.record({revision:2,digest:d2,parent:1});
 const changed=h.diff(1,2);
 assert.equal(changed.schema,SOURCE_DIFF_SCHEMA);
 assert.equal(changed.status,'CHANGED');
 assert.equal(changed.contentRetained,false);
 assert.equal(changed.fromDigest,d1);
 assert.equal(changed.toDigest,d2);
 const identical=h.diff(1,1);
 assert.equal(identical.status,'IDENTICAL');
 assert.ok(identical.note.includes('digest only'));
 const unknown=h.diff(1,9);
 assert.equal(unknown.status,'UNKNOWN_REVISION');
 assert.equal(unknown.toDigest,null);
});

test('staleness refusal blocks saving over a moved lineage',()=>{
 const h=history();
 h.record({revision:1,digest:d1});
 h.record({revision:2,digest:d2,parent:1});
 assert.throws(()=>h.assertCurrent(1),/is not the current revision 2/);
 assert.equal(h.assertCurrent(2),2);
 assert.throws(()=>history().assertCurrent(1),/Source history is empty/);
});

test('invalid revisions, digests, parents, messages and overflow are refused',()=>{
 const h=history();
 assert.throws(()=>h.record({revision:0,digest:d1}),/positive integer/);
 assert.throws(()=>h.record({revision:1.5,digest:d1}),/positive integer/);
 assert.throws(()=>h.record({revision:1,digest:'A'.repeat(64)}),/64-character lowercase hex/);
 assert.throws(()=>h.record({revision:1,digest:'short'}),/64-character lowercase hex/);
 h.record({revision:1,digest:d1});
 assert.throws(()=>h.record({revision:1,digest:d2}),/Duplicate revision/);
 assert.throws(()=>h.record({revision:2,digest:d2,parent:9}),/Unknown parent revision/);
 assert.throws(()=>h.record({revision:2,digest:d2,message:''}),/Invalid revision message/);
 assert.throws(()=>h.record({revision:2,digest:d2,message:'x'.repeat(257)}),/Invalid revision message/);
 assert.throws(()=>h.record({revision:2,digest:d2,timestampMs:-1}),/Invalid revision timestamp/);
 const full=createSourceHistory({file:'overflow.c'});
 for(let i=1;i<=MAX_HISTORY_ENTRIES;i++)full.record({revision:i,digest:(i%16).toString(16).repeat(64)});
 assert.throws(()=>full.record({revision:MAX_HISTORY_ENTRIES+1,digest:d1}),/entry limit/);
 assert.throws(()=>createSourceHistory({file:''}),/Invalid source file identity/);
 assert.throws(()=>createSourceHistory({file:'x'.repeat(MAX_FILE_ID_LENGTH+1)}),/Invalid source file identity/);
 assert.throws(()=>createSourceHistory({file:'bad\nname'}),/Invalid source file identity/);
 assert.equal(SOURCE_HISTORY_SCHEMA,'zarc-studio.source-history/1');
});