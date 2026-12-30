// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {encodeOffer,decodeOffers,Discovery} from './someip-sd.mjs';

const offer={service:0x1234,instance:1,major:1,minor:2,ttl:3,address:'127.0.0.1',port:30501};
test('SOME/IP-SD IPv4 UDP endpoint wire round trip',()=>{
  const packet=encodeOffer(offer);
  assert.equal(packet.readUInt16BE(0),0xffff);
  assert.equal(packet.readUInt16BE(2),0x8100);
  assert.deepEqual(decodeOffers(packet),[{service:0x1234,instance:1,major:1,minor:2,ttl:3,
    endpoints:[{address:'127.0.0.1',port:30501}]}]);
  const truncated=packet.subarray(0,-1);
  assert.throws(()=>decodeOffers(truncated));
  const corrupt=Buffer.from(packet);corrupt.writeUInt32BE(0xffffffff,20);
  assert.throws(()=>decodeOffers(corrupt));
  assert.throws(()=>encodeOffer({...offer,address:'bad'}));
});
test('UDP discovery registers and removes stopped offers',async()=>{
  const a=new Discovery(),b=new Discovery();
  const addr=await a.bind();await b.bind();
  try{
    const received=once(a,'offer');
    await b.send(offer,addr.port,'127.0.0.1');
    const [found]=await received;assert.equal(found.endpoints[0].port,30501);
    const removed=once(a,'removed');await b.send({...offer,ttl:0},addr.port,'127.0.0.1');
    assert.equal((await removed)[0].reason,'stop');assert.equal(a.services.size,0);
    a.accept(decodeOffers(encodeOffer(offer))[0],'127.0.0.1');
    a.expire(Date.now()+4000);assert.equal(a.services.size,0);
  }finally{a.close();b.close();}
});

test('unicast FindService receives matching OfferService',async()=>{
  const server=new Discovery(),client=new Discovery();
  const addr=await server.bind();await client.bind();server.register(offer);
  try{
    const received=once(client,'offer',{signal:AbortSignal.timeout(3000)});
    await client.find({service:offer.service,instance:offer.instance},addr.port,'127.0.0.1');
    assert.equal((await received)[0].service,offer.service);
  }finally{server.close();client.close();}
});
