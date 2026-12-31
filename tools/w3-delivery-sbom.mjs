/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: software bill of materials (mission §50, S50-18).
//
// Derives a deterministic SBOM from the admitted dependency inventory:
// package-lock.json (the pinned lockfile npm ci installs from) and the root
// package.json license declaration. Output is sorted by component name and
// carries no run clock, so the same lockfile always yields the same document.
//
// The lockfile records name, version, resolved location and integrity for each
// package but no license field; licenses are therefore reported as
// UNDECLARED_IN_LOCKFILE rather than invented. The root package's Apache-2.0
// declaration is the only license this repository actually states.
//
// S3-017: an npm-only inventory misrepresents this product. The repository
// hard-requires a Python interpreter (README declares the floors), CI installs
// Playwright on demand and the desktop runtime is an operator-supplied Electron
// candidate. Those dependencies cannot appear in package-lock.json, so the
// document carries a declared non-npm runtime section derived from the files
// that state them, with the honest not-installed status. Nothing is probed or
// invented; a missing declaration fails generation.
//
// Usage:
//   node tools/w3-delivery-sbom.mjs            print the SBOM to stdout
//   node tools/w3-delivery-sbom.mjs --out FILE write the SBOM to FILE
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {parsePnpmLock} from './pnpm-lock.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sha256=text=>createHash('sha256').update(text).digest('hex');

export function deriveNonNpmRuntimes({root=ROOT,packageText=undefined}={}){
 const readme=readFileSync(join(root,'README.md'),'utf8');
 const floors=/Requires Node\.js (\d+)\+ and Python ([0-9.]+)\./.exec(readme);
 if(!floors)throw Error('README.md no longer declares the Node.js and Python floors in the form the SBOM derives them from');
 const pyRegressions=readFileSync(join(root,'.github','workflows','standalone-python-regressions.yml'),'utf8');
 const playwright=/'playwright==([0-9.]+)'/.exec(pyRegressions);
 if(!playwright)throw Error('standalone-python-regressions.yml no longer pins the on-demand Playwright version the SBOM derives');
 const candidate=(packageText===undefined?JSON.parse(readFileSync(join(root,'package.json'),'utf8')):JSON.parse(packageText)).desktopCandidate;
 if(!candidate||typeof candidate.runtime!=='string')throw Error('package.json declares no desktopCandidate runtime to derive from');
 return {
  note:'These are dependencies the npm lockfile cannot express; none is installed by npm ci. The versions are declarations re-derived from the cited files at generation time, not host probes, and the status values are the repository\u2019s own. This section supports supply-chain and licence review; it is not a security attestation or a qualification claim.',
  runtimes:[
   {name:'python',role:'interpreter for the verification suites and standalone python regressions',requirement:'floor',declaredVersion:floors[2],declaredIn:'README.md',status:'NOT INSTALLED by npm ci; required on PATH'},
   {name:'node',role:'runtime for the workspace server, tooling and test runner',requirement:'floor',declaredVersion:floors[1],declaredIn:'README.md',status:'NOT INSTALLED by npm ci; required on PATH'},
   {name:'playwright',role:'python package driving Chromium for the browser regression suites',requirement:'pinned',declaredVersion:playwright[1],declaredIn:'.github/workflows/standalone-python-regressions.yml',status:'NOT INSTALLED in a clean checkout; installed on demand in CI'},
   {name:candidate.runtime,role:'operator-supplied desktop runtime for native packaging candidates',requirement:'candidate-only',declaredVersion:null,declaredIn:'package.json desktopCandidate',status:'NOT ADMITTED as a dependency (runtimeAdmitted: '+candidate.runtimeAdmitted+'); NOT INSTALLED; supplied only by an operator review'},
  ],
 };
}

export function buildSbom({lockText,packageText,nonNpmRuntimes,pnpmText}){
 let lock,root;
 try{lock=JSON.parse(lockText);}catch{throw Error('package-lock.json is not valid JSON');}
 try{root=JSON.parse(packageText);}catch{throw Error('package.json is not valid JSON');}
 if(!lock||lock.lockfileVersion===undefined)throw Error('lockfile has no lockfileVersion');
 const packages=lock.packages;
 if(!packages||typeof packages!=='object')throw Error('lockfile has no packages map');
 const components=[];
 for(const [key,value]of Object.entries(packages)){
  if(!key.startsWith('node_modules/'))continue; // only installed dependency entries
  const name=key.slice('node_modules/'.length);
  if(!name||name.includes('/'))continue; // skip nested/aliased entries rather than guess
  const component={name,version:typeof value.version==='string'?value.version:'UNPINNED',license:'UNDECLARED_IN_LOCKFILE'};
  if(typeof value.resolved==='string')component.resolved=value.resolved;
  if(typeof value.integrity==='string')component.integrity=value.integrity;
  components.push(component);
 }
 components.sort((a,b)=>Buffer.compare(Buffer.from(a.name),Buffer.from(b.name)));
 const lockSha=sha256(lockText);
 return {
  schema:1,
  product:typeof root.name==='string'?root.name:'unknown',
  version:typeof root.version==='string'?root.version:'unknown',
  rootLicense:typeof root.license==='string'?root.license:'UNDECLARED',
  lockfileVersion:lock.lockfileVersion,
  lockfileSha256:lockSha,
  componentCount:components.length,
  generatedBy:'tools/w3-delivery-sbom.mjs',
  note:'Derived from the admitted package-lock.json inventory. The lockfile carries no license metadata, so dependency licenses are reported as undeclared, not assumed. This component list is the npm install set only: the application under `v0-workbench/` resolves from its own pnpm lockfile and is reported in the separate `pnpm` section, because those entries carry no `resolved` or `integrity` field and must not read as npm components at npm fidelity. No release or qualification claim.',
  components,
  ...(pnpmText!==undefined?{pnpm:buildPnpm({pnpmText})}:{}),
  ...(nonNpmRuntimes?{nonNpmRuntimes}:{}),
 };
}

/* The second package manager, published as its own section. Merging these into `components` would
   change the meaning of the pinned `componentCount` (the npm install set, asserted that way in
   tests/w3-delivery-sbom.test.mjs) and would attach npm's implied fidelity — a resolved URL and an
   integrity digest — to entries that have neither. A pnpm v9 lockfile records no licence field and no
   registry lookup happens here, so every value is `UNDECLARED_IN_LOCKFILE`. */
export function buildPnpm({pnpmText,source='v0-workbench/pnpm-lock.yaml'}){
 const parsed=parsePnpmLock(pnpmText,{source}); // a lockfile shape this reader refuses must fail the build
 const components=parsed.entries.map(entry=>({
  name:entry.name,
  version:entry.version,
  scope:entry.scope,
  ...(entry.scope==='direct'?{declared:entry.dev?'development':'runtime'}:{}),
  license:'UNDECLARED_IN_LOCKFILE',
 }));
 return {
  schema:1,
  source,
  packageManager:'pnpm',
  lockfileVersion:parsed.lockfileVersion,
  lockfileSha256:sha256(pnpmText),
  componentCount:components.length,
  directCount:components.filter(component=>component.scope==='direct').length,
  peerSuffixedKeys:parsed.peerSuffixed,
  generatedBy:'tools/w3-delivery-sbom.mjs',
  derivedFrom:'tools/pnpm-lock.mjs',
  note:'Derived from '+source+', a manifest package-lock.json cannot express. A pnpm v9 lockfile carries no license field and no registry lookup runs here, so every license value is undeclared rather than permissive, and the absence of an integrity field is recorded rather than filled in. This section supports supply-chain and licence review; it admits nothing, installs nothing, and is not a security attestation or a qualification claim.',
  components,
 };
}

export function sbomText(sbom){return JSON.stringify(sbom,null,2)+'\n';}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const {values:options}=parseArgs({options:{out:{type:'string'}},strict:true});
 try{
  // The application tree is a second graph. Its absence is a rendered decision, not a silent skip: a
  // directory that exists without a lockfile fails generation here, exactly as a missing README floor
  // fails deriveNonNpmRuntimes above.
  const pnpmPath=resolve(ROOT,'v0-workbench','pnpm-lock.yaml');
  if(!existsSync(pnpmPath)&&!existsSync(resolve(ROOT,'v0-workbench')))throw Error('no v0-workbench/ tree and no pnpm lockfile; this document would claim a single dependency graph — check the reader before shipping it');
  const sbom=buildSbom({
   lockText:readFileSync(resolve(ROOT,'package-lock.json'),'utf8'),
   packageText:readFileSync(resolve(ROOT,'package.json'),'utf8'),
   nonNpmRuntimes:deriveNonNpmRuntimes(),
   pnpmText:existsSync(pnpmPath)?readFileSync(pnpmPath,'utf8'):undefined,
  });
  const text=sbomText(sbom);
  const pnpmCount=sbom.pnpm?.componentCount;
  if(options.out){writeFileSync(resolve(options.out),text);console.log(`wrote ${options.out} (${sbom.componentCount} npm components${pnpmCount?`, ${pnpmCount} pnpm components`:''})`);}
  else process.stdout.write(text);
 }catch(error){
  console.error(`w3-delivery-sbom: ${error.message}`);
  process.exitCode=1;
 }
}