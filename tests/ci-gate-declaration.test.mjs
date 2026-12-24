// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
// S3-019: tools/ci-gate.sh records a gate result and exits 0 for every single-gate
// invocation by design, so a failing step stays green in the Actions UI and only the
// final `--summary <ids>` step turns the job red. That design holds only while every
// executed gate id is also listed in the summary: a step added without its id would
// run, record a failure nobody reads, and the job would still go green. No test in
// the corpus asserted that invariant (measured at 0ae79303: the ci-gate test hits were
// ci-026-release-sign-gate, graphics-runtime-engine and source-trace, none of which
// parses the summary list). This suite is the regression pin: it parses every workflow
// that invokes tools/ci-gate.sh and refuses any executed gate absent from the summary,
// and the extra direction too — a declared id nobody executes is a decorative summary
// entry, which the summary itself would fail on, so the two sets must be equal.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const WORKFLOWS=fileURLToPath(new URL('../.github/workflows',import.meta.url));

// One `bash tools/ci-gate.sh <id> <command...>` or `--summary <ids...>` invocation may
// be folded across lines with trailing backslashes (verify.yml does), so continuation
// lines are joined before the invocation is read.
function logicalLines(source){
 const out=[];let pending=null;
 for(const line of source.split(/\r?\n/)){
  if(pending!==null){pending+=' '+line.trim();if(!/\\\s*$/.test(pending)){out.push(pending);pending=null;}continue;}
  if(/\\\s*$/.test(line)){pending=line.replace(/\\\s*$/,'');continue;}
  out.push(line);
 }
 if(pending!==null)out.push(pending);
 return out;
}

export function gateInvocations(source){
 const executed=new Set(),declared=new Set();
 for(const line of logicalLines(source)){
  if(!/tools\/ci-gate\.sh/.test(line))continue;
  // A single run line can carry two invocations (gate_recorder_self_test wraps
  // `bash tools/ci-gate.sh --self-test`), so classify every call site, not just the first.
  for(const part of line.split(/tools\/ci-gate\.sh/).slice(1)){
   const tokens=part.trim().split(/\s+/);
   if(tokens[0]==='--summary'){for(const t of tokens.slice(1))if(/^[A-Za-z][A-Za-z0-9_]*$/.test(t))declared.add(t);}
   else if(tokens[0]!=='--self-test'&&/^[A-Za-z][A-Za-z0-9_]*$/.test(tokens[0]??''))executed.add(tokens[0]);
  }
 }
 return {executed,declared};
}

const workflowFiles=readdirSync(WORKFLOWS).filter(name=>/\.ya?ml$/.test(name)).sort();
const users=[];
for(const name of workflowFiles){
 const source=readFileSync(join(WORKFLOWS,name),'utf8');
 if(!/tools\/ci-gate\.sh\b/.test(source))continue;
 const {executed,declared}=gateInvocations(source);
 users.push({name,executed,declared});
}

test('gate census is real: workflows invoke ci-gate gates and one summary reconciles them',()=>{
 assert.ok(users.length>=1,'expected at least one workflow to record gates, found none');
 const total=users.reduce((n,u)=>n+u.executed.size,0);
 assert.ok(total>=29,'measured 29 executed gate ids at the pin revision, census found '+total);
 for(const u of users)assert.ok(u.declared.size>0,u.name+' executes gates but has no --summary invocation');
});

test('every executed ci-gate id is listed in the summary invocation',()=>{
 for(const u of users){
  const undeclared=[...u.executed].filter(id=>!u.declared.has(id));
  assert.deepEqual(undeclared,[],u.name+' executes gates that the summary never requires: '+undeclared.join(', '));
 }
});

test('the summary declares no gate that no step executes',()=>{
 for(const u of users){
  const phantom=[...u.declared].filter(id=>!u.executed.has(id));
  assert.deepEqual(phantom,[],u.name+' declares gates in the summary that no step executes: '+phantom.join(', '));
 }
});

test('the summary step runs even when earlier steps fail',()=>{
 for(const u of users){
  const source=readFileSync(join(WORKFLOWS,u.name),'utf8');
  const index=source.indexOf('--summary');
  assert.ok(index>=0);
  const before=source.slice(Math.max(0,index-400),index);
  assert.match(before,/if:\s*always\(\)/,u.name+' summary must be guarded by if: always(), or one failed step hides the rest');
 }
});

// The detection proof, executed rather than asserted prose: with one id dropped from a
// copy of the census input the suite's own predicate goes red, and re-adding it turns
// it green again. This is the fail-before/pass-after for the pin itself.
test('the pin refuses an executed gate dropped from the summary',()=>{
 const source=readFileSync(join(WORKFLOWS,'verify.yml'),'utf8');
 const {executed,declared}=gateInvocations(source);
 assert.ok(executed.has('node_test_suite')&&declared.has('node_test_suite'),'the measured 29-id census must include node_test_suite');
 const stripped=source.replace(/(bash tools\/ci-gate\.sh --summary[^\n]*\n(?:\s+[A-Za-z0-9_ ]+\\\n)*)\s+([A-Za-z0-9_ ]+)(\n)/,
  (_,head,ids,end)=>head+'          '+ids.split(/\s+/).filter(t=>t!=='node_test_suite').join(' ')+end);
 const probe=gateInvocations(stripped);
 assert.ok(probe.executed.has('node_test_suite'),'the mutation must keep executing the dropped gate');
 assert.ok(!probe.declared.has('node_test_suite'),'the mutation must remove it from the summary');
 const undeclared=[...probe.executed].filter(id=>!probe.declared.has(id));
 assert.deepEqual(undeclared,['node_test_suite']);
});
