import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const python=process.env.PYTHON??'python';
const run=(...args)=>execFileSync(python,['tools/tasks.py',...args],{encoding:'utf8'});
const fixture=()=>{
 const root=mkdtempSync(join(tmpdir(),'zarc-tasks-'));
 cpSync('requirements/studio-directive.md',join(root,'requirements/studio-directive.md'));
 cpSync('requirements/register.json',join(root,'requirements/register.json'));
 cpSync('requirements/tasks.json',join(root,'requirements/tasks.json'));
 return root;
};
const inRoot=(root,...args)=>spawnSync(python,['tools/tasks.py',...args],{encoding:'utf8',env:{...process.env,ZARC_STUDIO_TASKS_ROOT:root}});
const editLine=(root,id,transform)=>{
 const path=join(root,'requirements/tasks.json');
 const lines=readFileSync(path,'utf8').split('\n');
 const index=lines.findIndex(line=>line.includes(`"id": "${id}"`));
 assert.ok(index>=0,`fixture must contain ${id}`);
 lines[index]=transform(lines[index]);
 writeFileSync(path,lines.join('\n'));
};
const promote=(root,id,extra={})=>editLine(root,id,line=>{
 let next=line.replace('"status": "NOT_STARTED"','"status": "TESTED"');
 if(extra.tests)next=next.replace('"tests": []','"tests": ["node --test"]');
 if(extra.evidence)next=next.replace('"evidence": []','"evidence": ["reviewed"]');
 if(extra.approval)next=next.replace('"approval": null',`"approval": {"authority": "${extra.approval}"}`);
 return next;
});
const pendingId=()=>{
 const text=readFileSync('requirements/tasks.json','utf8');
 const match=text.match(/"id": "([A-Z]{2,4}-\d{3})"(?=[^\n]*"status": "NOT_STARTED")/);
 assert.ok(match,'fixture needs an unstarted task');
 return match[1];
};
test('task register validates its publications',()=>{
 const out=run();
 assert.match(out,/\d+ tasks; \d+ implemented or better; \d+ tested or better; \d+ blocked; publications consistent/);
});
test('validator rejects fabricated or inconsistent task states',()=>{
 const out=run('--self-test');
 assert.match(out,/18 negative cases rejected; task register enforced/);
});
test('publication generation is byte exact',()=>{
 const todo=readFileSync('ZARC_STUDIO_MASTER_TODO.md','utf8');
 const progress=readFileSync('docs/studio-progress.md','utf8');
 run('--generate');
 assert.equal(readFileSync('ZARC_STUDIO_MASTER_TODO.md','utf8'),todo);
 assert.equal(readFileSync('docs/studio-progress.md','utf8'),progress);
});
test('re-import preserves recorded task states',()=>{
 const root=fixture(),id=pendingId();
 promote(root,id,{tests:true,evidence:true});
 assert.equal(inRoot(root,'--import').status,0);
 assert.match(readFileSync(join(root,'requirements/tasks.json'),'utf8'),new RegExp(`"id": "${id}"[^\\n]*"status": "TESTED"`));
});
test('reworded tasks are rejected against the directive',()=>{
 const root=fixture();
 editLine(root,'EXEC-003',line=>line.replace('functionality."','functionality"'));
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/EXEC-003 description differs from the directive/);
});
test('fabricated evidence is rejected',()=>{
 const root=fixture(),id=pendingId();
 promote(root,id);
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,new RegExp(`${id} is TESTED without evidence`));
});
test('a dropped task is rejected as a register that no longer mirrors the directive',()=>{
 const root=fixture();
 const path=join(root,'requirements/tasks.json');
 writeFileSync(path,readFileSync(path,'utf8').split('\n').filter(line=>!line.includes('"id": "EXEC-003"')).join('\n'));
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/does not mirror the directive \(missing \['EXEC-003'\]/);
});
test('the agent cannot sign acceptance',()=>{
 const root=fixture(),id=pendingId();
 promote(root,id,{tests:true,evidence:true,approval:'coding agent'});
 editLine(root,id,line=>line.replace('"status": "TESTED"','"status": "ACCEPTED"'));
 const result=inRoot(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/only a named owner may sign/);
});
