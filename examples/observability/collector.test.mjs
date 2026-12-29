// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,appendFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import dgram from 'node:dgram';
import {normalizeLine,toOtlp,fromOtlp,validateConfig,createCollector} from './collector.mjs';

const zarc='ZARC-LOG/1 {"controller":3,"epoch":7,"tickMs":42,"service":2,"kind":0,"code":9,"value":11,"sequenceHi":1,"sequenceLo":2}';
test('native and platform formats retain clock and source provenance',()=>{
  const src={id:'body'};
  const z=normalizeLine(src,zarc,1000);
  assert.equal(z.format,'zarc');assert.equal(z.severity,'ERROR');assert.equal(z.metadata.sequence,'4294967298');
  assert.equal(z.clockDomain,'ecu.uptime');assert.equal(z.timeUnixNano,null);
  assert.equal(normalizeLine(src,'12-29 12:34:56.789  123  456 I Car: ready',1000).format,'logcat');
  const j=normalizeLine(src,'{"MESSAGE":"ready","PRIORITY":"4","__REALTIME_TIMESTAMP":"1234567"}',1000);
  assert.equal(j.format,'journal');assert.equal(j.timeUnixNano,'1234567000');assert.equal(j.severity,'WARN');
  assert.equal(normalizeLine(src,'[00:00:01.123,000] <inf> app: ready',1000).format,'zephyr');
  assert.equal(normalizeLine(src,'<11>1 2026-12-29T12:00:00Z host app 12 id - ready',1000).severity,'ERROR');
  assert.equal(normalizeLine({...src,format:'dlt'},'decoded DLT frame',1000).format,'dlt');
  assert.equal(normalizeLine({...src,mapping:{message:'payload.msg',severity:'level'}},'{"payload":{"msg":"hello"},"level":"warn"}',1000).severity,'WARN');
  assert.equal(normalizeLine({...src,rules:[{prefix:'FUTURE ',format:'future',severity:'debug'}]},'FUTURE ready',1000).format,'future');
  assert.equal(normalizeLine(src,'unknown bytes',1000).format,'text');
  const ot=toOtlp(z);assert.equal(ot.resourceLogs[0].scopeLogs[0].logRecords[0].timeUnixNano,undefined);
  assert.equal(fromOtlp(ot,[{id:'body',kind:'otlp'}],1000)[0].sourceId,'body');
  assert.throws(()=>fromOtlp(ot,[{id:'other',kind:'otlp'}]));
  assert.throws(()=>validateConfig({output:'x',sources:[{id:'x',kind:'logcat',serial:'-bad'}]}));
});
test('real file, UDP syslog and OTLP HTTP reach archive and live snapshot',async()=>{
  const root=await mkdtemp(join(tmpdir(),'zarc-observe-')),output=join(root,'out'),file=join(root,'uart.log');
  let collector,socket;
  try{
    await writeFile(file,zarc+'\n');
    collector=await createCollector({output,otlpPort:0,syslogPort:0,sources:[
      {id:'body',kind:'file',path:file},{id:'system',kind:'syslog'},{id:'hpc',kind:'otlp'}]});
    socket=dgram.createSocket('udp4');
    await new Promise((ok,fail)=>socket.send(Buffer.from('<14>1 2026-12-29T12:00:00Z host app 12 id - hello'),collector.syslogPort,'127.0.0.1',e=>e?fail(e):ok()));
    const payload={resourceLogs:[{resource:{attributes:[{key:'service.name',value:{stringValue:'hpc'}}]},
      scopeLogs:[{logRecords:[{severityNumber:9,body:{stringValue:'remote ready'}}]}]}]};
    const response=await fetch('http://127.0.0.1:'+collector.port+'/v1/logs',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    assert.equal(response.status,200);
    const bad=await fetch('http://127.0.0.1:'+collector.port+'/v1/logs',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
    assert.equal(bad.status,400);
    await appendFile(file,'unknown future record\n');
    let live;
    const end=Date.now()+10000;
    while(Date.now()<end){
      await collector.publish();
      live=JSON.parse(await readFile(join(output,'observability-live.json'),'utf8'));
      if(live.rows.length>=4)break;
      await new Promise(ok=>setTimeout(ok,50));
    }
    assert.ok(live.rows.some(r=>r.format==='zarc'));
    assert.ok(live.rows.some(r=>r.sourceId==='system'&&r.format==='syslog'));
    assert.ok(live.rows.some(r=>r.sourceId==='hpc'&&r.format==='otlp'));
    assert.ok(live.rows.some(r=>r.message==='unknown future record'));
    await collector.close();collector=null;
    const final=JSON.parse(await readFile(join(output,'observability-live.json'),'utf8'));
    assert.equal(final.stopped,true);
    const archive=await readFile(join(output,final.sessionId+'.logs.ndjson'),'utf8');
    assert.equal(archive.trim().split('\n').length,final.sequence);
    const otlp=await readFile(join(output,final.sessionId+'.otlp.ndjson'),'utf8');
    for(const line of otlp.trim().split('\n'))assert.ok(JSON.parse(line).resourceLogs);
  }finally{socket?.close();await collector?.close();await rm(root,{recursive:true,force:true});}
});

test('shutdown drains already accepted observations',async()=>{
  const root=await mkdtemp(join(tmpdir(),'zarc-drain-'));
  let collector;
  try{
    collector=await createCollector({output:root,sources:[{id:'bench',kind:'file',path:join(root,'..','missing-zarc-drain-input')}]});
    const pending=Array.from({length:50},(_,i)=>collector.append(normalizeLine({id:'bench'},'event '+i,1000)));
    await collector.close();
    await Promise.all(pending);
    const live=JSON.parse(await readFile(join(root,'observability-live.json'),'utf8'));
    assert.equal(live.sequence,50);
    assert.equal((await readFile(join(root,live.sessionId+'.logs.ndjson'),'utf8')).trim().split('\n').length,50);
    await assert.rejects(collector.append(normalizeLine({id:'bench'},'late',1000)));
  }finally{await collector?.close();await rm(root,{recursive:true,force:true});}
});
