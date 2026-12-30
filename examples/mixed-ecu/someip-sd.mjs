// SPDX-License-Identifier: Apache-2.0
// SOME/IP-SD IPv4 UDP endpoint discovery for an isolated virtual Ethernet lab.
import dgram from 'node:dgram';
import {EventEmitter} from 'node:events';
import {encodeMessage,decodeMessage} from './someip.mjs';

const SD_SERVICE=0xffff, SD_METHOD=0x8100;
const uint=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
export function encodeFind({service=0xffff,instance=0xffff,major=0xff,minor=0xffffffff,ttl=3,session=1}={}){
  if(!uint(service,65535)||!uint(instance,65535)||!uint(major,255)||!uint(minor,0xffffffff)||
    !uint(ttl,0xffffff)||!uint(session,65535))throw Error('INVALID_FIND');
  const p=Buffer.alloc(28);p[0]=0xc0;p.writeUInt32BE(16,4);
  p.writeUInt16BE(service,12);p.writeUInt16BE(instance,14);p[16]=major;
  p.writeUIntBE(ttl,17,3);p.writeUInt32BE(minor,20);
  return encodeMessage({service:SD_SERVICE,method:SD_METHOD,client:0,session,type:2,payload:p});
}
export function encodeOffer({service,instance,major=1,minor=0,ttl=3,address,port,session=1}){
  if(!uint(service,0xfffe)||!uint(instance,65535)||!uint(major,255)||!uint(minor,0xffffffff)||
    !uint(ttl,0xffffff)||!uint(port,65535)||port===0||!uint(session,65535))throw Error('INVALID_OFFER');
  const octets=typeof address==='string'?address.split('.').map(Number):[];
  if(octets.length!==4||octets.some(x=>!uint(x,255))||octets.join('.')!==address)throw Error('INVALID_ADDRESS');
  // SD flags/reserved, entries length, one OfferService entry, options length,
  // one IPv4 endpoint option (UDP).
  const p=Buffer.alloc(8+16+4+12);
  p[0]=0xc0;p.writeUInt32BE(16,4);
  const e=8;p[e]=1;p[e+1]=0;p[e+3]=0x10;
  p.writeUInt16BE(service,e+4);p.writeUInt16BE(instance,e+6);
  p[e+8]=major;p.writeUIntBE(ttl,e+9,3);p.writeUInt32BE(minor,e+12);
  p.writeUInt32BE(12,24);
  const o=28;p.writeUInt16BE(9,o);p[o+2]=4;
  Buffer.from(octets).copy(p,o+4);p[o+9]=0x11;p.writeUInt16BE(port,o+10);
  return encodeMessage({service:SD_SERVICE,method:SD_METHOD,client:0,session,type:2,payload:p});
}
export function decodeEntries(datagram){
  const m=decodeMessage(datagram),p=m.payload;
  if(m.service!==SD_SERVICE||m.method!==SD_METHOD||m.interfaceVersion!==1||m.type!==2||
    m.returnCode!==0||p.length<12)throw Error('INVALID_SD');
  const n=p.readUInt32BE(4);
  if(n%16||n>p.length-12)throw Error('INVALID_SD_ENTRIES');
  const optLen=p.readUInt32BE(8+n);
  if(optLen!==p.length-12-n)throw Error('INVALID_SD_OPTIONS');
  const options=[];
  for(let i=12+n;i<p.length;){
    if(i+3>p.length)throw Error('INVALID_SD_OPTION');
    const len=p.readUInt16BE(i),type=p[i+2];
    if(len<1||i+3+len>p.length)throw Error('INVALID_SD_OPTION');
    let value=null;
    if(type===4&&len===9&&p[i+9]===0x11)
      value={address:[...p.subarray(i+4,i+8)].join('.'),port:p.readUInt16BE(i+10)};
    options.push(value);i+=3+len;
  }
  const offers=[];
  for(let i=8;i<8+n;i+=16){
    if(p[i]!==1&&p[i]!==0)continue;
    const runs=[[p[i+1],p[i+3]>>4],[p[i+2],p[i+3]&15]];
    const endpoints=[];
    for(const [index,count] of runs){
      if(index+count>options.length)throw Error('INVALID_SD_OPTION_REFERENCE');
      endpoints.push(...options.slice(index,index+count).filter(Boolean));
    }
    offers.push({type:p[i]===1?'offer':'find',service:p.readUInt16BE(i+4),instance:p.readUInt16BE(i+6),major:p[i+8],
      ttl:p.readUIntBE(i+9,3),minor:p.readUInt32BE(i+12),endpoints});
  }
  return offers;
}
export function decodeOffers(datagram){return decodeEntries(datagram).filter(e=>e.type==='offer').map(({type,...offer})=>offer);}
function matches(find,offer){
  return (find.service===0xffff||find.service===offer.service)&&
    (find.instance===0xffff||find.instance===offer.instance)&&
    (find.major===0xff||find.major===offer.major)&&
    (find.minor===0xffffffff||find.minor===offer.minor);
}
// Socket binds to a specific local interface. Multicast is opt-in. The registry
// expires offers by TTL and removes StopOfferService (TTL zero) immediately.
export class Discovery extends EventEmitter {
  constructor(){super();this.services=new Map();this.local=[];this.session=1;this.socket=dgram.createSocket({type:'udp4',reuseAddr:true});}
  async bind({address='127.0.0.1',port=0,group=null,interfaceAddress}={}){
    await new Promise((ok,fail)=>{this.socket.once('error',fail);this.socket.bind(port,address,ok);});
    if(group)this.socket.addMembership(group,interfaceAddress);
    this.socket.on('message',(buf,peer)=>{
      try{for(const {type,...entry} of decodeEntries(buf)){
        if(type==='offer')this.accept(entry,peer.address);
        else {
          this.emit('find',{...entry,peer:peer.address});
          for(const offer of this.local.filter(o=>matches(entry,o)))
            void this.send(offer,peer.port,peer.address).catch(e=>this.emit('send-error',e));
        }
      }}
      catch(e){this.emit('invalid',{reason:e.message,peer:peer.address});}
    });
    this.timer=setInterval(()=>this.expire(),250);this.timer.unref();
    return this.socket.address();
  }
  accept(offer,peer){
    const key=[peer,offer.service,offer.instance,offer.major].join(':');
    if(offer.ttl===0){if(this.services.delete(key))this.emit('removed',{key,reason:'stop'});return;}
    this.services.set(key,{...offer,peer,expiresAt:Date.now()+offer.ttl*1000});
    this.emit('offer',{key,...this.services.get(key)});
  }
  expire(now=Date.now()){
    for(const [key,value] of this.services)if(value.expiresAt<=now){
      this.services.delete(key);this.emit('removed',{key,reason:'expired'});
    }
  }
  register(offer){encodeOffer(offer);this.local.push({...offer});}
  nextSession(){const current=this.session;this.session=current%65535+1;return current;}
  find(query,port,address){
    return new Promise((ok,fail)=>this.socket.send(encodeFind({...query,session:this.nextSession()}),port,address,e=>e?fail(e):ok()));
  }
  send(offer,port,address){
    return new Promise((ok,fail)=>this.socket.send(encodeOffer({...offer,session:this.nextSession()}),port,address,e=>e?fail(e):ok()));
  }
  close(){clearInterval(this.timer);this.socket.close();}
}
