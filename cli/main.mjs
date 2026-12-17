// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Studio's local, non-target command-line entry point. */
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createProject,parseProject,serializeProject,MAX_PROJECT_BYTES,createP01NativeProject,parseP01DemandSchedule} from '../lab/project.mjs';

import {Project,validatePackage} from '../lab/domain.mjs';
import {inspectArchitecture,compareArchitecture} from '../lab/architecture-model.mjs';
import {sourceLanguage,sourceSymbols,parseCompilerDiagnostics,summarizeRecordedTrace,compareRecordedTraces} from '../core/source-workbench.mjs';

import {discoverExtensionsV1,EXTENSION_SDK_V1} from '../lab/extension-sdk-v1.mjs';
import {importP01Campaign,MAX_P01_CAMPAIGN_BYTES} from '../lab/measurement.mjs';
import {webcrypto} from 'node:crypto';
import {inspectDelivery,MAX_DELIVERY_BYTES} from './delivery-preview.mjs';

const HELP = `ZARC Studio CLI (local configuration only)
Usage:
  node cli/main.mjs --help
  node cli/main.mjs project create --name NAME --kind KIND --architecture ARCH
  node cli/main.mjs project validate FILE

  node cli/main.mjs architecture validate FILE
  node cli/main.mjs architecture report FILE
  node cli/main.mjs architecture compare BEFORE AFTER
  node cli/main.mjs package discover MANIFEST [MANIFEST ...]
  node cli/main.mjs package validate MANIFEST
  node cli/main.mjs package list PROJECT
  node cli/main.mjs package install PROJECT MANIFEST
  node cli/main.mjs package remove PROJECT ID
  node cli/main.mjs config normalize PROJECT
  node cli/main.mjs source symbols FILE
  node cli/main.mjs build diagnostics LOG
  node cli/main.mjs trace summary FILE CLOCK
  node cli/main.mjs trace compare BEFORE AFTER CLOCK
  node cli/main.mjs service list PROJECT
  node cli/main.mjs p01 create NAME COMMIT [DEMAND_FILE]
  node cli/main.mjs p01 inspect CAMPAIGN COMMIT SHA256
  node cli/main.mjs p01 compare BEFORE BEFORE_SHA256 AFTER AFTER_SHA256 COMMIT
  node cli/main.mjs delivery preview FILE FILE_SHA256 SOURCE_SHA256
  node cli/main.mjs batch run CONFIG

All data commands print JSON (project changes print a replacement project).
No command writes input files, executes compilers or providers, or connects to hardware.
Exit codes: 0 success, 1 invalid input, unsupported command or I/O error.
Batch config: {"version":1,"commands":[["architecture","report","project.json"]]}.
Paths are explicit, relative to the process working directory. Batch is nonrecursive.
`;

function createOptions(args) {
  const values = {};
  const allowed = new Set(['--name','--kind','--architecture']);
  for (let i=0; i<args.length; i+=2) {
    const key=args[i], value=args[i+1];
    if (!allowed.has(key) || Object.hasOwn(values,key) || typeof value!=='string' || value.startsWith('--'))
      throw Error('Expected unique --name, --kind and --architecture options with values');
    values[key]=value;
  }
  if ([...allowed].some(key=>!Object.hasOwn(values,key)))
    throw Error('Required options: --name, --kind, --architecture');
  return {name:values['--name'],kind:values['--kind'],architecture:values['--architecture']};
}

async function readBoundedFile(path,limit,message) {
  const handle=await open(path,constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const info=await handle.stat();
    if (!info.isFile()) throw Error('Expected a regular project file');
    if (info.size>limit) throw Error(message);
    const buffer=Buffer.alloc(limit+1);
    let used=0;
    while (used<buffer.length) {
      const {bytesRead}=await handle.read(buffer,used,buffer.length-used,null);
      if (!bytesRead) break;
      used+=bytesRead;
    }
    if (used>limit) throw Error(message);
    return buffer.subarray(0,used);
  } finally { await handle.close(); }
}

const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
const readProjectFile=async path=>decode(await readBoundedFile(path,MAX_PROJECT_BYTES,'Project exceeds the 2,000,000-byte UTF-8 limit'));
const readCampaign=async(path,commit,sha)=>importP01Campaign(
 await readBoundedFile(path,MAX_P01_CAMPAIGN_BYTES,'P01 campaign exceeds input bound'),
 {expectedSourceRevision:commit,expectedSha256:sha,subtle:webcrypto.subtle});
function campaignSummary({frames,networks,...identity}){
 const zones=Object.fromEntries(['front','rear'].map(role=>{
  let outputGrants=0,demandGrants=0,adcMin=65535,adcMax=0;
  for(const f of frames){const o=f.outputs[role];outputGrants+=o.output;demandGrants+=o.demand;adcMin=Math.min(adcMin,o.adc);adcMax=Math.max(adcMax,o.adc)}
  return [role,{outputGrants,demandGrants,adcMin,adcMax}];
 }));
 return {...identity,schema:'zarc-studio.p01-campaign-inspection/1',grantCount:frames.length,lastLogicalMs:frames.at(-1).end_ms,
  declaredNetworks:networks,zones,reportedMatchedEndpoints:frames.length*2};
}
// Compare reported values only, not physical timing or independent native
// execution. Keep logical value differences separate from UART identities
// and host model stimulus; never convert agreement into an acceptance pass.
function compareCampaigns(before,after){
 if(before.sourceRevision!==after.sourceRevision||before.scenario!==after.scenario||
    before.scenarioSha256!==after.scenarioSha256||before.projectSha256!==after.projectSha256||
    before.frames.length!==after.frames.length)throw Error('P01 comparison requires matching source, project, scenario and grant count');
 if(before.artifactSha256===after.artifactSha256||before.runId===after.runId)
  throw Error('P01 comparison requires distinct retained report and run identities');
 const groups={
  reportedValues:[...['front','rear'].flatMap(role=>['adc','demand','output'].map(key=>['outputs',role,key])),
   ['outputs','body','demand'],['outputs','power','demand'],['outputs','hpc','bits']],
  modelInputs:['front','rear'].map(role=>['inputs',role,'model_adc_input_uv']),
  sequenceIdentities:[...['front','rear'].map(role=>['outputs',role,'seq']),
   ...['body','power'].flatMap(role=>['epoch','tx_seq','matched_zone_rx_seq'].map(key=>['outputs',role,key])),
   ['outputs','hpc','front_seq'],['outputs','hpc','rear_seq']]
 };
 const differences={};let differingGrants=0;
 for(const [name,fields] of Object.entries(groups))differences[name]=Object.fromEntries(fields.map(p=>[p.join('.'),0]));
 for(let i=0;i<before.frames.length;i++){
  const a=before.frames[i],b=after.frames[i];let changed=false;
  for(const [name,fields] of Object.entries(groups))for(const p of fields){
   if(p.reduce((v,k)=>v[k],a)!==p.reduce((v,k)=>v[k],b)){differences[name][p.join('.')]++;changed=true}
  }
  if(changed)differingGrants++;
 }
 return {schema:'zarc-studio.p01-campaign-comparison/1',before:campaignSummary(before),after:campaignSummary(after),
  grantCount:before.frames.length,differingGrants,differences,scope:'RETAINED REPORT VALUES ONLY',
  independentExecution:'NOT VERIFIED',rawCaptureVerification:'NOT RUN',acceptance:'NOT RUN'};
}

function expectArgs(rest,count,usage) {
  if(rest.length!==count || rest.some(x=>typeof x!=='string'||!x.length||x.startsWith('-')))
    throw Error('Usage: '+usage);
}
const readProject=async path=>parseProject(await readProjectFile(path));
const readManifest=async path=>{
  const manifest=JSON.parse(await readProjectFile(path));
  validatePackage(manifest);
  return manifest;
};
const output=(out,value)=>out.write(JSON.stringify(value)+'\n');
const batchCommands=new Set([
  'project create','project validate','architecture validate','architecture report','architecture compare',
  'package discover','package validate','package list','package install','package remove','config normalize',
  'source symbols','build diagnostics','trace summary','trace compare','service list',
  'p01 create','p01 inspect','p01 compare'
]);
async function executeBatch(path) {
  const config=JSON.parse(await readProjectFile(path));
  if(!config || Object.keys(config).sort().join(',')!=='commands,version'||config.version!==1||
    !Array.isArray(config.commands)||!config.commands.length||config.commands.length>16)
    throw Error('Expected batch version 1 with 1-16 command arrays');
  const results=[];
  let bytes=0;
  for(const [index,args] of config.commands.entries()){
    if(!Array.isArray(args)||args.length<2||args.length>34||args.some(a=>typeof a!=='string'||!a.length||Buffer.byteLength(a)>4096)||
       !batchCommands.has(args.slice(0,2).join(' ')))
      throw Error('Invalid or unsupported batch command '+(index+1));
    let stdout='',stderr='';
    const status=await run(args,{out:{write:s=>{stdout+=s}},err:{write:s=>{stderr+=s}}});
    if(status!==0)throw Error('Batch command '+(index+1)+' failed: '+stderr.trim());
    bytes+=Buffer.byteLength(stdout);
    if(bytes>4_000_000)throw Error('Batch results exceed 4,000,000 bytes');
    results.push({index:index+1,command:args.slice(0,2),result:JSON.parse(stdout)});
  }
  return {version:1,scope:'LOCAL OFFLINE ENGINEERING',results};
}

export async function run(args,{out=process.stdout,err=process.stderr}={}) {
  try {
    if (!args.length || (args.length===1 && ['--help','-h','help'].includes(args[0]))) {
      out.write(HELP);
      return 0;
    }
    const [group,command,...rest]=args;
    if (group==='project' && command==='create') {
      out.write(serializeProject(createProject(createOptions(rest)))+'\n');
      return 0;
    }
    if (group==='project' && command==='validate') {
      if (rest.length!==1 || rest[0].startsWith('-')) throw Error('Usage: project validate FILE');
      const p=parseProject(await readProjectFile(rest[0]));
      out.write(JSON.stringify({valid:true,version:p.version,name:p.name,kind:p.kind,architecture:p.architecture,scope:'LOCAL CONFIGURATION ONLY'})+'\n');
      return 0;
    }
    if(group==='architecture' && ['validate','report'].includes(command)){
      expectArgs(rest,1,'architecture '+command+' FILE');
      const report=inspectArchitecture(await readProject(rest[0]));
      output(out,command==='report'?report:{valid:true,scope:report.scope,warnings:report.warnings});
      return 0;
    }
    if(group==='architecture' && command==='compare'){
      expectArgs(rest,2,'architecture compare BEFORE AFTER');
      output(out,compareArchitecture(await readProject(rest[0]),await readProject(rest[1])));
      return 0;
    }
    if(group==='service' && command==='list'){
      expectArgs(rest,1,'service list PROJECT');
      const report=inspectArchitecture(await readProject(rest[0]));
      output(out,{scope:report.scope,services:report.services,dependencies:report.dependencies});
      return 0;
    }
    if(group==='package' && command==='discover'){
      if(rest.length<1||rest.length>EXTENSION_SDK_V1.maxDocuments)throw Error('Usage: package discover MANIFEST [MANIFEST ...]');
      expectArgs(rest,rest.length,'package discover MANIFEST [MANIFEST ...]');
      let total=0;
      const documents=[];
      for(const path of rest){
        const text=await readProjectFile(path);
        total+=Buffer.byteLength(text);
        if(Buffer.byteLength(text)>EXTENSION_SDK_V1.maxManifestBytes||total>EXTENSION_SDK_V1.maxDiscoveryBytes)
          throw Error('Extension discovery byte limit exceeded');
        documents.push({source:path,text});
      }
      output(out,discoverExtensionsV1(documents));
      return 0;
    }
    if(group==='package' && command==='validate'){
      expectArgs(rest,1,'package validate MANIFEST');
      const manifest=await readManifest(rest[0]);
      output(out,{valid:true,apiVersion:manifest.apiVersion,id:manifest.id,version:manifest.version,scope:'DECLARATIVE ONLY',signatureVerified:false});
      return 0;
    }
    if(group==='package' && command==='list'){
      expectArgs(rest,1,'package list PROJECT');
      const project=await readProject(rest[0]);
      output(out,{scope:'DECLARATIVE ONLY',packages:project.packages.map(({id,version,apiVersion})=>({id,version,apiVersion}))});
      return 0;
    }
    if(group==='package' && ['install','remove'].includes(command)){
      expectArgs(rest,2,'package '+command+' PROJECT '+(command==='install'?'MANIFEST':'ID'));
      const project=new Project(await readProject(rest[0]));
      if(command==='install')project.install(await readManifest(rest[1]));
      else {
        if(!project.snapshot().packages.some(m=>m.id===rest[1]))throw Error('Unknown installed package');
        project.uninstall(rest[1]);
      }
      out.write(serializeProject(project.snapshot())+'\n');
      return 0;
    }
    if(group==='config' && command==='normalize'){
      expectArgs(rest,1,'config normalize PROJECT');
      out.write(serializeProject(await readProject(rest[0]))+'\n');
      return 0;
    }
    if(group==='source' && command==='symbols'){
      expectArgs(rest,1,'source symbols FILE');
      const language=sourceLanguage(rest[0]);
      output(out,{scope:'LEXICAL ONLY',language,symbols:sourceSymbols(await readProjectFile(rest[0]),language)});
      return 0;
    }
    if(group==='build' && command==='diagnostics'){
      expectArgs(rest,1,'build diagnostics LOG');
      output(out,{scope:'RECORDED COMPILER LOG ONLY',diagnostics:parseCompilerDiagnostics(await readProjectFile(rest[0]))});
      return 0;
    }
    if(group==='trace' && command==='summary'){
      expectArgs(rest,2,'trace summary FILE CLOCK');
      output(out,summarizeRecordedTrace(await readProjectFile(rest[0]),rest[1]));
      return 0;
    }
    if(group==='trace' && command==='compare'){
      expectArgs(rest,3,'trace compare BEFORE AFTER CLOCK');
      output(out,{scope:'RECORDED INPUT ONLY',timestampAccuracy:'UNKNOWN',...compareRecordedTraces(await readProjectFile(rest[0]),await readProjectFile(rest[1]),rest[2])});
      return 0;
    }
    if(group==='p01' && command==='create'){
      if(rest.length!==2&&rest.length!==3)throw Error('Usage: p01 create NAME COMMIT [DEMAND_FILE]');
      expectArgs(rest,rest.length,'p01 create NAME COMMIT [DEMAND_FILE]');
      const scenario=rest.length===3?parseP01DemandSchedule(decode(await readBoundedFile(rest[2],36000,'Demand schedule exceeds input bound'))):null;
      output(out,createP01NativeProject({name:rest[0],sourceRevision:rest[1],scenario}));
      return 0;
    }
    if(group==='p01' && command==='inspect'){
      expectArgs(rest,3,'p01 inspect CAMPAIGN COMMIT SHA256');
      output(out,campaignSummary(await readCampaign(...rest)));
      return 0;
    }
    if(group==='p01' && command==='compare'){
      expectArgs(rest,5,'p01 compare BEFORE BEFORE_SHA256 AFTER AFTER_SHA256 COMMIT');
      const [before,beforeSha,after,afterSha,commit]=rest;
      const a=await readCampaign(before,commit,beforeSha),b=await readCampaign(after,commit,afterSha);
      output(out,compareCampaigns(a,b));
      return 0;
    }
    if(group==='delivery' && command==='preview'){
      expectArgs(rest,3,'delivery preview FILE FILE_SHA256 SOURCE_SHA256');
      const [file,expectedFileSha256,expectedSourceSha256]=rest;
      const bytes=await readBoundedFile(file,MAX_DELIVERY_BYTES,'Delivery exceeds the 2 MiB input bound');
      const readFile=async rel=>{
        if(rel!=='contracts/integrity.json'&&
           !/^contracts\/zarc-interfaces\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.json$/.test(rel))
          throw Error('Contract package path outside local preview scope');
        return readBoundedFile(new URL('../'+rel,import.meta.url),MAX_DELIVERY_BYTES,'Contract package file exceeds input bound');
      };
      output(out,await inspectDelivery(bytes,{expectedFileSha256,expectedSourceSha256,readFile,crypto:webcrypto}));
      return 0;
    }
    if(group==='batch' && command==='run'){
      expectArgs(rest,1,'batch run CONFIG');
      output(out,await executeBatch(rest[0]));
      return 0;
    }
    throw Error('Unknown command; use --help');
  } catch (error) {
    err.write('studio: '+error.message+'\n');
    return 1;
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  try{process.exitCode=await run(process.argv.slice(2));}catch(error){console.error('studio: '+error.message);process.exitCode=1}
