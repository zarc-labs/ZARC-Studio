/* SPDX-License-Identifier: Apache-2.0 */
/* S61-13: extend the §42 requirement-to-release chain with candidate design,
   source and test-case links derived from the tracked realization record.
   For every requirement not yet source-traced, the links come only from
   requirements/features.json: the feature that realizes the requirement, the
   test files that feature names, and the symbols those test files actually
   import from each implementation module. Pins are real Git blob hashes of
   the tracked files at the recorded basis commit. Nothing is invented: a
   requirement whose realizing feature names no existing test file is left
   unlinked, and the tool reports what it skipped. The result stays a
   CANDIDATE trace (maturity.py labels Git identity unchecked); it never
   upgrades evidence, status or acceptance. */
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

const importedSymbols=(testRel,modRel)=>{
 const text=readFileSync(join(ROOT,testRel),'utf8');
 const re=new RegExp(`import\\s*\\{([^}]+)\\}\\s*from\\s*['"][^'"]*${modRel.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}['"]`,'g');
 const symbols=[];
 for(const m of text.matchAll(re))for(const s of m[1].split(','))symbols.push(s.trim());
 return [...new Set(symbols)].filter(Boolean).sort();
};

const firstTestTitle=rel=>{
 const text=readFileSync(join(ROOT,rel),'utf8');
 const m=/\btest\(\s*['"`]([^'"`]{1,160})['"`]/.exec(text);
 return m?m[1]:rel;
};

export function deriveLinks({tracePath=join(ROOT,'requirements','trace.json'),featuresPath=join(ROOT,'requirements','features.json'),apply=false}={}){
 const trace=JSON.parse(readFileSync(tracePath,'utf8'));
 const features=JSON.parse(readFileSync(featuresPath,'utf8')).features;
 const basis=spawnSync('git',['-C',ROOT,'rev-parse','HEAD'],{encoding:'utf8'});
 if(basis.status!==0)throw new Error('basis commit unavailable');
 const commit=basis.stdout.trim();
 const already=new Set(trace.records.filter(r=>r.source_trace).map(r=>r.requirement_id));
 const added=[],skipped=[];
 for(const record of trace.records){
  if(already.has(record.requirement_id))continue;
  const realizing=features.filter(f=>f.requirements?.includes(record.requirement_id)&&['IMPLEMENTED','TESTED'].includes(f.state)&&Array.isArray(f.tests)&&f.tests.length&&f.tests.every(p=>{try{return readFileSync(join(ROOT,p)).length>=0}catch{return false}}));
  if(!realizing.length){skipped.push({id:record.requirement_id,reason:'no realizing feature with existing test files'});continue}
  const feature=realizing[0];
  // Source candidates: implementation modules the named tests import.
  const source=[];
  for(const testRel of feature.tests){
   const text=readFileSync(join(ROOT,testRel),'utf8');
   for(const m of text.matchAll(/import\s*\{[^}]+\}\s*from\s*['"]([^'"]+)['"]/g)){
    const spec=m[1];
    if(!spec.startsWith('.'))continue;
    const abs=resolve(dirname(join(ROOT,testRel)),spec);
    const rel=abs.slice(ROOT.length+1).replaceAll('\\','/');
    let tracked=spawnSync('git',['-C',ROOT,'ls-files','--error-unmatch','--',rel],{encoding:'utf8'});
    if(tracked.status!==0)continue;
    if(source.some(s=>s.path===rel))continue;
    source.push({path:rel,selector:`imported by ${testRel}: ${importedSymbols(testRel,rel).join(', ')||'module import'}`,blob:blob(rel)});
   }
  }
  if(!source.length){skipped.push({id:record.requirement_id,reason:'feature tests import no tracked module'});continue}
  // Design candidate: the repository's tracked architecture document. The
  // feature's own docs are generated publications and are not design pins.
  const designPath='docs/architecture.md';
  record.source_trace={
   state:'PARTIAL',
   basis:commit,
   scope:`Candidate trace derived from feature ${feature.id} (${feature.state}) and its named test files; Git identity unchecked.`,
   design:{path:designPath,blob:blob(designPath)},
   source,
   tests:feature.tests.map(p=>({path:p,selector:firstTestTitle(p),blob:blob(p)})),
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