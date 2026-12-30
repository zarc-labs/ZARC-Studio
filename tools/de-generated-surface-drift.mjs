/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Deterministic generated-surface drift gate (residual M22).

   WHY THIS EXISTS. Several committed files are publications of a generator, not authored
   input: `docs/maturity-ladder.json` is rendered from the requirements registers AND from the
   digest of `sdk/sdk-manifest.json`, and `sdk/sdk-manifest.json` names the revision it was
   packaged at. That chain means a PR that rewrites the mirror strands the ladder in the same
   commit. Measured: PR #827 did exactly this, and the only thing that noticed was
   `tests/maturity-ladder.test.mjs:39` — `maturity: Publication drift: docs/maturity-ladder.json
   is stale` — discovered when somebody ran the suite by hand, because no workflow runs on a push
   to `pre-main`. This gate is the missing signal: it re-derives every published surface and
   compares it with the committed bytes, so a stranding fails on the push that introduced it.

   WHAT IT DOES NOT DO. It does not reimplement a single renderer. Every leg shells out to the
   generator's OWN check mode, so there is exactly one source of truth per surface and this file
   can never disagree with the tool it is gating. Where a generator has no check mode the fix is
   to give it one (see `--check` in tools/de-sdk-package.mjs, residual M23), not to duplicate its
   rendering here. Nothing in this file writes to the repository: the SDK rebuild goes to a
   temporary directory outside the tree and is deleted, and every other leg is read-only.

   FAILING CLOSED is the point, so the failure modes are enumerated rather than tolerated: a
   missing tool, a leg that exits non-zero, a leg that times out, a leg that cannot be started
   and a leg that reports success without saying anything are all failures. A run in which no leg
   executed is a measurement failure, never a clean verdict.

   LIMITS, stated. This gate proves committed publications agree with their generators at the
   revision it runs on. It does not prove the generators are correct, it does not approve any
   surface, and it does not cover a surface whose generator has no non-mutating check mode —
   those are enumerated by name in RESIDUAL below with the reason each is not a leg, and a new
   generated register that is not in either set fails the gate rather than passing unobserved. */
import {readFileSync,readdirSync,statSync,existsSync} from 'node:fs';
import {join,resolve,relative,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

export const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const python=process.platform==='win32'?'python':'python3';
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const LEG_TIMEOUT_MS=20*60*1000;

/* Each leg delegates to a generator's own read-only check mode. `generators` names the tool
   paths whose published outputs this leg proves, which is what the coverage guard below matches
   discovered registers against. */
export const LEGS=[
 {id:'maturity-publication',command:python,args:['tools/maturity.py'],
  generators:['tools/maturity.py'],
  surfaces:['docs/maturity-ladder.md','docs/maturity-ladder.json'],
  note:'ladder publication drift, including the sdk/sdk-manifest.json digest it records'},
 {id:'architecture-publication',command:python,args:['tools/architecture.py'],
  generators:['tools/architecture.py'],
  surfaces:['docs/architecture-boundaries.md'],
  note:'boundary publication drift against the resolved import graph'},
 {id:'test-manifest',command:process.execPath,args:['tools/de-test-manifest.mjs','--check'],
  generators:['tools/de-test-manifest.mjs'],
  surfaces:['evidence/test-manifest.json'],
  note:'committed suite inventory against live discovery'},
 {id:'sdk-mirror',command:process.execPath,args:['tools/de-sdk-package.mjs','--check'],
  generators:['tools/de-sdk-package.mjs'],
  surfaces:['sdk/sdk-manifest.json'],
  note:'mirror rebuilt into a temp directory and compared byte-for-byte'},
 {id:'completion-dashboard',command:python,args:['tools/completion-dashboard.py','--check'],
  generators:['tools/completion-dashboard.py'],
  surfaces:['docs/completion-dashboard.md','evidence/completion-dashboard.json'],
  note:'dashboard document and its evidence record against recomputation'},
 {id:'oaif200-stale-reference-register',command:process.execPath,args:['tools/oaif200-stale-reference-scan.mjs','--check'],
  generators:['tools/oaif200-stale-reference-scan.mjs'],
  surfaces:['docs/governance/oaif-2.0.0-stale-reference-register-2026-12-19.json'],
  note:'dated register currency against git ls-files and the declared exclusions'},
 /* Two surfaces issue #887 measured as invisible to this gate. `architecture/reuse-catalog.json`
    carries no generator field, so `discoverGenerators` never saw it even though a validator with a
    read-only mode exists; `docs/licences.md` is Markdown, which discovery does not scan at all, so a
    prose declaration left it unobserved. Both are legs now rather than residual rows: each generator
    already refuses a stale publication without writing it, which is the only test for membership. */
 {id:'reuse-catalog',command:python,args:['tools/reuse_catalog.py'],
  generators:['tools/reuse_catalog.py'],
  surfaces:['architecture/reuse-catalog.json'],
  note:'component inventory against the resolved import graph — the validator refuses a path the '
   +'graph does not classify, and its --self-test proves it refuses in 8 measured ways'},
 {id:'dependency-licences',command:process.execPath,args:['tools/licence.mjs','--check'],
  generators:['tools/licence.mjs'],
  surfaces:['docs/licences.md'],
  note:'admitted dependency table against the committed lockfile'},
 /* The OAIF 6.0.0 carrier is the one studio-layer surface whose bytes are copied rather than
    authored: `architecture/boundaries.json` gives `studio` no filesystem edge, so the vendored
    release bytes reach the browser only through `tools/oaif5-authority.mjs`. Payload digests are
    recomputed by tests/oaif5-conformance.test.mjs on every run, which proves the carried BYTES;
    this leg proves the CARRIER itself is the generator's output rather than a hand-edited copy of
    it, which is the distinction the tool's header exists to make observable. */
 {id:'oaif5-authority-carrier',command:process.execPath,args:['tools/oaif5-authority.mjs','--check'],
  generators:['tools/oaif5-authority.mjs'],
  surfaces:['studio/oaif5-authority.mjs'],
  note:'browser carrier re-derived from examples/oaif-6.0.0 and compared to the committed bytes'},
];

/* Registers this gate deliberately does NOT run, named by generator with the measured reason.
   The guard refuses an *unlisted* new generator; it never refuses one listed here merely because it
   is listed, so this set shrinks only when somebody actually wires the leg. Listing is not a
   licence to be wrong about the tree though: every row must name a generator that EXISTS here, or
   carry a `retired` field citing the commit that removed it. A tool can be deleted while a dated
   register still names it, and discovery cannot tell that apart from a live obligation. */
export const RESIDUAL=[
 {generator:'tools/w3-delivery-sbom.mjs',
  reason:'no --check mode; its default is stdout, so a leg is one comparison away. Covered today by'
   +' tests/w3-delivery-sbom-ci.test.mjs.'},
 {generator:'tools/oaif-200-format-tokens.mjs',
  retired:'deleted in 7ef61406 chore(oaif): retire the 2.0.0 consumption island',
  reason:'tombstone, not a live obligation: the generator and the suite that asserted it '
   +'(tests/oaif-200-format-tokens-regen.mjs, tests/zarc-oaif-200-format-tokens.test.mjs) were deleted '
   +'together in 7ef61406, so there is nothing to wire a leg to. The row stays because '
   +'docs/governance/oaif-200-format-token-coverage-2026-12-19.json still names this generator in a '
   +'machine-readable field, and that dated governance record is not this gate to rewrite. '
   +'tests/oaif-single-authority.test.mjs and tests/oaif200-stale-reference.test.mjs pin the same absence.'},
 {generator:'tools/make-twin-examples.mjs',
  reason:'deterministic example generator asserted by its own suite; not a repository publication.'},
 {generator:'tools/de-issue-register.mjs',
  reason:'dated audit snapshot under docs/governance/audit-snapshots/, frozen by design, not a live surface.'},
 {generator:'tools/de-repo-register.mjs',
  reason:'dated audit snapshot under docs/governance/audit-snapshots/, frozen by design, not a live surface.'},
 {generator:'tools/de-source-census.mjs',
  reason:'dated audit snapshot under docs/governance/audit-snapshots/, frozen by design, not a live surface.'},
 {generator:'tools/demo-b-live.mjs',
  reason:'live-browser run evidence; it cannot be re-derived in a headless verification job.'},
 {generator:'tools/environment-campaign.mjs',
  reason:'live campaign evidence produced against a running host; not reproducible from the tree.'},
];

const GENERATOR_FIELDS=['generated_by','generatedBy','generator','published_by','written_by'];
const SCAN_ROOTS=['docs','evidence','examples','requirements','architecture','contracts'];
const REGISTER_DECLARATIONS=/\btools\/[A-Za-z0-9_.-]+\.(?:py|mjs|sh)\b/;

/* Discovery, not a hardcoded list: any tracked-adjacent JSON register that names its generator in
   a machine-readable field must be explained by a leg or by RESIDUAL. This is what stops a new
   published surface from arriving with no drift signal at all, which is how M22 stayed open. */
export function discoverGenerators(root=ROOT){
 const found=new Map();
 const walk=directory=>{
  let entries;
  try{entries=readdirSync(directory,{withFileTypes:true})}catch{return}
  for(const entry of entries){
   const absolute=join(directory,entry.name);
   if(entry.isDirectory()){walk(absolute);continue}
   if(!entry.name.endsWith('.json'))continue;
   let size=0;
   try{size=statSync(absolute).size}catch{continue}
   if(size>8<<20)continue; // a register this large is run data, not a published surface
   let document;
   try{document=JSON.parse(readFileSync(absolute,'utf8'))}catch{continue}
   if(!document||typeof document!=='object'||Array.isArray(document))continue;
   for(const field of GENERATOR_FIELDS){
    const value=document[field];
    if(typeof value!=='string')continue;
    const match=REGISTER_DECLARATIONS.exec(value);
    if(!match)continue;
    if(!found.has(match[0]))found.set(match[0],[]);
    if(!found.get(match[0]).includes(relative(root,absolute).split('\\').join('/'))){
     found.get(match[0]).push(relative(root,absolute).split('\\').join('/'));
    }
   }
  }
 };
 for(const directory of SCAN_ROOTS)walk(join(root,directory));
 return found;
}

/* The chain itself, verified without asking the renderer. docs/maturity-ladder.json records the
   SHA-256 of every input it was derived from, so this is a direct answer to "did a commit change a
   file this register pins without re-pinning it". It is deliberately independent of tools/maturity.py:
   if a future change drops an input from the rendered document but keeps the pin, the digest leg
   still fires. */
export function verifyRegisterPins(root=ROOT){
 const failures=[];
 const registers=[{path:'docs/maturity-ladder.json',field:'inputs'}];
 for(const register of registers){
  const absolute=join(root,register.path);
  if(!existsSync(absolute)){failures.push(register.path+': register is missing');continue}
  let document;
  try{document=JSON.parse(readFileSync(absolute,'utf8'))}catch(error){
   failures.push(register.path+': unreadable ('+error.message+')');continue;
  }
  const pins=document[register.field];
  if(!pins||typeof pins!=='object'||Array.isArray(pins)){
   failures.push(register.field+' is absent from '+register.path+': the register no longer declares what it pins');
   continue;
  }
  const names=Object.keys(pins);
  if(!names.length)failures.push(register.path+' '+register.field+': empty pin map is not a pin');
  for(const pinned of names){
   const target=join(root,pinned);
   if(!existsSync(target)){failures.push(register.path+' pins '+pinned+', which is not present');continue}
   let recorded='';
   try{recorded=String(pins[pinned]).toLowerCase()}catch{recorded=''}
   if(!/^[0-9a-f]{64}$/.test(recorded)){
    failures.push(register.path+' '+pinned+': recorded digest is not a SHA-256 hex');continue;
   }
   if(sha256(readFileSync(target))!==recorded){
    failures.push('register pin drift: '+pinned+' changed without re-deriving '+register.field+' in '+register.path);
   }
  }
 }
 return failures;
}

function runLeg(leg,root){
 if(!existsSync(join(root,leg.args[0]))){
  return {id:leg.id,ok:false,detail:'generator is not present: '+leg.args[0]};
 }
 const child=spawnSync(leg.command,leg.args,{cwd:root,encoding:'utf8',timeout:LEG_TIMEOUT_MS,maxBuffer:16<<20});
 if(child.error)return {id:leg.id,ok:false,detail:'could not start: '+child.error.message};
 if(child.status===null)return {id:leg.id,ok:false,detail:'killed without an exit status (timeout '+LEG_TIMEOUT_MS+'ms)'};
 const output=((child.stdout??'')+(child.stderr??'')).trim().split('\n').filter(Boolean);
 if(child.status!==0){
  return {id:leg.id,ok:false,exit:child.status,detail:output.slice(-6).join(' | ')||'non-zero exit with no output'};
 }
 if(!output.length)return {id:leg.id,ok:false,detail:'exited 0 while reporting nothing; a silent pass is a measurement failure'};
 return {id:leg.id,ok:true,detail:output[output.length-1]};
}

/* Coverage guard. Fails on an unexplained generator and, in the other direction, on a listed
   generator that no longer publishes anything here: a stale RESIDUAL row is a sign the surface
   moved and nobody re-measured it. A third direction is not covered by either of those: a row whose
   generator has been DELETED from the tree can still look perfectly current, because discovery reads
   the register's claim rather than the filesystem. So each row must name a present generator, or
   state a cited retirement — and a cited retirement is refused the moment the tool comes back. */
export function checkCoverage(root=ROOT,{residual=RESIDUAL}={}){
 const discovered=discoverGenerators(root);
 const covered=new Set(LEGS.flatMap(leg=>leg.generators));
 const residualNames=new Set(residual.map(entry=>entry.generator));
 const unexplained=[...discovered.keys()].filter(name=>!covered.has(name)&&!residualNames.has(name)).sort();
 // Only RESIDUAL rows are matched against discovery: they exist to explain a discovered register.
 // A leg's generator is checked through the surfaces it publishes instead, because a publication
 // may declare its generator in prose (docs/architecture-boundaries.md does) rather than in JSON.
 const stale=residual.filter(entry=>!discovered.has(entry.generator)).map(entry=>entry.generator);
 const absent=[],returned=[];
 for(const entry of residual){
  // An empty or invented marker buys nothing: it has to read like a citation of a real commit.
  const retired=typeof entry.retired==='string'&&/\b(deleted|removed|retired)\b/i.test(entry.retired)
   &&/[0-9a-f]{7,40}/.test(entry.retired);
  const present=existsSync(join(root,entry.generator));
  if(!present&&!retired)absent.push(entry.generator);
  if(present&&retired)returned.push(entry.generator);
 }
 const missing=[];
 for(const leg of LEGS)for(const surface of leg.surfaces){
  if(!existsSync(join(root,surface)))missing.push(leg.id+' -> '+surface);
 }
 const lines=[];
 if(unexplained.length)lines.push('uncovered generated register(s): '+unexplained
  .map(name=>name+' -> '+discovered.get(name).join(', ')).join('; '));
 if(stale.length)lines.push('residual generator(s) no longer declare a register here: '+stale.sort().join(', ')
  +' — re-measure it; the residual may no longer be owed');
 if(absent.length)lines.push('residual generator(s) absent from the tree: '+absent.sort().join(', ')
  +' — a deleted tool cannot explain a live register; wire the leg, or mark the row retired with the commit that removed it');
 if(returned.length)lines.push('retired residual generator(s) present again: '+returned.sort().join(', ')
  +' — the retirement claim is now false; re-measure it as a leg or a live residual');
 if(missing.length)lines.push('leg surface(s) absent: '+missing.join(', ')+' — the gate is not observing what it claims');
 return {ok:lines.length===0,detail:lines.join(' | ')||
  discovered.size+' discovered generators, all covered by a leg or an enumerated residual; '+
  LEGS.reduce((n,leg)=>n+leg.surfaces.length,0)+' leg surfaces present; '+
  residual.length+' residual rows, every one naming a generator that is present or retired on the record'};
}

export function runGate({root=ROOT,only=null}={}){
 const wanted=only===null?null:new Set(Array.isArray(only)?only:[only]);
 const selected=wanted?LEGS.filter(leg=>wanted.has(leg.id)):LEGS;
 if(wanted){
  const unknown=[...wanted].filter(id=>!LEGS.some(leg=>leg.id===id));
  if(unknown.length)throw new Error('No such leg(s): '+unknown.join(', ')+' (known: '+LEGS.map(l=>l.id).join(', ')+')');
  if(!selected.length)throw new Error('Leg selection selected nothing');
 }
 const results=selected.map(leg=>({...leg,...runLeg(leg,root)}));
 const pins=verifyRegisterPins(root);
 const coverage=checkCoverage(root);
 const rows=[...results,
  {id:'register-pin-digests',ok:pins.length===0,detail:pins.join(' | ')||'every recorded pin digest matches the committed bytes'},
  {id:'generated-register-coverage',ok:coverage.ok,detail:coverage.detail}];
 const failed=rows.filter(row=>!row.ok);
 return {rows,failed,ok:rows.length>0&&failed.length===0,legsRun:results.length};
}

function cli(){
 const args=process.argv.slice(2);
 const onlyIndex=args.indexOf('--only');
 const rootIndex=args.indexOf('--root');
 if(args.includes('--list')){
  process.stdout.write(LEGS.map(leg=>leg.id+'\t'+[leg.command,...leg.args].join(' ')).join('\n')+'\n');
  return 0;
 }
 const {rows,failed,ok}=runGate({root:rootIndex>=0?resolve(args[rootIndex+1]):ROOT,
  only:onlyIndex>=0?args[onlyIndex+1].split(',').map(name=>name.trim()).filter(Boolean):null});
 for(const row of rows){
  const suffix=row.exit===undefined?'':' exit='+row.exit;
  process.stdout.write((row.ok?'PASS  ':'FAIL  ')+row.id+suffix+': '+row.detail+'\n');
 }
 process.stdout.write('\n'+(ok?'generated surfaces are consistent with their generators'
  :'generated-surface drift: '+failed.length+' of '+rows.length+' checks failed')+'\n');
 process.stdout.write('This gate compares committed publications with their generators. It approves nothing and is not a review.\n');
 return ok?0:1;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 process.exitCode=cli();
}
