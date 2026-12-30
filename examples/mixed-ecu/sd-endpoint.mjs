// SPDX-License-Identifier: Apache-2.0
// Local operator-controlled SOME/IP-SD IPv4 UDP lab endpoint.
import {readFile} from 'node:fs/promises';
import {isIPv4} from 'node:net';
import {Discovery} from './someip-sd.mjs';

const path=process.argv[2];
if(!path)throw Error('Usage: node sd-endpoint.mjs CONFIG.json');
const c=JSON.parse(await readFile(path,'utf8'));
if(!isIPv4(c.interfaceAddress)||!isIPv4(c.group)||!/^2(2[4-9]|3[0-9])\./.test(c.group)||
  !Number.isInteger(c.port)||c.port<1||c.port>65535||
  (c.offers!==undefined&&!Array.isArray(c.offers)))throw Error('INVALID_CONFIG');
const sd=new Discovery();
const log=(event,data={})=>console.log(JSON.stringify({timeMs:Date.now(),event,...data}));
for(const event of ['offer','removed','find','invalid','send-error'])
  sd.on(event,data=>log(event,data instanceof Error?{message:data.message}:data));
for(const offer of c.offers??[])sd.register(offer);
await sd.bind({address:'0.0.0.0',port:c.port,group:c.group,interfaceAddress:c.interfaceAddress});
sd.socket.setMulticastInterface(c.interfaceAddress);
const advertise=async()=>{
  for(const offer of c.offers??[])await sd.send(offer,c.port,c.group);
};
await advertise();
if(c.find)await sd.find(c.find,c.port,c.group);
const timer=setInterval(()=>advertise().catch(e=>log('send-error',{message:e.message})),1000);
log('listening',{group:c.group,port:c.port,interfaceAddress:c.interfaceAddress});
let stopping=false;
async function stop(){
  if(stopping)return;stopping=true;clearInterval(timer);
  for(const offer of c.offers??[])try{await sd.send({...offer,ttl:0},c.port,c.group);}catch{}
  sd.close();
}
process.once('SIGINT',stop);process.once('SIGTERM',stop);
