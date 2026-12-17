// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProject,serializeProject} from '../lab/project.mjs';
import {inspectArchitecture,compareArchitecture} from '../lab/architecture-model.mjs';
import {run} from '../cli/main.mjs';

const invoke=async (...args)=>{
  let stdout='',stderr='';
  const code=await run(args,{out:{write:v=>stdout+=v},err:{write:v=>stderr+=v}});
  return {code,stdout,stderr};
};
const success=async (...args)=>{
  const result=await invoke(...args);
  assert.equal(result.code,0,result.stderr);
  assert.equal(result.stderr,'');
  return JSON.parse(result.stdout);
};
const refusal=async (...args)=>{
  const result=await invoke(...args);
  assert.equal(result.code,1);
  assert.equal(result.stdout,'');
  assert.match(result.stderr,/studio:/);
  return result.stderr;
};
async function fixture(fn){
  const dir=mkdtempSync(join(tmpdir(),'agent02-cli-'));
  const save=(name,value)=>{const file=join(dir,name);writeFileSync(file,typeof value==='string'?value:JSON.stringify(value));return file};
  try{
    const p=createProject({name:'Agent 02 virtual',kind:'EV',architecture:'zonal'});
    const file=save('project.json',serializeProject(p));
    const manifest={apiVersion:1,id:'example.agent02',version:'1.0.0',permissions:[],dependencies:[],capabilities:['signal-definitions'],signals:[{id:'speed',type:'number',unit:'m/s',schemaVersion:1}]};
    await fn({p,file,manifest,save,dir});
  }finally{rmSync(dir,{recursive:true,force:true})}
}
test('architecture inspection and comparison reuse the GUI model and keep source bytes unchanged',()=>fixture(async({p,file,save})=>{
  const bytes=readFileSync(file,'utf8');
  assert.deepEqual(await success('architecture','report',file),inspectArchitecture(p));
  assert.deepEqual(await success('architecture','validate',file),{valid:true,scope:'declared-virtual-topology',warnings:inspectArchitecture(p).warnings});
  const after=structuredClone(p);after.ecus[0].enabled=false;
  const changed=save('changed.json',after);
  assert.deepEqual(await success('architecture','compare',file,changed),compareArchitecture(p,after));
  assert.deepEqual((await success('service','list',file)).services,inspectArchitecture(p).services);
  const invalid=structuredClone(p);invalid.ecus[0].cpu=-1;
  await refusal('architecture','report',save('invalid.json',invalid));
  assert.equal(readFileSync(file,'utf8'),bytes);
}));
test('declarative package lifecycle is transactional, offline and permission-free',()=>fixture(async({p,file,manifest,save})=>{
  const original=readFileSync(file,'utf8'), mf=save('manifest.json',manifest);
  assert.deepEqual(await success('package','list',file),{scope:'DECLARATIVE ONLY',packages:[]});
  assert.equal((await success('package','validate',mf)).signatureVerified,false);
  const installed=await success('package','install',file,mf);
  assert.deepEqual(installed.packages,[manifest]);
  const next=save('installed.json',installed);
  assert.deepEqual((await success('package','list',next)).packages,[{id:manifest.id,version:manifest.version,apiVersion:1}]);
  assert.deepEqual(await success('package','remove',next,manifest.id),p);
  await refusal('package','install',next,mf);
  await refusal('package','remove',file,manifest.id);
  for(const bad of [{...manifest,apiVersion:2},{...manifest,permissions:['filesystem']},{...manifest,capabilities:['execute']},{...manifest,dependencies:['other']},{...manifest,signals:Array(129).fill(manifest.signals[0])}]){
    const invalid=save('bad.json',bad);
    await refusal('package','validate',invalid);
    await refusal('package','install',file,invalid);
  }
  assert.equal(readFileSync(file,'utf8'),original);
  assert.deepEqual(JSON.parse(readFileSync(next,'utf8')),installed);
}));
test('configuration normalization is deterministic and refuses unsupported version',()=>fixture(async({p,file,save})=>{
  assert.deepEqual(await success('config','normalize',file),p);
  assert.equal((await invoke('config','normalize',file)).stdout,(await invoke('config','normalize',file)).stdout);
  await refusal('config','normalize',save('bad.json',{...p,version:2}));
}));
test('source symbols and recorded diagnostics report locations without opening referenced paths',()=>fixture(async({save})=>{
  const source=save('sample.py','def drive():\n    return 1\n');
  const symbols=await success('source','symbols',source);
  assert.equal(symbols.scope,'LEXICAL ONLY');
  assert.equal(symbols.language,'python');
  assert.equal(symbols.symbols[0].name,'drive');
  const log=save('build.log','missing/file.c:3:7: warning: example\nnot a diagnostic\n');
  const parsed=await success('build','diagnostics',log);
  assert.deepEqual(parsed.diagnostics,[{file:'missing/file.c',line:3,column:7,severity:'warning',message:'example',logLine:1}]);
  await refusal('source','symbols',save('huge.py','x'.repeat(2_000_001)));
  await refusal('build','diagnostics',save('huge.log','\n'.repeat(10_001)));
}));
test('offline trace summary and comparison preserve clock uncertainty and reject mismatched clocks',()=>fixture(async({save})=>{
  const row=(timeUs,clock='fixture')=>JSON.stringify({clock,kind:'task',label:'tick',timeUs})+'\n';
  const a=save('a.ndjson',row(1)+row(10)),b=save('b.ndjson',row(1)+row(11));
  const summary=await success('trace','summary',a,'fixture');
  assert.equal(summary.count,2);assert.equal(summary.durationUs,9);
  assert.equal(summary.timestampAccuracy,'UNKNOWN');
  const diff=await success('trace','compare',a,b,'fixture');
  assert.equal(diff.changes[0].deltaUs,1);
  assert.equal(diff.timestampAccuracy,'UNKNOWN');
  await refusal('trace','summary',a,'other');
  await refusal('trace','summary',save('wrong.ndjson',row(2)+row(1)),'fixture');
  await refusal('trace','summary',save('mixed.ndjson',row(0)+row(1,'other')),'fixture');
}));
test('batch execution is deterministic, all-or-nothing on stdout, bounded and nonrecursive',()=>fixture(async({file,save})=>{
  const command=['architecture','report',file];
  const config=save('batch.json',{version:1,commands:[command,['package','list',file]]});
  const a=await success('batch','run',config);
  assert.equal(a.results.length,2);
  assert.deepEqual(a.results[0].result,await success(...command));
  assert.deepEqual(a,await success('batch','run',config));
  for(const commands of [[],Array(17).fill(command),[['batch','run',config]],[command,['architecture','report','nonexistent-file.json']],[['build','execute','anything']]]){
    await refusal('batch','run',save('bad.json',{version:1,commands}));
  }
  await refusal('batch','run',save('bad.json',{version:2,commands:[command]}));
  await refusal('architecture','report',file,'extra');
}));
