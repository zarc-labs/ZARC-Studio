/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// HONESTY NOTE: `npm test` (this runner) discovers and executes ONLY `.test.mjs`
// JavaScript suites; it never runs a `.py` file itself. That is NOT the same claim as
// "no Python runs here". Measured 2026-12-24 as 23, re-measured 2026-12-27: 22 of the discovered suites
// re-invoke the Python interpreter as a subprocess, so `npm test` needs Python 3.10+ reachable
// (PATH, or PYTHON pointing at one) even though package.json declares no Python dependency. The
// cross-repo OAIF bindings suite was the 23rd and retired with the era packages it probed; nothing
// here gained a bridge.
// The two the audit names are tests/diagnostic-odx.test.mjs -> tests/test_diagnostic_odx.py and
// tests/register-provenance.test.mjs -> tests/test_register_provenance.py; each probes the
// interpreter through tests/python-bridge.mjs requirePython(), so a missing one is an actionable
// failure rather than a raw ENOENT, and never a skip. Re-measure the set instead of trusting the
// count above:
//   node --input-type=module -e "import('./tests/python-bridge.mjs').then(m=>console.log(m.pythonBridgingSuites().length,m.pythonBridgingSuites().join(' ')))"
// A green `npm test` therefore does NOT imply the python gate passed; the authoritative list of
// standalone python steps lives in .github/workflows/standalone-python-regressions.yml (called by
// verify.yml, which the pilot calls). Bridge execution is not gate execution.
import {readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

// Only named suites, not standalone browser harnesses or fixture modules.
export function discoverTests(directory){
 const files=[];
 for(const entry of readdirSync(directory,{withFileTypes:true})){
  const path=join(directory,entry.name);
  if(entry.isDirectory())files.push(...discoverTests(path));
  else if(entry.isFile()&&entry.name.endsWith('.test.mjs'))files.push(path);
 }
 return files.sort();
}

// Windows CreateProcess limits the entire quoted command to 32,767 UTF-16
// units. Reserve space for node and flags, and allow for path quoting.
export function* suiteBatches(files,limit=28000){
 let batch=[],size=0;
 for(const file of files){
  const cost=file.length+3;
  if(batch.length && size+cost>limit){
   yield batch;
   batch=[];
   size=0;
  }
  batch.push(file);
  size+=cost;
 }
 if(batch.length)yield batch;
}

// Shared spawn loop. `stdio:'inherit'` streams child output into the caller's
// log (the real `npm test` behaviour); `stdio:'pipe'` captures it so deliberate
// child failures never leak ✖/`ℹ fail N` lines into an outer passing run's log.
function executeBatches(files,{cwd,stdio}){
 // A caller may itself be a test; start a fresh test-runner context.
 const env={...process.env};
 delete env.NODE_TEST_CONTEXT;
 let status=0;
 const captured=[];
 for(const batch of suiteBatches(files)){
  const result=spawnSync(process.execPath,['--test',...batch],{stdio,env,cwd});
  if(result.error)throw result.error;
  if(stdio!=='inherit'){
   if(result.stdout)captured.push(String(result.stdout));
   if(result.stderr)captured.push(String(result.stderr));
  }
  if(result.signal)return {status:1,output:captured.join('')};
  status ||= result.status??1;
 }
 return {status,output:captured.join('')};
}

export function runTests(directory,{cwd=process.cwd()}={}){
 const files=discoverTests(resolve(directory));
 if(!files.length)throw Error('No JavaScript test suites discovered');
 return executeBatches(files,{cwd,stdio:'inherit'}).status;
}

// Same discovery and failure semantics as runTests, but the child runner's
// output is captured instead of inherited. Used by self-referential discovery
// tests so their intentional nested-fixture failures do not print ✖ lines or
// nested `ℹ fail` summaries inside the outer suite's log (issue #466).
export function runTestsCaptured(directory,{cwd=process.cwd()}={}){
 const files=discoverTests(resolve(directory));
 if(!files.length)throw Error('No JavaScript test suites discovered');
 return executeBatches(files,{cwd,stdio:'pipe'});
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 process.exitCode=runTests(fileURLToPath(new URL('../tests/',import.meta.url)),{cwd:fileURLToPath(new URL('../',import.meta.url))});
}
