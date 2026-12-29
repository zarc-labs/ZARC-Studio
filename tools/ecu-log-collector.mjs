// SPDX-License-Identifier: Apache-2.0
// Local, opt-in ECU log collector. No network listener or shell execution.
import {spawn} from 'node:child_process';
import {open,stat,mkdir,writeFile} from 'node:fs/promises';
import {publishLogFile} from './atomic-log-publication.mjs';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';

export const ECU_SOURCES=Object.freeze(['AAOS','LINUX','ZEPHYR']);
export const SNAPSHOT_LIMIT=2000;
const MAX_LINE=8192;
export function parseCollectorArgs(args){
  const options={};
  for(let i=0;i<args.length;i++){
    const key=args[i];
    if(key==='--linux-journal'){options.journal=true;continue;}
    if(!['--dir','--aaos-serial','--linux-file','--zephyr-file'].includes(key)||!args[i+1]||args[i+1].startsWith('--'))throw Error('INVALID_ARGUMENT');
    if(options[key])throw Error('DUPLICATE_ARGUMENT');
    options[key]=args[++i];
  }
  if(!options['--dir']||(!options['--aaos-serial']&&!options['--linux-file']&&!options.journal&&!options['--zephyr-file']))throw Error('DIRECTORY_AND_SOURCE_REQUIRED');
  if(options['--aaos-serial']&&!/^emulator-\d+$/.test(options['--aaos-serial']))throw Error('EMULATOR_SERIAL_REQUIRED');
  if(options.journal&&options['--linux-file'])throw Error('ONE_LINUX_SOURCE_REQUIRED');
  return options;
}
export class LogBuffer{
  constructor(sessionId=randomUUID(),limit=SNAPSHOT_LIMIT){
    this.sessionId=sessionId;this.limit=limit;this.sequence=0;this.rows=[];this.sources={};
  }
  state(source,status){if(!ECU_SOURCES.includes(source))throw Error('UNKNOWN_SOURCE');this.sources[source]=status;}
  add(source,line,now=Date.now()){
    if(!ECU_SOURCES.includes(source)||typeof line!=='string')throw Error('INVALID_LOG');
    const row={sequence:++this.sequence,source,receivedMs:now,message:line.slice(0,MAX_LINE),truncated:line.length>MAX_LINE};
    this.rows.push(row);if(this.rows.length>this.limit)this.rows.shift();return row;
  }
  snapshot(now=Date.now()){return {schema:'zarc.mixed-ecu.logs/1',sessionId:this.sessionId,timestampMs:now,
    sequence:this.sequence,firstSequence:this.rows[0]?.sequence??this.sequence+1,sources:{...this.sources},rows:[...this.rows]};}
}
export function admitLogSnapshot(s,now=Date.now()){
  if(!s||s.schema!=='zarc.mixed-ecu.logs/1'||typeof s.sessionId!=='string'||!/^[a-f0-9-]{36}$/.test(s.sessionId)||
    !Number.isSafeInteger(s.timestampMs)||Math.abs(now-s.timestampMs)>15000||!Number.isSafeInteger(s.sequence)||
    !Number.isSafeInteger(s.firstSequence)||!s.sources||typeof s.sources!=='object'||Array.isArray(s.sources)||
    Object.entries(s.sources).some(([k,v])=>!ECU_SOURCES.includes(k)||!['CONNECTED','WAITING','STOPPED','ERROR'].includes(v))||
    !Array.isArray(s.rows)||s.rows.length>SNAPSHOT_LIMIT)throw Error('INVALID_LOG_SNAPSHOT');
  let previous=s.firstSequence-1;
  for(const r of s.rows){
    if(!r||!ECU_SOURCES.includes(r.source)||!Number.isSafeInteger(r.sequence)||r.sequence!==previous+1||
      !Number.isSafeInteger(r.receivedMs)||typeof r.message!=='string'||r.message.length>MAX_LINE||typeof r.truncated!=='boolean')throw Error('INVALID_LOG_ROW');
    previous=r.sequence;
  }
  if(previous!==s.sequence)throw Error('INVALID_LOG_SEQUENCE');
  return s;
}
async function tailFile(file,onLine,onState,stopped){
  let offset=0,identity='',partial='';
  while(!stopped()){
    try{
      const meta=await stat(file),id=String(meta.dev)+':'+String(meta.ino)+':'+String(meta.birthtimeMs);
      if(id!==identity||meta.size<offset){identity=id;offset=0;partial='';}
      const fd=await open(file,'r');
      try{
        const buf=Buffer.alloc(65536);
        while(offset<meta.size&&!stopped()){
          const {bytesRead}=await fd.read(buf,0,Math.min(buf.length,meta.size-offset),offset);
          if(!bytesRead)break;offset+=bytesRead;
          const lines=(partial+buf.toString('utf8',0,bytesRead)).split('\n');partial=lines.pop();
          for(const line of lines)onLine(line.replace(/\r$/,''));
          if(partial.length>MAX_LINE*2){onLine(partial.slice(0,MAX_LINE)+' [line truncated]');partial='';}
        }
      }finally{await fd.close();}
      onState('CONNECTED');
    }catch(e){onState(e.code==='ENOENT'?'WAITING':'ERROR');}
    await new Promise(r=>setTimeout(r,500));
  }
}
export async function collect(options,signal){
  const dir=resolve(options['--dir']);await mkdir(dir,{recursive:true});
  const buffer=new LogBuffer(),archive=join(dir,buffer.sessionId+'.ndjson');
  // Exclusive archive prevents silently overwriting previous evidence.
  const archiveHandle=await open(archive,'wx');
  let stopped=Boolean(signal?.aborted),queue=Promise.resolve(),failure=null;
  signal?.addEventListener('abort',()=>{stopped=true;},{once:true});
  const children=[],tasks=[];
  const setState=(source,status)=>buffer.state(source,status);
  const add=(source,line)=>{
    if(stopped)return;
    const row=buffer.add(source,line);
    queue=queue.then(()=>archiveHandle.writeFile(JSON.stringify({sessionId:buffer.sessionId,...row})+'\n')).catch(e=>{failure=e;stopped=true;});
  };
  function processSource(source,command,args){
    const child=spawn(command,args,{stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false});children.push(child);
    child.on('spawn',()=>setState(source,'WAITING'));
    child.on('error',()=>setState(source,'ERROR'));
    child.on('exit',code=>setState(source,stopped?'STOPPED':code===0?'STOPPED':'ERROR'));
    createInterface({input:child.stdout}).on('line',line=>{setState(source,'CONNECTED');add(source,line);});
    // Keep tool diagnostics out of ECU evidence.
    child.stderr.resume();
  }
  for(const source of ECU_SOURCES)setState(source,'STOPPED');
  if(options['--aaos-serial'])processSource('AAOS','adb',['-s',options['--aaos-serial'],'logcat','-v','epoch','-T','100']);
  if(options.journal)processSource('LINUX','journalctl',['--follow','--output=short-iso','--lines=100']);
  for(const [source,key] of [['LINUX','--linux-file'],['ZEPHYR','--zephyr-file']])if(options[key]){
    setState(source,'WAITING');tasks.push(tailFile(resolve(options[key]),line=>add(source,line),status=>setState(source,status),()=>stopped));
  }
  const publish=async()=>{
    const snapshot=JSON.stringify(buffer.snapshot()),tmp=join(dir,'telemetry-'+buffer.sessionId+'.tmp');
    await writeFile(tmp,snapshot);await publishLogFile(tmp,join(dir,'ecu-logs.json'));
  };
  try{
    while(!stopped){await publish();await new Promise(r=>setTimeout(r,500));}
  }finally{
    stopped=true;for(const child of children)child.kill();await Promise.allSettled(tasks);
    await queue;await archiveHandle.close();
  }
  if(failure)throw failure;
  return {archive};
}
export async function runCollectorCli(){

  try{
    const options=parseCollectorArgs(process.argv.slice(2));
    // Signals stop the collector after the current snapshot and archive writes finish.
    const controller=new AbortController();
    process.once('SIGINT',()=>controller.abort());process.once('SIGTERM',()=>controller.abort());
    await collect(options,controller.signal);
  }catch(e){process.stderr.write(String(e.message)+'\n');process.exitCode=1;}
}
