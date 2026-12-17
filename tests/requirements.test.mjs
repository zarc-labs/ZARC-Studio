// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const python=process.env.PYTHON??'python';
const run=(...args)=>execFileSync(python,['tools/register.py',...args],{encoding:'utf8'});
const publication=()=>readFileSync('docs/requirements.md','utf8');
test('register validates the publication and the ladder counts',()=>{
 const out=run();
 assert.match(out,/\d+ unique requirements; \d+ tested; 0 accepted; publication consistent/);
});
test('validator rejects missing, duplicate and dangling records',()=>{
 const out=run('--self-test');
 assert.match(out,/10 negative cases rejected; ladder enforced/);
});
test('publication generation is byte exact',()=>{
 const before=publication();
 run('--generate');
 assert.equal(publication(),before);
});
