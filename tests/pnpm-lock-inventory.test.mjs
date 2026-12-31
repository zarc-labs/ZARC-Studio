// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* tools/pnpm-lock.mjs is the reader that makes the application under `v0-workbench/` visible to
   `tools/licence.mjs` and the SBOM. Before it, 395 locked package versions appeared in no inventory the
   repository publishes: `tools/licence.mjs` parsed `package-lock.json` only, and the SBOM's own note
   said the lockfile "carries no license metadata" while silently excluding this tree entirely.

   These tests pin the reader against the COMMITTED lockfile, not a fixture, because the whole claim is
   about the bytes in this repository. A reader that only passes on a synthetic sample would not detect
   the shape drift that would silently shrink a published inventory. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePnpmLock, splitKey, defaultLockfile} from '../tools/pnpm-lock.mjs';

const text=readFileSync(defaultLockfile,'utf8');
const parsed=parsePnpmLock(text,{source:'v0-workbench/pnpm-lock.yaml'});
const manifest=JSON.parse(readFileSync(new URL('../v0-workbench/package.json',import.meta.url),'utf8'));

test('splitKey decodes the two key shapes a pnpm v9 lockfile uses',()=>{
 assert.deepEqual(splitKey('@babel/core@7.29.7'),{name:'@babel/core',version:'7.29.7',peers:false});
 assert.deepEqual(splitKey('next@16.4.6(@babel/core@7.29.7)(react-dom@19.2.4(react@19.2.4))'),
  {name:'next',version:'16.4.6',peers:true});
 // Refused rather than guessed: a name-less key or a version that is not a release.
 assert.equal(splitKey('lockfileVersion'),null);
 assert.equal(splitKey('@scope/name'),null);
 assert.equal(splitKey('pkg@latest'),null);
});

test('the committed lockfile parses to a complete, shape-clean inventory',()=>{
 assert.equal(parsed.lockfileVersion,'9.0');
 assert.equal(parsed.snapshots,395,'snapshot keys');
 assert.equal(parsed.packages,395,'package keys');
 assert.equal(parsed.entries.length,395,'unique name@version pairs');
 assert.equal(parsed.unparsed,0,'every key matched the name@version shape; a new shape must throw, not drop');
 assert.equal(parsed.peerSuffixed,28,'peer-suffixed keys collapse onto their base version');
 // A reader that counted nested lines as keys would inflate the inventory, so prove the section bound.
 assert.ok(!parsed.entries.some(entry=>['dependencies','devDependencies','transitivePeerDependencies'].includes(entry.name)),
  'nested mapping keys must not become packages');
});

test('the inventory is deterministic and duplicate-free',()=>{
 const again=parsePnpmLock(text,{source:'control'});
 assert.deepEqual(again.entries,parsed.entries,'two reads of the same bytes must agree');
 const ids=parsed.entries.map(entry=>`${entry.name}@${entry.version}`);
 assert.equal(new Set(ids).size,ids.length,'no name@version appears twice');
 // Ordering is what makes a regenerated inventory reviewable as a diff. Asserted concretely rather than
 // against the generator's own comparator, which would pass for any sort it chose.
 assert.ok(ids.indexOf('@babel/core@7.29.7')<ids.indexOf('next@16.4.6'),
  'scoped names sort before unscoped, so a regenerated table diff stays stable');
 assert.ok(ids.indexOf('next@16.4.6')<ids.indexOf('react@19.2.4'));
});

test('direct scope is derived from the importer declarations, not from a name list',()=>{
 const declared=Object.keys(manifest.dependencies??{}).length;
 const declaredDev=Object.keys(manifest.devDependencies??{}).length;
 assert.equal(parsed.declaredDirect,declared+declaredDev,
  `the lockfile resolves ${parsed.declaredDirect} importer declarations against ${declared} runtime + ${declaredDev} development`);
 const direct=parsed.entries.filter(entry=>entry.scope==='direct');
 assert.equal(direct.length,declared+declaredDev);
 assert.equal(direct.filter(entry=>entry.dev).length,declaredDev,'development declarations are distinguishable');
 for(const name of Object.keys(manifest.dependencies??{})){
  assert.ok(direct.some(entry=>entry.name===name),`declared runtime dependency ${name} is direct`);
 }
 // The same package name can appear at two versions; only the declared one is direct.
 const postcss=parsed.entries.filter(entry=>entry.name==='postcss');
 assert.ok(postcss.length>1,'positive control: postcss is locked at more than one version');
 assert.equal(postcss.filter(entry=>entry.scope==='direct').length,1,
  'a second locked version of a declared package is transitive, not direct by a name-only match');
});

test('the reader fails closed on a lockfile it does not understand',()=>{
 assert.throws(()=>parsePnpmLock('lockfileVersion: \'6.0\'\nimporters: {}\n',{source:'v6'}),
  /decodes 9\.x only/,'a version it has not been reviewed against is refused, not parsed optimistically');
 assert.throws(()=>parsePnpmLock('settings:\n  autoInstallPeers: true\n',{source:'no version'}),
  /declares no lockfileVersion/);
 assert.throws(()=>parsePnpmLock("lockfileVersion: '9.0'\nsnapshots:\n  'weird key here': {}\n",{source:'odd shape'}),
  /outside the name\@version shape/,'an unparseable key throws instead of publishing a shorter inventory');
 assert.throws(()=>parsePnpmLock("lockfileVersion: '9.0'\nsnapshots:\n",{source:'empty'}),
  /yielded no package keys/);
});
