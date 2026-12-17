// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {openSync, closeSync, readSync, fstatSync} from 'node:fs';
import {Project} from '../lab/domain.mjs';
import {replayScenario} from '../lab/simulation-engine.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {runParameterSweep} from '../lab/simulation-sweep.mjs';
import {createHash} from 'node:crypto';

// A local JSON scenario only; no networking or runtime bridge.
const MAX_BYTES=2000000;
function readScenario(path){
  const fd=openSync(path,'r');
  try{
    const stat=fstatSync(fd);
    if(!stat.isFile()||stat.size>MAX_BYTES)throw new Error('Scenario must be a regular file of at most 2 MB');
    const buf=Buffer.alloc(MAX_BYTES+1);
    let total=0;
    while(total<buf.length){const count=readSync(fd,buf,total,buf.length-total,null);if(!count)break;total+=count;}
    if(total>MAX_BYTES)throw new Error('Scenario exceeds 2 MB');
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,total)));
  }finally{closeSync(fd);}
}
try{
  if(process.argv.length!==3)throw new Error('Usage: node tools/simulation-headless.mjs <scenario.json>');
  const doc=readScenario(process.argv[2]);
  if(!doc||typeof doc!=='object'||Array.isArray(doc)||doc.version!==1||!Object.hasOwn(doc,'inputs')||Object.keys(doc).some(k=>!['version','seed','project','inputs','captureLimit','hardware','checkpoint','emitCheckpoint','sweep'].includes(k)))throw new Error('Invalid version-1 scenario');
  if(Object.hasOwn(doc,'emitCheckpoint')&&typeof doc.emitCheckpoint!=='boolean')throw new Error('emitCheckpoint must be boolean');
  if(Object.hasOwn(doc,'sweep')){
    if(['checkpoint','emitCheckpoint','captureLimit'].some(key=>Object.hasOwn(doc,key)))throw new Error('Sweep cannot be combined with checkpoint or capture options');
    const result=runParameterSweep({project:Object.hasOwn(doc,'project')?doc.project:new Project(),seed:Object.hasOwn(doc,'seed')?doc.seed:1,hardware:Object.hasOwn(doc,'hardware')?doc.hardware:{},inputs:doc.inputs,axes:doc.sweep});
    result.scenarioSha256=createHash('sha256').update(JSON.stringify(doc),'utf8').digest('hex');
    process.stdout.write(JSON.stringify(result)+'\n');
  }else{
  const engine=createReferenceSimulation(Object.hasOwn(doc,'project')?doc.project:new Project(),{seed:Object.hasOwn(doc,'seed')?doc.seed:1,hardware:Object.hasOwn(doc,'hardware')?doc.hardware:{}});
  try{const result=replayScenario(engine,doc.inputs,{captureLimit:Object.hasOwn(doc,'captureLimit')?doc.captureLimit:64,...(Object.hasOwn(doc,'checkpoint')?{checkpoint:doc.checkpoint}:{})});if(doc.emitCheckpoint)result.checkpoint=engine.checkpoint();process.stdout.write(JSON.stringify(result)+'\n');}
  finally{engine.close();}
  }
}catch(error){process.stderr.write(String(error.message)+'\n');process.exitCode=1;}
