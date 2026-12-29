/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Build-time unit-test corpus manifest (mission §36 test explorer).

   The repository's unit-test suite is a build-time artefact: the running app
   cannot enumerate node:test suites from the browser. This tool applies the
   same discovery rule tools/run-tests.mjs uses, statically extracts the
   declared test titles of every suite, and emits one deterministic JSON
   document the cockpit test explorer can load. Titles come from the source
   text of each suite (line-leading `test('...')` / `describe('...')`
   declarations); no suite is executed here, so the manifest describes the
   declared corpus, never a run result, and carries acceptance:'NOT RUN'. */
import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {discoverTests} from './run-tests.mjs';

export const TEST_MANIFEST_SCHEMA='zarc-studio.test-manifest/1';
export const MAX_TITLE=200;
export const MANIFEST_TARGET='evidence/test-manifest.json';
const root=fileURLToPath(new URL('../',import.meta.url));

/* Static title extraction: only line-leading declarations count, so a title
   inside a string or a comment body is not mistaken for a suite entry. */
const DECLARATION=/^[ \t]*(?:await[ \t]+)?(test|describe)(?:\.[A-Za-z]+)?\([ \t]*(['"`])/.gm;
export function extractTitles(source){
 const titles=[],stack=[];
 const pattern=/^[ \t]*(?:await[ \t]+)?(test|describe)(?:\.[A-Za-z]+)?\([ \t]*(['"`])((?:\\.|(?!\2)[^])*?)\2/gm;
 let match;
 while((match=pattern.exec(source))!==null){
  const title=match[3].slice(0,MAX_TITLE);
  if(match[1]==='describe')stack.push(title);
  else titles.push(stack.length?[...stack,title].join(' › '):title);
 }
 return titles;
}

export function buildTestManifest({directory=join(root,'tests'),generatedBy='tools/de-test-manifest.mjs'}={}){
 const files=discoverTests(resolve(directory)).sort();
 if(!files.length)throw Error('No test suites discovered');
 const suites=files.map(file=>{
  const text=readFileSync(file,'utf8');
  return {file:relative(resolve(root),file).split('\\').join('/'),bytes:Buffer.byteLength(text,'utf8'),
   sha256:createHash('sha256').update(text,'utf8').digest('hex'),titles:extractTitles(text)};
 });
 suites.sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:0);
 return JSON.stringify({schema:TEST_MANIFEST_SCHEMA,generatedBy,
  discovery:'tools/run-tests.mjs discoverTests',titleExtraction:'static-declaration',
  suiteCount:suites.length,testCount:suites.reduce((n,suite)=>n+suite.titles.length,0),
  suites,acceptance:'NOT RUN'},null,1).replace(/"titles": (\[[\n][\s\S]*?\n\s*\])/g,(_,array)=>'"titles": '+JSON.stringify(JSON.parse(array)))+'\n';
}

export function readCommittedManifest(){
 const target=resolve(root,MANIFEST_TARGET);
 try{return statSync(target).isFile()?readFileSync(target,'utf8'):null}catch{return null}
}

if(process.argv[1]&&resolve(process.argv[1])===join(root,'tools','de-test-manifest.mjs')){
 const text=buildTestManifest();
 const target=resolve(root,MANIFEST_TARGET);
 if(process.argv.includes('--check')){
  const current=readCommittedManifest()??'';
  if(current!==text){
   console.error(MANIFEST_TARGET+' drifted from the discovered corpus; run `node tools/de-test-manifest.mjs`');
   process.exitCode=1;
  }else{
   const parsed=JSON.parse(text);
   console.log('test manifest matches the discovered corpus ('+parsed.suiteCount+' suites, '+parsed.testCount+' tests)');
  }
 }else{
  writeFileSync(target,text,'utf8');
  const parsed=JSON.parse(text);
  console.log('wrote '+MANIFEST_TARGET+' ('+parsed.suiteCount+' suites, '+parsed.testCount+' tests)');
 }
}