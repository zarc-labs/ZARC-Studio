// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
/* Python-bridge disclosure gate (PRD-282).

   tools/run-tests.mjs runs only `.test.mjs` suites, but some of those suites re-invoke the Python
   interpreter, so a plain `npm test` is not interpreter-free and its honesty note must say so. The
   note carries a measured count; a count that is never checked decays. This gate re-derives the set
   from the runner's own discovery rule, pins the note to it, and pins the two bridges the audit names
   to the actionable interpreter probe. It reads tracked bytes and executes no gate: it proves the
   disclosure is accurate, never that Python passed anywhere. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {NAMED_BRIDGES,pythonBridgingSuites,pythonCommand,requirePython} from './python-bridge.mjs';

const repo=fileURLToPath(new URL('..',import.meta.url));
const readText=path=>readFileSync(resolve(repo,path),'utf8');
const noteSource=readText('tools/run-tests.mjs').split('\n').slice(0,25).join('\n');

test('the runner honesty note states the bridging suites that actually execute Python',()=>{
 assert.match(noteSource,/HONESTY NOTE/,'the runner must carry the honesty note');
 assert.match(noteSource,/ONLY `\.test\.mjs`/,'the note must still say the runner executes only .test.mjs');
 assert.doesNotMatch(noteSource,/are NOT run\s*\n?\s*here/,'the note may not claim no Python runs here');
 const bridges=pythonBridgingSuites();
 // Anti-vacuity: an extraction that stops matching its own syntax reports 0 and fails here.
 assert.ok(bridges.length>0,'the bridge set must not be empty');
 for(const {suite,script} of NAMED_BRIDGES){
  assert.ok(bridges.includes(suite),suite+' is a Python bridge and must be counted');
  assert.ok(readText(suite).includes(script),suite+' must name the '+script+' it executes');
 }
 const claimed=noteSource.match(/(\d+) of the discovered suites/);
 assert.ok(claimed,'the note must state its count so this gate can pin it');
 assert.equal(Number(claimed[1]),bridges.length,
  'the note counts '+claimed[1]+' bridges but '+bridges.length+' exist: '+bridges.join(' '));
});

test('each named bridge probes its interpreter instead of throwing a raw ENOENT',()=>{
 for(const {suite,script} of NAMED_BRIDGES){
  const source=readText(suite);
  assert.match(source,/requirePython\(\{[^)]*suite:\s*'tests\/[\w-]+\.test\.mjs'/,suite+' must probe the interpreter');
  assert.match(source,/execFileSync\(python,/,suite+' must still execute the script with the probed interpreter');
  assert.ok(source.includes(script),suite+' documents '+script+' as the executed gate');
 }
});

test('requirePython fails closed with an actionable message and never a skip',()=>{
 const enoent={error:Error('spawnSync python ENOENT'),status:null};
 let failure=null;
 try{requirePython({suite:'tests/x.test.mjs',script:'tests/test_x.py',probe:()=>enoent});}
 catch(error){failure=error;}
 assert.ok(failure,'a missing interpreter must throw, not return');
 const message=String(failure.message);
 assert.match(message,/tests\/x\.test\.mjs/,'the message must name the suite that needs it');
 assert.match(message,/tests\/test_x\.py/,'the message must name the gate script');
 assert.match(message,/ENOENT/,'the underlying cause must survive');
 assert.match(message,/PYTHON=/,'the message must give an actionable remedy');
 assert.match(message,/does not skip/,'the refusal must state that it fails closed instead of skipping');
 // The refusal path is reached with a real spawn too, not only with an injected probe.
 assert.throws(()=>requirePython({suite:'s',script:'sc',env:{PYTHON:'zarc-no-such-interpreter-9f2c'}}),/unavailable/);
});

test('interpreter resolution honours PYTHON then the platform convention',()=>{
 assert.equal(pythonCommand({PYTHON:'/opt/py312/python'},'linux'),'/opt/py312/python');
 assert.equal(pythonCommand({},'win32'),'python','Windows installs the interpreter as python');
 assert.equal(pythonCommand({},'linux'),'python3','the Windows python3 shim is a Store alias stub');
 assert.equal(pythonCommand({PYTHON:'   '},'linux'),'python3','a blank PYTHON is not an interpreter');
});
