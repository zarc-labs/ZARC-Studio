/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DEV-018 tests: folding ranges are deterministic text projections (indentation,
   brace and symbol regions), the fold state round-trips through canonical JSON,
   and opt-in retention persists fold state in the workspace surface with
   stale-copy refusal. No language server or editor behaviour is claimed. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {foldingRanges,foldStateFor,serializeFoldState,parseFoldState,createFoldStateRetention,
 FOLDING_SCHEMA,FOLD_STATE_SCHEMA,FOLD_STATE_KEY,MAX_FOLD_SOURCE_BYTES} from '../lab/source-folding.mjs';

const sample='function a() {\n  if (x) {\n    b();\n  }\n}\n// #region guarded\nconst c = 1;\n// #endregion\n';

test('indentation, brace and symbol ranges are computed deterministically',()=>{
 const ranges=foldingRanges(sample);
 assert.equal(ranges.schema,FOLDING_SCHEMA);
 const kinds=ranges.ranges.map(r=>r.kind);
 assert.ok(kinds.includes('brace'));
 assert.ok(kinds.includes('indentation'));
 assert.ok(kinds.includes('symbol'));
 const brace=ranges.ranges.find(r=>r.kind==='brace');
 assert.deepEqual(brace.start,{line:1,column:13});
 assert.equal(brace.end.line,5);
 const indentation=ranges.ranges.find(r=>r.kind==='indentation');
 assert.deepEqual(indentation.start,{line:2,column:2});
 const symbol=ranges.ranges.find(r=>r.kind==='symbol');
 assert.equal(symbol.label,'guarded');
 assert.deepEqual(symbol.start,{line:6,column:0});
 assert.equal(symbol.end.line,8);
 assert.deepEqual(foldingRanges(sample),ranges);
 assert.deepEqual(ranges.ranges.map(r=>r.id),ranges.ranges.map((_,i)=>'fold:'+i));
});

test('fold state round-trips canonically and refuses malformed states',()=>{
 const ranges=foldingRanges(sample);
 const state=foldStateFor(ranges,['fold:1']);
 assert.equal(state.schema,FOLD_STATE_SCHEMA);
 assert.equal(state.entries.length,ranges.ranges.length);
 assert.equal(state.entries.find(e=>e.rangeId==='fold:1').folded,true);
 const text=serializeFoldState(state);
 assert.deepEqual(parseFoldState(text),state);
 assert.equal(serializeFoldState(parseFoldState(text)),text);
 assert.throws(()=>parseFoldState('{'),/Malformed fold state JSON/);
 assert.throws(()=>parseFoldState('{"schema":"x"}'),/Invalid fold state/);
 assert.throws(()=>parseFoldState(JSON.stringify({schema:FOLD_STATE_SCHEMA,version:1,entries:[{rangeId:'a',folded:true},{rangeId:'a',folded:false}]})),/Duplicate fold state entry/);
 assert.throws(()=>parseFoldState(JSON.stringify({schema:FOLD_STATE_SCHEMA,version:1,entries:[{rangeId:'a',folded:'yes'}]})),/Invalid fold state entry/);
 assert.throws(()=>foldStateFor(null),/Invalid folding ranges/);
 assert.throws(()=>foldingRanges(42),/Folding source must be text/);
 assert.throws(()=>foldingRanges('x'.repeat(MAX_FOLD_SOURCE_BYTES+1)),/byte limit/);
});

test('opt-in retention persists fold state and refuses stale or changed copies',()=>{
 const store=new Map();
 const storage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)};
 const retention=createFoldStateRetention(storage);
 const state=serializeFoldState(foldStateFor(foldingRanges(sample),['fold:0']));
 assert.equal(retention.enabled(),false);
 assert.throws(()=>retention.save(state),/retention is off/);
 retention.enable(state);
 assert.equal(retention.enabled(),true);
 assert.equal(retention.retained(),state);
 assert.throws(()=>retention.enable(state),/already enabled/);
 assert.throws(()=>retention.save('{"schema":"other"}'),/Invalid fold state/);
 retention.stop();
 assert.equal(retention.enabled(),false);
 assert.deepEqual(parseFoldState(retention.restore(state)),parseFoldState(state));
 assert.throws(()=>retention.restore('{"schema":"other"}'),/missing or changed/);
 store.set(FOLD_STATE_KEY,'{"schema":"changed"}');
 assert.throws(()=>retention.restore(state),/missing or changed/);
 assert.throws(()=>retention.discard(state),/missing or changed/);
 store.set(FOLD_STATE_KEY,state);
 retention.discard(state);
 assert.equal(store.has(FOLD_STATE_KEY),false);
 assert.throws(()=>retention.enable('{"schema":"other"}'),/Invalid fold state/);
});