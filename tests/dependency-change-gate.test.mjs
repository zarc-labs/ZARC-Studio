// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
/* Dependency/contract change gate tests. Synthetic records only, in memory.
   The point of these tests is the authority boundary: a delegated agent cannot
   unblock its own dependency or contract change, and an OWNER assertion without
   owner fields is not accepted either. No real credential, key or secret value
   appears here, and passing these tests is not a compliance claim.
   Basis: docs/dependency-change-gate.md */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
import {
 isSensitivePath,validateRecord,evaluateChange,formatReport,recordCovers,ownerCoverage,resolveRef,
 APPROVAL_SCHEMA,LIMITATIONS,SENSITIVE_EXACT,SENSITIVE_PREFIXES
} from '../tools/dependency-change-gate.mjs';

const BASE='a'.repeat(40),HEAD='b'.repeat(40);
const codes=result=>result.findings.map(finding=>finding.code);
const record=overrides=>({schema:APPROVAL_SCHEMA,authority:'OWNER',decision:'APPROVED',
 changeId:'DEP-1',paths:['package.json'],baseSha:BASE,headSha:HEAD,
 scopeNote:'Synthetic fixture scope note long enough to qualify.',
 ownerHandle:'@synthetic-owner',decidedAt:'2026-01-01T00:00:00.000Z',evidenceRef:'evidence://synthetic',
 ...overrides});
const evaluate=(changes,records)=>evaluateChange({changes,records:records.map((body,index)=>
 ({file:'record-'+index+'.json',value:body})),baseSha:BASE,headSha:HEAD,
 codeownersText:'# owner\n/services/ @zarc-labs/maintainers\n'});

test('the sensitive surface set is exactly the measured supply-path files',()=>{
 assert.deepEqual([...SENSITIVE_EXACT],['package.json','package-lock.json','architecture/boundaries.json']);
 assert.deepEqual([...SENSITIVE_PREFIXES],['contracts/','schemas/']);
 for(const path of ['package.json','package-lock.json','architecture/boundaries.json',
  'contracts/integrity.json','schemas/extension.schema.json'])
  assert.equal(isSensitivePath(path),true,path);
 for(const path of ['package-legacy.json','contracts-extra/x.json','services/x.mjs','tests/x.mjs','','./package.json'])
  assert.equal(isSensitivePath(path),false,path);
});

test('a sensitive change with no record fails with a named finding',()=>{
 const result=evaluate(['package.json','README.md'],[]);
 assert.equal(result.verdict,'FAIL');
 assert.deepEqual(result.sensitivePaths,['package.json']);
 assert.equal(result.changedPathCount,2);
 assert.ok(codes(result).includes('APPROVAL_RECORD_MISSING'));
 assert.ok(codes(result).includes('NO_APPROVAL_RECORDS'));
 assert.match(formatReport(result,{directory:'x',directoryMissing:true}),/GATE_FAIL APPROVAL_RECORD_MISSING/);
});

test('a change outside the sensitive surface passes without any record',()=>{
 const result=evaluate(['services/x.mjs','tests/y.test.mjs'],[]);
 assert.equal(result.verdict,'PASS');
 assert.deepEqual(result.sensitivePaths,[]);
});

test('a DELEGATED_AGENT record is recognised but never satisfies the gate',()=>{
 const agent=record({authority:'DELEGATED_AGENT',ownerHandle:undefined,decidedAt:undefined,
  evidenceRef:undefined,provenanceToken:'DELEGATED_AGENT_FIX_2026-12-18',humanReview:false});
 assert.equal(validateRecord(agent).valid,true,'the fixture record itself is well-formed');
 const result=evaluate(['package.json'],[agent]);
 assert.equal(result.verdict,'FAIL');
 assert.equal(result.records[0].satisfiesGate,false);
 assert.deepEqual(codes(result),['OWNER_APPROVAL_OUTSTANDING']);
 assert.match(result.findings[0].message,/cannot self-approve/);
 assert.match(result.findings[0].message,/owner approval is outstanding/);
});

test('an agent record may not launder itself by claiming human review',()=>{
 for(const body of [
  record({authority:'DELEGATED_AGENT',ownerHandle:undefined,decidedAt:undefined,evidenceRef:undefined,
   provenanceToken:'DELEGATED_AGENT_FIX_2026-12-18',humanReview:true}),
  record({authority:'DELEGATED_AGENT',ownerHandle:undefined,decidedAt:undefined,evidenceRef:undefined,
   humanReview:false})
 ]){
  const checked=validateRecord(body);
  assert.equal(checked.valid,false);
  assert.ok(checked.problems.some(problem=>/humanReview|provenanceToken/.test(problem)),
   JSON.stringify(checked.problems));
 }
});

test('an OWNER assertion missing owner fields is rejected rather than trusted',()=>{
 const checked=validateRecord(record({ownerHandle:'',decidedAt:undefined,evidenceRef:undefined,
  humanReview:false}));
 assert.equal(checked.valid,false);
 for(const field of ['ownerHandle','decidedAt','evidenceRef'])
  assert.ok(checked.problems.some(problem=>problem.includes(field)),field+': '+JSON.stringify(checked.problems));
 assert.ok(checked.problems.some(problem=>/cannot assert humanReview/.test(problem)));
 const incomplete=evaluate(['package.json'],[record({evidenceRef:undefined,authority:'OWNER'})]);
 assert.equal(incomplete.verdict,'FAIL');
 assert.ok(codes(incomplete).includes('APPROVAL_RECORD_INVALID'));
});

test('a complete OWNER record covering every changed path is the only passing shape',()=>{
 const result=evaluate(['package.json','package-lock.json'],
  [record({paths:['package.json','package-lock.json']})]);
 assert.equal(result.verdict,'PASS',JSON.stringify(result.findings));
 assert.deepEqual(codes(result),[]);
 assert.match(formatReport(result,{directory:'x',directoryMissing:false}),
  /No independent review, licence verdict or security assessment is implied/);
 // Partial coverage still fails for the uncovered path.
 const partial=evaluate(['package.json','schemas/x.json'],[record({paths:['package.json']})]);
 assert.equal(partial.verdict,'FAIL');
 assert.deepEqual(partial.findings.map(f=>f.path),['schemas/x.json']);
 // ** covers everything, but only when a valid OWNER record says so.
 assert.equal(evaluate(['contracts/x.json'],[record({paths:['**']})]).verdict,'PASS');
});

test('a stale record bound to other revisions does not authorize the change',()=>{
 const result=evaluate(['package.json'],[record({headSha:'c'.repeat(40)})]);
 assert.equal(result.verdict,'FAIL');
 assert.ok(codes(result).includes('APPROVAL_REVISION_MISMATCH'));
 assert.match(result.findings[0].message,/stale record does not authorize/);
});

/* The change-commit binding. Measured reason it must exist (docs section 10): on a push run
   the evaluated head IS the commit carrying the record, and a record cannot contain its own
   commit SHA, so an approval written after the change could never bind the range. These
   fixtures are synthetic 40-hex values, not real revisions. */
const CHG='d'.repeat(40),CHG_PARENT='e'.repeat(40);
const BINDINGS={'schemas/x.json':{commit:CHG,parent:CHG_PARENT}};
const evaluateBound=(records,bindings=BINDINGS)=>evaluateChange({changes:['schemas/x.json'],
 records:records.map((body,index)=>({file:'record-'+index+'.json',value:body})),
 baseSha:BASE,headSha:HEAD,bindings,codeownersText:'# owner\n'});

test('a record bound to the commit that made the change satisfies the gate',()=>{
 const result=evaluateBound([record({paths:['schemas/x.json'],baseSha:CHG_PARENT,headSha:CHG})]);
 assert.equal(result.verdict,'PASS',JSON.stringify(result.findings));
 assert.deepEqual(codes(result),[]);
 // The report names the authoring commit so an approver binds a real SHA, not a guess.
 assert.match(formatReport(result,{directory:'d',directoryMissing:false}),
  /author   schemas\/x\.json <- commit d{40} \(parent e{40}\)/);
});

test('a record bound to a superseded change commit is refused, not reused',()=>{
 // A later commit touched the path, so the recorded delta is no longer the current one.
 const result=evaluateBound([record({paths:['schemas/x.json'],baseSha:CHG_PARENT,headSha:CHG})],
  {'schemas/x.json':{commit:'f'.repeat(40),parent:CHG}});
 assert.equal(result.verdict,'FAIL');
 assert.ok(codes(result).includes('APPROVAL_REVISION_MISMATCH'),JSON.stringify(result.findings));
 assert.ok(codes(result).includes('APPROVAL_RECORD_MISSING'),JSON.stringify(result.findings));
});

test('a stale record naming an already-authorized path is history, not a second failure',()=>{
 /* Measured defect this pins: on 2026-12-21 a valid record bound to the live
    architecture/boundaries.json change passed coverage, yet the run exited 1 because an older
    wave-4 record named the same path and could never bind a range written after it. Without the
    uncovered-path condition below, every path ever approved becomes permanently unapprovable. */
 const good=record({paths:['schemas/x.json'],baseSha:CHG_PARENT,headSha:CHG});
 const stale=record({paths:['schemas/x.json'],baseSha:'1'.repeat(40),headSha:'2'.repeat(40)});
 const result=evaluateBound([good,stale]);
 assert.equal(result.verdict,'PASS',JSON.stringify(result.findings));
 // Reported, never silently dropped: history stays visible in the output.
 assert.deepEqual(result.unusedStaleRecords,['record-1.json']);
 // The guard bites: remove the bound record and the stale one is refused as it was before.
 const without=evaluateBound([stale]);
 assert.equal(without.verdict,'FAIL');
 assert.ok(codes(without).includes('APPROVAL_REVISION_MISMATCH'),JSON.stringify(without.findings));
 assert.ok(codes(without).includes('APPROVAL_RECORD_MISSING'),JSON.stringify(without.findings));
 // Partial authorization does not launder the uncovered path.
 const partial=evaluateChange({changes:['schemas/x.json','contracts/y.json'],
  records:[good,stale].map((body,index)=>({file:'record-'+index+'.json',value:body})),
  baseSha:BASE,headSha:HEAD,bindings:BINDINGS,codeownersText:'# owner\n'});
 assert.equal(partial.verdict,'FAIL');
 assert.deepEqual(codes(partial).filter(c=>c==='APPROVAL_RECORD_MISSING').length,1);
 assert.deepEqual(partial.findings.filter(f=>f.code==='APPROVAL_RECORD_MISSING').map(f=>f.path),
  ['contracts/y.json']);
 // A DELEGATED_AGENT record naming the path still cannot substitute for the owner.
 const agent=record({authority:'DELEGATED_AGENT',ownerHandle:undefined,decidedAt:undefined,
  evidenceRef:undefined,provenanceToken:'DELEGATED_AGENT_FIX_2026-12-18',humanReview:false,
  paths:['contracts/y.json'],baseSha:'3'.repeat(40),headSha:'4'.repeat(40)});
 const agentOnly=evaluateChange({changes:['schemas/x.json','contracts/y.json'],
  records:[good,agent].map((body,index)=>({file:'record-'+index+'.json',value:body})),
  baseSha:BASE,headSha:HEAD,bindings:BINDINGS,codeownersText:'# owner\n'});
 assert.equal(agentOnly.verdict,'FAIL');
 assert.ok(codes(agentOnly).includes('OWNER_APPROVAL_OUTSTANDING'),JSON.stringify(agentOnly.findings));
});


test('change binding does not let one record cover a different sensitive path',()=>{
 const result=evaluateChange({changes:['schemas/x.json','contracts/y.json'],
  records:[{file:'r.json',value:record({paths:['schemas/x.json'],baseSha:CHG_PARENT,headSha:CHG})}],
  baseSha:BASE,headSha:HEAD,bindings:BINDINGS,codeownersText:'# owner\n'});
 assert.equal(result.verdict,'FAIL');
 assert.deepEqual(result.findings.filter(f=>f.code==='APPROVAL_RECORD_MISSING').map(f=>f.path),
  ['contracts/y.json']);
});

test('a DELEGATED_AGENT record bound to the change commit still cannot pass',()=>{
 const agent=record({authority:'DELEGATED_AGENT',ownerHandle:undefined,decidedAt:undefined,
  evidenceRef:undefined,provenanceToken:'DELEGATED_AGENT_FIX_2026-12-18',humanReview:false,
  paths:['schemas/x.json'],baseSha:CHG_PARENT,headSha:CHG});
 const result=evaluateBound([agent]);
 assert.equal(result.verdict,'FAIL');
 assert.deepEqual(codes(result),['OWNER_APPROVAL_OUTSTANDING']);
 assert.equal(result.records[0].satisfiesGate,false);
});

/* The pure tests above cannot see the call site: if run() stopped passing bindings, every
   unit test would stay green while the gate went unsatisfiable again. This pins the wiring in
   the same source-shape style the workflow consolidation tests use. */
test('run passes the computed change bindings into the evaluation',()=>{
 const source=readFileSync(fileURLToPath(new URL('../tools/dependency-change-gate.mjs',import.meta.url)),'utf8');
 assert.match(source,/evaluateChange\(\{changes,records:loaded\.records,codeownersText,baseSha,headSha,bindings\}\)/);
 assert.match(source,/bindings=changeBindings\(\{base:options\.base,head:options\.head,paths:sensitive,cwd:root\}\)/);
 // A degenerate range must be refused as "did not evaluate", never reported as a pass.
 assert.match(source,/if\(baseSha&&baseSha===headSha\)\{[\s\S]{0,400}?return 2;/);
 assert.match(source,/An empty range is not a pass/);
 assert.doesNotMatch(source,/if\(baseSha&&baseSha===headSha\)\{[\s\S]{0,400}?return 0;/);
});

/* The unresolvable-range fail-open. Measured premise, with one link corrected: run() resolved the
   range SHAs inside a bare try/catch that set BOTH to null on failure and then called
   evaluateChange() anyway, whose range predicate read `!rangeBindable || (record binds the range)`
   — so with no range every record matched vacuously, revision binding stopped being a condition at
   all, and a stale or wholly unrelated OWNER record satisfied the gate. The report expected the CLI
   to print PASS on that path; it did not, because `git diff base...head` is the first call that
   needs a merge base and threw one line earlier — exit 1 with a stack trace, and 1 is the code that
   means "governed violations found", not "did not evaluate". Both routes are pinned below against a
   real scratch repository. The three CLI cases exist as a set: the refusal must be distinguishable
   from PASS (case 1), a good range must still be able to PASS (case 2), and a good range must still
   FAIL when a governed path moves with no record (case 3) — so the set cannot pass by always
   refusing, nor by always passing. */
const GATE_TOOL=fileURLToPath(new URL('../tools/dependency-change-gate.mjs',import.meta.url));
const gitFixture=(cwd,...args)=>execFileSync('git',
 ['-c','user.name=Synthetic Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false',
  ...args],{cwd,encoding:'utf8'}).trim();
const gateRun=(cwd,...args)=>spawnSync(process.execPath,[GATE_TOOL,...args],{cwd,encoding:'utf8'});
const initRepo=label=>{const dir=mkdtempSync(join(tmpdir(),'depgate-'+label+'-'));
 gitFixture(dir,'init','-q','-b','main');return dir;};
const commitAll=(dir,message)=>{gitFixture(dir,'add','-A');
 gitFixture(dir,'commit','-q','-m',message);return gitFixture(dir,'rev-parse','HEAD');};
/* Two orphan roots share no ancestor, so `git merge-base` finds none while BOTH endpoints still
   resolve as commits — which is what defeats the resolveRef guard, and is the same shape a shallow
   or grafted checkout produces for a real promotion range. */
const orphanRangeRepo=()=>{const dir=initRepo('orphan');
 gitFixture(dir,'checkout','-q','--orphan','branchA');writeFileSync(join(dir,'a.txt'),'synthetic\n');
 const base=commitAll(dir,'synthetic orphan root A');
 gitFixture(dir,'checkout','-q','--orphan','branchB');rmSync(join(dir,'a.txt'),{force:true});
 writeFileSync(join(dir,'b.txt'),'synthetic\n');
 return {dir,base,head:commitAll(dir,'synthetic orphan root B')};};
const benignRangeRepo=(content={})=>{const dir=initRepo('range');
 writeFileSync(join(dir,'README.md'),'synthetic root\n');
 const base=commitAll(dir,'synthetic root');
 for(const [name,body] of Object.entries(content))writeFileSync(join(dir,name),body);
 return {dir,base,head:commitAll(dir,'synthetic follow-up')};};
const UNCAUGHT=/Node\.js v\d+/;

test('an unresolvable range refuses at exit 2 rather than matching records vacuously',()=>{
 const {dir,base,head}=orphanRangeRepo();
 try{
  assert.equal(resolveRef(base,dir),true,'the base endpoint resolves on its own');
  assert.equal(resolveRef(head,dir),true,'the head endpoint resolves on its own');
  let mergeBaseFailed=false;
  try{gitFixture(dir,'merge-base',base,head);}catch{mergeBaseFailed=true;}
  assert.equal(mergeBaseFailed,true,'the fixture must be a range with no merge base');
  const run=gateRun(dir,'--base',base,'--head',head);
  assert.equal(run.status,2,run.stdout+'\n'+run.stderr);
  assert.match(run.stdout,/Dependency\/contract change gate: NOT EVALUATED/);
  // The message names why, so a responder does not read a range problem as a policy violation.
  assert.match(run.stdout,/does not resolve to a merge base and a head commit/);
  assert.match(run.stdout,/An unresolvable range is not a pass/);
  // The defect shape: this run used to be able to report a pass it had not earned.
  assert.doesNotMatch(run.stdout,/Dependency\/contract change gate: PASS/);
  // And the other half of the same leak: it used to crash with a stack trace at exit 1.
  assert.doesNotMatch(run.stderr,UNCAUGHT,'an unresolvable range must be a stated refusal: '+run.stderr);
  assert.doesNotMatch(run.stdout,/GATE_FAIL/,'NOT EVALUATED must not be dressed up as a violation');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('POSITIVE CONTROL: a well-formed range with no governed change still exits 0 as PASS',()=>{
 const {dir,base,head}=benignRangeRepo({'NOTES.md':'an ordinary documentation change\n'});
 try{
  const run=gateRun(dir,'--base',base,'--head',head);
  assert.equal(run.status,0,run.stdout+'\n'+run.stderr);
  assert.match(run.stdout,/Dependency\/contract change gate: PASS/);
  assert.match(run.stdout,/Base\.\.\.head sensitive changes: none/);
  assert.doesNotMatch(run.stdout,/NOT EVALUATED/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('CONTROL: the same well-formed range still fails when a governed path moves uncovered',()=>{
 /* Without this third case the refusal test could be satisfied by a gate that refuses everything.
    Here the range resolves fine, so this must be exit 1 (violations), not exit 2 (not evaluated). */
 const {dir,base,head}=benignRangeRepo({'package.json':'{"name":"synthetic","version":"0.0.0"}\n'});
 try{
  const run=gateRun(dir,'--base',base,'--head',head);
  assert.equal(run.status,1,run.stdout+'\n'+run.stderr);
  assert.match(run.stdout,/Dependency\/contract change gate: FAIL/);
  assert.doesNotMatch(run.stdout,/NOT EVALUATED/);
  assert.match(run.stdout,/GATE_FAIL APPROVAL_RECORD_MISSING \(package\.json\)/);
  assert.match(run.stdout,/NO_APPROVAL_RECORDS/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

/* The predicate itself, independent of run(). This is the unit-level pin of the vacuous match: the
   CLI guard above could be bypassed by any caller of the exported function, and only this test
   distinguishes "no range bound" from "range bound and matched". */
test('an evaluation with no bound range cannot certify a record it has no range to check',()=>{
 const stale=[{file:'stale.json',value:record({paths:['package.json'],baseSha:'1'.repeat(40),
  headSha:'2'.repeat(40)})}];
 const unbound=evaluateChange({changes:['package.json'],records:stale,baseSha:null,headSha:null,
  bindings:null,codeownersText:'# owner\n'});
 assert.notEqual(unbound.verdict,'PASS',
  'a null range must not make every record bind: '+JSON.stringify(unbound.findings));
 assert.deepEqual(codes(unbound),['APPROVAL_REVISION_MISMATCH','APPROVAL_RECORD_MISSING'],
  JSON.stringify(unbound.findings));
 // Same record, same paths, range resolvable: unchanged behaviour, so the guard is range-specific.
 const bound=evaluateChange({changes:['package.json'],records:stale,baseSha:BASE,headSha:HEAD,
  bindings:null,codeownersText:'# owner\n'});
 assert.deepEqual(codes(bound),['APPROVAL_REVISION_MISMATCH','APPROVAL_RECORD_MISSING'],
  JSON.stringify(bound.findings));
 // An unbound range still does not let an off-scope or agent record through.
 const agent=[{file:'agent.json',value:record({authority:'DELEGATED_AGENT',ownerHandle:undefined,
  decidedAt:undefined,evidenceRef:undefined,provenanceToken:'DELEGATED_AGENT_FIX_2026-12-18',
  humanReview:false,paths:['package.json']})}];
 const agentUnbound=evaluateChange({changes:['package.json'],records:agent,baseSha:null,headSha:null,
  bindings:null,codeownersText:'# owner\n'});
 assert.equal(agentUnbound.verdict,'FAIL');
 assert.ok(codes(agentUnbound).includes('OWNER_APPROVAL_OUTSTANDING'),JSON.stringify(agentUnbound.findings));
 // Binding shape (2) is the OTHER accepted binding: it must survive a null range untouched,
 // otherwise the guard would be a new violation class rather than a fix to the unresolvable path.
 const shapeTwo=evaluateChange({changes:['schemas/x.json'],
  records:[{file:'c.json',value:record({paths:['schemas/x.json'],baseSha:CHG_PARENT,headSha:CHG})}],
  baseSha:null,headSha:null,bindings:BINDINGS,codeownersText:'# owner\n'});
 assert.equal(shapeTwo.verdict,'PASS',JSON.stringify(shapeTwo.findings));
});

test('run resolves and refuses the range before it evaluates any record',()=>{
 const source=readFileSync(GATE_TOOL,'utf8');
 // The vacuous form must not come back: a missing range matched every record.
 assert.doesNotMatch(source,/matchesRange=item=>!rangeBindable\|\|/);
 assert.match(source,/matchesRange=item=>rangeBindable&&/);
 // The old silent null-out is gone; both unresolvable routes exit 2 with a named reason.
 assert.doesNotMatch(source,/catch\{baseSha=null;headSha=null;\}\n/);
 assert.match(source,/An unresolvable range is not a pass[\s\S]{0,60}?return 2;/);
 assert.match(source,/An uncomparable range is not a pass[\s\S]{0,60}?return 2;/);
 // Ordering is the point: the refusal has to precede the diff and the evaluation, not trail them.
 assert.ok(source.indexOf('An unresolvable range is not a pass')<source.indexOf('changes=changedPaths('),
  'the range must be resolved and refused before the diff is attempted');
 assert.ok(source.indexOf('An unresolvable range is not a pass')<source.indexOf('const result=evaluateChange('),
  'the range must be refused before record matching is attempted');
});

test('record hygiene rejects unknown authority, non-approving decisions and off-scope paths',()=>{
 assert.ok(validateRecord(record({authority:'BOT'})).problems.some(p=>/Unknown authority/.test(p)));
 assert.ok(validateRecord(record({decision:'REJECTED'})).problems.some(p=>/does not authorize/.test(p)));
 assert.ok(validateRecord(record({schema:'other/0'})).problems.some(p=>/Unsupported schema/.test(p)));
 assert.ok(validateRecord(record({paths:['services/x.mjs']})).problems.some(p=>/only name sensitive/.test(p)));
 assert.ok(validateRecord(record({scopeNote:'short'})).problems.some(p=>/scopeNote/.test(p)));
 assert.ok(validateRecord(record({baseSha:'nope'})).problems.some(p=>/baseSha/.test(p)));
 assert.equal(validateRecord(record({paths:['contracts/']})).valid,true);
 assert.equal(validateRecord(null).valid,false);
 assert.equal(validateRecord({}).valid,false);
});

test('coverage matching is literal and reports the measured CODEOWNERS gaps',()=>{
 assert.equal(recordCovers(null,['contracts/'],'contracts/a.json'),true);
 assert.equal(recordCovers(null,['contracts'],'contracts/a.json'),true);
 assert.equal(recordCovers(null,['package.json'],'package-lock.json'),false);
 const codeowners=readFileSync(fileURLToPath(new URL('../CODEOWNERS',import.meta.url)),'utf8');
 // Measured at this revision: CODEOWNERS has no entry for these sensitive surfaces.
 for(const path of ['package.json','package-lock.json','contracts/integrity.json',
  'schemas/extension.schema.json'])
  assert.equal(ownerCoverage(codeowners,path).covered,false,path+' must be reported as uncovered');
 // The ones that are covered prove the matcher is not simply saying "no".
 assert.equal(ownerCoverage(codeowners,'architecture/boundaries.json').covered,true);
 assert.equal(ownerCoverage(codeowners,'services/x.mjs').covered,true);
 assert.equal(ownerCoverage(null,'package.json').covered,false);
});

test('the gate states its own limits instead of implying verification',()=>{
 assert.match(LIMITATIONS,/No cryptographic verification/);
 assert.match(LIMITATIONS,/not a dependency vulnerability scan/);
 assert.doesNotMatch(LIMITATIONS,/(?:is|was) certified|compliant/i);
 const result=evaluate(['package.json'],[]);
 const report=formatReport(result,{directory:'evidence/dependency-approvals',directoryMissing:true});
 assert.match(report,/Scope: Record-presence gate only/);
 assert.match(report,/recordsDirectory|evidence\/dependency-approvals/);
 const json=JSON.parse(formatReport(result,{directory:'d',directoryMissing:true,json:true}));
 assert.equal(json.verdict,'FAIL');
 assert.equal(json.recordsDirectory,'d');
});

/* Scope of the stale-record refusal. Measured basis: on the 2026-12-18 push to main the
   evaluated range carried zero sensitive changes, yet the gate exited 1 twice, once per
   record already committed under evidence/dependency-approvals — a record cannot bind a
   range that did not exist when it was written, so every approval on disk poisoned every
   later run. These tests pin the correction and, deliberately, the parts that must stay
   refusing: an unused stale record is reported, a relied-upon stale record still fails. */
const STALE_BASE='c'.repeat(40),STALE_HEAD='d'.repeat(40);

test('a stale record that addresses no sensitive change in this run is unused, not a finding',()=>{
 const result=evaluate(['services/x.mjs','tests/y.test.mjs'],
  [record({paths:['package.json'],baseSha:STALE_BASE,headSha:STALE_HEAD})]);
 assert.deepEqual(result.sensitivePaths,[],'the run carries no sensitive change');
 assert.equal(result.verdict,'PASS',JSON.stringify(result.findings));
 assert.deepEqual(codes(result),[]);
 assert.deepEqual(result.unusedStaleRecords,['record-0.json']);
 assert.match(formatReport(result,{directory:'d',directoryMissing:false}),
  /unused   record-0\.json \(binds a revision range outside this run; authorizes nothing here\)/);
});

test('an unrelated stale record does not mask the missing record for a sensitive change',()=>{
 // The finding must name the real problem, not the incidental one.
 const result=evaluate(['package.json'],
  [record({paths:['contracts/x.json'],baseSha:STALE_BASE,headSha:STALE_HEAD})]);
 assert.equal(result.verdict,'FAIL');
 assert.deepEqual(codes(result),['APPROVAL_RECORD_MISSING'],JSON.stringify(result.findings));
 assert.deepEqual(result.unusedStaleRecords,['record-0.json']);
});

test('a stale record that DOES address the changed sensitive path still refuses to authorize',()=>{
 const result=evaluate(['schemas/x.json'],
  [record({paths:['**'],baseSha:STALE_BASE,headSha:STALE_HEAD})]);
 assert.equal(result.verdict,'FAIL');
 assert.ok(codes(result).includes('APPROVAL_REVISION_MISMATCH'),JSON.stringify(result.findings));
 assert.ok(codes(result).includes('APPROVAL_RECORD_MISSING'),JSON.stringify(result.findings));
 assert.deepEqual(result.unusedStaleRecords,[],'a relied-upon record is not unused');
});

test('a current owner record passes while an unrelated stale record is reported',()=>{
 const result=evaluate(['package.json'],[
  record({paths:['package.json']}),
  record({paths:['contracts/x.json'],baseSha:STALE_BASE,headSha:STALE_HEAD})]);
 assert.equal(result.verdict,'PASS',JSON.stringify(result.findings));
 assert.deepEqual(codes(result),[]);
 assert.deepEqual(result.unusedStaleRecords,['record-1.json']);
});

/* CODEOWNERS coverage census [PRD-082]. This is the repo-owned check the review-
   routing gap lacked: it prints the count of tracked files no rule reaches and
   fails while that count is non-zero. Coverage here is resolved the way GitHub
   resolves it (last match wins, so a '*' rule claims every path), which is
   deliberately NOT what ownerCoverage() does — that helper ignores '*' because the
   gate only wants an explicit, surface-specific entry for a sensitive path. Both
   readings are kept so the gate stays strict while the routing default is measured. */
test('CODEOWNERS reaches every tracked file and its owners are real org teams',()=>{
 const root=fileURLToPath(new URL('..',import.meta.url));
 const codeowners=readFileSync(fileURLToPath(new URL('../CODEOWNERS',import.meta.url)),'utf8');
 const rules=codeowners.split(/\r?\n/).map(line=>line.trim())
  .filter(line=>line&&!line.startsWith('#'))
  .map(line=>{const [pattern,...owners]=line.split(/\s+/);return {pattern,owners};});
 assert.ok(rules.length,'CODEOWNERS must contain rules');
 for(const rule of rules){
  assert.ok(rule.owners.length,'rule without an owner: '+rule.pattern);
  for(const owner of rule.owners)
   assert.match(owner,/^@zarc-labs\/[a-z0-9][a-z0-9-]*$/,
    'owner must be an organisation team handle that exists, got '+owner+' for '+rule.pattern);
 }
 assert.ok(rules.some(rule=>rule.pattern==='*'&&rule.owners.length),
  'CODEOWNERS must carry a "*" fallback rule; without it most tracked files have no owner');
 const strip=pattern=>pattern.replace(/^\/+/,'').replace(/\/+$/,'');
 const owned=(path,upto)=>rules.slice(0,upto).some(rule=>
  rule.pattern==='*'?true:path===strip(rule.pattern)||path.startsWith(strip(rule.pattern)+'/'));
 const tracked=execFileSync('git',['ls-files'],{cwd:root,encoding:'utf8'})
  .split(/\r?\n/).filter(Boolean);
 /* Last match wins, so a path is owned if the FINAL rule that matches it has owners. */
 const uncovered=tracked.filter(path=>{
  for(let i=rules.length-1;i>=0;i--)
   if(path===strip(rules[i].pattern)||path.startsWith(strip(rules[i].pattern)+'/')||rules[i].pattern==='*')
    return rules[i].owners.length===0;
  return true;
 }).sort();
 assert.deepEqual(uncovered,[],
  uncovered.length+' of '+tracked.length+' tracked files have no CODEOWNERS owner, starting with '+
  uncovered.slice(0,5).join(', '));
 assert.ok(owned('evidence/tasks/sec-025.txt',rules.length));
 assert.ok(owned('package.json',rules.length));
});
