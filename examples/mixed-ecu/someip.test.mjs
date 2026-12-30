// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import {encodeMessage,decodeMessage} from './someip.mjs';
test('reject malformed SOME/IP length and protocol',()=>{
  const b=encodeMessage({service:0x1234,method:1});
  b[7]=7;assert.throws(()=>decodeMessage(b));
  assert.throws(()=>encodeMessage({service:65536,method:1}));
});
test('UDP request and response preserve request identity',async()=>{
  const server=dgram.createSocket('udp4'),client=dgram.createSocket('udp4');
  try{
    await new Promise(ok=>server.bind(0,'127.0.0.1',ok));
    server.on('message',(b,peer)=>{
      const m=decodeMessage(b);
      server.send(encodeMessage({...m,type:128,payload:Buffer.from('ack')}),peer.port,peer.address);
    });
    const reply=new Promise((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('TIMEOUT')),3000);
      client.once('message',b=>{clearTimeout(timer);ok(decodeMessage(b));});
    });
    client.send(encodeMessage({service:0x1234,method:1,client:7,session:42,payload:Buffer.from('go')}),server.address().port,'127.0.0.1');
    const m=await reply;assert.equal(m.type,128);assert.equal(m.session,42);assert.equal(m.client,7);assert.equal(m.payload.toString(),'ack');
  }finally{server.close();client.close();}
});
