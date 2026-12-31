/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Single-source versioning regression guard.

   The owner's directive: the product version is declared in ONE place, and no
   version names our own baseline in a file or directory name. This suite is the
   guard that makes that claim falsifiable. It fails closed when

     (a) any tracked path again carries a version component in its name, other
         than the vendored EXTERNAL upstream revision it is allowed to carry; or
     (b) the product version is hardcoded anywhere other than the authority —
         proved by rebuilding every derived artifact from package.json alone and
         requiring the rebuild to equal the committed bytes.

   Deliberately NOT asserted here: dependency versions (package-lock.json node
   entries keep their own pins), wire-format and contract-schema version tokens
   (`oaif.wire`, `profile_version`, `zarc.workspace/1.0.0`, ...), and the
   HISTORICAL_SNAPSHOT draft token in manifest.json, which a dedicated gate
   (tests/surface-honesty.test.mjs) already requires to disclaim itself as not
   the current product version. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const ROOT=join(fileURLToPath(new URL('.',import.meta.url)),'..');
const read=path=>readFileSync(join(ROOT,path),'utf8');
const readJson=path=>JSON.parse(read(path));

const pkg=readJson('package.json');
const authority=pkg.version;

/* Tracked paths, so the guard describes what the repository actually contains
   rather than what a working tree happens to hold. Falls back to a filesystem
   walk when git is unavailable (a source export), skipping build and cache
   directories that are not part of the tracked surface. */
function trackedPaths(){
 const run=spawnSync('git',['-C',ROOT,'ls-files','-z'],{encoding:'utf8',maxBuffer:64*1024*1024});
 if(run.status===0&&run.stdout)return run.stdout.split('\0').filter(Boolean);
 const skip=new Set(['.git','node_modules','.ruff_cache','__pycache__','.pytest_cache']);
 const out=[];
 const walk=dir=>{
  for(const entry of readdirSync(dir,{withFileTypes:true})){
   if(skip.has(entry.name))continue;
   const path=join(dir,entry.name);
   if(entry.isDirectory())walk(path);else out.push(relative(ROOT,path).split('\\').join('/'));
  }
 };
 walk(ROOT);
 return out.sort();
}

/* A version component is a MAJOR.MINOR.PATCH token appearing inside a path
   SEGMENT — that is what "the version is hardcoded in a file name" means. Dates
   (2026-12-18), sequence numbers and requirement identifiers are not versions. */
const VERSION_IN_SEGMENT=/(?:^|\/)[^/]*\d+\.\d+\.\d+[^/]*(?:\/|$)/;

/* The ONLY versioned paths this repository may carry name an EXTERNAL upstream
   revision that was vendored for provenance, not our own baseline. Each prefix is a
   directory or file stem that belongs to a vendored OAIF release, and every token in
   the list is checked against the pin record that declares that release: the allowlist
   may not admit a revision the pin does not name, nor a root the pin did not vendor.
   Studio consolidated onto the released OAIF edition and vendored its bytes under the same rule the
   2.0.0 candidate was vendored under, so both revisions are admitted here and both are
   pinned; neither is the product version, which package.json holds alone. */
const EXTERNAL_UPSTREAM_PREFIXES=Object.freeze([
 'examples/oaif-2.0.0/',
 'docs/oaif-2.0.0-',
 'docs/governance/oaif-2.0.0-',
 'examples/oaif-6.0.0/',
 'docs/oaif-6.0.0-',
]);

/* Revision token -> the pin record that declares that vendored external release. The token in every
   admitted path must appear here, so widening the allowlist above without vendoring a release (or
   bumping a pin) turns this guard red rather than admitting the path by omission. */
const EXTERNAL_UPSTREAM_PINS=Object.freeze({
 '2.0.0':{record:'docs/oaif-2.0.0-candidate-pin.json',versionField:'candidate_version'},
 '6.0.0':{record:'docs/oaif-6.0.0-release-pin.json',versionField:'release_version'},
});

/* The `owner/repository` slug of this repository, read from its git remote so a rename or a fork
   cannot quietly make a self-pinned path look external. Falls back to the package name, whose slug
   is the same string lower-cased (asserted by the control below), because a working-tree export has
   no remote to read. */
function slug(origin){return String(origin).split('/').filter(Boolean).pop().toLowerCase()}
function thisRepository(){
 const run=spawnSync('git',['-C',ROOT,'remote','get-url','origin'],{encoding:'utf8'});
 const url=String(run.stdout??'').trim();
 if(run.status!==0||!url)return slug(pkg.name);
 return slug(url.replace(/\.git$/,''));
}

/* The revision a versioned path claims to name, read from the `oaif-<MAJOR.MINOR.PATCH>` segment
   the allowlist prefixes are built on. Returns null when the path carries a version component that
   does not name an OAIF release at all — which is the case this guard exists to refuse. */
function claimedRevision(path){
 const match=/(?:^|\/)oaif-(\d+\.\d+\.\d+)[-./]/.exec(path);
 return match?match[1]:null;
}

test('no tracked path names our own baseline with a version component',()=>{
 const paths=trackedPaths();
 assert.ok(paths.length>0,'the tracked-path inventory is empty; the guard cannot run');
 const offenders=[];
 for(const path of paths){
  if(!VERSION_IN_SEGMENT.test('/'+path))continue;
  if(EXTERNAL_UPSTREAM_PREFIXES.some(prefix=>path.startsWith(prefix)))continue;
  offenders.push(path);
 }
 assert.deepEqual(offenders,[],
  'a tracked path carries a version component that does not name the vendored external OAIF upstream. '+
  'Drop the version from the name and fix its references; the product version belongs in package.json only. '+
  `Offenders: ${offenders.join(', ')}`);
});

test('the external-upstream allowlist stays scoped to the vendored OAIF revision',()=>{
 // Fail-closed in the other direction too: if a versioned path appears under a
 // prefix nobody declared, it is not admitted by omission. This also pins the
 // allowlist to something a reviewer can read, so widening it is a reviewable
 // edit rather than a silent one.
 const paths=trackedPaths();
 const versioned=paths.filter(path=>VERSION_IN_SEGMENT.test('/'+path));
 assert.ok(versioned.length>0,
  'no versioned path found at all; the external-upstream allowlist is no longer exercised');
 for(const prefix of EXTERNAL_UPSTREAM_PREFIXES)
  assert.ok(versioned.some(path=>path.startsWith(prefix)),
   `external-upstream allowlist prefix ${prefix} matches no tracked path; the allowlist is stale — remove it`);
 const admitted=versioned.filter(path=>EXTERNAL_UPSTREAM_PREFIXES.some(p=>path.startsWith(p)));
 assert.equal(admitted.length,versioned.length,
  'every versioned tracked path must be an admitted external-upstream path');
 // The allowlist is scoped to the revision each pin DECLARES, not to a string a reviewer has to
 // trust. A prefix that names an unpinned revision, or an examples root the pin did not vendor, is
 // a stale or widened allowlist and fails here; `tools/oaif5-pin.mjs` is the only writer of the
 // release record, so a re-vendor that changes the declared revision has to move this table too.
 const tracked=new Set(paths);
 for(const [revision,pin] of Object.entries(EXTERNAL_UPSTREAM_PINS)){
  assert.ok(tracked.has(pin.record),`allowlist revision ${revision} names no tracked pin record: ${pin.record}`);
  assert.equal(readJson(pin.record)[pin.versionField],revision,
   `allowlist revision ${revision} is not the version ${pin.record} declares`);
  assert.ok(versioned.some(path=>path.startsWith('examples/oaif-'+revision+'/')),
   `allowlist revision ${revision} has no vendored example tree under examples/oaif-${revision}/`);
 }
 // Our own baseline must stay out of the admitted set. Measured this way until 2026-12-29, when
 // the product version could not equal a vendored revision: refusing a path whose revision equalled
 // package.json proved that no path named our own baseline. The owner directive of 2026-12-27
 // declared the product 6.0.0 while `docs/oaif-6.0.0-release-pin.json` already pinned the external
 // OAIF 6.0.0 release, so the two axes now share a number and a bare comparison cannot separate
 // "names our baseline" from "names the upstream we vendored". The discriminator is the pin record
 // itself: a revision is admitted only on evidence that it belongs to another repository.
 for(const [revision,pin] of Object.entries(EXTERNAL_UPSTREAM_PINS)){
  const record=readJson(pin.record);
  const origin=String(record.origin_repository??'');
  assert.match(origin,/^[^/\s]+\/[^/\s]+$/,
   `allowlist revision ${revision} declares no origin repository: ${origin||'(empty)'}`);
  assert.notEqual(slug(origin),thisRepository(),
   `the allowlist admits revision ${revision} pinned to this repository; a versioned path may not name our own baseline`);
  assert.equal(String(record.vendored_root??''),'examples/oaif-'+revision,
   `allowlist revision ${revision} is admitted although its vendored root does not name that revision`);
 }
 for(const path of admitted){
  const revision=claimedRevision(path);
  assert.ok(revision,`versioned path ${path} carries a version component that names no oaif-<MAJOR.MINOR.PATCH> release`);
  assert.ok(EXTERNAL_UPSTREAM_PINS[revision],
   `versioned path ${path} names revision ${revision}, which no pin record declares as vendored`);
  assert.ok(EXTERNAL_UPSTREAM_PREFIXES.some(prefix=>path.startsWith(prefix)),
   `versioned path ${path} is admitted without matching an allowlist prefix`);
 }
 /* One path is admissible only on all three limbs of the evidence: it matches a declared prefix,
    its revision is declared by a pin record, and that pin names a repository other than this one.
    Used both to refuse the planted paths below and to prove the refusal is not vacuous. */
 const admissible=(path)=>{
  const revision=claimedRevision(path);
  const pin=EXTERNAL_UPSTREAM_PINS[revision];
  return EXTERNAL_UPSTREAM_PREFIXES.some(prefix=>path.startsWith(prefix))
   && !!pin && slug(readJson(pin.record).origin_repository)!==thisRepository();
 };
 assert.equal(admissible('examples/oaif-2.0.0/index.json'),true,
  'a genuinely vendored external path is being refused, so the evidence test below cannot bite');
 // Control for the origin limb: this repository's own slug must resolve, and the pinned upstream
 // must not be it, otherwise origin_repository separates nothing.
 assert.equal(thisRepository(),slug('zarc-labs/ZARC-Studio'),
  'thisRepository() no longer resolves the origin slug, so the self-pinning refusal is untested');
 assert.notEqual(slug('zarc-labs/OAIF'),thisRepository(),
  'the external and own repository slugs are identical, so origin_repository can no longer separate the two axes');
 for(const planted of ['docs/zarc-studio-'+authority+'-notes.md','docs/'+authority+'-baseline.md',
  'src/ui/'+authority+'/index.mjs','examples/oaif-0.0.1/index.json']){
  assert.ok(VERSION_IN_SEGMENT.test('/'+planted),planted+' should be read as a versioned path');
  assert.equal(admissible(planted),false,
   'the allowlist admits a versioned path that names no vendored external release: '+planted);
 }
});

test('the product version is declared in exactly one hand-authored place',()=>{
 // The authority itself: one declaration, no prerelease suffix.
 assert.equal(read('package.json').split('"version":').length-1,1,
  'package.json must declare the product version exactly once');
 assert.match(authority,/^\d+\.\d+\.\d+$/,
  `the authority ${authority} must be a bare MAJOR.MINOR.PATCH release identity`);

 // Derived sites must state the authority, never a version of their own.
 assert.equal(readJson('package-lock.json').version,authority,'lockfile top-level version is not derived from the authority');
 assert.equal(readJson('package-lock.json').packages[''].version,authority,'lockfile root package version is not derived from the authority');
 assert.equal(readJson(join('sdk','sdk-manifest.json')).version,authority,'sdk mirror version is not derived from the authority');
 assert.equal(readJson(join('docs','software-bill-of-materials.json')).version,authority,'SBOM version is not derived from the authority');

 const badge=read('README.md').match(/^!\[Version:\s*([^\]]+)\]/m);
 assert.ok(badge,'README.md carries no version badge');
 assert.equal(badge[1],authority,'the README badge states a version other than the authority');

 const heading=[...read('CHANGELOG.md').matchAll(/^## \[([^\]]+)\]/gm)]
  .map(match=>match[1]).filter(value=>value.toLowerCase()!=='unreleased');
 assert.deepEqual(heading,[authority],
  `the CHANGELOG must state exactly one release, the authority; found ${heading.join(', ')}`);
});

test('every derived artifact reproduces from package.json alone',async()=>{
 // This is the "one place" proof. Both generators read the version from
 // package.json and nothing else, so a rebuild from the authority must equal the
 // committed bytes. A version hand-edited into a derived artifact therefore
 // turns this suite red instead of silently surviving until the next bump.
 const lockText=read('package-lock.json');
 const packageText=read('package.json');

 // SBOM: rebuild in memory from the committed inputs and compare bytes. Since
 // S3-017 the document also carries the declared non-npm runtime section, which
 // is version-independent and derived from the files that state it. Since the pnpm
 // transparency change it carries the application inventory from
 // v0-workbench/pnpm-lock.yaml, whose package versions are dependency data and never
 // a product declaration. The rebuild includes both so the byte proof covers the
 // shipped document, not a subset.
 const sbomModule=await import(new URL('../tools/w3-delivery-sbom.mjs',import.meta.url).href);
 const pnpmText=read(join('v0-workbench','pnpm-lock.yaml'));
 const rebuilt=sbomModule.sbomText(sbomModule.buildSbom({lockText,packageText,pnpmText,
  nonNpmRuntimes:sbomModule.deriveNonNpmRuntimes({packageText})}));
 assert.ok(JSON.parse(rebuilt).pnpm.componentCount>0,'the rebuild must cover the pnpm section it proves');
 assert.equal(rebuilt,read(join('docs','software-bill-of-materials.json')),
  'docs/software-bill-of-materials.json does not reproduce from package.json + package-lock.json + v0-workbench/pnpm-lock.yaml; '+
  'regenerate with: npm run sbom -- --out docs/software-bill-of-materials.json');

 // SDK mirror: read-only rebuild into a temporary directory outside the repo.
 const sdkModule=await import(new URL('../tools/de-sdk-package.mjs',import.meta.url).href);
 const result=await sdkModule.checkSdk({root:ROOT,committed:join(ROOT,'sdk')});
 assert.equal(result.ok,true,
  `sdk/ does not reproduce from this tree: ${(result.diff??[]).join(' | ')}`);
});

test('no live first-party document declares a product version outside the authority',()=>{
 // Narrow, high-signal scan of the LIVE surface. Two kinds of file are excluded
 // on purpose, and each exclusion is a measurement or a recorded run rather than
 // a declaration a version bump would have to update:
 //
 //   evidence/**, docs/qa/**  — captured runs and archived verification output.
 //     They record npm's own stdout and measured remote state at a past revision;
 //     rewriting them would falsify a measurement, not remove a declaration.
 //   docs/repository-audit.md — the dated audit of the GitHub Release that was
 //     measured on the remote (release id, published_at, asset count, and the
 //     release TITLE as published). Its title string is a measurement of remote
 //     state, not a place the product version is declared.
 //   tests/release-record.test.mjs — a synthetic validator fixture. Its release
 //     title is arbitrary input to a schema check, never a product-version
 //     declaration, and the file is byte-pinned by requirement STU-GOV-005
 //     (tests/source-trace.test.mjs admits only SPDX-header differences), so it
 //     cannot be edited without recording a trace successor.
 const excluded=new Set(['docs/repository-audit.md','tests/release-record.test.mjs']);
 const skipDirectories=new Set(['evidence','docs/qa']);
 const declaration=/(?:zarc-studio@|ZARC Studio )\d+\.\d+\.\d+|"productVersion"\s*:/g;
 const offenders=[];
 for(const path of trackedPaths()){
  const top=path.split('/')[0];
  if(skipDirectories.has(top)||path.startsWith('docs/qa/')||excluded.has(path))continue;
  if(!/\.(?:mjs|js|json|md|py|yml|yaml|txt|html|ts)$/.test(path))continue;
  let text;
  try{text=read(path)}catch{continue}
  if(text.includes('\0'))continue;
  const found=text.match(declaration)??[];
  for(const hit of found){
   // A hit is acceptable only when it states the authority itself.
   if(hit.endsWith(authority))continue;
   offenders.push(`${path}: ${hit}`);
  }
 }
 assert.deepEqual(offenders,
  [],
  'the product version is hardcoded outside the package.json authority. '+
  'Derive it or state the authority instead. Offenders: '+offenders.join('; '));
});
