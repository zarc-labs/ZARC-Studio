import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync, spawnSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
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
const taskLine=(root,id)=>readFileSync(join(root,'requirements/tasks.json'),'utf8').split('\n').find(line=>line.includes(`"id": "${id}"`));
const editLine=(root,id,transform)=>{
 const path=join(root,'requirements/tasks.json');
 const lines=readFileSync(path,'utf8').split('\n');
 const index=lines.findIndex(line=>line.includes(`"id": "${id}"`));
 assert.ok(index>=0,`fixture must contain ${id}`);
 lines[index]=transform(lines[index]);
 writeFileSync(path,lines.join('\n'));
};
const rewrite=(root,id,pattern,replacement)=>editLine(root,id,line=>{
 assert.match(line,pattern,`${id} must carry the field under test`);
 return line.replace(pattern,replacement);
});
const mark=(root,id,status,extra={})=>editLine(root,id,line=>{
 let next=line.replace('"status": "NOT_STARTED"',`"status": "${status}"`);
 if(extra.tests)next=next.replace('"tests": []','"tests": ["node --test tests/tasks.test.mjs"]');
 if(extra.evidence)next=next.replace('"evidence": []','"evidence": ["reviewed"]');
 assert.notEqual(next,line,`${id} must be unstarted`);
 return next;
});
const promote=(root,id,extra={})=>mark(root,id,'TESTED',extra);
// Readiness tests exercise isolated task states, not the live register's
// progress. Reset only fixture copies and preserve planning/dependencies.
const resetReadinessFixture=root=>{
 for(const id of ['UI-001','UI-002'])editLine(root,id,line=>{
  const comma=line.trimEnd().endsWith(',');
  const task=JSON.parse(line.trim().replace(/,\s*$/,''));
  Object.assign(task,{status:'NOT_STARTED',commit:null,tests:[],evidence:[],blocker:null,approval:null});
  const fields=Object.entries(task).map(([key,value])=>JSON.stringify(key)+': '+JSON.stringify(value));
  return '    {'+fields.join(', ')+'}'+(comma?',':'');
 });
};
const pendingId=()=>{
 const text=readFileSync('requirements/tasks.json','utf8');
 const match=text.match(/"id": "([A-Z]{2,4}-\d{3})"(?=[^\n]*"status": "NOT_STARTED")/);
 assert.ok(match,'fixture needs an unstarted task');
 return match[1];
};
const publishedLine=(root,id)=>{
 const text=readFileSync(join(root,'ZARC_STUDIO_MASTER_TODO.md'),'utf8');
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
 assert.match(out,/32 negative cases rejected; 3 readiness cases enforced; task register enforced/);
});
test('publication generation is byte exact',()=>{
 const todo=readFileSync('ZARC_STUDIO_MASTER_TODO.md','utf8');
 const progress=readFileSync('docs/studio-progress.md','utf8');
 run('--generate');
 assert.equal(readFileSync('ZARC_STUDIO_MASTER_TODO.md','utf8'),todo);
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
 const planned=taskLine(root,'RST-010');
 assert.match(planned,/"acceptance": \["RST-010: /);
 assert.equal(inRoot(root,'--import').status,0);
 assert.match(taskLine(root,id),/"status": "TESTED"/);
 assert.deepEqual(JSON.parse(taskLine(root,'RST-010').replace(/,\s*$/,'')),JSON.parse(planned.replace(/,\s*$/,'')));
});
test('a task without a planned acceptance check is rejected',()=>{
 const root=fixture();
 rewrite(root,'RST-010',/"acceptance": \[[^\]]*\]/,'"acceptance": []');
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-010 has no planned acceptance check/);
});
test('planned evidence that does not name the task is rejected',()=>{
 const root=fixture();
 rewrite(root,'RST-010',/"expected_evidence": \["[^"]*"\]/,'"expected_evidence": ["evidence/tasks/generic.txt"]');
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-010 planned evidence .* does not name the task/);
});
test('a disposition that drops a dimension is rejected',()=>{
 const root=fixture();
 rewrite(root,'REP-001',/"disposition": \{[^}]*\}/,'"disposition": {"requirements": "only one dimension argued"}');
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/REP-001 disposition must argue exactly the dimensions/);
});
test('a task that realises a whole feature must name it',()=>{
 const root=fixture();
 assert.deepEqual(JSON.parse(taskLine(root,'RST-021').match(/"features": (\[[^\]]*\])/)[1]),['STU-FEAT-008']);
 rewrite(root,'RST-021',/"features": \[[^\]]*\]/,'"features": []');
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-021 realises every requirement of \['STU-FEAT-008'\] but does not name the feature/);
});
test('a requirement no controlled register states is rejected',()=>{
 const root=fixture();
 rewrite(root,'RST-010',/"requirements": \[[^\]]*\]/,'"requirements": ["STU-GHOST-001"]');
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-010 requirement .* is not a controlled requirement identifier/);
});
test('a planned check that names neither the task nor its subject is rejected',()=>{
 const root=fixture();
 rewrite(root,'RST-010',/"acceptance": \[[^\]]*\]/,'"acceptance": ["it works as expected"]');
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/RST-010 has a planned acceptance check that names neither the task nor its subject/);
});
test('a reworded task is rejected against the directive',()=>{
 const root=fixture();
 editLine(root,'EXEC-003',line=>line.replace('functionality."','functionality"'));
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/EXEC-003 description differs from the directive/);
});
test('a dropped task is rejected as a register that no longer mirrors the directive',()=>{
 const root=fixture();
 const path=join(root,'requirements/tasks.json');
 writeFileSync(path,readFileSync(path,'utf8').split('\n').filter(line=>!line.includes('"id": "EXEC-003"')).join('\n'));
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
test('the agent cannot sign acceptance',()=>{
 const root=fixture(),id=pendingId();
 promote(root,id,{tests:true,evidence:true});
 rewrite(root,id,/"approval": null/,'"approval": {"authority": "coding agent"}');
 editLine(root,id,line=>line.replace('"status": "TESTED"','"status": "ACCEPTED"'));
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
