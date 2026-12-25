// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const python=process.env.PYTHON??'python';
const run=(...args)=>execFileSync(python,['tools/tasks.py',...args],{encoding:'utf8'});
const fixture=()=>{
 const root=mkdtempSync(join(tmpdir(),'zarc-tasks-'));
 for(const file of ['requirements/studio-directive.md','requirements/register.json','requirements/features.json','requirements/tasks.json'])cpSync(file,join(root,file));
 return root;
};
const inRoot=(root,...args)=>spawnSync(python,['tools/tasks.py',...args],{encoding:'utf8',env:{...process.env,ZARC_STUDIO_TASKS_ROOT:root}});
const tasksPath=root=>join(root,'requirements/tasks.json');
const readTasks=root=>JSON.parse(readFileSync(tasksPath(root),'utf8'));
// The register is rewritten by tools/tasks.py, whose --import output is not the
// layout of the checked-in file, so a fixture edits the parsed document and never
// a textual line of it.
const writeTasks=(root,document)=>writeFileSync(tasksPath(root),JSON.stringify(document,null,2)+'\n');
const taskRecord=(root,id)=>readTasks(root).tasks.find(task=>task.id===id);
const editTask=(root,id,mutate)=>{
 const document=readTasks(root);
 const task=document.tasks.find(item=>item.id===id);
 assert.ok(task,`fixture must contain ${id}`);
 mutate(task);
 writeTasks(root,document);
};
const editField=(root,id,key,replacement)=>editTask(root,id,task=>{
 assert.ok(Array.isArray(task[key])?task[key].length:task[key]!==undefined,`${id} must carry the field under test`);
 task[key]=replacement;
});
const mark=(root,id,status,extra={})=>editTask(root,id,task=>{
 assert.equal(task.status,'NOT_STARTED',`${id} must be unstarted`);
 task.status=status;
 if(extra.tests)task.tests=['node --test tests/tasks.test.mjs'];
 if(extra.evidence)task.evidence=['reviewed'];
});
const promote=(root,id,extra={})=>mark(root,id,'TESTED',extra);
// Readiness tests exercise isolated task states, not the live register's
// progress. Reset only fixture copies and preserve planning/dependencies.
const resetReadinessFixture=root=>{
 for(const id of ['UI-001','UI-002'])editTask(root,id,task=>Object.assign(task,{status:'NOT_STARTED',commit:null,tests:[],evidence:[],blocker:null,approval:null}));
};
const pendingId=()=>{
 const task=readTasks('.').tasks.find(item=>item.status==='NOT_STARTED'&&/^[A-Z]{2,4}-\d{3}$/.test(item.id));
 assert.ok(task,'fixture needs an unstarted task');
 return task.id;
};
const publishedLine=(root,id)=>{
 const text=readFileSync(join(root,'docs/internal/master-todo.md'),'utf8');
 const line=text.split('\n').find(item=>item.includes(`] ${id} — `));
 assert.ok(line,`the publication must list ${id}`);
 return line;
};
test('task register validates its publications',()=>{
 const out=run();
 assert.match(out,/\d+ tasks; \d+ implemented or better; \d+ tested or better; \d+ blocked; publications consistent; \d+ ready/);
 assert.match(out,/planning: \d+ requirement-linked, \d+ dispositions, \d+\/\d+ requirements and \d+\/\d+ features referenced, \d+ planned checks, \d+ planned artefacts/);
});
test('validator rejects fabricated, unplanned or unverified task states',()=>{
 const out=run('--self-test');
 assert.match(out,/35 negative cases rejected; 3 readiness cases enforced; 3 revision-bound control rows accepted; evidence-gap control verified; task register enforced/);
});
test('publication generation is byte exact',()=>{
 const todo=readFileSync('docs/internal/master-todo.md','utf8');
 const progress=readFileSync('docs/studio-progress.md','utf8');
 run('--generate');
 assert.equal(readFileSync('docs/internal/master-todo.md','utf8'),todo);
 assert.equal(readFileSync('docs/studio-progress.md','utf8'),progress);
});
test('planning coverage is published separately from execution progress',()=>{
 const progress=readFileSync('docs/studio-progress.md','utf8');
 assert.match(progress,/## Planning traceability/);
 assert.match(progress,/\| Tasks naming a controlled requirement \| \d+ \/ \d+ \|/);
 assert.match(progress,/\| Tasks arguing both disposition dimensions \| \d+ \/ \d+ \|/);
 assert.match(progress,/\| Controlled requirements referenced \| \d+ \/ 71 \|/);
 assert.match(progress,/Planned references are prospective/);
});
test('re-import preserves recorded state and planning',()=>{
 const root=fixture(),id=pendingId();
 promote(root,id,{tests:true,evidence:true});
 const planned=taskRecord(root,'RST-010');
 assert.ok(planned.acceptance.length,'RST-010 must plan an acceptance check');
 assert.match(planned.acceptance[0],/^RST-010: /);
 assert.equal(inRoot(root,'--import').status,0);
 assert.equal(taskRecord(root,id).status,'TESTED');
 assert.deepEqual(taskRecord(root,'RST-010'),planned);
});
test('a task without a planned acceptance check is rejected',()=>{
 const root=fixture();
 editField(root,'RST-010','acceptance',[]);
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-010 has no planned acceptance check/);
});
test('planned evidence that does not name the task is rejected',()=>{
 const root=fixture();
 editField(root,'RST-010','expected_evidence',['evidence/tasks/generic.txt']);
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-010 planned evidence .* does not name the task/);
});
// The gap report is the counterweight to shape validation: existence of a
// declared expected_evidence path is a separate, reported state. The counts
// are computed here from the register itself, so the assertion tracks the live
// corpus instead of pinning a stale number, and a guard that stops reporting
// gaps turns this test red.
test('planned evidence gaps are reported as a distinct, non-failing state',()=>{
 const document=readTasks('.');
 const declared=document.tasks.flatMap(task=>task.expected_evidence??[]);
 const missing=declared.filter(path=>!existsSync(path));
 assert.ok(missing.length>0,'the live register must declare at least one planned, not recorded artefact');
 const out=run();
 assert.match(out,new RegExp(`evidence gaps: ${declared.length} expected_evidence artefacts declared; ${declared.length-missing.length} recorded on disk; ${missing.length} planned, not recorded`));
 assert.match(out,/absence never fails the register/);
});
test('the evidence-gap report enumerates declared artefacts that are absent',()=>{
 const root=fixture();
 const declared=readTasks(root).tasks.flatMap(task=>task.expected_evidence);
 // A bare fixture has no evidence/ tree, so every declared artefact must be
 // enumerated as planned, not recorded, and the tool must still exit 0.
 const result=inRoot(root,'--report-evidence-gaps');
 assert.equal(result.status,0,'absence of a prospective artefact must never fail the tool');
 const enumerated=result.stdout.split('\n').filter(line=>/planned, not recorded: /.test(line));
 assert.equal(enumerated.length,declared.length);
 assert.match(result.stdout,/EXEC-001 \[[A-Z_]+\] planned, not recorded: evidence\/tasks\/exec-001\.txt/);
 // A declared artefact that exists drops out of the report: the fixture file
 // lives only in the temp root and is never repository evidence.
 mkdirSync(join(root,'evidence','tasks'),{recursive:true});
 writeFileSync(join(root,'evidence','tasks','exec-001.txt'),'fixture control artefact; not repository evidence\n');
 const again=inRoot(root,'--report-evidence-gaps');
 assert.equal(again.status,0);
 assert.doesNotMatch(again.stdout,/exec-001\.txt/);
 assert.equal(again.stdout.split('\n').filter(line=>/planned, not recorded: /.test(line)).length,declared.length-1);
});
test('a disposition that drops a dimension is rejected',()=>{
 const root=fixture();
 editField(root,'REP-001','disposition',{requirements:'only one dimension argued'});
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/REP-001 disposition must argue exactly the dimensions/);
});
test('a task that realises a whole feature must name it',()=>{
 const root=fixture();
 assert.deepEqual(taskRecord(root,'RST-021').features,['STU-FEAT-008']);
 editField(root,'RST-021','features',[]);
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-021 realises every requirement of \['STU-FEAT-008'\] but does not name the feature/);
});
test('a requirement no controlled register states is rejected',()=>{
 const root=fixture();
 editField(root,'RST-010','requirements',['STU-GHOST-001']);
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-010 requirement .* is not a controlled requirement identifier/);
});
test('a planned check that names neither the task nor its subject is rejected',()=>{
 const root=fixture();
 editField(root,'RST-010','acceptance',['it works as expected']);
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-010 has a planned acceptance check that names neither the task nor its subject/);
});
test('a reworded task is rejected against the directive',()=>{
 const root=fixture();
 editTask(root,'EXEC-003',task=>{
  assert.match(task.description,/functionality\.$/,'EXEC-003 must carry the wording under test');
  task.description=task.description.replace(/functionality\.$/,'functionality');
 });
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/EXEC-003 description differs from the directive/);
});
test('a dropped task is rejected as a register that no longer mirrors the directive',()=>{
 const root=fixture();
 const document=readTasks(root);
 const kept=document.tasks.filter(task=>task.id!=='EXEC-003');
 assert.equal(kept.length,document.tasks.length-1,'fixture must contain EXEC-003');
 document.tasks=kept;
 writeTasks(root,document);
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/does not mirror the directive \(missing \['EXEC-003'\]/);
});
test('fabricated evidence is rejected',()=>{
 const root=fixture(),id=pendingId();
 promote(root,id);
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,new RegExp(`${id} is TESTED without evidence`));
});
/* PRD-087 (register 2026-12-24): `TESTED` was the strongest status an agent could
   record while naming neither a revision nor an artefact — 68 of the imported
   register's 82 TESTED rows carry commit:null. The rule now binds `TESTED` to the
   same proof as the owner-side statuses. These cases prove the gate discriminates on
   an isolated row (so it is not a blanket refusal), that a refused row is listed and
   left at TESTED rather than demoted to make the gate pass, and that the published
   dashboard carries the same count the gate refuses. */
const refusedRows=root=>inRoot(root,'--report-proven-gaps').stdout
 .split('\n').filter(line=>/ refused: /.test(line));
test('TESTED is refused without a full revision and a resolvable evidence entry',()=>{
 const root=fixture(),id=pendingId();
 promote(root,id,{tests:true,evidence:true}); // evidence is the prose 'reviewed', commit stays null
 const bare=refusedRows(root);
 assert.equal(inRoot(root,'--report-proven-gaps').status,0,'listing refused rows is a report, not a second gate');
 assert.ok(bare.some(line=>line.startsWith(id+' ')&&line.includes('no full 40-hex revision')&&
  line.includes('no evidence entry that resolves to a file')),`${id} is refused for both gaps: ${bare.slice(-2).join('|')}`);
 const run=inRoot(root);
 assert.notEqual(run.status,0,'the register fails while a revision-bound row is bare');
 assert.match(run.stderr,/revision-bound status without the proof/);
 assert.equal(taskRecord(root,id).status,'TESTED','a refused row is listed, never demoted');
 editTask(root,id,task=>Object.assign(task,{commit:'c'.repeat(40),evidence:['requirements/register.json']}));
 const proven=refusedRows(root);
 assert.equal(proven.length,bare.length-1,'exactly one refusal clears when both fields resolve');
 assert.ok(!proven.some(line=>line.startsWith(id+' ')),`${id} is no longer refused`);
 assert.ok(proven.some(line=>/\[TESTED\] refused: /.test(line)),
  'the imported TESTED rows are still refused, so the gate is not vacuous the other way either');
});
test('the published refusal list matches what the gate refuses',()=>{
 const lines=refusedRows('.');
 assert.ok(lines.length>0,'the live register must still carry refused revision-bound rows');
 const published=readFileSync('docs/studio-progress.md','utf8');
 assert.match(published,new RegExp(`### Rows refused by the revision gate: ${lines.length} of \\d+`),
  'docs/studio-progress.md must publish the same count the gate refuses; run python tools/tasks.py --generate');
 assert.match(published,/None of these rows was demoted to make the gate pass/);
 for(const line of lines.slice(0,5)){
  const id=line.split(' ')[0];
  assert.ok(published.includes(`| \`${id}\` |`),`${id} is named in the published table`);
 }
});
test('the agent cannot sign acceptance',()=>{
 const root=fixture(),id=pendingId();
 promote(root,id,{tests:true,evidence:true});
 editField(root,id,'approval',{authority:'coding agent'});
 editTask(root,id,task=>{
  assert.equal(task.status,'TESTED',`${id} must be tested before signing`);
  task.status='ACCEPTED';
 });
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/only a named owner may sign/);
});
test('code written but never executed does not unblock a dependant',()=>{
 const root=fixture();
 resetReadinessFixture(root);
 assert.equal(inRoot(root,'--generate').status,0);
 assert.doesNotMatch(publishedLine(root,'UI-002'),/\(ready:/);
 mark(root,'UI-001','IMPLEMENTED');
 assert.equal(inRoot(root,'--generate').status,0);
 assert.doesNotMatch(publishedLine(root,'UI-002'),/\(ready:/);
 assert.match(publishedLine(root,'UI-001'),/`IMPLEMENTED`/);
});
test('a tested prerequisite unblocks its dependant',()=>{
 const root=fixture();
 resetReadinessFixture(root);
 promote(root,'UI-001',{tests:true,evidence:true});
 assert.equal(inRoot(root,'--generate').status,0);
 assert.match(publishedLine(root,'UI-002'),/\(ready: prerequisites verified\)/);
});
// The proven-status guard (register key S1::S1-004) enforces against a dated debt baseline:
// `requirements/tasks-proven-debt-2026-12-25.json` records the deficit measured when the rule
// landed and may only shrink. These two assertions prove the baseline is the tolerance and the
// rule is still live — a NEW revision-bound claim without a revision is refused by name, and the
// recorded deficit alone never produces that refusal. Neither assertion touches the rule itself.
const debtIds=JSON.parse(readFileSync('requirements/tasks-proven-debt-2026-12-25.json','utf8')).baseline.map((item)=>item.id);
test('a revision-bound claim outside the dated debt baseline is refused by name',()=>{
 const root=fixture();
 writeFileSync(join(root,'requirements/tasks-proven-debt-2026-12-25.json'),JSON.stringify({baseline:debtIds.map((id)=>({id}))},null,1)+'\n');
 const id=pendingId();
 assert.ok(!debtIds.includes(id),`${id} must not already be a recorded debt row for this test to mean anything`);
 promote(root,id,{tests:true,evidence:true});
 const out=inRoot(root);
 assert.notEqual(out.status,0,`a TESTED row naming no revision must be refused even when the baseline is present`);
 assert.match(out.stderr,new RegExp(id+'\\[TESTED\\][^\\n]*no full 40-hex revision'),'the refusal must name the row and the field it lacks');
});
test('the recorded deficit stays published rather than hidden by the baseline',()=>{
 // The baseline is a tolerance for the pre-existing deficit, not a suppression: every id it
 // records must still appear in the published refusal table, or the debt has been hidden.
 assert.equal(run().length>0,true); // the live register passes with the deficit published
 const progress=readFileSync('docs/studio-progress.md','utf8');
 const missing=debtIds.filter((id)=>!new RegExp('\\|\\s*`'+id+'`\\s*\\|').test(progress));
 assert.deepEqual(missing,[],`${missing.length} baseline rows are absent from the published refusal table`);
});
