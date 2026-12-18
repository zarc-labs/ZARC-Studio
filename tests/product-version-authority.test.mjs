/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Release-readiness consistency gate for the 1.0.0 single-source-of-truth
   contract. package.json holds the ONLY authoritative product-version
   declaration for ZARC Studio. Every other live product-version site must
   either derive from it (sdk/sdk-manifest.json via
   tools/de-sdk-package.mjs, docs/software-bill-of-materials.json via
   tools/w3-delivery-sbom.mjs) or state it (README badge, the latest CHANGELOG
   release heading). This suite fails closed on disagreement, on a
   prerelease-suffixed authority, and on any removal of the historical
   0.3.0-candidate / 0.3.0-draft identities from evidence/, because recorded
   evidence may not be laundered by a version sweep. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const ROOT=join(fileURLToPath(new URL('.',import.meta.url)),'..');
const read=path=>readFileSync(join(ROOT,path),'utf8');
const readJson=path=>JSON.parse(read(path));
const sha256=text=>createHash('sha256').update(text,'utf8').digest('hex');
const occurrences=(text,needle)=>text.split(needle).length-1;

// The authority: exactly one product-version declaration is allowed here.
const pkg=readJson('package.json');
const authority=pkg.version;

function walk(directory,out=[]){
 for(const entry of readdirSync(directory,{withFileTypes:true})){
  const path=join(directory,entry.name);
  if(entry.isDirectory())walk(path,out);
  else if(entry.isFile())out.push(path);
 }
 return out;
}

test('the authority is a plain release version, not a candidate suffix',()=>{
 assert.match(authority,/^\d+\.\d+\.\d+$/,
  `package.json version ${authority} must be a bare MAJOR.MINOR.PATCH release identity`);
 for(const suffix of ['-rc','-candidate','-draft','~','+','-alpha','-beta','-rc.'])
  assert.ok(!String(authority).includes(suffix),
   `the product-version authority must carry no ${suffix} prerelease suffix`);
 assert.equal(pkg.name,'zarc-studio','the authority must be the zarc-studio package');
});

test('package-lock.json root version fields equal the authority',()=>{
 const lock=readJson('package-lock.json');
 assert.equal(lock.version,authority,
  `package-lock.json top-level version ${lock.version} diverges from package.json ${authority}`);
 assert.equal(lock.packages[''].version,authority,
  `package-lock.json packages[""] version ${lock.packages[''].version} diverges from package.json ${authority}`);
 assert.equal(lock.packages[''].name,pkg.name,'lockfile root name must match the authority');
 // Exactly two product-version sites exist in the lockfile (the fields npm
 // writes for the root package). Dependency entries are DEPENDENCY namespace:
 // they keep their own pinned identities and never carry the product version.
 assert.equal(occurrences(read('package-lock.json'),`"version": "${authority}"`),2,
  'the lockfile must state the product version exactly twice: top level and packages[""]');
 for(const [key,entry] of Object.entries(lock.packages))
  if(key!=='')assert.notEqual(entry.version,authority,
   `lockfile dependency ${key} must not be restamped with the product version`);
});

test('the generated SDK mirror carries the authority version',()=>{
 const manifest=readJson(join('sdk','sdk-manifest.json'));
 assert.equal(manifest.product,'zarc-studio-sdk','the SDK mirror identity is unchanged');
 assert.equal(manifest.version,authority,
  `sdk/sdk-manifest.json version ${manifest.version} diverges from the authority ${authority}; regenerate with: node tools/de-sdk-package.mjs --out sdk`);
 assert.match(manifest.revision,/^[0-9a-f]{40}$/,
  'sdk/sdk-manifest.json revision is the generator-owned source pin (an ancestor commit by design), not a value to hand-edit');
 assert.doesNotMatch(manifest.version,/0\.3\.0/,'the generated SDK mirror must not keep the superseded product version');
});

test('the README badge states the authority and nothing older',()=>{
 const readme=read('README.md');
 const badge=readme.match(/^!\[Version:\s*([^\]]+)\]\((https:\/\/img\.shields\.io\/badge\/[^)]+)\)/m);
 assert.ok(badge,'README.md has no ![Version: X](https://img.shields.io/badge/version-...) badge');
 assert.equal(badge[1],authority,
  `README badge label ${badge[1]} diverges from the authority ${authority}`);
 // shields.io encodes the badge as /badge/<label>-<message>-<color> with each
 // literal hyphen inside a value doubled, so the version message is derived,
 // not hand-matched.
 const escaped=authority.replace(/-/g,'--');
 assert.match(badge[2],new RegExp('/badge/version-'+escaped+'-'),
  `README badge shields message does not encode the authority ${authority}: ${badge[2]}`);
 assert.equal(occurrences(readme,'0.3.0-rc.1'),0,'README still badges the superseded release candidate');
});

test('the latest CHANGELOG release heading equals the authority',()=>{
 const changelog=read('CHANGELOG.md');
 const headings=[...changelog.matchAll(/^## \[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2}))?/gm)];
 assert.ok(headings.length>0,'CHANGELOG.md declares no release heading');
 const latest=headings.find(entry=>entry[1].toLowerCase()!=='unreleased');
 assert.ok(latest,'CHANGELOG.md has no released section below [Unreleased]');
 assert.equal(latest[1],authority,
  `latest CHANGELOG heading ${latest[1]} diverges from the authority ${authority}`);
 assert.match(changelog,/## \[1\.0\.0\] - 2026-12-18/,'the 1.0.0 release entry must carry its release date');
 assert.match(changelog,/Independent review of this release: NOT RUN/,'the 1.0.0 entry must state that independent review is NOT RUN');
 assert.match(changelog,/NOT_QUALIFIED/,'the 1.0.0 entry must state that no hardware or target is qualified');
 assert.match(changelog,/No ZARC conformity, certification or standards-compliance claim is made/,'the 1.0.0 entry must make no conformity claim');
});

test('the derived SBOM projection matches the authority and the lockfile bytes',()=>{
 const sbom=readJson('docs/software-bill-of-materials.json');
 assert.equal(sbom.product,pkg.name,'SBOM product must be the authority package name');
 assert.equal(sbom.version,authority,
  `docs/software-bill-of-materials.json version ${sbom.version} diverges from the authority ${authority}; regenerate with: node tools/w3-delivery-sbom.mjs --out docs/software-bill-of-materials.json`);
 assert.equal(sbom.lockfileSha256,sha256(read('package-lock.json')),
  'the SBOM must record the digest of the lockfile actually committed; regenerate with: npm run sbom');
 assert.equal(sbom.rootLicense,pkg.license,'the SBOM restates the authority license declaration');
});

test('no live product-version site still declares the superseded version',()=>{
 const live=['package.json','package-lock.json','README.md','sdk/sdk-manifest.json',
  join('docs','software-bill-of-materials.json')];
 for(const path of live)
  assert.doesNotMatch(read(path),/0\.3\.0-rc/,`${path} still declares the superseded 0.3.0-rc product version`);
});

/* Recorded history may not be laundered by a version sweep. These floors are
   the counts measured when 1.0.0 was cut; the gate allows new evidence to be
   added and forbids the existing identities from being edited away. */
const HISTORY_FLOORS=[
 ['0.3.0-candidate',[
  ['evidence/tasks/rel-031.txt',6],
  ['evidence/tasks/rel-034.txt',1],
 ]],
 ['0.3.0-draft',[
  ['evidence/README.md',2],
  ['evidence/tasks/rel-012.txt',1],
  ['evidence/tasks/rel-020.txt',1],
  ['evidence/tasks/rel-031.txt',2],
  ['evidence/tasks/pkg-012.txt',1],
  ['evidence/node-tests-w8-2026-12-16.txt',1],
 ]],
];

test('the superseded candidate and draft identities remain recorded in evidence/',()=>{
 for(const [identity,records] of HISTORY_FLOORS){
  let total=0;
  for(const [path,floor] of records){
   assert.ok(statSync(join(ROOT,path)).isFile(),`recorded evidence ${path} was removed`);
   const found=occurrences(read(path),identity);
   assert.ok(found>=floor,
    `${path} records ${identity} ${found} time(s); at least ${floor} required — recorded evidence naming ${identity} must not be rewritten by a version change`);
  }
  for(const path of walk(join(ROOT,'evidence'))){
   const text=readFileSync(path,'utf8');
   if(text.includes('\0'))continue;
   total+=occurrences(text,identity);
  }
  const floor=records.reduce((sum,entry)=>sum+entry[1],0);
  assert.ok(total>=floor,
   `evidence/ as a whole must keep at least ${floor} verbatim ${identity} records; measured ${total} — history may not be laundered`);
 }
 const signed=read('evidence/tasks/rel-031.txt');
 assert.match(signed,/Tag: v0\.3\.0-candidate \(annotated, object 51a4e8f97bb3987334b201c6659fe663574f4f96\)/,
  'the recorded v0.3.0-candidate tag object must stay byte-verbatim in evidence');
});

test('the historical CHANGELOG and governance records stay verbatim',()=>{
 const changelog=read('CHANGELOG.md');
 assert.ok(occurrences(changelog,'0.3.0-draft')>=5&&occurrences(changelog,'0.3.0-candidate')>=2,
  'the CHANGELOG keeps its recorded 0.3.0-draft and v0.3.0-candidate history verbatim');
 assert.match(changelog,/## \[0\.3\.0-draft\] - 2026-12-17/,'the 0.3.0-draft section must stay published');
 assert.match(changelog,/`package.json` version moved from `0\.3\.0-draft` to `0\.3\.0-rc\.1`/,
  'the recorded 0.3.0-draft -> 0.3.0-rc.1 transition must stay verbatim');
 const prep=read(join('docs','governance','release-publication-prep-2026-12-17.md'));
 assert.ok(occurrences(prep,'0.3.0-candidate')>=1,
  'the dated release-publication preparation record must not be rewritten');
});
