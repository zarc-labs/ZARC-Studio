/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §36 tests: the build-time unit-test corpus manifest and the cockpit
   corpus surface that reads it. The manifest is a declared corpus, so every
   assertion here is about structure, determinism and honest non-claims. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {discoverTests} from '../tools/run-tests.mjs';
import {buildTestManifest,extractTitles,TEST_MANIFEST_SCHEMA,MANIFEST_TARGET,readCommittedManifest} from '../tools/de-test-manifest.mjs';
import {admitTestManifest,searchCorpus,CORPUS_SCHEMA,MAX_CORPUS_TITLES} from '../lab/w3-ux-cockpit.mjs';

const manifest=()=>JSON.parse(buildTestManifest());

test('the corpus manifest describes the discovered suite set exactly',()=>{
 const text=buildTestManifest(),document=JSON.parse(text);
 assert.equal(document.schema,TEST_MANIFEST_SCHEMA);
 assert.equal(document.acceptance,'NOT RUN');
 assert.equal(document.titleExtraction,'static-declaration');
 const discovered=discoverTests('tests').sort();
 assert.equal(document.suiteCount,discovered.length);
 assert.deepEqual(document.suites.map(s=>s.file),discovered.map(f=>f.split('\\').join('/')));
 assert.equal(document.testCount,document.suites.reduce((n,suite)=>n+suite.titles.length,0));
 for(const suite of document.suites){
  assert.match(suite.sha256,/^[a-f0-9]{64}$/);
  assert.ok(suite.bytes>0);
  assert.ok(suite.titles.every(title=>typeof title==='string'&&title.length>0&&title.length<=200));
 }
});

test('the corpus manifest is byte-identical across constructions',()=>{
 assert.equal(buildTestManifest(),buildTestManifest());
 assert.equal(buildTestManifest().endsWith('\n'),true);
 // The committed document is the emitted document: no drift, no hand edits.
 assert.equal(readCommittedManifest(),buildTestManifest());
 assert.ok(readFileSync(MANIFEST_TARGET,'utf8').includes('"acceptance": "NOT RUN"'));
});

test('a discovered suite with no titles of its own still serializes and round-trips',()=>{
 // A re-export shim can enter discovery without declaring anything of its own:
 // it imports a candidate suite so the corpus runs it, and contributes no titles.
 // The compaction step used to match an empty array's opening bracket, swallow
 // the following lines up to the next closing bracket, and throw inside
 // JSON.parse — so the generator could not produce a manifest at all.
 const text=buildTestManifest(),document=JSON.parse(text);
 const empty=document.suites.filter(suite=>suite.titles.length===0);
 assert.ok(Array.isArray(empty),'zero-title suites are represented, never dropped');
 assert.equal(document.suiteCount,discoverTests('tests').length);
 for(const suite of empty){
  const at=text.indexOf('"file": "'+suite.file+'"');
  assert.ok(at>=0,'every discovered suite must appear in the emitted document');
  assert.ok(/"titles": \[\]/.test(text.slice(at,at+4000)),
   suite.file+' must be emitted with an inline empty titles array');
 }
 // Positive control for the compaction the step exists to perform: non-empty
 // title lists stay on one line, so an "all arrays inline" claim is not vacuous.
 assert.ok(text.includes('"titles": ["'),'non-empty titles arrays must stay compact');
 assert.ok(!text.includes('"titles": [\n'),'no titles array may span lines');
 assert.equal(document.testCount,document.suites.reduce((n,suite)=>n+suite.titles.length,0));
});

test('title extraction reads declarations only and nests describe titles',()=>{
 const source=[
  "test('flat one',()=>{});",
  "  await test('indented two', async()=>{});",
  "describe('group',()=>{",
  " test('nested',()=>{});",
  "});",
  "// test('commented out',()=>{});",
  "const fixture=`test('inside a template literal',()=>{})`;"
 ].join('\n');
 // Only line-leading declarations count: a commented-out declaration and a
 // declaration embedded in another expression are not corpus entries.
 assert.deepEqual(extractTitles(source),['flat one','indented two','group › nested']);
 assert.deepEqual(extractTitles(''),[]);
 assert.deepEqual(extractTitles([
  "describe('outer',()=>{",
  " describe('inner',()=>{",
  "  test('deep',()=>{});",
  " });",
  " test('sibling',()=>{});",
  "});",
  "test('outside',()=>{});",
 ].join('\n')),['outer › inner › deep','outer › sibling','outside']);
});

test('a manifest document is admitted strictly and never claims a run result',()=>{
 const document=manifest();
 const corpus=admitTestManifest(document);
 assert.equal(corpus.schema,CORPUS_SCHEMA);
 assert.equal(corpus.acceptance,'NOT RUN');
 assert.equal(corpus.suiteCount,document.suiteCount);
 assert.equal(corpus.testCount,document.testCount);
 assert.ok(!('pass' in corpus)&&!('fail' in corpus));
 const mutate=change=>{const copy=JSON.parse(JSON.stringify(document));change(copy);return copy};
 assert.throws(()=>admitTestManifest(null),/must be an object/);
 assert.throws(()=>admitTestManifest(mutate(d=>{d.schema='other'})),/Unsupported test manifest schema/);
 assert.throws(()=>admitTestManifest(mutate(d=>{d.acceptance='PASS'})),/never a run result/);
 assert.throws(()=>admitTestManifest(mutate(d=>{d.testCount=d.testCount+1})),/counts disagree/);
 assert.throws(()=>admitTestManifest(mutate(d=>{d.suites.push({...d.suites[0]})})),/Duplicate test manifest suite/);
 assert.throws(()=>admitTestManifest(mutate(d=>{d.suites[0].sha256='nope'})),/checksum/);
 assert.throws(()=>admitTestManifest(mutate(d=>{d.suites[0].file='notes.txt'})),/\.test\.mjs/);
 assert.throws(()=>admitTestManifest(mutate(d=>{d.suites[0].titles=['']})),/Invalid test manifest title/);
 assert.throws(()=>admitTestManifest(mutate(d=>{d.suites[0].titles=Array.from({length:MAX_CORPUS_TITLES+1},(_,i)=>'t'+i)})),/title inventory/);
 assert.throws(()=>admitTestManifest(document,{maxSuites:1}),/suites must be an array/);
});

test('corpus search matches declared paths and titles and stays bounded',()=>{
 const corpus=admitTestManifest(manifest());
 const measurement=searchCorpus(corpus,{query:'measurement',limit:10});
 assert.ok(measurement.matched>0);
 assert.ok(measurement.suites.every(suite=>suite.file.includes('measurement')||suite.titles.some(t=>/measurement/i.test(t))));
 assert.equal(searchCorpus(corpus,{query:'ZZZ-no-such-test'}).matched,0);
 const one=searchCorpus(corpus,{query:'oscilloscope',limit:5});
 assert.equal(one.limit,5);
 assert.equal(one.acceptance,'NOT RUN');
 assert.equal(searchCorpus(corpus,{query:'   ',limit:1}).suites.length,1);
 assert.throws(()=>searchCorpus(null),/admitted manifest/);
 assert.throws(()=>searchCorpus(corpus,{limit:0}),/limit/);
 assert.throws(()=>searchCorpus(corpus,{query:5}),/Query must be text/);
});