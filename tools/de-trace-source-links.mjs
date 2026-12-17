/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S61-13: extend the §42 requirement-to-release chain with candidate design,
   source and test-case links derived from the tracked realization record.
   For every requirement not yet source-traced, the links come only from
   requirements/features.json: the feature that realizes the requirement, the
   test files that feature names, and unique anchor lines that occur exactly
   once in the pinned files (the repository trace contract). Pins are Git
   blob hashes of the CURRENT WORKTREE content of the tracked files
   (blob() runs `git hash-object` with no revision argument), which is also
   what tests/source-trace.test.mjs enforces; the admitted historical
   successor pins are recorded in that test. Nothing
   is invented: a requirement whose realizing feature names no uniquely
   anchored lab source or test title is left unlinked, and the tool reports
   what it skipped. The result stays a CANDIDATE trace (maturity.py labels
   Git identity unchecked); it never upgrades evidence, status or acceptance. */
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));

const blob=rel=>{
 const r=spawnSync('git',['-C',ROOT,'hash-object','--',rel],{encoding:'utf8'});
 if(r.status!==0)throw new Error(`git hash-object failed for ${rel}`);
 return r.stdout.trim();
};

const tracked=rel=>spawnSync('git',['-C',ROOT,'ls-files','--error-unmatch','--',rel],{encoding:'utf8'}).status===0;

// A selector is admissible only when it occurs exactly once in the pinned
// file, per the trace contract enforced by tests/source-trace.test.mjs.
const uniqueAnchor=rel=>{
 const text=readFileSync(join(ROOT,rel),'utf8');
 for(const line of text.split('\n')){
  const trimmed=line.trim();
  if(trimmed.length<8||!trimmed.includes('export'))continue;
  if(text.split(trimmed).length===2)return trimmed;
 }
 return null;
};

const uniqueTestTitle=rel=>{
 const text=readFileSync(join(ROOT,rel),'utf8');
 for(const m of text.matchAll(/\btest\(\s*['"`]([^'"`]{1,160})['"`]/g)){
  if(text.split(m[1]).length===2)return m[1];
 }
 return null;
};

export function deriveLinks({tracePath=join(ROOT,'requirements','trace.json'),featuresPath=join(ROOT,'requirements','features.json'),apply=false}={}){
 const trace=JSON.parse(readFileSync(tracePath,'utf8'));
 const features=JSON.parse(readFileSync(featuresPath,'utf8')).features;
 const basis=spawnSync('git',['-C',ROOT,'rev-parse','HEAD'],{encoding:'utf8'});
 if(basis.status!==0)throw new Error('basis commit unavailable');
 const commit=basis.stdout.trim();
 const already=new Set(trace.records.filter(r=>r.source_trace).map(r=>r.requirement_id));
 const added=[],skipped=[];
 const designPath='docs/architecture.md';
 const workflowPath='.github/workflows/verify.yml';
 for(const record of trace.records){
  if(already.has(record.requirement_id))continue;
  const realizing=features.filter(f=>f.requirements?.includes(record.requirement_id)
   &&['IMPLEMENTED','TESTED'].includes(f.state)
   &&Array.isArray(f.tests)&&f.tests.length
   &&f.tests.every(p=>{try{return readFileSync(join(ROOT,p)).length>=0}catch{return false}}));
  if(!realizing.length){skipped.push({id:record.requirement_id,reason:'no realizing feature with existing test files'});continue}
  const feature=realizing[0];
  // Source candidates: lab modules the named tests import, pinned at a
  // unique anchor line. Modules outside lab/ or without a unique anchor are
  // skipped, never approximated.
  const source=[];
  for(const testRel of feature.tests){
   const text=readFileSync(join(ROOT,testRel),'utf8');
   for(const m of text.matchAll(/import\s*\{[^}]+\}\s*from\s*['"]([^'"]+)['"]/g)){
    const spec=m[1];
    if(!spec.startsWith('.'))continue;
    const abs=resolve(dirname(join(ROOT,testRel)),spec);
    const rel=abs.slice(ROOT.length+1).replaceAll('\\','/');
    if(!rel.startsWith('lab/')||!tracked(rel))continue;
    if(source.some(s=>s.path===rel))continue;
    const anchor=uniqueAnchor(rel);
    if(!anchor)continue;
    source.push({path:rel,selector:anchor,blob:blob(rel)});
   }
  }
  const testPins=[];
  for(const testRel of feature.tests){
   const title=uniqueTestTitle(testRel);
   if(!title)continue;
   testPins.push({path:testRel,selector:title,blob:blob(testRel)});
  }
  if(!source.length||!testPins.length){skipped.push({id:record.requirement_id,reason:'no uniquely anchored lab source or test title'});continue}
  // Design candidate: the repository's tracked architecture document. The
  // feature's own docs are generated publications and are not design pins.
  record.source_trace={
   state:'PARTIAL',
   basis:commit,
   scope:`Candidate trace derived from feature ${feature.id} (${feature.state}) and its named test files; Git identity unchecked.`,
   design:{path:designPath,blob:blob(designPath)},
   source,
   tests:testPins,
   workflow:{path:workflowPath,job:'verify',blob:blob(workflowPath)},
  };
  added.push(record.requirement_id);
 }
 if(apply)writeFileSync(tracePath,JSON.stringify(trace,null,2)+'\n');
 return {basis:commit,added,skipped,applied:apply};
}

if(process.argv[1]&&resolve(process.argv[1]).endsWith('de-trace-source-links.mjs')){
 const apply=process.argv.includes('--apply');
 const result=deriveLinks({apply});
 process.stdout.write(JSON.stringify(result,null,2)+'\n');
}