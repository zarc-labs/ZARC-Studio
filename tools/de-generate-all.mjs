/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* One regeneration entry point for every published surface (issue #887).

   WHY THIS EXISTS. Before this file the chain was run by hand, in the order the person running it
   happened to remember, and the order is load-bearing: `docs/maturity-ladder.json` records the
   SHA-256 of `sdk/sdk-manifest.json`, so a mirror rebuilt after the ladder strands it. That is the
   exact failure `tests/generated-surface-drift.test.mjs` replays from commit `cba177eb`, and the
   drift gate catches it only after the fact. This tool makes the correct order the only order a
   contributor has to know.

   WHAT IT DOES NOT DO. It implements no rendering. Every step is the generator's OWN documented
   write mode, so there is still exactly one source of truth per surface and this file can never
   disagree with the tool it drives. The leg table it is built from is imported from
   `tools/de-generated-surface-drift.mjs` rather than copied, and the coverage is asserted at run
   time: a leg added to the gate without a step here stops this tool rather than being silently
   skipped. When the chain finishes it runs that same gate and exits with its verdict, so "I ran
   generate-all" and "the published surfaces agree" are the same statement.

   IT REFUSES RATHER THAN GUESSING. A selection that would run a leg without the leg it depends on
   is an error, not a warning. A generator path that is not in the tree is an error. A step that
   exits non-zero fails the run, and every step that declares it consumes that publication is
   withheld and named; steps that consume nothing from it still run, because this entry point exists
   to repair stranded surfaces and a single absent generator used to strand nine of them. The gate
   then reports per surface, so a partial chain produces a per-surface verdict rather than none.
   The reverse edge is refused too, and for a different reason (#1031): a WRITING step whose output a
   later writing step records is withheld when that recorder will not run, because the write strands
   the record instead of repairing it. See `writingConsumers` below for the measurement. */
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {LEGS, ROOT, runGate} from './de-generated-surface-drift.mjs';

const python=process.platform==='win32'?'python':'python3';
const STEP_TIMEOUT_MS=20*60*1000;

/* The chain in dependency order, one step per gate leg. `requires` names the legs whose publications
   this step consumes, which is what makes an out-of-order selection detectable instead of lucky. */
export const CHAIN=[
 {id:'architecture-publication',write:[python,'tools/architecture.py','--generate'],
  publishes:['docs/architecture-boundaries.md']},
 {id:'reuse-catalog',writes:false,
  reason:'tools/reuse_catalog.py never writes: it validates the reviewed inventory against the graph '
   +'tools/architecture.py publishes, so it belongs after that step as a check, not as a publisher.',
  requires:['architecture-publication']},
 {id:'dependency-licences',write:[process.execPath,'tools/licence.mjs'],
  publishes:['docs/licences.md']},
 {id:'test-manifest',write:[process.execPath,'tools/de-test-manifest.mjs'],
  publishes:['evidence/test-manifest.json']},
 {id:'sdk-mirror',write:[process.execPath,'tools/de-sdk-package.mjs'],
  publishes:['sdk/sdk-manifest.json']},
 {id:'maturity-publication',write:[python,'tools/maturity.py','--generate'],
  requires:['architecture-publication','sdk-mirror'],
  publishes:['docs/maturity-ladder.md','docs/maturity-ladder.json']},
 {id:'completion-dashboard',write:[python,'tools/completion-dashboard.py'],
  publishes:['docs/completion-dashboard.md','evidence/completion-dashboard.json']},
 /* The carrier is the one studio-layer surface whose bytes are copied rather than authored, and the
    register below derives rows by scanning tracked paths — including `studio/oaif5-authority.mjs`, whose
    disposition fields come from the text this step writes. So the carrier moves first and the register
    stays last: a register derived before the file it reads records the previous carrier. */
 {id:'oaif5-authority-carrier',write:[process.execPath,'tools/oaif5-authority.mjs'],
  publishes:['studio/oaif5-authority.mjs']},
 {id:'oaif200-stale-reference-register',write:[process.execPath,'tools/oaif200-stale-reference-scan.mjs','--write'],
  requires:['oaif5-authority-carrier'],
  publishes:['docs/governance/oaif-2.0.0-stale-reference-register-2026-12-19.json']},
];

/* The plan is derived from the gate, so it cannot drift away from it silently. Returns problems
   rather than throwing, so the tool and its test read the same list. */
export function planProblems(root=ROOT,{onDisk=true}={}){
 const problems=[];
 const legIds=LEGS.map(leg=>leg.id);
 const stepIds=CHAIN.map(step=>step.id);
 for(const id of legIds)if(!stepIds.includes(id))problems.push('leg '+id+' has no chain step');
 for(const id of stepIds)if(!legIds.includes(id))problems.push('chain step '+id+' has no leg to verify it');
 if(new Set(stepIds).size!==stepIds.length)problems.push('chain step ids must be unique');
 for(const step of CHAIN){
  if(step.write){
   if(!step.publishes?.length)problems.push(step.id+': a writing step must name what it publishes');
   const tool=step.write[1];
   if(!/^tools\//.test(tool))problems.push(step.id+': a step runs exactly one generator under tools/, got '+tool);
   else if(onDisk&&!existsSync(join(root,tool)))problems.push(step.id+': generator is not present: '+tool);
  }else if(!step.reason||step.reason.length<40){
   problems.push(step.id+': a step that writes nothing needs a real reason');
  }
  for(const need of step.requires??[])if(!stepIds.includes(need))problems.push(step.id+' requires '+need+', which is not a step');
 }
 const position=id=>stepIds.indexOf(id);
 for(const step of CHAIN)for(const need of step.requires??[]){
  if(position(need)>=position(step.id))problems.push('order: '+need+' must precede '+step.id);
 }
 /* The coupling that makes this file worth having: the step must drive the very generator the leg
    verifies, or a green gate would be confirming a surface this chain never touched. */
 for(const leg of LEGS){
  const step=CHAIN.find(s=>s.id===leg.id);
  if(!step)continue;
  if(step.write&&step.write[1]!==leg.args[0]){
   problems.push(leg.id+': the chain drives '+step.write[1]+' but the leg verifies '+leg.args[0]);
  }
  if(!step.write&&leg.args[0]&&!step.reason.includes(leg.args[0])){
   problems.push(leg.id+': the reason names a generator other than the leg\'s '+leg.args[0]);
  }
 }
 return problems;
}

/* Selection is an ordering question, so it is answered here rather than by the caller's memory: a
   subset is runnable only when it carries every prerequisite of everything inside it. */
export function resolveSelection(selected){
 const wanted=[...new Set(Array.isArray(selected)?selected:String(selected).split(',').map(name=>name.trim()).filter(Boolean))];
 const problems=[];
 const ids=CHAIN.map(step=>step.id);
 for(const id of wanted)if(!ids.includes(id))problems.push('no such chain step: '+id);
 const present=new Set(wanted);
 for(const step of CHAIN){
  if(!present.has(step.id))continue;
  for(const need of step.requires??[])if(!present.has(need))problems.push(step.id+' requires '+need+' to be selected too');
 }
 const steps=CHAIN.filter(step=>present.has(step.id));
 return {problems,steps};
}

function runStep(step,root){
 if(!step.write)return {id:step.id,ok:true,skipped:true,detail:'writes nothing: '+step.reason};
 if(!existsSync(join(root,step.write[1]))){
  return {id:step.id,ok:false,detail:'generator is not present: '+step.write[1]};
 }
 const child=spawnSync(step.write[0],step.write.slice(1),{cwd:root,encoding:'utf8',
  timeout:STEP_TIMEOUT_MS,maxBuffer:16<<20,shell:false});
 if(child.error)return {id:step.id,ok:false,detail:'could not start: '+child.error.message};
 if(child.status===null)return {id:step.id,ok:false,detail:'killed without an exit status (timeout '+STEP_TIMEOUT_MS+'ms)'};
 const out=((child.stdout??'')+(child.stderr??'')).trim().split('\n').filter(Boolean);
 if(child.status!==0)return {id:step.id,ok:false,exit:child.status,detail:out.slice(-4).join(' | ')||'non-zero exit with no output'};
 if(!out.length)return {id:step.id,ok:false,detail:'exited 0 while reporting nothing; a silent pass is a measurement failure'};
 return {id:step.id,ok:true,detail:out[out.length-1]};
}

/* What a failed step withholds: exactly the steps that declare they consume it, transitively.
   `requires` is this file's own declaration of "consumes what that step publishes", so the graph
   below is the one the table already carries rather than a second policy. Stopping the entire chain
   at the first failure was measured to be self-defeating: at `02b25bd89` a clean tree, `run 1`
   succeeded and left three generated surfaces modified, so `run 2` aborted at `sdk-mirror` and
   reported `not run: maturity-publication, completion-dashboard, oaif5-authority-carrier,
   oaif200-stale-reference-register` — four surfaces the entry point exists to repair, stranded by
   dirt the SDK mirror does not read. Continuing past an unrelated failure repairs them and still
   claims nothing about a step whose input never arrived. */
function withheldBy(step,failed,withheld){
 return (step.requires??[]).find(need=>failed.includes(need)||Object.prototype.hasOwnProperty.call(withheld,need))??null;
}

/* The reverse edge of the same declaration, and the reason #1031 AMPLIFIES rather than merely fails.
   `requires` reads forward ("I consume that step's publication"); read backward it says "that step
   records what I publish". `sdk-mirror` publishes `sdk/sdk-manifest.json` and `maturity-publication`
   requires it, because the ladder stores the manifest's SHA-256 (`tools/maturity.py:107`, and the
   independent `verifyRegisterPins` in the gate compares the same raw bytes). So when the ladder is not
   going to run — withheld by an unrelated failure, or simply outside the selection — writing the mirror
   is not a partial repair, it is a NEW stranding: the write moves bytes the committed ladder pins, and
   `tools/de-sdk-package.mjs:44` hides that from the mirror leg by normalising `revision`, `generated`
   and `generatedFrom` away. Measured at `448886f6f8` (run 52627658623, job 162857801612): the read-only
   gate reported 2 failing legs, the chain's `WROTE sdk-mirror` at 22:29:16 turned it into 4, and neither
   addition was a defect in the tree the job was handed. Refusing the write is the fail-closed half of
   that measurement: fewer repairs, never a stranded surface the run caused.
   Only a WRITING consumer counts. A check-only step such as `reuse-catalog` publishes nothing, so
   running its producer without it leaves no committed surface inconsistent — it leaves a check unmade,
   which is exactly what the gate below still reports. */
function writingConsumers(){
 const consumers=new Map();
 for(const step of CHAIN)if(step.write)for(const need of step.requires??[]){
  if(!consumers.has(need))consumers.set(need,[]);
  if(!consumers.get(need).includes(step.id))consumers.get(need).push(step.id);
 }
 return consumers;
}

/* Steps that cannot publish in this run, to a fixed point over `requires`: outside the selection,
   already failed, already withheld, or dependent on one of those. A step whose prerequisites have not
   been attempted yet is not assumed doomed; it is reported as it turns out. */
function doomedSteps({selected,failed,withheld}){
 const doomed=new Set();
 let changed=true;
 while(changed){
  changed=false;
  for(const step of CHAIN){
   if(doomed.has(step.id))continue;
   if(!selected.has(step.id)){doomed.add(step.id);changed=true;continue}
   if((step.requires??[]).some(need=>doomed.has(need)||failed.includes(need)
    ||Object.prototype.hasOwnProperty.call(withheld,need))){doomed.add(step.id);changed=true}
  }
 }
 return doomed;
}

/* A writing step is stranded when a step that records its output will not run in this attempt. */
function strandedBy(step,consumers,doomed){
 return (consumers.get(step.id)??[]).find(consumer=>doomed.has(consumer))??null;
}

export function runChain({root=ROOT,only=null}={}){
 // Structural agreement only: whether a generator is on disk is answered per step, so an absent
 // tool produces a named failure for its own step and a named withholding for what consumes it.
 const problems=planProblems(root,{onDisk:false});
 if(problems.length)throw new Error('chain plan is not consistent with the gate:\n  '+problems.join('\n  '));
 let steps=CHAIN;
 if(only!==null){
  const selection=resolveSelection(only);
  if(selection.problems.length)throw new Error('selection is not runnable as ordered:\n  '+selection.problems.join('\n  '));
  if(!selection.steps.length)throw new Error('the selection ran nothing');
  steps=selection.steps;
 }
 const consumers=writingConsumers();
 const selected=new Set(steps.map(step=>step.id));
 const rows=[];
 const failed=[];
 const withheld={};
 for(const step of steps){
  const doomed=doomedSteps({selected,failed,withheld});
  const cause=withheldBy(step,failed,withheld)
   ??(step.write?strandedBy(step,consumers,doomed):null);
  if(cause){
   withheld[step.id]=cause;
   const known=failed.includes(cause)||Object.prototype.hasOwnProperty.call(withheld,cause);
   const reason=known?cause+' did not run':!selected.has(cause)?cause+' is not part of this run'
    :cause+' cannot run';
   rows.push({id:step.id,ok:false,withheld:true,detail:'not attempted: '+reason
    +', so writing '+(step.publishes??[]).join(', ')+' would strand it un-re-derived'});
   process.stdout.write('HELD   '+step.id+': withheld because '+reason+'\n');
   continue;
  }
  const row=runStep(step,root);
  rows.push(row);
  process.stdout.write((row.ok?(row.skipped?'SKIP  ':'WROTE  '):'FAIL  ')+step.id+': '+row.detail+'\n');
  if(!row.ok)failed.push(step.id);
 }
 const attempted=new Set(rows.filter(row=>!row.withheld).map(row=>row.id));
 return {rows,ok:failed.length===0,failed,withheld,aborted:failed[0]??null,
  notRun:CHAIN.map(s=>s.id).filter(id=>!attempted.has(id))};
}

function cli(){
 const args=process.argv.slice(2);
 if(args.includes('--help')||args.includes('-h')){
  process.stdout.write('usage: node tools/de-generate-all.mjs [--check] [--only id,id] [--list]\n'
   +'  default   re-derive every published surface in dependency order, then run the drift gate\n'
   +'  --check   run the drift gate only; writes nothing\n'
   +'  --list    print the chain without running it\n');
  return 0;
 }
 if(args.includes('--list')){
  process.stdout.write(CHAIN.map(step=>step.id+'\t'+(step.write?step.write.join(' '):'CHECK-ONLY')).join('\n')+'\n');
  return 0;
 }
 const problems=planProblems(ROOT);
 if(problems.length){
  for(const problem of problems)process.stdout.write('PLAN  '+problem+'\n');
  process.stdout.write('\nthe chain and the gate disagree; fix the plan before regenerating anything\n');
  return 1;
 }
 let chainOk=true;
 let chainFailed=[];
 if(!args.includes('--check')){
  const onlyIndex=args.indexOf('--only');
  if(onlyIndex>=0&&!args[onlyIndex+1])return fail('--only was given no leg ids');
  const {rows,ok,failed,withheld}=runChain({only:onlyIndex>=0?args[onlyIndex+1]:null});
  chainOk=ok;
  chainFailed=failed;
  if(!ok){
   process.stdout.write('\nchain: '+failed.length+' step(s) failed: '+failed.join(', ')+'\n');
   const held=Object.entries(withheld);
   if(held.length)process.stdout.write('withheld: '+held.map(([id,cause])=>id+' (needs '+cause+')').join(', ')+'\n');
   process.stdout.write('A withheld step published nothing, so no verdict about it is claimed here; the gate below still reports each surface it can read.\n');
  }
  process.stdout.write('\n'+rows.filter(row=>!row.withheld).length+' chain steps ran; verifying them against the committed bytes\n');
 }
 const {rows,failed,ok}=runGate({root:ROOT});
 for(const row of rows)process.stdout.write((row.ok?'PASS  ':'FAIL  ')+row.id+': '+row.detail+'\n');
 const verdict=ok&&chainOk;
 process.stdout.write('\n'+(verdict?'every published surface was re-derived and agrees with its generator'
  :(ok?'the gate agrees with the committed bytes, but a chain step failed: '+chainFailed.join(', ')
   :failed.length+' of '+rows.length+' checks failed after re-derivation'))+'\n');
 process.stdout.write('This tool runs the generators it names and then compares their publications.'
  +' It approves nothing and is not a review.\n');
 return verdict?0:1;
}

function fail(message){
 process.stdout.write(message+'\n');
 return 1;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 process.exitCode=cli();
}
