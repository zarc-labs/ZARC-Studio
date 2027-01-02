// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
// Exercise Studio's own native consumer, not the companion verifier.
// Usage: node tools/oaif-7-consumer-corpus.mjs /path/to/frozen/OAIF
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {loadPinnedSchemas} from './oaif-admission.mjs';
import {admitWithSchemas,OAIF_RELEASE} from '../core/oaif-admission-core.mjs';
import {encodingOutcome} from '../core/oaif-encoding.mjs';
import {evaluateSemanticValueCase} from '../core/oaif-values.mjs';
import {evaluateTimingValueCase} from '../core/oaif-timing.mjs';

const root=resolve(process.argv[2]??'');
if(!process.argv[2])throw new Error('Provide the frozen OAIF checkout path.');
const git=args=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
if(git(['rev-parse','HEAD'])!==OAIF_RELEASE.commit||git(['rev-parse','HEAD^{tree}'])!==OAIF_RELEASE.tree||
 git(['status','--porcelain','--untracked-files=no']))throw new Error('Exact clean OAIF release checkout required.');
const dir=join(root,'contract');
// Retain original numeric spelling in declaration mutations. Ordinary JSON
// parse/stringify would silently change 1.0 to 1 (EP-035 and VD-025).
const read=(file,exact=false)=>JSON.parse(readFileSync(join(dir,file),'utf8'),
 exact?(_key,value,context)=>typeof value==='number'?JSON.rawJSON(context.source):value:undefined);
const bytes=object=>new TextEncoder().encode(JSON.stringify(object));
const schemas=loadPinnedSchemas(dir);
const rows=[],ids=new Set();
function record(file,c,actual){
 if(ids.has(c.id))throw new Error('Duplicate case: '+c.id);
 ids.add(c.id);rows.push({file,id:c.id,expected:c.expect,actual,pass:isDeepStrictEqual(c.expect,actual)});
}
function locate(doc,path){
 const keys=path.slice(1).split('/').map(k=>k.replaceAll('~1','/').replaceAll('~0','~'));
 return [keys.slice(0,-1).reduce((object,key)=>object[key],doc),keys.at(-1)];
}
const release=JSON.parse(readFileSync(join(root,'release.json'),'utf8'));
const files=readdirSync(dir).filter(f=>f.endsWith('.cases.json')||f.endsWith('.values.json')).sort();
const declared=Object.keys(release.artifacts).filter(f=>f.startsWith('contract/')&&
 (f.endsWith('.cases.json')||f.endsWith('.values.json'))).map(f=>f.slice(9)).sort();
if(!isDeepStrictEqual(files,declared))throw new Error('Release case inventory differs.');
for(const file of files){
 for(const c of read(file,file.endsWith('.cases.json')&&file!=='encoding.cases.json')){
  let actual;
  try{
   if(file==='encoding.cases.json')actual=encodingOutcome(c.text);
   else if(file==='semantic-library.values.json')actual=evaluateSemanticValueCase(read('semantic-library.example.json'),c);
   else if(file==='timing.values.json')actual=evaluateTimingValueCase(read('timing.example.json'),c);
   else{
    const doc=read(file.replace('.cases.json','.example.json'),true);
    for(const {path,value} of c.set??[]){
     const [parent,key]=locate(doc,path);if(key==='-')parent.push(value);else parent[key]=value;
    }
    for(const path of c.remove??[]){
     const [parent,key]=locate(doc,path);if(Array.isArray(parent))parent.splice(Number(key),1);else delete parent[key];
    }
    const context={};
    if(['composition.cases.json','interaction.cases.json','representations.cases.json'].includes(file))
     context.libraryBytes=bytes(read('semantic-library.example.json',true));
    actual=admitWithSchemas(bytes(doc),schemas,context);
   }
  }catch(error){actual=error.code??'EXCEPTION: '+error.message;}
  record(file,c,actual);
 }
}
const trace=read('trace.json'),failures=rows.filter(row=>!row.pass);
const unresolvedTrace=trace.filter(rule=>rule.cases.some(id=>!ids.has(id))).map(rule=>rule.rule);
const traceResults=trace.map(rule=>({rule:rule.rule,document:rule.document,cases:rule.cases,
 passed:rule.cases.every(id=>rows.some(row=>row.id===id&&row.pass))}));
const counts={declaration:rows.filter(r=>r.file.endsWith('.cases.json')&&r.file!=='encoding.cases.json').length,
 exactValue:rows.filter(r=>r.file.endsWith('.values.json')).length,encoding:rows.filter(r=>r.file==='encoding.cases.json').length};
const pass=rows.length===459&&counts.declaration===418&&counts.exactValue===31&&counts.encoding===10&&trace.length===94&&
 new Set(trace.map(r=>r.rule)).size===94&&!unresolvedTrace.length&&!failures.length;
console.log(JSON.stringify({oaif:OAIF_RELEASE,limits:'Studio consumer internal tests, not independent review or product acceptance',
 total:rows.length,passing:rows.length-failures.length,counts,traceRules:trace.length,unresolvedTrace,failures,pass,traceResults,rows},null,2));
process.exitCode=pass?0:1;
