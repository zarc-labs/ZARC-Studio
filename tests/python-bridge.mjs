// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
/* Python-bridge helper for the discovered JavaScript corpus.

   tools/run-tests.mjs only ever executes `.test.mjs` files, but a number of those suites
   re-invoke the Python interpreter as a subprocess, so `npm test` needs an interpreter on
   PATH (or PYTHON pointing at one) even though package.json declares no Python dependency.
   This module is the single place that states which suites do that and how to ask for the
   interpreter, so the honesty note in the runner can be RE-MEASURED instead of asserted and a
   missing interpreter surfaces as an actionable failure instead of a raw ENOENT.

   It is a helper, not a suite: the runner's discovery rule takes `*.test.mjs` only, so this
   file is never executed as a test and never enters evidence/test-manifest.json. */
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {discoverTests} from '../tools/run-tests.mjs';

const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));

// The two suites the audit row names, kept as the note's worked example. They are not the whole
// set; pythonBridgingSuites() re-derives the set and this helper's test pins that it is non-empty.
export const NAMED_BRIDGES=Object.freeze([
 {suite:'tests/diagnostic-odx.test.mjs',script:'tests/test_diagnostic_odx.py'},
 {suite:'tests/register-provenance.test.mjs',script:'tests/test_register_provenance.py'},
]);

// Resolve the interpreter the way the corpus already does: an explicit PYTHON wins, otherwise the
// platform default (Windows ships `python`; the `python3` there is a Microsoft Store alias stub).
export function pythonCommand(env=process.env,platform=process.platform){
 const configured=(env.PYTHON??'').trim();
 if(configured)return configured;
 return platform==='win32'?'python':'python3';
}

/* Fail closed with an actionable message when the interpreter is absent. This is deliberately NOT
 a skip: a skipped gate is an omitted verification, and tests/test-skip-disclosure.test.mjs refuses
 regressions of that form. `probe` is injectable so the refusal path is testable without removing
 Python from a developer machine. */
export function requirePython({suite='tests',script='a Python gate',env=process.env,platform=process.platform,probe}= {}){
 const command=pythonCommand(env,platform);
 const result=(probe??(binary=>spawnSync(binary,['-c','pass'],{timeout:15000,encoding:'utf8'})))(command);
 if(result&&(result.error||result.status!==0)){
  const detail=result&&result.error?result.error.message:'exit status '+String(result&&result.status);
  throw Error('Python interpreter unavailable: `'+command+'` failed to start for '+suite+' ('+detail+'). '+
   'This `.test.mjs` suite re-invokes the interpreter for '+script+', so `npm test` requires it even though '
   +'package.json declares no Python dependency. Install Python 3.10+ (README "Quick start") or point the '
   +'run at an existing interpreter, e.g. `PYTHON=/path/to/python3 npm test`. '+
   'The gate fails closed: it does not skip, and a green `npm test` still does not imply the standalone '
   +'python gate passed (see .github/workflows/standalone-python-regressions.yml).');
 }
 return command;
}

/* Which discovered suites execute Python? Derived from the runner's own discovery rule so the
   count cannot silently drift from what `npm test` runs. Recognition is deliberately generous:
   a line counts when it carries a spawn/exec call AND the interpreter appears on that line — either
   as a literal, or as the command identifier (`python`, `pythonProbe`, `const python = …` upstream).
   Comment lines are excluded, nothing else is. A masked scanner that tries to skip strings and
   regex literals was measured elsewhere in this corpus (tests/test-skip-disclosure.test.mjs:57-66)
   and lost real sites, so this rule keeps the safe failure direction: it can over-count a mention,
   which is disclosed as a bridge, and it cannot lose one. A bridge means Python is EXECUTED, never
   that it passed; the standalone `.py` gate suites that no JS suite invokes stay outside this set by
   construction, because the rule reads the discovered `.test.mjs` corpus only. */
const CALL=/\b(?:spawnSync|execFileSync|execSync|execFile|spawn)\s*\(/;
const INTERPRETER=/python/i;
export function pythonBridgingSuites({root=ROOT,directory=join(root,'tests')}= {}){
 const bridges=[];
 for(const file of discoverTests(directory)){
  const lines=readFileSync(file,'utf8').split('\n');
  const hit=lines.some(line=>{
   const trimmed=line.trimStart();
   if(trimmed.startsWith('//')||trimmed.startsWith('/*')||trimmed.startsWith('*'))return false;
   return CALL.test(line)&&INTERPRETER.test(line);
  });
  if(hit)bridges.push(file.slice(root.length+1).split('\\').join('/'));
 }
 return bridges.sort();
}

