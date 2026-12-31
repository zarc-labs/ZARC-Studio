/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: SBOM derivation regressions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildSbom,sbomText,deriveNonNpmRuntimes} from '../tools/w3-delivery-sbom.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>readFileSync(resolve(ROOT,path),'utf8');

const sampleLock=JSON.stringify({
 lockfileVersion:3,
 packages:{
  '':{name:'zarc-studio',version:'0.3.0-draft',license:'Apache-2.0'},
  'node_modules/babylonjs':{name:'babylonjs',version:'7.54.3',resolved:'https://registry.npmjs.org/babylonjs/-/babylonjs-7.54.3.tgz',integrity:'sha512-abc'},
  'node_modules/zlib':{name:'zlib',version:'1.0.0'},
 },
});
const samplePackage=JSON.stringify({name:'zarc-studio',version:'0.3.0-draft',license:'Apache-2.0'});

test('buildSbom derives sorted components from the lockfile',()=>{
 const sbom=buildSbom({lockText:sampleLock,packageText:samplePackage});
 assert.equal(sbom.product,'zarc-studio');
 assert.equal(sbom.rootLicense,'Apache-2.0');
 assert.deepEqual(sbom.components.map(component=>component.name),['babylonjs','zlib']);
 assert.equal(sbom.components[0].integrity,'sha512-abc');
 assert.equal(sbom.components[1].license,'UNDECLARED_IN_LOCKFILE');
 assert.equal(sbom.componentCount,2);
});

/* The application under `v0-workbench/` resolves from a pnpm lockfile that `package-lock.json` cannot
   express. Before tools/pnpm-lock.mjs the shipped SBOM enumerated 1 component and said nothing about the
   395 package versions behind the product surface — a transparency document that read as complete. These
   assertions pin the section, its honest licence state, and the fact that the npm list keeps its meaning. */
test('the committed SBOM carries the application pnpm graph as its own section',()=>{
 const sbom=buildSbom({lockText:read('package-lock.json'),packageText:read('package.json'),
  pnpmText:read('v0-workbench/pnpm-lock.yaml')});
 assert.ok(sbom.pnpm,'the second package manager must be published, not omitted');
 assert.equal(sbom.pnpm.componentCount,395,'locked package versions in v0-workbench/pnpm-lock.yaml');
 assert.equal(sbom.pnpm.directCount,18,'11 runtime + 7 development declarations');
 assert.equal(sbom.pnpm.packageManager,'pnpm');
 assert.equal(sbom.componentCount,1,'the npm component list keeps its pinned meaning');
 assert.equal(sbom.components.length,1,'pnpm entries must not be merged into the npm list');
 for(const component of sbom.pnpm.components){
  assert.equal(component.license,'UNDECLARED_IN_LOCKFILE',component.name);
  assert.equal(component.integrity,undefined,'a pnpm v9 lockfile has no integrity field; none is invented');
  assert.equal(component.resolved,undefined,'no registry URL is asserted from a lockfile that carries none');
 }
 assert.match(sbom.note,/v0-workbench/,'the npm note must point at the second section, not imply completeness');
 assert.match(sbom.pnpm.note,/admits nothing/i,'the section states its own limit');
 // A malformed second lockfile must fail the build rather than publish a document without it.
 assert.throws(()=>buildSbom({lockText:read('package-lock.json'),packageText:read('package.json'),
  pnpmText:["lockfileVersion: '6.0'",'packages:{}',''].join('\n')}),/decodes 9\.x only/);
});

test('buildSbom never invents licenses and is deterministic',()=>{
 const a=buildSbom({lockText:sampleLock,packageText:samplePackage});
 const b=buildSbom({lockText:sampleLock,packageText:samplePackage});
 assert.equal(sbomText(a),sbomText(b));
 assert.ok(sbomText(a).endsWith('\n'));
 for(const component of a.components)assert.ok(!/MIT|GPL|BSD/.test(component.license));
});

test('buildSbom refuses malformed inputs',()=>{
 assert.throws(()=>buildSbom({lockText:'not json',packageText:samplePackage}),/package-lock/);
 assert.throws(()=>buildSbom({lockText:sampleLock,packageText:'nope'}),/package.json/);
 assert.throws(()=>buildSbom({lockText:'{}',packageText:samplePackage}),/lockfileVersion/);
 assert.throws(()=>buildSbom({lockText:'{"lockfileVersion":3}',packageText:samplePackage}),/packages/);
});

test('the repository SBOM covers the admitted dependency',()=>{
 const sbom=buildSbom({lockText:read('package-lock.json'),packageText:read('package.json')});
 assert.ok(sbom.componentCount>=1);
 assert.ok(sbom.components.some(component=>component.name==='babylonjs'&&component.version==='7.54.3'));
 assert.equal(sbom.rootLicense,'Apache-2.0');
 assert.match(sbom.note,/no license/i);
});

// S3-017: the product needs a Python interpreter, the CI suites install Playwright
// on demand and the desktop runtime is an operator-supplied Electron candidate.
// An npm-only bill of materials hid that from release-asset consumers.
test('the declared non-npm runtime section rides the document without probing the host',()=>{
 const nonNpm=deriveNonNpmRuntimes({packageText:read('package.json')});
 assert.deepEqual(nonNpm.runtimes.map(entry=>entry.name),['python','node','playwright','electron']);
 for(const entry of nonNpm.runtimes){
  assert.ok(entry.declaredIn,entry.name+' must name the file the declaration was read from');
  assert.match(entry.status,/NOT INSTALLED/,entry.name+' must keep the honest not-installed status');
 }
 const sbom=buildSbom({lockText:read('package-lock.json'),packageText:read('package.json'),nonNpmRuntimes:nonNpm});
 assert.equal(sbom.nonNpmRuntimes,nonNpm);
 assert.equal(sbom.componentCount,1,'the section must not leak runtimes into the npm component list');
 // Legacy call sites without the option keep the old document shape (sample package
 // carries no desktopCandidate; nothing is invented for it).
 assert.equal('nonNpmRuntimes' in buildSbom({lockText:sampleLock,packageText:samplePackage}),false);
 assert.throws(()=>deriveNonNpmRuntimes({packageText:'{}'}),/desktopCandidate/);
 assert.equal(sbomText(buildSbom({lockText:read('package-lock.json'),packageText:read('package.json'),nonNpmRuntimes:deriveNonNpmRuntimes({packageText:read('package.json')})})),
  sbomText(buildSbom({lockText:read('package-lock.json'),packageText:read('package.json'),nonNpmRuntimes:nonNpm})),
  'the derivation must be deterministic across calls');
});