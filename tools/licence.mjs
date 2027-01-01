// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Dependency admission: deterministic licence inventory for the committed lockfile.
// Run `node tools/licence.mjs` to regenerate docs/licences.md, add --check to verify it in CI.
// The expression rules and the binary admission validator live in tools/licence-policy.mjs; this
// module only reads the lockfile, applies that policy and publishes the fact report.
import {readFileSync, writeFileSync, existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PERMITTED, evaluateLicenceExpression, plannedBinaries} from './licence-policy.mjs';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const output=path.join(root,'docs','licences.md');

// Permissive licences admitted without owner review. Anything else is reported as review.
export const permitted=PERMITTED;

// Kept for callers that classified one value directly. The verdict is now decided by the whole
// parsed expression: AND needs every operand, OR needs one admitted alternative, WITH needs an
// approved pair.
export const classifyLicence=(value,options={})=>evaluateLicenceExpression(value,options);

export function inventory(lock,options={}){
 if(!lock||typeof lock!=='object'||!lock.packages||typeof lock.packages!=='object'||Array.isArray(lock.packages))throw Error('Lockfile has no package map');
 const readInstalled=options.readInstalled??(name=>{
  const file=path.join(root,'node_modules',name,'package.json');
  if(!existsSync(file))return null;
  try{return JSON.parse(readFileSync(file,'utf8'))}catch(e){return null}
 });
 const declared=lock.packages['']??{};
 const direct=new Set([...Object.keys(declared.dependencies??{}),...Object.keys(declared.optionalDependencies??{}),...Object.keys(declared.devDependencies??{})]);
 return Object.keys(lock.packages).filter(key=>key.startsWith('node_modules/')).sort().map(key=>{
  const entry=lock.packages[key]??{},name=key.slice('node_modules/'.length);
  const installed=readInstalled(name);
  // Installed metadata is a fallback only for the same locked version.
  // Conflicting observed metadata requires review rather than silent admission.
  const matching=installed!==null&&installed!==undefined&&typeof entry.version==='string'&&installed.version===entry.version;
  const licence=entry.license??(matching?installed?.license:undefined);
  let {expression,verdict,reason,selected}=classifyLicence(licence);
  if(installed!=null&&(!matching||(entry.license!=null&&installed.license!=null&&entry.license!==installed.license))){
   verdict='review';reason='Installed metadata conflicts with the locked version or licence';selected=[];
  }
  return {
   name,
   version:String(entry.version??'unknown'),
   licence:expression,
   verdict,
   reason,
   selected,
   scope:direct.has(name)?'direct':'transitive',
   installScript:entry.hasInstallScript===true
  };
 });
}

export function assertCompliance(entries){
 const rejected=entries.filter(entry=>entry.verdict!=='permitted');
 if(rejected.length)throw Error('Licence review required: '+rejected.map(entry=>entry.name+' '+entry.licence).join(', '));
 return entries.length;
}

// Two claims in this report are about the tree rather than about the lockfile, so they are measured
// here instead of written as prose. `docs/licences.md` is a generated surface pinned by
// tools/de-generated-surface-drift.mjs, and a literal inside `render()` is a claim that gate can never
// see go stale: a workflow could move off Node 22, `package.json` could grow an `engines` range, or an
// admitted binary candidate could arrive in the lockfile, and the published sentences would keep
// reading "pin Node 22 / declares no Node range / 0 inventoried" forever. Deriving them means each of
// those changes makes the committed document stale — the only state in which a human re-reads the
// claim. An absent `meta.toolchain` renders an explicit NOT MEASURED line rather than the old literal,
// so a render that skips the measurement cannot be mistaken for the published report.
export function measureTree({lockPackages={}}={}){
 const nodePins=new Set(), expressions=new Set();
 const directory=path.join(root,'.github','workflows');
 let files=[];
 try{files=readdirSync(directory).filter(name=>/\.ya?ml$/.test(name)).sort()}catch{/* reported as unmeasured below */}
 // Measured 2027-01-01: the published sentence rendered `files.length` — every file this loop SCANNED —
 // as the number of files that DECLARE the pin. Eight of the 32 workflows declare no `node-version:` at
 // all, so the sentence over-counted by 8 while still naming the right pin. `pinFiles` is the set that
 // actually declares a literal pin, and `render` now prints it as a fraction of the scanned count so a
 // future conflation of the two reads wrong on its face instead of merely being high.
 const pinFiles=new Set();
 for(const file of files){
  let text='';
  let declaresLiteralPin=false;
  try{text=readFileSync(path.join(directory,file),'utf8')}catch{continue}
  for(const match of text.matchAll(/^\s*(?:-\s+)?node-version:\s*(.+?)\s*(?:#.*)?$/gm)){
   const value=match[1].replace(/^['"]|['"]$/g,'').trim();
   if(/^\d+(\.\d+)*$/.test(value)){nodePins.add(value);declaresLiteralPin=true}else expressions.add(value);
  }
  if(declaresLiteralPin)pinFiles.add(file);
 }
 let enginesNode=null,enginesReadable=false;
 try{
  const pkg=JSON.parse(readFileSync(path.join(root,'package.json'),'utf8'));
  enginesReadable=true;
  enginesNode=typeof pkg?.engines?.node==='string'?pkg.engines.node:null;
 }catch{/* stays unmeasured */}
 // The lockfile is the committed input this report is a function of. `node_modules` is deliberately
 // not consulted for a published byte: an installed tree differs between a developer box and a
 // checkout that never ran `npm ci`, so reading it would make docs/licences.md host-dependent —
 // precisely the non-idempotence this tool must not add. The inventory below already flags a locked
 // package whose installed manifest conflicts with it, which is where node_modules does get read.
 const present=plannedBinaries.map(candidate=>candidate.package)
  .filter(name=>Object.hasOwn(lockPackages,'node_modules/'+name));
 return {
  measured:files.length>0&&enginesReadable,
  workflowFiles:files.length,
  nodePinFiles:pinFiles.size,
  nodePins:[...nodePins].sort(),
  nodeVersionExpressions:[...expressions].sort(),
  enginesNode,
  plannedBinaryCount:plannedBinaries.length,
  plannedBinariesPresent:present.sort(),
 };
}

export function render(entries,meta={}){
 const direct=entries.filter(entry=>entry.scope==='direct');
 const transitive=entries.filter(entry=>entry.scope==='transitive');
 const scripts=entries.filter(entry=>entry.installScript);
 const toolchain=meta.toolchain??{measured:false,workflowFiles:0,nodePinFiles:0,nodePins:[],nodeVersionExpressions:[],
  enginesNode:null,plannedBinaryCount:plannedBinaries.length,plannedBinariesPresent:[]};
 const binaryLine=toolchain.measured
  ? (toolchain.plannedBinariesPresent.length
   ? `- Binary or bundled runtimes: ${toolchain.plannedBinariesPresent.length} of the ${toolchain.plannedBinaryCount} planned candidates are present in this tree (${toolchain.plannedBinariesPresent.join(', ')}); they are named here, not admitted, and the notice set for each is an open obligation.`
   : `- Binary or bundled runtimes: 0 of the ${toolchain.plannedBinaryCount} planned candidates below appear in the locked package map, measured by name at render time. No Chromium, Electron or other bundled runtime is recorded as installed in this repository, so no notice set is asserted for one; a runtime outside that candidate list is outside this measurement.`)
  : '- Binary or bundled runtimes: NOT MEASURED — this render received no `meta.toolchain`, so it makes no claim about an installed runtime.';
 // The subject of the sentence is the files that DECLARE a literal pin, not the files the scan opened.
 // `workflowFiles` alone kept rendering "32 workflow files … declare the literal Node pin" while only 24
 // do; a caller that supplies no `nodePinFiles` gets the plain scanned count rather than a guess.
 const pinSubject=toolchain.nodePinFiles==null
  ? `${toolchain.workflowFiles} workflow files`
  : `${toolchain.nodePinFiles} of the ${toolchain.workflowFiles} workflow files`;
 const toolchainLine=toolchain.measured
  ? `Toolchain metadata: ${pinSubject} under \`.github/workflows/\` declare the literal Node pin${toolchain.nodePins.length===1?' ':':s '}[${toolchain.nodePins.join(', ')||'none'}]${toolchain.nodeVersionExpressions.length?`, plus ${toolchain.nodeVersionExpressions.length} non-literal expression(s): ${toolchain.nodeVersionExpressions.join(', ')}`:''}; \`package.json\` ${toolchain.enginesNode?`declares engines.node "${toolchain.enginesNode}"`:'declares no Node range'}.`
  : 'Toolchain metadata: NOT MEASURED — this render received no `meta.toolchain`, so it states no Node pin and no `package.json` engines claim.';
 const lines=[
  '# Dependency licences',
  '',
  'Generated by `node tools/licence.mjs` from `package-lock.json`; do not edit by hand.',
  'Admission policy: each licence value is parsed as a bounded SPDX expression, with WITH binding',
  'tighter than AND and AND tighter than OR. AND is admitted only when every operand is admitted.',
  'OR is admitted only through the alternatives named in the Selected column, so an admitted',
  'disjunction is a selection of one branch and never a claim that the whole expression is',
  'permissive. WITH needs an approved licence-exception pair, and no pair is approved yet.',
  'Everything else is reported as review and fails the check until an owner records a decision.',
  'Install policy: dependencies are installed with `npm ci --ignore-scripts`, so an install script',
  'recorded in the lockfile never runs.',
  `Lockfile version: ${meta.lockfileVersion??'unknown'}. Packages: ${entries.length}. Direct: ${direct.length}. Transitive: ${transitive.length}. Install scripts recorded: ${scripts.length}.`,
  '',
  '## npm packages',
  '',
  '| Package | Version | Scope | Licence | Selected | Verdict | Basis |',
  '|---|---|---|---|---|---|---|'
 ];
 for(const entry of entries)lines.push(`| ${entry.name} | ${entry.version} | ${entry.scope??'unknown'} | ${entry.licence} | ${entry.selected?.length?entry.selected.join(', '):'none'} | ${entry.verdict} | ${entry.reason??''} |`);
 lines.push(
  '',
  '## Notice obligations',
  '',
  `- Direct npm dependencies: ${direct.length} package${direct.length===1?'':'s'}. The licence text of direct dependency bytes must travel with any redistribution of those bytes.`,
  `- Transitive npm dependencies: ${transitive.length} package${transitive.length===1?'':'s'} in the committed lockfile, carrying the same attribution obligation if their bytes are redistributed.`,
  `- Install scripts recorded in the lockfile: ${scripts.length===0?'none':scripts.map(entry=>entry.name).join(', ')}; the install policy above means none of them runs.`,
  binaryLine,
  '- This tool reads the lockfile and the installed manifest. It does not read notice files inside an installed package, so the presence or absence of a NOTICE file is not claimed here.',
  '',
  '## Native and binary packages',
  '',
  'Native and binary packages are not recorded in `package-lock.json`, so this inventory is a',
  'scope qualification and not an approval. Native package inventory: not started, 0 admitted,',
  'and the section stays partial until a binary is provisioned.',
  '',
  'Planned installation candidates, plan metadata only. None is installed, none has a licence',
  'decision, and none is an admission record:',
  '',
  '| Candidate | Planned version | State |',
  '|---|---|---|'
 );
 for(const candidate of plannedBinaries)lines.push(`| ${candidate.package} | ${candidate.plannedVersion} | ${candidate.state} |`);
 lines.push(
  '',
  toolchainLine,
  'This report therefore records the planned packager and runtime versions above without asserting',
  'that a Node release, an Electron packager or any other binary is installed in this checkout.',
  '',
  'External tools are not bundled: a GDB-class debugger stays outside the shipped payload, and this',
  'policy admits no GPL external binary by default, so an external debugger never arrives with the',
  'application notice set.',
  '',
  'Before the first launch of any such binary the owner must record an offline admission with',
  'exactly these fields: package, version, platform, arch, sha256, source, notices. The version',
  'must be one pinned release rather than a range or channel, sha256 and every notice digest must',
  'be 64 lower-case hexadecimal characters, source must be a static https URL of the exact',
  'artefact, and notices must list the full notice set. Unknown or missing fields are denied.',
  '`validateBinaryAdmission` in `tools/licence-policy.mjs` checks such a record and issues no',
  'approval of its own, so it cannot mint a licence or an approval that was never reviewed.',
  'Nothing in this repository downloads a binary at checkout, install or application start.',
  'This report covers dependency and binary admission only. It is not a product licence text, and',
  'no product licence file is created or inferred by this tool. The existing root LICENSE and',
  'contribution policy record Apache-2.0; artifact rights, third-party notices and signing remain',
  'separate review obligations. Nothing here is a release approval.',
  ''
 );
 return lines.join('\n');
}

export function build(options={}){
 const lock=JSON.parse(readFileSync(options.lock??path.join(root,'package-lock.json'),'utf8'));
 const entries=inventory(lock,options);
 assertCompliance(entries);
 return {entries,markdown:render(entries,{lockfileVersion:lock.lockfileVersion,
  toolchain:options.toolchain??measureTree({lockPackages:lock.packages??{}})})};
}

function main(argv){
 const check=argv.includes('--check');
 const {entries,markdown}=build();
 if(check){
  const current=existsSync(output)?readFileSync(output,'utf8'):'';
  if(current!==markdown)throw Error('docs/licences.md is stale; run node tools/licence.mjs');
  console.log(`${entries.length} dependencies admitted; docs/licences.md is current`);
  return;
 }
 writeFileSync(output,markdown);
 console.log(`wrote docs/licences.md · ${entries.length} dependencies · ${entries.map(entry=>entry.name+' '+entry.licence).join(', ')}`);
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{main(process.argv.slice(2))}catch(error){console.error(error.message);process.exitCode=1}
}
