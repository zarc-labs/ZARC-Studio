import test from 'node:test';
import assert from 'node:assert/strict';
import { AaosBridgeSession } from '../studio/aaos-bridge-session.mjs';
const sessionId='11111111-1111-1111-1111-111111111111';
function fixture(){
  const files={
    'telemetry.json':{schema:'zarc.aaos.telemetry/1',sessionId,serial:'emulator-5554',timestampMs:1000,writesEnabled:true,ack:null},
    'commands.json':{schema:'zarc.aaos.commands/1',sessionId,sequence:0,property:null,value:null}
  };
  const dir={async getFileHandle(name){return {
    async getFile(){return {size:100,async text(){return JSON.stringify(files[name]);}};},
    async createWritable(){let data;return {async write(v){data=v;},async close(){files[name]=JSON.parse(data);},async abort(){}};}
  };}};
  const admit=(f,now)=>{if(!f||now-f.timestampMs>15000)throw Error('STALE');return structuredClone(f);};
  return {files,dir,bridge:new AaosBridgeSession({admit,now:()=>1000})};
}
test('writes await matching acknowledgement and retain result',async()=>{
  const {bridge,dir,files}=fixture();await bridge.connect(dir);
  await bridge.send('headlights',1);assert.equal(bridge.state,'PENDING');
  assert.equal(files['commands.json'].sequence,1);
  await assert.rejects(bridge.send('speed',5));
  files['telemetry.json'].ack={sequence:1,status:'APPLIED'};await bridge.poll();
  assert.equal(bridge.state,'CONNECTED');assert.equal(bridge.lastResult.status,'APPLIED');
});
test('rejects invalid writes, read-only and conflicting writers',async()=>{
  const {bridge,dir,files}=fixture();await bridge.connect(dir);
  await assert.rejects(bridge.send('headlights',2));
  files['commands.json'].sequence=7;await assert.rejects(bridge.send('speed',5));
  files['telemetry.json'].writesEnabled=false;await bridge.poll();
  await assert.rejects(bridge.send('speed',5));assert.equal(bridge.state,'READ_ONLY');
});
test('rejects identity changes and exposes unknown pending result',async()=>{
  const {bridge,dir,files}=fixture();await bridge.connect(dir);await bridge.send('speed',5);
  files['telemetry.json'].sessionId='different';await assert.rejects(bridge.poll());
  assert.equal(bridge.state,'UNAVAILABLE');assert.equal(bridge.lastResult.status,'UNKNOWN');
  bridge.disconnect();assert.equal(bridge.state,'DISCONNECTED');
});
test('failed acknowledgements and timestamp regression are visible',async()=>{
  const {bridge,dir,files}=fixture();await bridge.connect(dir);await bridge.send('speed',5);
  files['telemetry.json'].ack={sequence:1,status:'FAILED',error:'denied'};await bridge.poll();
  assert.equal(bridge.lastResult.status,'FAILED');
  files['telemetry.json'].timestampMs=999;await assert.rejects(bridge.poll());
});
