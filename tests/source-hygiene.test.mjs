/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Source hygiene gate (mission §468 line-ending/encoding review). The register
// in docs/governance/source-hygiene-2026-12-18.json is the measured debt at
// a9803965: no CRLF and no invalid UTF-8 anywhere, but 1028 tracked text files
// without a final newline. This gate forbids REGRESSION only. Repairing a
// recorded offender is always allowed; mass reformatting is not authorized
// here, because sdk/ is a digest-pinned mirror and .github/workflows/verify.yml
// is byte-locked by source trace, so those files must be changed one at a time
// with the pin gates re-run.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const REGISTER=fileURLToPath(new URL('../docs/governance/source-hygiene-2026-12-18.json',import.meta.url));
const NUL=0,CR=13,LF=10;

function trackedFiles(){
 return execFileSync('git',['ls-files','-z'],{maxBuffer:64<<20,encoding:'utf8'})
  .split('\0').filter(Boolean).sort();
}

// Binary content and undecodable text are reported separately from endings.
function classify(paths){
 const binary=[],crlf=[],invalid=[],noFinalNewline=[];
 for(const path of paths){
  let bytes;
  try{bytes=readFileSync(path);}catch{continue;}
  if(bytes.includes(NUL)){binary.push(path);continue;}
  try{new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
  catch{invalid.push(path);continue;}
  if(bytes.includes(CR))crlf.push(path);
  if(bytes.length&&bytes[bytes.length-1]!==LF)noFinalNewline.push(path);
 }
 return {binary,crlf,invalid,noFinalNewline};
}

test('the hygiene register describes itself consistently',()=>{
 const register=JSON.parse(readFileSync(REGISTER,'utf8'));
 assert.equal(register.schema,'zarc-studio.source-hygiene/1');
 assert.match(register.measured_at_revision,/^[0-9a-f]{40}$/);
 const recorded=register.offenders.map(entry=>entry.path);
 assert.deepEqual(recorded,[...recorded].sort(),'offenders must be sorted');
 assert.equal(new Set(recorded).size,recorded.length,'offenders must be unique');
 assert.equal(register.totals.missing_final_newline,recorded.length,'recorded total must match the list length');
 const byClass={};
 for(const entry of register.offenders)byClass[entry.class]=(byClass[entry.class]||0)+1;
 assert.deepEqual(register.totals.by_class,byClass,'recorded per-class counts must match the list');
 const byDir={};
 for(const entry of register.offenders){
  const top=entry.path.includes('/')?entry.path.split('/')[0]:'(root)';
  byDir[top]=(byDir[top]||0)+1;
 }
 assert.deepEqual(register.totals.by_top_level_directory,byDir,'recorded per-directory counts must match the list');
 assert.deepEqual(register.crlf_files,[...register.crlf_files],'crlf_files must be sorted');
 assert.deepEqual(register.invalid_utf8_files,[...register.invalid_utf8_files],'invalid_utf8_files must be sorted');
 assert.equal(register.totals.crlf,register.crlf_files.length);
 assert.equal(register.totals.invalid_utf8,register.invalid_utf8_files.length);
});

test('no tracked text file mixes CRLF endings or fails strict UTF-8 decoding',()=>{
 const {crlf,invalid}=classify(trackedFiles());
 assert.deepEqual(invalid,[],'these tracked files are not valid UTF-8');
 assert.deepEqual(crlf,[],'.gitattributes normalizes text to LF, so a CR byte means a file escaped that rule');
});

test('missing final newlines never grow beyond the recorded debt',()=>{
 const register=JSON.parse(readFileSync(REGISTER,'utf8'));
 const allowed=new Set(register.offenders.map(entry=>entry.path));
 const {noFinalNewline}=classify(trackedFiles());
 const offenders=noFinalNewline.filter((path)=>!allowed.has(path));
 assert.deepEqual(offenders,[],
  'these tracked text files have no final newline and are not in docs/governance/source-hygiene-2026-12-18.json; add a newline or record the exception with its class');
 assert.ok(noFinalNewline.length<=allowed.size,'the debt may shrink but never exceed the register');
});

test('the recorded debt classes stay honest as files move between them',()=>{
 const register=JSON.parse(readFileSync(REGISTER,'utf8'));
 const known=new Set(['AUTHORED','GENERATED-MIRROR','EVIDENCE-ARTIFACT','VENDORED']);
 for(const entry of register.offenders){
  assert.ok(known.has(entry.class),'unknown hygiene class '+entry.class+' for '+entry.path);
  const prefix=entry.class==='GENERATED-MIRROR'?'sdk/':entry.class==='EVIDENCE-ARTIFACT'?'evidence/':entry.class==='VENDORED'?'vendor/':null;
  if(prefix)assert.ok(entry.path.startsWith(prefix),entry.path+' is labelled '+entry.class+' but is not under '+prefix);
 }
});
