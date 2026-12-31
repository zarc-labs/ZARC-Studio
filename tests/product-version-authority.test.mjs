/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Release-readiness consistency gate for the single-source-of-truth product
   version contract. package.json holds the ONLY authoritative product-version
   declaration for ZARC Studio. Every other live product-version site must
   either derive from it (package-lock.json via npm, sdk/sdk-manifest.json via
   tools/de-sdk-package.mjs, docs/software-bill-of-materials.json via
   tools/w3-delivery-sbom.mjs) or state it (README badge, the CHANGELOG release
   heading).

   The product release identity is whatever the authority declares and this gate
   never names one, so the contract survives a bump. Earlier version identities
   (0.1.0-draft, 0.3.0-draft, 0.3.0-rc.1, 0.3.0-candidate, 1.0.0) were never
   product releases and are not carried forward as release history, so this gate
   asserts a SINGLE-RELEASE contract: exactly one release heading exists, it
   equals the authority, and no other version is presented as a release. It fails
   closed on disagreement between the authority and any derived site, on a
   prerelease-suffixed authority, on a second release heading, and on a derived
   artifact that no longer matches a rebuild from the authority. The companion
   suite tests/version-single-source-guard.test.mjs guards the path and
   hardcoding halves of the same contract. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join,relative} from 'node:path';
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
 // One declaration only: a second version key in the authority file would make
 // the "one place" claim false at its source.
 assert.equal(occurrences(read('package.json'),'"version":'),1,
  'package.json must declare the product version exactly once');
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
 // The mirror is derived, so it may state only the authority — never a version
 // of its own and never a prerelease identity.
 assert.match(manifest.version,/^\d+\.\d+\.\d+$/,
  'the generated SDK mirror must state a bare release version');
 assert.match(manifest.honestNote,new RegExp(`ZARC Studio ${authority.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\.`),
  'the SDK honestNote must name the authority version');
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
});

test('the changelog declares exactly one product release and it is the authority',()=>{
 const changelog=read('CHANGELOG.md');
 const headings=[...changelog.matchAll(/^## \[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2}))?/gm)];
 assert.ok(headings.length>0,'CHANGELOG.md declares no release heading');
 const released=headings.filter(entry=>entry[1].toLowerCase()!=='unreleased');
 // FIRST RELEASE: there is no earlier product release, so a second released
 // heading is a defect — it would re-introduce a version identity the estate
 // has unified away.
 assert.equal(released.length,1,
  `CHANGELOG.md must declare exactly one product release; found ${released.length}: ${released.map(e=>e[1]).join(', ')}`);
 const latest=released[0];
 assert.equal(latest[1],authority,
  `the only CHANGELOG release heading ${latest[1]} diverges from the authority ${authority}`);
 assert.ok(latest[2],
  `the ${authority} release entry must carry its release date as "## [${authority}] - YYYY-MM-DD"`);
 // The claim-limiting statements are invariants of the release posture and are
 // asserted without naming any version, so they survive a future bump.
 assert.match(changelog,/Independent review of this release: NOT RUN/,'the release entry must state that independent review is NOT RUN');
 assert.match(changelog,/NOT_QUALIFIED/,'the release entry must state that no hardware or target is qualified');
 assert.match(changelog,/No ZARC conformity, certification or standards-compliance claim is made/,'the release entry must make no conformity claim');
 assert.match(changelog,/Product acceptance: NOT RUN/,'the release entry must state that product acceptance is NOT RUN');
});

/* The SBOM used to be text-scanned like the other sites, which was sound only while it enumerated one
   dependency. It now carries the application's 395 locked pnpm versions, and `gensync@1.0.0-beta.2` is
   real third-party data that a blanket ban would have suppressed by deleting it from the inventory —
   the opposite of why the section exists. So the guard is scoped to where a PRODUCT identity can live:
   every string leaf of the document is examined, and a prerelease-shaped token is refused anywhere
   except the `version` field of an enumerated component. */
const PRERELEASE=/\d+\.\d+\.\d+-(?:rc|candidate|draft|alpha|beta|pre\d*)[\w.]*/;
const COMPONENT_VERSION=/^(?:pnpm\.)?components\[\d+\]\.version$/;
function stringLeaves(value,prefix,out){
 if(typeof value==='string')out.push([prefix,value]);
 else if(Array.isArray(value))value.forEach((item,index)=>stringLeaves(item,`${prefix}[${index}]`,out));
 else if(value&&typeof value==='object'){
  for(const[key,child]of Object.entries(value))stringLeaves(child,prefix?`${prefix}.${key}`:key,out);
 }
 return out;
}
function prereleaseSites(sbom){
 return stringLeaves(sbom,'',[]).filter(([path,value])=>PRERELEASE.test(value)&&!COMPONENT_VERSION.test(path))
  .map(([path,value])=>`${path}: ${value.match(PRERELEASE)[0]}`);
}

test('no live product-version site states a version other than the authority',()=>{
 const live=['package.json','package-lock.json','README.md',join('sdk','sdk-manifest.json')];
 // Only VERSION-SHAPED prerelease tokens are refused. Words such as
 // "candidate-only" or the script name "start:desktop-candidate" are posture
 // and tooling identifiers, not product versions, and are not touched here.
 const prerelease=new RegExp(PRERELEASE.source,'g');
 for(const path of live){
  const text=read(path);
  const found=text.match(prerelease)??[];
  assert.deepEqual(found,[],
   `${path} still names a prerelease-suffixed product identity: ${found.join(', ')}`);
 }
 const sbom=readJson(join('docs','software-bill-of-materials.json'));
 assert.deepEqual(prereleaseSites(sbom),[],
  'the SBOM may carry a prerelease only as an enumerated dependency version, never as product identity');
 // The dependency-version half of that permission must be real, not a blanket pass: prove the one
 // token the document actually carries is enumerated, and that the same predicate still refuses it
 // anywhere else.
 const enumerated=sbom.components.concat(sbom.pnpm?.components??[]).filter(component=>PRERELEASE.test(component.version));
 assert.ok(enumerated.length>=1,'positive control: the committed inventory contains a prerelease dependency version');
 const mutant=structuredClone(sbom);
 mutant.version=`${authority}-beta.1`;
 assert.deepEqual(prereleaseSites(mutant),[`version: ${authority}-beta.1`],
  'a prerelease in the product version field must be refused');
 mutant.version=authority;
 mutant.note='released as 9.9.9-rc.1';
 assert.deepEqual(prereleaseSites(mutant),['note: 9.9.9-rc.1'],
  'a prerelease in SBOM prose must be refused, not treated as inert metadata');
 mutant.note=sbom.note;
 mutant.nonNpmRuntimes.runtimes[0].declaredVersion='1.2.3-beta.4';
 assert.equal(prereleaseSites(mutant).length,1,
  'a declared runtime version is not a component row, so a new field cannot borrow the permission');
 // The lockfile's dependency namespace keeps its own pins; only the two root
 // sites are product-version sites, and both are asserted above.
 const lock=readJson('package-lock.json');
 assert.equal(lock.version,authority);
 assert.equal(lock.packages[''].version,authority);
});

test('the derived SBOM projection matches the authority and the lockfile bytes',()=>{
 const sbom=readJson(join('docs','software-bill-of-materials.json'));
 assert.equal(sbom.product,pkg.name,'SBOM product must be the authority package name');
 assert.equal(sbom.version,authority,
  `docs/software-bill-of-materials.json version ${sbom.version} diverges from the authority ${authority}; regenerate with: npm run sbom -- --out docs/software-bill-of-materials.json`);
 assert.equal(sbom.lockfileSha256,sha256(read('package-lock.json')),
  'the SBOM must record the digest of the lockfile actually committed; regenerate with: npm run sbom -- --out docs/software-bill-of-materials.json');
 assert.equal(sbom.rootLicense,pkg.license,'the SBOM restates the authority license declaration');
 // A first release has one component carrying the product version; the single
 // dependency entry must never be restamped with it.
 for(const component of sbom.components??[])
  assert.notEqual(component.version,authority,
   `SBOM component ${component.name} must not be restamped with the product version`);
});

test('the version-agnostic upstream trees are the only cross-repository paths cited',()=>{
 // The ZARC requirements and architecture trees were lifted to version-agnostic
 // paths. A citation that re-introduces a version component names a directory
 // that no longer exists, so it is refused here rather than left to rot.
 //
 // One recorded snapshot and its generated projection are excluded, and both
 // exclusions are pins rather than oversights:
 //   requirements/upstream-baseline.json — the recorded upstream baseline
 //     SNAPSHOT. Its exact bytes are pinned by
 //     basis.upstream_snapshot_blob in requirements/upstream-applicability.json
 //     (enforced by tests/upstream-applicability.test.mjs), and its source.path
 //     records where the requirements tree lived at the pinned upstream commit.
 //   docs/upstream-baseline.md — the generated projection of that same snapshot
 //     (python tools/baseline.py --generate). It restates source.path, so it
 //     carries the versioned path by derivation and is stale-proofed by
 //     tests/baseline.test.mjs.
 // Rewriting either would break the exact-byte identity of a recorded snapshot;
 // re-pinning it is a new baseline change with its own approval.
 const pinnedRecordedSnapshots=new Set([
  'requirements/upstream-baseline.json',
  'docs/upstream-baseline.md',
 ]);
 const offenders=[];
 for(const path of walk(join(ROOT,'docs')).concat(walk(join(ROOT,'requirements')))){
  const rel=relative(join(ROOT),path).split('\\').join('/');
  if(pinnedRecordedSnapshots.has(rel))continue;
  let text;
  try{text=readFileSync(path,'utf8')}catch{continue}
  if(text.includes('\0'))continue;
  if(/docs\/(requirements|architecture)\/\d+\.\d+\.\d+/.test(text))offenders.push(rel);
 }
 assert.deepEqual(offenders,[],
  'cross-repository citations must use the version-agnostic docs/requirements/ and docs/architecture/ paths');
});
