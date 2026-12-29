// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLayoutRecovery,CURRENT_LAYOUT_KEY,readNamedLayouts,NAMED_LAYOUTS_KEY,NAMED_LAYOUT_LIMIT} from '../studio/layout-recovery.mjs';
const validate=v=>{if(!v||!['vehicle','software'].includes(v.page)||!Number.isInteger(v.ratio))throw Error('Invalid layout');return {page:v.page,ratio:v.ratio};};
const sample={page:'vehicle',ratio:50};
function fixture(){const values=new Map();let writes=0;const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>{writes++;values.set(k,v);},removeItem:k=>values.delete(k)};return {values,storage,writes:()=>writes,recovery:createLayoutRecovery(storage,validate)};}
test('current layout is off by default, explicit retention resumes after restart',()=>{const f=fixture(),r=f.recovery;assert.equal(r.resume(),null);assert.throws(()=>r.save(sample));r.enable({...sample,secret:'not retained'});assert.equal(r.enabled(),true);assert.equal(f.writes(),1);r.save(sample);assert.equal(f.writes(),1);r.save({page:'software',ratio:65});assert.equal(f.writes(),2);const restarted=createLayoutRecovery(f.storage,validate);assert.deepEqual(restarted.resume(),{page:'software',ratio:65});assert.equal(restarted.enabled(),true);assert.doesNotMatch(restarted.retained(),/secret/);restarted.forget(restarted.retained());assert.equal(restarted.enabled(),false);assert.equal(restarted.retained(),null);});
test('observed concurrent preference change is not overwritten or deleted',()=>{const f=fixture(),r=f.recovery;r.enable(sample);const old=r.retained();f.values.set(CURRENT_LAYOUT_KEY,'foreign');assert.throws(()=>r.save(sample),/changed elsewhere/);assert.equal(r.enabled(),false);assert.throws(()=>r.forget(old));assert.equal(r.retained(),'foreign');assert.throws(()=>r.resume());});
test('invalid or oversized record remains for explicit removal',()=>{const f=fixture(),r=f.recovery;for(const raw of ['{}','{"version":1,"layout":{"page":"bad","ratio":50}}','x'.repeat(65537)]){f.values.set(CURRENT_LAYOUT_KEY,raw);assert.throws(()=>r.resume());assert.equal(r.enabled(),false);assert.equal(r.retained(),raw);assert.throws(()=>r.enable(sample));r.forget(raw);assert.equal(r.retained(),null);}});
test('failed explicit removal stops further automatic layout retention',()=>{
 const f=fixture(),r=f.recovery;r.enable(sample);const retained=r.retained();
 f.storage.removeItem=()=>{throw Error('Storage unavailable');};
 assert.throws(()=>r.forget(retained),/Storage unavailable/);
 assert.equal(r.enabled(),false);assert.equal(r.retained(),retained);
 assert.throws(()=>r.save({page:'software',ratio:65}),/retention is off/);
 assert.equal(f.writes(),1);
 f.storage.removeItem=k=>f.values.delete(k);r.forget(retained);assert.equal(r.retained(),null);
});
test('inspect is read-only and requires the reviewed layout identity',()=>{
 const f=fixture();f.recovery.enable(sample);const r=createLayoutRecovery(f.storage,validate),raw=r.retained();
 const inspected=r.inspect(raw);assert.deepEqual(inspected,sample);inspected.ratio=70;
 assert.equal(r.enabled(),false);assert.equal(r.retained(),raw);assert.equal(f.writes(),1);
 f.values.set(CURRENT_LAYOUT_KEY,JSON.stringify({version:1,layout:{page:'software',ratio:60}}));
 assert.throws(()=>r.inspect(raw),/changed elsewhere/);assert.throws(()=>r.resume(raw),/changed elsewhere/);
 assert.equal(r.enabled(),false);assert.equal(f.writes(),1);
});

test('layout retention verifies write and removal read-back before reporting success',()=>{
 const {values,storage}=fixture();let writeMode='ignore',removeMode='ignore';
 const adapted={...storage,setItem(k,value){if(writeMode==='normal')storage.setItem(k,value);else if(writeMode==='foreign')values.set(k,'foreign');},removeItem(k){if(removeMode==='normal')storage.removeItem(k);}};
 const r=createLayoutRecovery(adapted,validate);
 assert.throws(()=>r.enable(sample),/write could not be confirmed/);assert.equal(r.enabled(),false);assert.equal(r.retained(),null);
 writeMode='normal';r.enable(sample);const before=r.retained();writeMode='ignore';assert.throws(()=>r.save({page:'software',ratio:65}),/write could not be confirmed/);assert.equal(r.enabled(),false);assert.equal(r.retained(),before);
 assert.throws(()=>r.forget(before),/removal could not be confirmed/);assert.equal(r.retained(),before);assert.equal(r.enabled(),false);
 removeMode='normal';r.forget(before);assert.equal(r.retained(),null);
 writeMode='foreign';assert.throws(()=>r.enable(sample),/write could not be confirmed/);assert.equal(r.enabled(),false);assert.equal(r.retained(),'foreign');
});

test('a named-layout read reports every entry it refused instead of dropping it',()=>{
 assert.deepEqual(NAMED_LAYOUTS_KEY,'zarc.next.layouts.v1','the reader must govern the store the shell already uses');
 // Empty and absent are not refusals: nothing was lost.
 for(const absent of [null,''])assert.deepEqual(readNamedLayouts(absent,validate),{layouts:[],refusals:[],truncated:0,unreadable:false});
 // A valid list survives unchanged.
 const good=JSON.stringify([{name:'Desk',layout:sample}]);
 assert.deepEqual(readNamedLayouts(good,validate).layouts,[{name:'Desk',layout:{page:'vehicle',ratio:50}}]);
 assert.deepEqual(readNamedLayouts(good,validate).refusals,[]);
 // The defect this covers: a schema-stale entry used to vanish with no trace, and the truncated
 // list was the only thing the next save could write back — so it was destroyed as well as hidden.
 const stale={name:'Stale',layout:{page:'bogus'}};
 const nameless={layout:sample};
 const mixed=JSON.stringify([{name:'Desk',layout:sample},stale,nameless]);
 const read=readNamedLayouts(mixed,validate);
 assert.deepEqual(read.layouts.map(l=>l.name),['Desk'],'valid entries still load');
 assert.equal(read.refusals.length,2,'every refused entry is reported, not counted as absent');
 assert.deepEqual(read.refusals.map(r=>[r.index,r.name,r.reason]),
  [[1,'Stale','validation-refused'],[2,null,'no-name']],'the code names the failure; the index names the entry');
 assert.match(read.refusals[0].detail,/Invalid layout/,'the validator reason that used to be thrown away is kept');
 // `raw` is the anti-data-loss half of the contract: the refused element is handed back intact so
 // the writer can re-serialise it instead of deleting what it never displayed.
 assert.deepEqual(read.refusals[0].raw,stale);
 assert.deepEqual(read.refusals[1].raw,nameless);
 assert.equal(read.unreadable,false);
 // A store that is not JSON at all is unreadable, and says so, rather than reading as empty.
 const broken=readNamedLayouts('{not json',validate);
 assert.equal(broken.unreadable,true);assert.equal(broken.layouts.length,0);
 assert.deepEqual(broken.refusals.map(r=>[r.index,r.reason]),[[null,'not-json']]);
 assert.deepEqual(broken.refusals[0].raw,'{not json','the unreadable bytes are preserved for review');
 const notList=readNamedLayouts('{"a":1}',validate);
 assert.equal(notList.unreadable,true);assert.deepEqual(notList.refusals[0].reason,'not-a-list');
 const oversize=readNamedLayouts('x'.repeat(65537),validate);
 assert.equal(oversize.unreadable,true);assert.deepEqual(oversize.refusals[0].reason,'over-size');
 // The cap is a stated truncation, not a silent slice — and each dropped entry keeps its own bytes.
 const many=Array.from({length:NAMED_LAYOUT_LIMIT+3},(_,i)=>({name:'L'+i,layout:sample}));
 const capped=readNamedLayouts(JSON.stringify(many),validate);
 assert.equal(capped.layouts.length,NAMED_LAYOUT_LIMIT);
 assert.equal(capped.truncated,3,'entries beyond the limit are counted');
 assert.deepEqual(capped.refusals.map(r=>[r.index,r.name,r.reason]),
  [[20,'L20','over-limit'],[21,'L21','over-limit'],[22,'L22','over-limit']],
  'every entry beyond the limit is named at its own index, not lumped into one line');
 assert.deepEqual(capped.refusals.map(r=>r.raw),many.slice(NAMED_LAYOUT_LIMIT),
  'and none of them is deleted by a later save');
 // Duplicate names and unusable names are refusals with a code, matching the old predicate.
 const dup=readNamedLayouts(JSON.stringify([{name:'A',layout:sample},{name:'A',layout:sample},{name:'   ',layout:sample},{name:'x'.repeat(61),layout:sample}]),validate);
 assert.deepEqual(dup.layouts.map(l=>l.name),['A']);
 assert.deepEqual(dup.refusals.map(r=>r.reason),['duplicate-name','no-name','name-too-long']);
 // A validator that throws a non-Error still produces a reportable detail.
 assert.doesNotThrow(()=>readNamedLayouts(JSON.stringify([{name:'A',layout:{page:'bad'}}]),()=>{throw 'plain string';}));
 assert.match(readNamedLayouts(JSON.stringify([{name:'A',layout:{}}]),()=>{throw 'boom';}).refusals[0].detail,/boom/);
 assert.throws(()=>readNamedLayouts('[]',null),/Layout validator required/);
});

test('the named-layout refusal codes are machine-readable tokens, not prose',()=>{
 // tests/i18n-lint.test.mjs ratchets bare prose per studio module and
 // tests/i18n-split-parity.test.mjs pins the catalog at 1220 keys with a shrink-only byte ceiling,
 // so the refusal vocabulary has to stay single-token. This pins the property rather than asking a
 // future change to re-derive it: a code that grows a space becomes unreportable, not just untidy.
 const source=readFileSync(new URL('../studio/layout-recovery.mjs',import.meta.url),'utf8');
 const codes=[...source.matchAll(/refuse\([^,]+,[^,]+,'([a-z][a-z-]*)'/g)].map(m=>m[1]);
 assert.deepEqual([...new Set(codes)].sort(),
  ['duplicate-name','name-too-long','no-name','not-a-list','not-json','over-limit','over-size','validation-refused'],
  'every refusal path in the reader is covered by a code');
 for(const code of codes)assert.doesNotMatch(code,/\s|\p{Lu}/u,code+' must stay a lowercase single token');
});

test('the shell boots through the refusal-carrying reader and cannot save over a store it could not read',()=>{
 // The silent-loss path lived in studio/app.mjs, not in this module, so the fix is only real if the
 // composition keeps using the reader. These pins are on source because the browser module cannot be
 // imported here; the behaviour they protect is exercised above against readNamedLayouts itself.
 const app=readFileSync(new URL('../studio/app.mjs',import.meta.url),'utf8');
 const boot=app.match(/^let namedLayouts=.*$/m);
 assert.ok(boot,'the named-layout boot line is present');
 assert.match(boot[0],/^let namedLayouts=namedLayoutRead\.layouts,layoutRefusals=namedLayoutRead\.refusals;$/,
  'boot takes both the kept list and the refused list — a list alone is the bug');
 assert.match(app,/const namedLayoutRead=readNamedLayouts\(localStorage\.getItem\(NAMED_LAYOUTS_KEY\),validateLayout\);/,
  'the store read at boot is the same store the shell writes');
 const persist=app.slice(app.indexOf('function persistLayouts('),app.indexOf('function restoreLayout('));
 assert.match(persist,/if\(blocked\)throw Error\(blocked\.reason\)/,
  'a store that could not be parsed at all is refused rather than replaced');
 assert.match(persist,/json\(\[\.\.\.next,\.\.\.carried\]\)/,
  'entries the reader refused are re-serialised, not dropped by the next unrelated save');
 assert.match(persist,/layoutRefusals=readNamedLayouts\(localStorage\.getItem\(NAMED_LAYOUTS_KEY\),validateLayout\)\.refusals/,
  'the refusal set tracks what is actually stored after a write');
 assert.doesNotMatch(persist,/catch\{\}/,'no branch of the save path may swallow its own failure');
 assert.match(app,/\$\('layoutStatus'\)\.dataset\.layoutRefusals=String\(layoutRefusals\.length\)/,
  'the count is disclosed in machine-readable form on the status element');
 assert.match(app,/console\.warn\('zarc-layout-refused'/,'and each refusal is named on the console');
});
