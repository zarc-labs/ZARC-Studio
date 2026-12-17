/* SPDX-License-Identifier: Apache-2.0 */
// HONESTY NOTE: `npm test` (this runner) discovers and executes ONLY `.test.mjs`
// JavaScript suites. The python gate tests under tests/ (e.g. test_diagnostic_odx.py,
// test_hardware_compatibility_check.py, test_tool_confidence.py, ...) are NOT run
// here; they execute only in CI via .github/workflows/standalone-python-regressions.yml
// (called directly by main-verification-pilot.yml and by verify.yml). A green
// `npm test` therefore does NOT imply the python gate passed.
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

export function runTests(directory,{cwd=process.cwd()}={}){
 const files=discoverTests(resolve(directory));
 if(!files.length)throw Error('No JavaScript test suites discovered');
 // A caller may itself be a test; start a fresh test-runner context.
 const env={...process.env};
 delete env.NODE_TEST_CONTEXT;
 const result=spawnSync(process.execPath,['--test',...files],{stdio:'inherit',env,cwd});
 if(result.error)throw result.error;
 return result.status??1;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 process.exitCode=runTests(fileURLToPath(new URL('../tests/',import.meta.url)),{cwd:fileURLToPath(new URL('../',import.meta.url))});
}
