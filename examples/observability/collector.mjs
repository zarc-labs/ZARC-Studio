// SPDX-License-Identifier: Apache-2.0
// Local observability collector. No automatic device discovery or remote listener.
import {open,mkdir,readFile,writeFile,stat} from 'node:fs/promises';
import {publishLogFile} from '../../tools/atomic-log-publication.mjs';
import {spawn} from 'node:child_process';
import {StringDecoder} from 'node:string_decoder';
import {randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import http from 'node:http';
import dgram from 'node:dgram';
import {createReadStream} from 'node:fs';

const MAX_LINE=16384, MAX_BODY=1048576, MAX_ROWS=500;
const LEVELS={TRACE:1,DEBUG:5,INFO:9,WARN:13,ERROR:17,FATAL:21,UNKNOWN:0};
const LEVEL_ALIASES={trace:'TRACE',verbose:'TRACE',debug:'DEBUG',dbg:'DEBUG',info:'INFO',
  inf:'INFO',notice:'INFO',warn:'WARN',warning:'WARN',wrn:'WARN',error:'ERROR',err:'ERROR',
  fatal:'FATAL',critical:'FATAL',alert:'FATAL',emerg:'FATAL',assert:'FATAL'};
const FORMATS=['auto','zarc','logcat','journal','syslog','zephyr','dlt','json','text'];
const check=(ok,message)=>{if(!ok)throw Error(message);};
const level=s=>LEVEL_ALIASES[String(s??'').toLowerCase()]??'UNKNOWN';
const syslevel=n=>['FATAL','FATAL','FATAL','ERROR','WARN','INFO','INFO','DEBUG'][n]??'UNKNOWN';
const nanoMs=n=>String(BigInt(n)*1000000n);
const nanoUs=n=>String(BigInt(n)*1000n);
const validDigits=s=>typeof s==='string'&&/^\d{1,20}$/.test(s);
function parseJson(s){try{return JSON.parse(s);}catch{return null;}}
function wallNano(s){
  if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT/.test(s))return null;
  const n=Date.parse(s);return Number.isSafeInteger(n)&&n>=0?nanoMs(n):null;
}
function field(obj,path){
  if(typeof path!=='string'||path.length>100||!/^[a-zA-Z0-9_.-]+$/.test(path))return undefined;
  let v=obj;for(const k of path.split('.')){
    if(!k||['__proto__','prototype','constructor'].includes(k)||!v||typeof v!=='object'||!Object.hasOwn(v,k))return undefined;
    v=v[k];
  }return v;
}
const stringify=v=>typeof v==='string'?v:v===undefined?'':JSON.stringify(v);
export function normalizeLine(source,line,observedMs=Date.now(),truncated=false){
  check(source&&typeof source.id==='string'&&typeof line==='string','INVALID_LINE');
  const raw=line.slice(0,MAX_LINE), obj=parseJson(raw), hint=source.format??'auto';
  let format='text',severity='UNKNOWN',message=raw,timeUnixNano=null,clock='unknown',meta={};
  if(raw.startsWith('ZARC-LOG/1 ')){
    const z=parseJson(raw.slice(11));
    const u32=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;
    if(z&&['controller','epoch','tickMs','service','kind','code','value','sequenceHi','sequenceLo'].every(k=>u32(z[k]))&&z.kind<=3&&z.epoch&&z.controller&&z.service){
      format='zarc';severity=['ERROR','INFO','INFO','DEBUG'][z.kind];
      message='ZARC event '+z.code+' value='+z.value;
      clock='ecu.uptime';meta={controller:z.controller,epoch:z.epoch,tickMs:z.tickMs,service:z.service,
        kind:z.kind,code:z.code,value:z.value,sequence:String((BigInt(z.sequenceHi)<<32n)|BigInt(z.sequenceLo))};
    }
  }
  if(format==='text'&&obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.hasOwn(obj,'MESSAGE')&&
    (Object.hasOwn(obj,'__REALTIME_TIMESTAMP')||hint==='journal')){
    format='journal';message=stringify(obj.MESSAGE);severity=/^[0-7]$/.test(String(obj.PRIORITY))?syslevel(Number(obj.PRIORITY)):'UNKNOWN';
    if(validDigits(obj.__REALTIME_TIMESTAMP)){timeUnixNano=nanoUs(obj.__REALTIME_TIMESTAMP);clock='unix';}
    meta={unit:obj._SYSTEMD_UNIT??null,identifier:obj.SYSLOG_IDENTIFIER??null,cursor:obj.__CURSOR??null};
  }
  if(format==='text'){
    const a=raw.match(/^(\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\s+(\d+)\s+(\d+)\s+([VDIWEFA])\s+([^:]*):\s?(.*)$/);
    if(a){format='logcat';severity=level(({V:'trace',D:'debug',I:'info',W:'warn',E:'error',F:'fatal',A:'fatal'})[a[4]]);
      message=a[6];clock='android.threadtime';meta={timestampText:a[1],pid:a[2],tid:a[3],tag:a[5].trim()};}
  }
  if(format==='text'){
    const z=raw.match(/^\[([^\]]+)\]\s*<(err|wrn|inf|dbg|crit)>\s*(.*)$/i);
    if(z){format='zephyr';severity=level(z[2]==='crit'?'fatal':z[2]);message=z[3];
      clock='zephyr.uptime';meta={timestampText:z[1]};}
  }
  if(format==='text'){
    const a=raw.match(/^<(\d{1,3})>1 (\S+) (\S+) (\S+) (\S+) (\S+) (.*)$/);
    const b=raw.match(/^<(\d{1,3})>([A-Z][a-z]{2}\s+\d{1,2} \d\d:\d\d:\d\d) (\S+) (.*)$/);
    if(a&&Number(a[1])<=191){format='syslog';severity=syslevel(Number(a[1])%8);timeUnixNano=wallNano(a[2]);
      clock=timeUnixNano?'unix':'syslog.local';message=a[7].startsWith('- ')?a[7].slice(2):a[7];meta={host:a[3],app:a[4],pid:a[5],msgId:a[6],priority:Number(a[1])};}
    else if(b&&Number(b[1])<=191){format='syslog';severity=syslevel(Number(b[1])%8);clock='syslog.local';
      message=b[4];meta={host:b[3],timestampText:b[2],priority:Number(b[1])};}
  }
  if(format==='text'&&obj&&typeof obj==='object'){
    const map=source.mapping??{};
    format='json';message=stringify(field(obj,map.message??'message')??obj);
    severity=level(field(obj,map.severity??'severity'));
    const stamp=field(obj,map.timestamp??'timestamp');timeUnixNano=wallNano(stamp);
    clock=timeUnixNano?'unix':'unknown';meta={};
  }
  if(format==='text'&&Array.isArray(source.rules)){
    const rule=source.rules.find(r=>typeof r.prefix==='string'&&raw.startsWith(r.prefix));
    if(rule){format=rule.format;message=raw.slice(rule.prefix.length).trimStart();severity=level(rule.severity);}
  }
  if(format==='text'&&hint==='dlt'){format='dlt';}
  if(format==='text'&&hint==='zephyr'){format='zephyr';}
  return {sourceId:source.id,format,severity,message:message.slice(0,MAX_LINE),observedUnixNano:nanoMs(observedMs),
    timeUnixNano,clockDomain:clock,metadata:meta,raw:source.retainRaw===false?null:raw,
    truncated:truncated||line.length>MAX_LINE};
}
function attr(key,value){return {key,value:{stringValue:String(value)}};}
export function toOtlp(row){
  if(row.format==='otlp'&&row.metadata?.resourceAttributes){
    const m=row.metadata,record={observedTimeUnixNano:row.observedUnixNano,
      severityNumber:m.severityNumber??LEVELS[row.severity]??0,severityText:m.severityText??row.severity,
      body:m.body??{stringValue:row.message},attributes:m.attributes??[]};
    if(row.timeUnixNano)record.timeUnixNano=row.timeUnixNano;
    if(m.traceId)record.traceId=m.traceId;if(m.spanId)record.spanId=m.spanId;if(m.flags!==null&&m.flags!==undefined)record.flags=m.flags;
    return {resourceLogs:[{resource:{attributes:m.resourceAttributes},
      scopeLogs:[{scope:m.scope??{},logRecords:[record]}]}]};
  }
  const attributes=[attr('zarc.source.id',row.sourceId),attr('zarc.log.format',row.format),
    attr('zarc.clock.domain',row.clockDomain),attr('zarc.log.metadata',JSON.stringify(row.metadata??{})),
    attr('zarc.log.truncated',row.truncated)];
  if(row.raw!==null&&row.raw!==undefined)attributes.push(attr('log.record.original',row.raw));
  const record={observedTimeUnixNano:row.observedUnixNano,severityNumber:LEVELS[row.severity]??0,
    severityText:row.severity,body:{stringValue:row.message},attributes};
  if(row.timeUnixNano)record.timeUnixNano=row.timeUnixNano;
  return {resourceLogs:[{resource:{attributes:[attr('service.name',row.sourceId)]},
    scopeLogs:[{scope:{name:'zarc.studio.collector',version:'1'},logRecords:[record]}]}]};
}
function anyString(v){
  if(!v||typeof v!=='object')return '';
  if(typeof v.stringValue==='string')return v.stringValue;
  if(v.intValue!==undefined)return String(v.intValue);
  if(v.doubleValue!==undefined)return String(v.doubleValue);
  if(v.boolValue!==undefined)return String(v.boolValue);
  return JSON.stringify(v).slice(0,MAX_LINE);
}
export function fromOtlp(payload,sources,now=Date.now()){
  check(payload&&Array.isArray(payload.resourceLogs)&&payload.resourceLogs.length<=100,'INVALID_OTLP');
  const rows=[];
  for(const resource of payload.resourceLogs){
    const attrs=resource.resource?.attributes??[];
    check(Array.isArray(attrs)&&attrs.length<=256,'INVALID_OTLP_RESOURCE');
    const name=anyString(attrs.find(a=>a.key==='service.name')?.value);
    const source=sources.find(s=>s.kind==='otlp'&&(s.serviceName??s.id)===name);
    check(source,'UNKNOWN_OTLP_SOURCE');
    check(Array.isArray(resource.scopeLogs),'INVALID_OTLP_SCOPE');
    for(const scope of resource.scopeLogs){
      check(Array.isArray(scope.logRecords),'INVALID_OTLP_RECORDS');
      for(const r of scope.logRecords){
        check(rows.length<5000&&r&&typeof r==='object','OTLP_RECORD_LIMIT');
        check(JSON.stringify(r).length<=32768,'OTLP_RECORD_TOO_LARGE');
        const n=Number(r.severityNumber??0), sev=n>=21?'FATAL':n>=17?'ERROR':n>=13?'WARN':n>=9?'INFO':n>=5?'DEBUG':n>=1?'TRACE':level(r.severityText);
        rows.push({sourceId:source.id,format:'otlp',severity:sev,message:anyString(r.body).slice(0,MAX_LINE),
          observedUnixNano:nanoMs(now),timeUnixNano:validDigits(r.timeUnixNano)?r.timeUnixNano:null,
          clockDomain:validDigits(r.timeUnixNano)?'unix':'unknown',metadata:{attributes:r.attributes??[],scope:scope.scope??{},traceId:r.traceId??null,spanId:r.spanId??null,flags:r.flags??null,resourceAttributes:attrs,severityNumber:r.severityNumber??0,severityText:r.severityText??sev,body:r.body??null},
          raw:null,truncated:false});
      }
    }
  }return rows;
}
export function validateConfig(c){
  check(c&&typeof c.output==='string'&&Array.isArray(c.sources)&&c.sources.length>0&&c.sources.length<=32,'INVALID_CONFIG');
  const ids=new Set(),services=new Set();
  for(const s of c.sources){
    check(s&&typeof s.id==='string'&&/^[a-zA-Z0-9_.-]{1,64}$/.test(s.id)&&!ids.has(s.id),'INVALID_SOURCE_ID');ids.add(s.id);
    check(['file','serial','logcat','journal','dlt','syslog','otlp'].includes(s.kind)&&FORMATS.includes(s.format??'auto'),'INVALID_SOURCE_KIND');
    if(['file','serial'].includes(s.kind))check(typeof s.path==='string'&&s.path.length>0,'FILE_PATH_REQUIRED');
    if(s.rules!==undefined)check(Array.isArray(s.rules)&&s.rules.length<=32&&s.rules.every(r=>typeof r.prefix==='string'&&r.prefix.length>0&&r.prefix.length<=100&&typeof r.format==='string'&&r.format.length<=64),'INVALID_RULES');
    if(s.kind==='logcat')check(typeof s.serial==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(s.serial)&&!s.serial.startsWith('-'),'DEVICE_SERIAL_REQUIRED');
    if(s.kind==='dlt')check(typeof s.host==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/.test(s.host)&&
      Number.isInteger(s.port??3490)&&(s.port??3490)>0&&(s.port??3490)<=65535,'INVALID_DLT_ENDPOINT');
    if(s.kind==='otlp'){const name=s.serviceName??s.id;check(typeof name==='string'&&!services.has(name),'DUPLICATE_OTLP_SOURCE');services.add(name);}
  }
  if(c.sources.filter(s=>s.kind==='syslog').length>1)throw Error('ONE_SYSLOG_LISTENER_PER_COLLECTOR');
  if(c.sources.some(s=>s.kind==='syslog'))check(Number.isInteger(c.syslogPort)&&c.syslogPort>=0&&c.syslogPort<=65535,'SYSLOG_PORT_REQUIRED');
  if(c.sources.some(s=>s.kind==='otlp'))check(Number.isInteger(c.otlpPort)&&c.otlpPort>=0&&c.otlpPort<=65535,'OTLP_PORT_REQUIRED');
  return c;
}
// Bound lines while preserving UTF-8 across chunks. Discard excess bytes until newline.
async function* lines(chunks){
  const decoder=new StringDecoder('utf8');let line='',cut=false;
  for await(const chunk of chunks){
    const text=decoder.write(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk));
    for(const part of text.split(/(?<=\n)/)){
      const end=part.endsWith('\n'),piece=end?part.slice(0,-1):part;
      if(!cut){const remaining=MAX_LINE-line.length;line+=piece.slice(0,remaining);if(piece.length>remaining)cut=true;}
      if(end){yield {line:line.replace(/\r$/,''),cut};line='';cut=false;}
    }
  }
  const rest=decoder.end();if(rest&&!cut){line+=rest.slice(0,MAX_LINE-line.length);}
  if(line||cut)yield {line,cut};
}
export async function createCollector(config){
  const c=validateConfig(config),dir=resolve(c.output),sessionId=randomUUID();
  await mkdir(dir,{recursive:true});
  for(const s of c.sources)if(s.kind==='file')check(!resolve(s.path).startsWith(dir+'\\')&&
    !resolve(s.path).startsWith(dir+'/')&&resolve(s.path)!==dir,'INPUT_INSIDE_OUTPUT');
  const archive=await open(join(dir,sessionId+'.logs.ndjson'),'wx');
  const otlp=await open(join(dir,sessionId+'.otlp.ndjson'),'wx');
  const rows=[],status=Object.fromEntries(c.sources.map(s=>[s.id,'STARTING']));
  let sequence=0,stopping=false,queue=Promise.resolve(),failure=null,publishing=false;
  const children=[],tasks=[];let syslogSocket=null;
  const append=row=>{
    if(stopping)return Promise.reject(Error('COLLECTOR_STOPPED'));
    const work=queue.then(async()=>{
      const event={...row,sessionId,sequence:++sequence};
      await archive.writeFile(JSON.stringify(event)+'\n');await otlp.writeFile(JSON.stringify(toOtlp(event))+'\n');
      rows.push(event);if(rows.length>MAX_ROWS)rows.shift();
    });
    queue=work.catch(e=>{failure=e;});return work;
  };
  const publish=async()=>{
    if(publishing)return;publishing=true;
    try{
      const data={schema:'zarc.observability.live/1',sessionId,timestampMs:Date.now(),sequence,
        firstSequence:rows[0]?.sequence??sequence+1,sources:{...status},rows:[...rows],
        failure:failure?.message??null,stopped:stopping};
      const tmp=join(dir,sessionId+'.live.tmp');await writeFile(tmp,JSON.stringify(data));await publishLogFile(tmp,join(dir,'observability-live.json'));
    }finally{publishing=false;}
  };
  async function consume(s,stream,format){
    try{
      for await(const {line,cut} of lines(stream)){
        if(stopping)break;
        status[s.id]='CONNECTED';
        await append(normalizeLine({...s,format:format??s.format},line,Date.now(),cut));
      }
    }catch(e){if(!stopping)status[s.id]='ERROR';}
  }
  async function follow(s){
    let offset=0,identity='',partial=Buffer.alloc(0),cut=false;
    while(!stopping){
      try{
        const st=await stat(s.path),id=String(st.dev)+':'+String(st.ino)+':'+String(st.birthtimeMs);
        if(identity!==id||st.size<offset){identity=id;offset=0;partial=Buffer.alloc(0);cut=false;}
        const fd=await open(s.path,'r');
        try{
          const buf=Buffer.alloc(65536);
          while(offset<st.size&&!stopping){
            const {bytesRead}=await fd.read(buf,0,Math.min(buf.length,st.size-offset),offset);
            if(!bytesRead)break;offset+=bytesRead;
            const data=buf.subarray(0,bytesRead);let start=0;
            for(let i=0;i<data.length;i++)if(data[i]===10){
              const piece=data.subarray(start,i),total=Buffer.concat([partial,piece]);
              await append(normalizeLine(s,total.subarray(0,MAX_LINE).toString('utf8').replace(/\r$/,''),Date.now(),cut||total.length>MAX_LINE));
              partial=Buffer.alloc(0);cut=false;start=i+1;
            }
            const tail=data.subarray(start),combined=Buffer.concat([partial,tail]);
            cut=cut||combined.length>MAX_LINE;partial=Buffer.from(combined.subarray(0,MAX_LINE));
          }
        }finally{await fd.close();}
        status[s.id]='CONNECTED';
      }catch(e){status[s.id]=e.code==='ENOENT'?'WAITING':'ERROR';}
      await new Promise(ok=>setTimeout(ok,500));
    }
  }
  for(const s of c.sources){
    if(s.kind==='file'){tasks.push(follow(s));continue;}
    if(s.kind==='serial'){const stream=createReadStream(s.path);tasks.push(consume(s,stream,'zephyr'));children.push({kill:()=>stream.destroy()});continue;}
    if(s.kind==='syslog')continue;
    if(s.kind==='otlp'){status[s.id]='LISTENING';continue;}
    const command=s.kind==='logcat'?['adb',['-s',s.serial,'logcat','-v','threadtime','-T','100']]:
      s.kind==='journal'?['journalctl',['--follow','--output=json','--lines=100']]:
      ['dlt-receive',['-a','-p',String(s.port??3490),s.host]];
    const child=spawn(command[0],command[1],{shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
    children.push(child);child.on('error',()=>{status[s.id]='ERROR';});
    child.on('exit',code=>{status[s.id]=stopping?'STOPPED':code===0?'STOPPED':'ERROR';});
    child.stderr.resume();tasks.push(consume(s,child.stdout,s.kind==='dlt'?'dlt':s.kind));
  }
  const syslogSource=c.sources.find(s=>s.kind==='syslog');
  if(syslogSource){
    syslogSocket=dgram.createSocket('udp4');
    syslogSocket.on('message',msg=>{
      if(msg.length>MAX_LINE){append(normalizeLine(syslogSource,msg.subarray(0,MAX_LINE).toString('utf8'),Date.now(),true)).catch(()=>{});return;}
      for(const line of msg.toString('utf8').split(/\r?\n/).filter(Boolean))
        append(normalizeLine(syslogSource,line,Date.now())).catch(()=>{});
    });
    syslogSocket.on('error',()=>{status[syslogSource.id]='ERROR';});
    await new Promise((ok,fail)=>{syslogSocket.once('error',fail);syslogSocket.bind(c.syslogPort,'127.0.0.1',ok);});
    status[syslogSource.id]='LISTENING';
  }
  let server=null;
  if(c.sources.some(s=>s.kind==='otlp')){
    server=http.createServer(async(req,res)=>{
      const reply=(code,obj)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(obj));};
      if(req.method!=='POST'||req.url!=='/v1/logs')return reply(404,{code:5,message:'Not found'});
      if(req.headers['content-type']?.split(';')[0]!=='application/json'||req.headers['content-encoding'])return reply(415,{code:3,message:'JSON without compression required'});
      try{
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY){reply(413,{code:8,message:'Request too large'});return;}chunks.push(chunk);}
        const records=fromOtlp(JSON.parse(Buffer.concat(chunks).toString('utf8')),c.sources);
        for(const row of records)await append(row);
        reply(200,{});
      }catch{reply(400,{code:3,message:'Invalid OTLP logs or unknown source'});}
    });
    await new Promise((ok,fail)=>{server.once('error',fail);server.listen(c.otlpPort,'127.0.0.1',ok);});
  }
  await publish();
  const timer=setInterval(()=>publish().catch(e=>{failure=e;}),500);
  async function close(){
    if(stopping)return;stopping=true;clearInterval(timer);
    for(const child of children)child.kill();
    if(syslogSocket)await new Promise(ok=>syslogSocket.close(ok));
    if(server)await new Promise(ok=>server.close(ok));
    await Promise.allSettled(tasks);await queue;
    for(const id of Object.keys(status))status[id]='STOPPED';
    while(publishing)await new Promise(ok=>setTimeout(ok,20));
    await publish();await archive.close();await otlp.close();
  }
  return {sessionId,port:server?.address()?.port??null,syslogPort:syslogSocket?.address()?.port??null,close,publish,append,get failure(){return failure;}};
}
async function main(){
  const [flag,path]=process.argv.slice(2);check(flag==='--config'&&path,'Usage: node collector.mjs --config CONFIG.json');
  const config=JSON.parse(await readFile(resolve(path),'utf8')),collector=await createCollector(config);
  console.log('Observability collector active'+(collector.port?' · OTLP JSON on 127.0.0.1:'+collector.port:''));
  const stop=async()=>{await collector.close();if(collector.failure)process.exitCode=1;};
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
