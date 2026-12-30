// SPDX-License-Identifier: Apache-2.0
import {spawn} from 'node:child_process';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {access,readFile,writeFile,realpath} from 'node:fs/promises';
import {resolve,relative,isAbsolute,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const exec=promisify(execFile);
export function plan(c){
  if(!c||!['qemu','renode'].includes(c.provider)||!/^[a-f0-9]{40}$/.test(c.commit??''))throw Error('INVALID_PROVIDER_OR_COMMIT');
  for(const key of ['source','workspace','sdk','output'])
    if(typeof c[key]!=='string'||!isAbsolute(c[key]))throw Error('ABSOLUTE_PATH_REQUIRED_'+key);
  const rel=relative(resolve(c.source),resolve(c.output));
  if(!rel||(!rel.startsWith('..')&&!isAbsolute(rel)))throw Error('OUTPUT_INSIDE_SOURCE');
  if(c.provider==='renode'){
    if(typeof c.renode!=='string'||!isAbsolute(c.renode))throw Error('RENODE_PATH_REQUIRED');
    return {command:'python3',args:[join(c.source,'simulation/renode/lab.py'),'--case','smoke',
      '--zephyr-workspace',c.workspace,'--renode',c.renode,'--sdk',c.sdk,'--output',c.output],env:{}};
  }
  for(const key of ['arm','rv32','rv64'])
    if(typeof c[key]!=='string'||!isAbsolute(c[key]))throw Error('QEMU_PATH_REQUIRED_'+key);
  return {command:'bash',args:[join(c.source,'simulation/providers/runtime-qemu/run-mixed.sh'),c.output],
    env:{WEST_WORKSPACE:c.workspace,ZEPHYR_SDK_INSTALL_DIR:c.sdk,ZARC_EXPECTED_COMMIT:c.commit,
      QEMU_BINARY:c.arm,QEMU_RISCV32_BINARY:c.rv32,QEMU_RISCV64_BINARY:c.rv64}};
}
export async function run(c){
  if(process.platform!=='linux')throw Error('LINUX_REQUIRED');
  const p=plan(c),source=await realpath(c.source);
  const {stdout}=await exec('git',['-C',source,'rev-parse','HEAD']);
  if(stdout.trim()!==c.commit)throw Error('SOURCE_REVISION_MISMATCH');
  const status=await exec('git',['-C',source,'status','--porcelain','--untracked-files=no']);
  if(status.stdout.trim())throw Error('DIRTY_SOURCE');
  try{await access(c.output);throw Error('OUTPUT_EXISTS');}catch(e){if(e.code!=='ENOENT')throw e;}
  const started=Date.now();
  const result=await new Promise((ok,fail)=>{
    const child=spawn(p.command,p.args,{cwd:source,env:{...process.env,...p.env},shell:false,stdio:'inherit'});
    child.once('error',fail);child.once('close',(code,signal)=>ok({code,signal}));
  });
  const report={provider:c.provider,commit:c.commit,startedMs:started,finishedMs:Date.now(),
    exitCode:result.code,signal:result.signal,verdict:result.code===0?'CAMPAIGN_EXIT_ZERO':'FAILED'};
  await writeFile(c.output+'.launcher.json',JSON.stringify(report,null,2),{flag:'wx'});
  return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    if(process.argv.length!==3)throw Error('Usage: node target-runner.mjs CONFIG.json');
    const result=await run(JSON.parse(await readFile(process.argv[2],'utf8')));
    console.log(JSON.stringify(result));if(result.exitCode!==0)process.exitCode=1;
  }catch(e){console.error(e.message);process.exitCode=1;}
}
