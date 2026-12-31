/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Generated-surface drift gate tests (residual M22).
//
// The gate exists because a red suite was discovered by hand three separate times. These tests pin
// BOTH halves of the evidence pair: a clean tree must pass, and an injected stranding must fail.
// The injected cases run against fixtures in a temporary directory — the repository is never
// mutated, and one test asserts that explicitly, because a "check" that rewrites the tree it is
// auditing is not a check.
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 LEGS,RESIDUAL,ROOT,checkCoverage,discoverGenerators,runGate,verifyRegisterPins,
} from '../tools/de-generated-surface-drift.mjs';
import {CHAIN,planProblems,resolveSelection,runChain} from '../tools/de-generate-all.mjs';
import {REVISION_POINTER_FIELDS,checkSdk} from '../tools/de-sdk-package.mjs';

const python=process.platform==='win32'?'python':'python3';

const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const scratch=[];
const tempRoot=()=>{const dir=mkdtempSync(join(tmpdir(),'studio-drift-'));scratch.push(dir);return dir};
const place=(root,relativePath,bytes)=>{
 const target=join(root,...relativePath.split('/'));
 mkdirSync(dirname(target),{recursive:true});
 writeFileSync(target,bytes);
};
const commitFile=(rev,path)=>{
 try{return execFileSync('git',['-C',ROOT,'show',rev+':'+path],{encoding:'buffer',maxBuffer:64<<20})}
 catch{return null}
};
const digestTree=directory=>{
 const out=[];
 const walk=(dir,prefix)=>{
  for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:1)){
   if(entry.isDirectory())walk(join(dir,entry.name),prefix+entry.name+'/');
   else out.push(prefix+entry.name+':'+sha256(readFileSync(join(dir,entry.name))));
  }
 };
 walk(directory,'');
 return out.join('\n');
};
const isFile=path=>{try{return statSync(path).isFile()}catch{return false}};

after(() => {for(const dir of scratch)rmSync(dir,{recursive:true,force:true})});

test('the gate passes on this repository as committed',()=>{
 const {rows,ok,failed}=runGate();
 const summary=rows.map(row=>row.id+'='+row.detail).join('\n');
 assert.equal(failed.length,0,'every check must pass on a clean tree:\n'+summary);
 assert.ok(ok,summary);
 // A green verdict must be an OBSERVED green, not an empty one: every generator leg plus the pin
 // and coverage checks. If a leg is silently dropped, this count drops with it.
 assert.equal(rows.length,LEGS.length+2,'the gate must report one row per check');
 assert.ok(rows.every(row=>row.detail&&row.detail.length>10),'a passing check must say what it measured');
});

// The exact failure this gate was written for, replayed from the real commits rather than simulated.
// PR #827 rewrote sdk/sdk-manifest.json — which docs/maturity-ladder.json records as an input digest
// — and stranded the ladder: at cba177eb the ladder pins 5f5d1d71… while the committed manifest in
// that same revision hashes to 954181f4…. At the gate base revision the pair agrees again, so the
// failure below is provably about staleness and not about the check always firing.
test('the pin check reproduces the PR #827 stranding from committed history',t=>{
 const ladder=commitFile('cba177eb','docs/maturity-ladder.json');
 const manifest=commitFile('cba177eb','sdk/sdk-manifest.json');
 if(!ladder||!manifest){t.skip('the stranded revision cba177eb is not reachable from this checkout');return}
 const recorded=JSON.parse(ladder.toString('utf8')).inputs['sdk/sdk-manifest.json'];
 assert.notEqual(sha256(manifest),recorded,'fixture precondition: #827 left the pin stale');
 const root=tempRoot();
 place(root,'docs/maturity-ladder.json',ladder);
 place(root,'sdk/sdk-manifest.json',manifest);
 const failures=verifyRegisterPins(root);
 assert.ok(failures.length,'a stale register pin must be reported');
 assert.match(failures.join('\n'),/register pin drift: sdk\/sdk-manifest\.json/);
 assert.deepEqual(verifyRegisterPins(ROOT),[],'the committed ladder pin must agree with the committed manifest');
});

test('the sdk check fails when the mirror no longer matches a rebuild, and writes nothing',async()=>{
 const root=tempRoot();
 cpSync(join(ROOT,'sdk'),join(root,'sdk'),{recursive:true});
 const committed=join(root,'sdk');
 const manifest=JSON.parse(readFileSync(join(committed,'sdk-manifest.json'),'utf8'));
 const mirrored=manifest.fileDigests.find(entry=>entry.path!=='sdk-manifest.json');
 assert.ok(mirrored,'the committed mirror must contain at least one source file');
 // checkSdk receives the tree it grades, so every call below is also a write-nothing assertion.
 const grade=async()=>{const before=digestTree(committed);const result=await checkSdk({root:ROOT,committed});
  assert.equal(digestTree(committed),before,'check mode must not touch the tree it audits');return result};
 writeFileSync(join(committed,mirrored.path),
  readFileSync(join(committed,mirrored.path)).toString('utf8')+'\n// injected drift\n');
 const stale=await grade();
 assert.equal(stale.ok,false,'a stale mirror file must fail the check');
 assert.ok(stale.diff.some(line=>line.includes('byte-for-byte')),stale.diff.join('\n'));
 // A module that left the public closure keeps its stale mirror copy unless the rebuild prunes it:
 // every manifest digest still matches, because the manifest only lists what the build emitted.
 // That is the phantom-file failure recorded in the generator header, so it must be named here.
 place(committed,'lab/phantom-retired-module.mjs','export const gone = 1;\n');
 const phantom=await grade();
 assert.equal(phantom.ok,false,'a mirror file the rebuild does not emit must fail the check');
 assert.ok(phantom.diff.some(line=>line.includes('missing from the rebuild (stale mirror file)')),
  phantom.diff.join('\n'));
 // A committed mirror that has fallen behind the tree must fail too, in the other direction.
 rmSync(join(committed,mirrored.path));
 const short=await grade();
 assert.equal(short.ok,false);
 assert.ok(short.diff.some(line=>line.includes('not in the committed mirror')),short.diff.join('\n'));
});

test('the sdk check refuses to grade a directory that is not an SDK mirror',async()=>{
 // Without the product/schema guard this passes vacuously: a foreign tree shares no paths with the
 // rebuild, so the union over file names is empty and nothing can disagree.
 const root=tempRoot();
 mkdirSync(join(root,'sdk'),{recursive:true});
 writeFileSync(join(root,'sdk','sdk-manifest.json'),
  JSON.stringify({schema:7,product:'something-else',revision:'0'.repeat(40)},null,2)+'\n');
 await assert.rejects(()=>checkSdk({root:ROOT,committed:join(root,'sdk')}),
  /Not an SDK mirror manifest/);
});

test('the sdk check normalizes only the revision pointers it names',async()=>{
 const result=await checkSdk({root:ROOT,committed:join(ROOT,'sdk')});
 assert.equal(result.ok,true,result.diff.join('\n'));
 assert.deepEqual([...REVISION_POINTER_FIELDS],['revision','generated','generatedFrom'],
  'the normalized field set is the whole tolerance of this check; widening it hides real drift');
 assert.match(result.pointerFields.join(' '),/revision=/,
  'the pointers must still be reported: the mirror names a revision other than HEAD by design');
});

test('the coverage guard refuses a generated register nobody explained',()=>{
 const root=tempRoot();
 cpSync(join(ROOT,'docs'),join(root,'docs'),{recursive:true});
 writeFileSync(join(root,'docs','brand-new-surface.json'),
  JSON.stringify({schema:1,generated_by:'tools/some-future-generator.mjs',rows:[]},null,1)+'\n');
 const coverage=checkCoverage(root);
 assert.equal(coverage.ok,false,'an unexplained generator must fail the gate, not pass unobserved');
 assert.match(coverage.detail,/tools\/some-future-generator\.mjs/);
 assert.ok(discoverGenerators(root).has('tools/some-future-generator.mjs'));
 const committed=checkCoverage(ROOT);
 assert.equal(committed.ok,true,committed.detail);
 // The residual set is a claim about the repository, so it must stay true rather than decay.
 for(const entry of RESIDUAL)assert.ok(discoverGenerators(ROOT).has(entry.generator),
  'residual row names a generator that declares no register here: '+entry.generator);
});

/* Discovery proves that a register *names* a generator; it never proved the generator exists. The
   two directions of the old coverage check were both proxies for the same thing — a row is kept
   while some document still mentions the tool — so when tools/oaif-200-format-tokens.mjs was deleted
   in 7ef61406 its RESIDUAL row went on "explaining" a register, and the reason text kept asserting a
   format-token test suite that had been deleted with it. A gate whose failure mode is silence is the
   defect class this lane was sent to find, so the row now has to state the retirement out loud. */
test('a residual row must name a generator that exists, or say that it was retired',()=>{
 const retired=RESIDUAL.filter(entry=>entry.retired);
 const live=RESIDUAL.filter(entry=>!entry.retired);
 assert.ok(retired.length,'the deleted 2.0.0 format-token generator is a tombstone, not a live obligation');
 for(const entry of retired){
  assert.match(entry.retired,/[0-9a-f]{7,40}/,entry.generator+' retirement must cite the commit that removed it');
  assert.ok(!isFile(join(ROOT,entry.generator)),
   entry.generator+' is marked retired but is back in the tree: wire a leg or drop the retirement');
 }
 for(const entry of live)assert.ok(isFile(join(ROOT,entry.generator)),
  entry.generator+' is absent from the tree without a retirement marker: re-measure it or mark it retired');
 assert.ok(retired.some(entry=>entry.generator==='tools/oaif-200-format-tokens.mjs'),
  'the retired tool must stay explained while its dated register still names it');

 // Synthetic root: every residual generator is declared by a fixture register and present on disk,
 // and every leg surface exists, so the ONLY thing that can move the verdict is generator existence.
 const root=tempRoot();
 RESIDUAL.forEach((entry,index)=>{
  place(root,'docs/fixture-register-'+index+'.json',
   JSON.stringify({schema:1,generated_by:entry.generator,rows:[]},null,1)+'\n');
  if(!entry.retired)place(root,entry.generator,'');
 });
 for(const leg of LEGS)for(const surface of leg.surfaces)place(root,surface,'');
 const clean=checkCoverage(root,{residual:RESIDUAL});
 assert.equal(clean.ok,true,'the fixture must be a clean instrument before it can prove a failure: '+clean.detail);

 // Inject the absence this guard was written to catch.
 const ghost=RESIDUAL.find(entry=>!entry.retired).generator;
 rmSync(join(root,...ghost.split('/')));
 const missing=checkCoverage(root,{residual:RESIDUAL});
 assert.equal(missing.ok,false,'a deleted generator cannot keep explaining a register: '+missing.detail);
 assert.ok(missing.detail.includes('absent from the tree: '+ghost),
  'the refusal must name the generator it could not find, verbatim: '+missing.detail);
 place(root,ghost,'');
 assert.equal(checkCoverage(root,{residual:RESIDUAL}).ok,true,
  'restoring the file must restore the pass; the verdict tracks existence, not the fixture');

 // The retirement marker is honoured while the tool is gone, and refused the moment it returns.
 const tombstone={generator:'tools/fixture-retired-tool.mjs',
  retired:'deleted in a0000000 fixture commit, with the suite that asserted it',
  reason:'fixture tombstone for the retirement direction of the existence guard, deliberately long'};
 place(root,'docs/fixture-register-retired.json',
  JSON.stringify({schema:1,generated_by:tombstone.generator,rows:[]},null,1)+'\n');
 const gone=checkCoverage(root,{residual:[...RESIDUAL,tombstone]});
 assert.equal(gone.ok,true,'a row that states the tool is retired is honest about its absence: '+gone.detail);
 place(root,tombstone.generator,'');
 const back=checkCoverage(root,{residual:[...RESIDUAL,tombstone]});
 assert.equal(back.ok,false,'a retired row whose generator is back in the tree must be re-measured');
 assert.match(back.detail,/present again/);
 rmSync(join(root,...tombstone.generator.split('/')));

 // A marker that does not cite anything is not allowed to buy a pass.
 const vague={generator:'tools/fixture-vague-tool.mjs',retired:'',
  reason:'fixture row proving an uncited retirement marker stays a failure, which needs over forty characters'};
 place(root,'docs/fixture-register-vague.json',
  JSON.stringify({schema:1,generated_by:vague.generator,rows:[]},null,1)+'\n');
 const uncited=checkCoverage(root,{residual:[...RESIDUAL,vague]});
 assert.equal(uncited.ok,false,'an empty retirement marker must not explain an absent generator: '+uncited.detail);
 assert.match(uncited.detail,/absent from the tree: tools\/fixture-vague-tool\.mjs/);
});

test('a leg that exits 0 while reporting nothing is a measurement failure',()=>{
 const root=tempRoot();
 // Stub generator: success, no output. A silent pass must never become a clean verdict.
 place(root,'tools/maturity.py','import sys\nsys.exit(0)\n');
 const {rows,ok}=runGate({root,only:['maturity-publication']});
 const leg=rows.find(row=>row.id==='maturity-publication');
 assert.ok(leg,'the selected leg must still be reported');
 assert.equal(leg.ok,false,'a silent exit-0 leg must fail');
 assert.match(leg.detail,/silent pass is a measurement failure/);
 assert.equal(ok,false,'a silent leg must fail the whole gate');
});

test('a missing generator fails closed rather than skipping',()=>{
 const root=tempRoot();
 const {rows}=runGate({root,only:['sdk-mirror']});
 const leg=rows.find(row=>row.id==='sdk-mirror');
 assert.equal(leg.ok,false);
 assert.match(leg.detail,/generator is not present/);
 assert.throws(()=>runGate({root:ROOT,only:['no-such-leg']}),/No such leg/);
 assert.throws(()=>runGate({root:ROOT,only:[]}),/selected nothing/);
});

test('the command line agrees with the imported result and mutates nothing',()=>{
 const watched=['sdk','docs/maturity-ladder.json','evidence/test-manifest.json','docs/architecture-boundaries.md',
  'docs/licences.md','architecture/reuse-catalog.json'];
 const before=watched.map(path=>digestOf(join(ROOT,path)));
 const run=spawnSync(process.execPath,[join(ROOT,'tools','de-generated-surface-drift.mjs')],
  {cwd:ROOT,encoding:'utf8',timeout:20*60*1000,maxBuffer:16<<20});
 assert.equal(run.status,0,run.stdout+run.stderr);
 assert.match(run.stdout,/generated surfaces are consistent with their generators/);
 assert.match(run.stdout,/It approves nothing and is not a review/);
 for(const [index,path] of watched.entries()){
  assert.equal(digestOf(join(ROOT,path)),before[index],path+' must be unchanged by a check run');
 }
});

function digestOf(absolute){
 return statSync(absolute).isDirectory()?digestTree(absolute):sha256(readFileSync(absolute));
}

test('the leg table is a registry, not a free-text list',()=>{
 const ids=LEGS.map(leg=>leg.id);
 assert.equal(new Set(ids).size,ids.length,'leg ids must be unique');
 assert.ok(LEGS.length>=5,'the gate must observe the published surfaces, measured '+LEGS.length);
 for(const leg of LEGS){
  assert.ok(leg.surfaces.length,'a leg with no surface observes nothing: '+leg.id);
  assert.equal(leg.generators.length,1,'one generator per leg: '+leg.id);
  assert.ok(isFile(join(ROOT,leg.args[0])),'generator must exist: '+leg.args[0]);
  for(const surface of leg.surfaces)assert.ok(isFile(join(ROOT,surface)),
   leg.id+' claims a surface that is not in the tree: '+surface);
 }
 assert.ok(RESIDUAL.length,'the residual set is what this gate admits it does not prove');
 for(const entry of RESIDUAL)assert.ok(entry.reason.length>40,entry.generator+' needs a real reason');
 assert.ok(ids.includes('sdk-mirror'),'M23: the mirror needs a check mode, not only a write mode');
 assert.ok(ids.includes('reuse-catalog'),'#887: the inventory the gate was blind to is a leg now');
 assert.ok(ids.includes('dependency-licences'),'#887: a Markdown publication is as strandable as a JSON one');
});

/* Issue #887 wanted one regeneration entry point, and an entry point that encodes an order has to
   prove the order is the one the gate is checking. These three tests are the pair for that claim:
   the plan agrees with the leg table, an unsafe selection is refused, and a step that cannot run
   stops the chain instead of reporting a pass for what it skipped. */
test('the regeneration chain is derived from the leg table, not beside it',()=>{
 assert.deepEqual(planProblems(ROOT),[],'the chain must agree with the gate it feeds');
 const stepIds=CHAIN.map(step=>step.id);
 assert.deepEqual([...stepIds].sort(),LEGS.map(leg=>leg.id).sort(),'exactly one step per leg');
 assert.ok(stepIds.indexOf('architecture-publication')<stepIds.indexOf('reuse-catalog'),
  'the validator reads the graph the boundary publication renders');
 assert.ok(stepIds.indexOf('sdk-mirror')<stepIds.indexOf('maturity-publication'),
  'the ladder records the digest of the mirror, so the mirror goes first — this is the #827 stranding');
 assert.ok(stepIds.indexOf('oaif200-stale-reference-register')===stepIds.length-1,
  'the stale-reference register scans tracked paths, so it is derived after anything that can move one');
 for(const step of CHAIN){
  if(!step.write){assert.ok(step.reason.length>40,step.id+' writes nothing and must say why');continue}
  assert.match(step.write[1],/^tools\//,step.id+' must drive a tool in this repository');
  assert.ok(step.publishes.length,step.id+' must name what it publishes');
  for(const surface of step.publishes)assert.ok(isFile(join(ROOT,surface)),step.id+' publishes '+surface+', which is not in the tree');
 }
});

test('the chain refuses a selection that would run a dependent without its dependency',()=>{
 const unsafe=resolveSelection('maturity-publication');
 assert.ok(unsafe.problems.length,'selecting the ladder alone must be refused rather than reordered by luck');
 assert.match(unsafe.problems.join(' '),/requires sdk-mirror/);
 assert.deepEqual(resolveSelection('maturity-publication,sdk-mirror,architecture-publication').steps.map(step=>step.id),
  ['architecture-publication','sdk-mirror','maturity-publication'],'a valid subset keeps the chain order');
 assert.deepEqual(resolveSelection('no-such-step').steps,[],'an unknown step selects nothing');
 assert.match(resolveSelection('no-such-step').problems.join(' '),/no such chain step/);
});

test('the chain fails closed when a generator is absent, and writes nothing while doing so',()=>{
 const root=tempRoot();
 const watched=CHAIN.flatMap(step=>step.publishes??[]);
 const subset=runChain({root,only:'dependency-licences'});
 assert.equal(subset.ok,false,'a chain that could not run its step is not a pass');
 assert.equal(subset.aborted,'dependency-licences');
 assert.match(subset.rows[0].detail,/generator is not present/,'the failure must name the missing generator');
 assert.ok(subset.notRun.includes('sdk-mirror'),'the steps never attempted are named, not counted green');
 const full=runChain({root});
 assert.equal(full.ok,false,'an absent generator is a failure, never a quiet skip');
 assert.equal(full.aborted,'architecture-publication','the first step that could not run is the one reported');
 /* The repair path survives its neighbour. A step that declares it consumes nothing from the failed
    step is still attempted, so one absent generator strands its own dependents instead of every
    published surface: the abort-everything behaviour this replaces reported nine of nine unattempted. */
 assert.deepEqual(full.failed,['architecture-publication','dependency-licences','test-manifest',
  'completion-dashboard','oaif5-authority-carrier'],'every unrunnable generator is named');
 /* `sdk-mirror` is absent from `failed` on purpose: its generator is missing, but the step is held
    before it is attempted because its consumer `maturity-publication` cannot run (#1031) — a withheld
    step is not reported as an unrunnable generator, and its absence here is the fix, not a lost row. */
 assert.deepEqual(full.withheld,{
  'reuse-catalog':'architecture-publication',
  'sdk-mirror':'maturity-publication',
  'maturity-publication':'architecture-publication',
  'oaif200-stale-reference-register':'oaif5-authority-carrier'},
  'only a step whose declared input never arrived, or whose consumer cannot run, is withheld');
 assert.equal(full.rows.length,CHAIN.length,'each step is reported once: ran, failed or withheld');
 assert.deepEqual(full.notRun.slice().sort(),Object.keys(full.withheld).sort(),
  'the steps never attempted are exactly the withheld ones, none invented');
 assert.ok(full.rows.every(row=>row.ok||row.detail.length>10),'a reported step states why');
 for(const surface of watched)assert.equal(existsSync(join(root,surface)),false,
  'a failed chain must not leave a half-written publication: '+surface);
 assert.throws(()=>runChain({root:ROOT,only:'no-such-step'}),/not runnable as ordered/);
});

test('the entry point writes the chain it lists and verifies it with the same gate',()=>{
 const listed=spawnSync(process.execPath,[join(ROOT,'tools','de-generate-all.mjs'),'--list'],
  {cwd:ROOT,encoding:'utf8',timeout:60_000});
 assert.equal(listed.status,0,listed.stderr);
 assert.deepEqual(listed.stdout.trim().split('\n').map(line=>line.split('\t')[0]),
  CHAIN.map(step=>step.id),'--list is the plan, not a second copy of it');
 const help=spawnSync(process.execPath,[join(ROOT,'tools','de-generate-all.mjs'),'--help'],
  {cwd:ROOT,encoding:'utf8',timeout:60_000});
 assert.equal(help.status,0,'a discoverable tool has to describe itself');
 assert.match(help.stdout,/generate-all/);
});

/* Both new legs are only worth adding if they can go red. Neither fixture touches the repository. */
test('the reuse-catalog leg refuses an inventory the graph does not support',()=>{
 const stub=tempRoot();
 const missing=runGate({root:stub,only:['reuse-catalog']});
 assert.equal(missing.ok,false);
 assert.match(missing.rows[0].detail,/generator is not present/);
 // The validator's own negatives, run against the committed inventory in memory: eight mutations of
 // a real register, each expected to be rejected with the message the leg would report.
 const selfTest=spawnSync(python,['tools/reuse_catalog.py','--self-test'],{cwd:ROOT,encoding:'utf8',timeout:10*60_000});
 assert.equal(selfTest.status,0,selfTest.stdout+selfTest.stderr);
 const rejected=/(\d+) negative catalog cases rejected/.exec(selfTest.stdout);
 assert.ok(rejected,'the self-test must report how many negatives it rejected: '+selfTest.stdout);
 assert.ok(Number(rejected[1])>=5,'a validator that rejects '+rejected[1]+' cases is observing the schema, not echoing it');
});

/* Issue #1031: the drift gate reported 2 failing legs before CI's own re-derivation step and 4 after
   it. Measured mechanism, replayed here without touching this repository: `sdk-mirror` has no
   `requires`, so it is always attempted, while `maturity-publication` — the step that re-pins
   `docs/maturity-ladder.json` to the bytes `sdk/sdk-manifest.json` has — requires
   `architecture-publication` and is withheld when that step fails. The chain therefore performs the
   write that strands the ladder and withholds the only repair of it. `tools/de-sdk-package.mjs:44`
   normalises `revision`/`generated`/`generatedFrom` away, so its own leg stays green across that write,
   while `tools/maturity.py` pins the raw SHA-256 of the file (`maturity.py:107`) and
   `verifyRegisterPins` compares the same raw bytes — the pointer-only change is drift to one leg and
   invisible to the other. The refusal below is the fail-closed half of that: a step is not attempted
   when a step that publishes a record of its output is not going to run. */
test('the chain will not write a publication whose consumer is not going to run',()=>{
 const build=(failArchitecture)=>{
  const root=tempRoot();
  mkdirSync(join(root,'tools'),{recursive:true});
  for(const tool of new Set(CHAIN.map(step=>step.write?.[1]).filter(Boolean))){
   writeFileSync(join(root,tool),tool.endsWith('.py')
    ? 'import sys\nprint("stub generator wrote nothing")\nsys.exit(0)\n'
    :'process.stdout.write("stub generator wrote nothing\\n");\n');
  }
  if(failArchitecture)writeFileSync(join(root,'tools','architecture.py'),
   'import sys\nprint("generator refused",file=sys.stderr)\nsys.exit(1)\n');
  return root;
 };
 const broken=runChain({root:build(true)});
 const mirror=broken.rows.find(row=>row.id==='sdk-mirror');
 assert.equal(mirror.ok,false,'writing the mirror while its consumer is withheld strands the ladder');
 assert.equal(mirror.withheld,true,'the mirror step is held, not attempted');
 assert.match(mirror.detail,/maturity-publication/,
  'the hold must name the consumer whose record the write would strand: '+mirror.detail);
 assert.ok(!broken.failed.includes('sdk-mirror'),
  'a withheld step is not a failed generator; it never ran: '+broken.failed.join(', '));
 // The consumer itself is still withheld for its own declared reason, unchanged by this rule.
 assert.equal(broken.withheld['maturity-publication'],'architecture-publication');
 // Positive control: a healthy chain must still repair everything, or the rule is just a refusal.
 const healthy=runChain({root:build(false)});
 for(const step of CHAIN)if(step.write){
  const row=healthy.rows.find(candidate=>candidate.id===step.id);
  assert.equal(row.ok,true,step.id+' must still run on a chain with no failure: '+row.detail);
  assert.notEqual(row.withheld,true);
 }
 assert.equal(healthy.failed.length,0,healthy.rows.map(r=>r.id+'='+r.detail).join('\n'));
});

test('the chain\'s python writers pin their newline endings',()=>{
 /* `Path.write_text(..., encoding=...)` translates \n to os.linesep, so a generator without an
    explicit newline produces CRLF publications on a Windows host and LF ones on CI. The repository
    forbids CR in tracked text (`tests/source-hygiene.test.mjs`), and every generator this chain
    drives now declares its ending, so the convention is pinned rather than remembered. */
 const writers=CHAIN.map(step=>step.write?.[1]).filter(tool=>tool&&tool.endsWith('.py'));
 assert.ok(writers.length>=2,'the chain drives python generators, measured '+writers.length);
 const unnormalized=[];
 for(const tool of writers){
  const lines=readFileSync(join(ROOT,tool),'utf8').split('\n');
  lines.forEach((line,index)=>{
   if(line.includes('write_text(')&&!line.includes('newline')&&!line.trimStart().startsWith('#')){
    unnormalized.push(tool+':'+(index+1));
   }
  });
 }
 assert.deepEqual(unnormalized,[],'these chain generators would write platform newlines: '+unnormalized.join(', '));
 // The matcher must fire on a real writer, or the pin above proves nothing.
 const control=readFileSync(join(ROOT,'tools','package-native.py'),'utf8').split('\n')
  .filter(line=>line.includes('write_text(')&&!line.includes('newline')).length;
 assert.ok(control>0,'the shape this test refuses must exist somewhere in tools/ for the match to be meaningful');
});

test('the dependency-licence leg goes red when the table no longer matches the lockfile',()=>{
 const root=tempRoot();
 mkdirSync(join(root,'tools'),{recursive:true});
 mkdirSync(join(root,'docs'),{recursive:true});
 // Derived from the generator's own relative imports, not a hand-kept list: a fixture missing a module
 // the generator imports reports ERR_MODULE_NOT_FOUND, which proves the harness, not the leg.
 const imports=['tools/licence.mjs',...readFileSync(join(ROOT,'tools','licence.mjs'),'utf8')
  .matchAll(/from '\.\/([^']+)'/g)].map(match=>typeof match==='string'?match:'tools/'+match[1]);
 const files=[...new Set(imports),'package-lock.json'];
 for(const file of files){
  cpSync(join(ROOT,file),join(root,file));
 }
 assert.ok(files.length>=2,'the fixture must carry every module the generator imports: '+files.join(', '));
 place(root,'docs/licences.md','# Dependency licences\n\nNot what the lockfile says.\n');
 const stale=runGate({root,only:['dependency-licences']});
 assert.equal(stale.ok,false,'a table that contradicts its lockfile must fail the leg');
 assert.match(stale.rows[0].detail,/licences\.md is stale|non-zero exit/);
 const committed=runGate({root:ROOT,only:['dependency-licences']});
 assert.equal(committed.ok,true,committed.rows[0].detail+' — positive control: the committed table is current');
});
