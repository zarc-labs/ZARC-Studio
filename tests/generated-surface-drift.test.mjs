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
import {cpSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 LEGS,RESIDUAL,ROOT,checkCoverage,discoverGenerators,runGate,verifyRegisterPins,
} from '../tools/de-generated-surface-drift.mjs';
import {REVISION_POINTER_FIELDS,checkSdk} from '../tools/de-sdk-package.mjs';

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
 const watched=['sdk','docs/maturity-ladder.json','evidence/test-manifest.json','docs/architecture-boundaries.md'];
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
});
