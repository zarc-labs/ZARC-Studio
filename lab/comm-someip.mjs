/* SPDX-License-Identifier: MIT */
// Virtual SOME/IP codec, service-discovery state machine and RPC/event fabric.
// In-process loopback only: no sockets, no external traffic. The byte layout
// follows a documented subset of the SOME/IP wire format and SOME/IP-SD entry
// shapes; verify against the official AUTOSAR PRS/SOMEIP specification before
// any external use. No standards-conformance claim is made.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const u16=x=>Number.isSafeInteger(x)&&x>=0&&x<=0xffff;
const u32=x=>Number.isSafeInteger(x)&&x>=0&&x<=0xffffffff;
const txt=(x,max=96)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const MESSAGE_TYPES=Object.freeze({REQUEST:0x00,NOTIFICATION:0x02,RESPONSE:0x80,FIRE_AND_FORGET:0x01});
export const SD_ENTRY_TYPES=Object.freeze({FIND_SERVICE:0x00,OFFER_SERVICE:0x81,STOP_OFFER_SERVICE:0x82,
 SUBSCRIBE_EVENTGROUP:0x06,EVENTGROUP_ACK:0x86,SUBSCRIBE_EVENTGROUP_ACK:0x07});

// SOME/IP header subset: service, method, length, client, session, protocol
// version, interface version, message type, return code (18 bytes total in
// this documented subset); payload follows at offset 18.
export function encodeSomeIpMessage(message){
 const {serviceId,methodId,payload=null,clientId=0,sessionId=0,protocolVersion=1,interfaceVersion=0,messageType,returnCode=0}=message;
 check(u32(serviceId)&&u16(methodId),'Invalid service or method');
 check(payload===null||(payload instanceof Uint8Array&&payload.length<=4096),'Invalid payload');
 check(Object.values(MESSAGE_TYPES).includes(messageType),'Unsupported message type');
 const bytes=new Uint8Array(18+(payload?.length??0));
 const view=new DataView(bytes.buffer);
 view.setUint32(0,serviceId);view.setUint16(4,methodId);view.setUint32(6,payload?.length??0);
 view.setUint16(10,clientId);view.setUint16(12,sessionId);
 bytes[14]=protocolVersion;bytes[15]=interfaceVersion;bytes[16]=messageType;bytes[17]=returnCode;
 if(payload)bytes.set(payload,18);
 return bytes;
}
export function decodeSomeIpMessage(bytes){
 check(bytes instanceof Uint8Array&&bytes.length>=18&&bytes.length<=4114,'Invalid SOME/IP message size');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const serviceId=view.getUint32(0),methodId=view.getUint16(4),length=view.getUint32(6);
 const clientId=view.getUint16(10),sessionId=view.getUint16(12);
 check(18+length===bytes.length,'Declared payload length does not match the message');
 const messageType=bytes[16],returnCode=bytes[17];
 check(Object.values(MESSAGE_TYPES).includes(messageType),'Unsupported message type');
 return Object.freeze({schema:'zarc-studio.virtual-someip-message/1',interpretation:'documented SOME/IP subset codec; not spec conformance',
  serviceId,methodId,length,clientId,sessionId,protocolVersion:bytes[14],interfaceVersion:bytes[15],messageType,returnCode,
  payload:copy(Array.from(bytes.slice(18)))});
}

// SOME/IP-SD entry subset: FindService, OfferService, StopOfferService,
// SubscribeEventgroup and EventgroupAck. Each entry is 16 bytes: type, number
// of additional entries, number of options, then the entry-specific fields.
export function encodeSdEntries(entries){
 check(Array.isArray(entries)&&entries.length>=1&&entries.length<=64,'Invalid SD entry list');
 const out=[];
 for(const e of entries){
  if(e.type===SD_ENTRY_TYPES.FIND_SERVICE){
   check(u32(e.serviceId)&&u32(e.instanceId??1),'Invalid FindService entry');
   const b=new Uint8Array(16);new DataView(b.buffer).setUint32(4,e.serviceId);new DataView(b.buffer).setUint32(8,e.instanceId??1);
   b[0]=SD_ENTRY_TYPES.FIND_SERVICE;out.push(b);
  }else if(e.type===SD_ENTRY_TYPES.OFFER_SERVICE){
   check(u32(e.serviceId)&&u32(e.instanceId)&&u32(e.ttlNs??0),'Invalid OfferService entry');
   const b=new Uint8Array(16);const view=new DataView(b.buffer);
   view.setUint32(4,e.serviceId);view.setUint32(8,e.instanceId);view.setUint32(12,e.ttlNs??0);
   b[0]=SD_ENTRY_TYPES.OFFER_SERVICE;out.push(b);
  }else if(e.type===SD_ENTRY_TYPES.STOP_OFFER_SERVICE){
   check(u32(e.serviceId)&&u32(e.instanceId),'Invalid StopOfferService entry');
   const b=new Uint8Array(16);const view=new DataView(b.buffer);
   view.setUint32(4,e.serviceId);view.setUint32(8,e.instanceId);
   b[0]=SD_ENTRY_TYPES.STOP_OFFER_SERVICE;out.push(b);
  }else if(e.type===SD_ENTRY_TYPES.SUBSCRIBE_EVENTGROUP){
   check(u32(e.serviceId)&&u32(e.instanceId)&&u16(e.eventgroupId),'Invalid SubscribeEventgroup entry');
   const b=new Uint8Array(16);const view=new DataView(b.buffer);
   view.setUint32(4,e.serviceId);view.setUint32(8,e.instanceId);view.setUint16(12,e.eventgroupId);
   b[0]=SD_ENTRY_TYPES.SUBSCRIBE_EVENTGROUP;out.push(b);
  }else if(e.type===SD_ENTRY_TYPES.EVENTGROUP_ACK){
   check(u32(e.serviceId)&&u32(e.instanceId)&&u16(e.eventgroupId),'Invalid EventgroupAck entry');
   const b=new Uint8Array(16);const view=new DataView(b.buffer);
   view.setUint32(4,e.serviceId);view.setUint32(8,e.instanceId);view.setUint16(12,e.eventgroupId);
   b[0]=SD_ENTRY_TYPES.EVENTGROUP_ACK;out.push(b);
  }else throw new TypeError('Unsupported SD entry type: '+e.type);
 }
 return out;
}
export function decodeSdEntries(bytes){
 check(bytes instanceof Uint8Array&&bytes.length>=16&&bytes.length%16===0&&bytes.length<=1024,'Invalid SD payload');
 const out=[];
 for(let i=0;i<bytes.length;i+=16){
  const view=new DataView(bytes.buffer,bytes.byteOffset+i,16);
  const type=view.getUint8(0),additional=view.getUint8(1),options=view.getUint8(2);
  check(additional===0&&options===0,'Only single-entry, option-free SD entries are admitted');
  const serviceId=view.getUint32(4),instanceId=view.getUint32(8),field=view.getUint32(12);
  if(type===SD_ENTRY_TYPES.FIND_SERVICE)out.push(Object.freeze({type,serviceId,instanceId}));
  else if(type===SD_ENTRY_TYPES.OFFER_SERVICE)out.push(Object.freeze({type,serviceId,instanceId,ttlNs:field}));
  else if(type===SD_ENTRY_TYPES.STOP_OFFER_SERVICE)out.push(Object.freeze({type,serviceId,instanceId}));
  else if(type===SD_ENTRY_TYPES.SUBSCRIBE_EVENTGROUP||type===SD_ENTRY_TYPES.EVENTGROUP_ACK)
   out.push(Object.freeze({type,serviceId,instanceId,eventgroupId:field&0xffff}));
  else throw new TypeError('Unsupported SD entry type in payload: '+type);
 }
 return out;
}

// ---------------------------------------------------------------------------
// Generic service discovery beyond SOME/IP-SD (mission §27, S27-07): a bounded
// DNS-SD-style instance registry (service type / instance name / host / port /
// bounded TXT records) over deterministic in-process queues. No sockets, no
// multicast, no mDNS wire conformance claim: this is the discovery *shape*
// (register -> browse -> resolve -> retire) modelled for the virtual fabric.
// ---------------------------------------------------------------------------
export const SD_REGISTRY_LIMITS=Object.freeze({TYPES:64,INSTANCES_PER_TYPE:64,TXT_BYTES:1300,NAME:128});

export function createGenericSdRegistry({nodes}){
 check(Array.isArray(nodes)&&nodes.length>=1&&nodes.length<=32&&nodes.every(n=>txt(n))&&new Set(nodes).size===nodes.length,'Invalid node population');
 const types=new Map(); // serviceType -> Map(instanceName -> record)
 const log=[];let sequence=0;
 const checkType=t=>check(txt(t,SD_REGISTRY_LIMITS.NAME)&&/^[a-z][a-z0-9-]{0,62}(_tcp|_udp|)_$/.test(t),'Invalid service type (bounded DNS-SD-style label)');
 function registerInstance({nodeId,serviceType,instanceName,host='127.0.0.1',port=0,txtRecords=[]}){
  check(nodes.includes(nodeId),'Unknown registering node');
  checkType(serviceType);
  check(txt(instanceName,SD_REGISTRY_LIMITS.NAME),'Invalid instance name');
  check(txt(host,255)&&Number.isSafeInteger(port)&&port>=0&&port<=65535,'Invalid host or port');
  check(Array.isArray(txtRecords)&&txtRecords.length<=16&&txtRecords.every(r=>txt(r,255)),'Invalid TXT records');
  if(!types.has(serviceType))types.set(serviceType,new Map());
  const bucket=types.get(serviceType);
  check(!bucket.has(instanceName),'Instance already registered under this type');
  check(bucket.size<SD_REGISTRY_LIMITS.INSTANCES_PER_TYPE,'Instance capacity exceeded for this type');
  const record=Object.freeze({schema:'zarc-studio.generic-sd-instance/1',interpretation:'simulated DNS-SD-style registration; no mDNS wire claim',
   serviceType,instanceName,nodeId,host,port,txtRecords:copy(txtRecords),ttlNs:0,active:true});
  bucket.set(instanceName,record);
  log.push(Object.freeze({schema:'zarc-studio.generic-sd-event/1',interpretation:'simulated service registration',sequence:sequence++,nodeId,kind:'register',serviceType,instanceName}));
  return record;
 }
 function browse({serviceType}){
  checkType(serviceType);
  const bucket=types.get(serviceType);
  const instances=bucket?[...bucket.values()].filter(r=>r.active).sort((a,b)=>a.instanceName<b.instanceName?-1:a.instanceName>b.instanceName?1:0):[];
  log.push(Object.freeze({schema:'zarc-studio.generic-sd-event/1',interpretation:'simulated service browse',sequence:sequence++,kind:'browse',serviceType,count:instances.length}));
  return Object.freeze({schema:'zarc-studio.generic-sd-browse/1',interpretation:'simulated deterministic browse result; sorted by instance name',
   serviceType,count:instances.length,instances:copy(instances)});
 }
 function resolveInstance({serviceType,instanceName}){
  checkType(serviceType);
  check(txt(instanceName,SD_REGISTRY_LIMITS.NAME),'Invalid instance name');
  const record=types.get(serviceType)?.get(instanceName);
  check(record&&record.active,'Instance not registered or retired');
  log.push(Object.freeze({schema:'zarc-studio.generic-sd-event/1',interpretation:'simulated instance resolve',sequence:sequence++,kind:'resolve',serviceType,instanceName}));
  return record;
 }
 function retireInstance({nodeId,serviceType,instanceName}){
  check(nodes.includes(nodeId),'Unknown retiring node');
  checkType(serviceType);
  const record=types.get(serviceType)?.get(instanceName);
  check(record,'Instance not registered');
  check(record.nodeId===nodeId,'Only the registering node retires its instance');
  types.get(serviceType).set(instanceName,{...record,active:false});
  log.push(Object.freeze({schema:'zarc-studio.generic-sd-event/1',interpretation:'simulated instance retirement',sequence:sequence++,nodeId,kind:'retire',serviceType,instanceName}));
  return Object.freeze({schema:'zarc-studio.generic-sd-retire/1',interpretation:'simulated instance retirement; browse no longer lists it',serviceType,instanceName,active:false});
 }
 return Object.freeze({
  nodes:[...nodes],registerInstance,browse,resolveInstance,retireInstance,
  log:()=>copy(log),
  describe:()=>Object.freeze({schema:'zarc-studio.generic-sd-registry/1',interpretation:'simulated in-process generic SD registry; no external traffic',
   types:copy([...types.keys()].sort().map(serviceType=>({serviceType,instances:copy([...types.get(serviceType).values()].sort((a,b)=>a.instanceName<b.instanceName?-1:1).map(({instanceName,nodeId,host,port,active})=>({instanceName,nodeId,host,port,active})))})))}),
 });
}

// In-process SOME/IP fabric: service registration, discovery, subscription and
// RPC/event exchange over deterministic loopback queues. Every exchange is
// recorded with simulated basis labels.
export function createSomeIpFabric({nodes}){
 check(Array.isArray(nodes)&&nodes.length>=1&&nodes.length<=32&&nodes.every(n=>txt(n))&&new Set(nodes).size===nodes.length,'Invalid node population');
 const services=new Map(); // serviceId -> {node, instanceId, interfaceVersion, methods:Set, eventgroups:Set, subscribers:Set}
 const log=[];let sequence=0;
 function offerService({nodeId,serviceId,instanceId=0x0001,interfaceVersion=0,methods=[],eventgroups=[],ttlNs=0}){
  check(nodes.includes(nodeId),'Unknown offering node');
  check(u32(serviceId)&&u32(instanceId),'Invalid service identity');
  check(!services.has(serviceId),'Service already offered');
  check(Array.isArray(methods)&&methods.every(u16)&&Array.isArray(eventgroups)&&eventgroups.every(u16),'Invalid service surface');
  services.set(serviceId,{nodeId,instanceId,interfaceVersion,methods:new Set(methods),eventgroups:new Set(eventgroups),subscribers:new Set()});
  log.push(Object.freeze({schema:'zarc-studio.virtual-someip-event/1',interpretation:'simulated service offer',sequence:sequence++,nodeId,kind:'offer',serviceId,instanceId,interfaceVersion}));
 }
 function findService({nodeId,serviceId,instanceId=0xffffffff}){
  check(nodes.includes(nodeId),'Unknown discovering node');
  const entry=Object.freeze({type:SD_ENTRY_TYPES.FIND_SERVICE,serviceId,instanceId});
  log.push(Object.freeze({schema:'zarc-studio.virtual-someip-event/1',interpretation:'simulated service find',sequence:sequence++,nodeId,kind:'find',serviceId,instanceId}));
  const offered=services.get(serviceId);
  if(!offered)return Object.freeze({found:false,entries:encodeSdEntries([entry]),offers:[]});
  const offer=Object.freeze({type:SD_ENTRY_TYPES.OFFER_SERVICE,serviceId,instanceId:offered.instanceId,ttlNs:0});
  log.push(Object.freeze({schema:'zarc-studio.virtual-someip-event/1',interpretation:'simulated service offer reply',sequence:sequence++,nodeId:offered.nodeId,kind:'offer-reply',serviceId,instanceId:offered.instanceId}));
  return Object.freeze({found:true,entries:encodeSdEntries([entry]),offers:[offer]});
 }
 function subscribeEventgroup({nodeId,serviceId,eventgroupId}){
  check(nodes.includes(nodeId),'Unknown subscriber');
  const offered=services.get(serviceId);
  check(offered&&offered.eventgroups.has(eventgroupId),'Unknown service or eventgroup');
  offered.subscribers.add(nodeId);
  const ack=Object.freeze({type:SD_ENTRY_TYPES.EVENTGROUP_ACK,serviceId,instanceId:offered.instanceId,eventgroupId});
  log.push(Object.freeze({schema:'zarc-studio.virtual-someip-event/1',interpretation:'simulated eventgroup subscription',sequence:sequence++,nodeId,kind:'subscribe',serviceId,eventgroupId}));
  return Object.freeze({acked:true,entries:encodeSdEntries([ack])});
 }
 function callMethod({nodeId,serviceId,methodId,interfaceVersion,payload=null,sessionId=0}){
  check(nodes.includes(nodeId),'Unknown caller');
  const offered=services.get(serviceId);
  check(offered&&offered.methods.has(methodId),'Unknown service or method');
  check(interfaceVersion===offered.interfaceVersion,'Interface version mismatch; implicit conversion forbidden');
  const request=encodeSomeIpMessage({serviceId,methodId,payload,messageType:MESSAGE_TYPES.REQUEST,sessionId});
  log.push(Object.freeze({schema:'zarc-studio.virtual-someip-event/1',interpretation:'simulated RPC request',sequence:sequence++,nodeId,kind:'request',serviceId,methodId}));
  // Virtual echo response: the declared payload is returned with a documented
  // zero return code. No service logic is executed.
  const response=encodeSomeIpMessage({serviceId,methodId,payload,messageType:MESSAGE_TYPES.RESPONSE,returnCode:0,sessionId});
  log.push(Object.freeze({schema:'zarc-studio.virtual-someip-event/1',interpretation:'simulated echo RPC response',sequence:sequence++,nodeId:offered.nodeId,kind:'response',serviceId,methodId,returnCode:0}));
  return Object.freeze({schema:'zarc-studio.virtual-someip-rpc/1',interpretation:'simulated in-process RPC exchange; echo semantics only',
   request:copy(Array.from(request)),response:copy(Array.from(response)),decodedResponse:decodeSomeIpMessage(response)});
 }
 function publishEvent({nodeId,serviceId,eventgroupId,payload}){
  check(nodes.includes(nodeId),'Unknown publisher');
  const offered=services.get(serviceId);
  check(offered&&offered.eventgroups.has(eventgroupId),'Unknown service or eventgroup');
  const message=encodeSomeIpMessage({serviceId,methodId:eventgroupId,payload,messageType:MESSAGE_TYPES.NOTIFICATION});
  const delivered=[...offered.subscribers].sort();
  log.push(Object.freeze({schema:'zarc-studio.virtual-someip-event/1',interpretation:'simulated event publication',sequence:sequence++,nodeId,kind:'event',serviceId,eventgroupId,delivered}));
  return Object.freeze({schema:'zarc-studio.virtual-someip-event-message/1',interpretation:'simulated event delivery to declared subscribers',
   message:copy(Array.from(message)),decoded:decodeSomeIpMessage(message),delivered});
 }
 return Object.freeze({
  nodes:[...nodes],offerService,findService,subscribeEventgroup,callMethod,publishEvent,
  log:()=>copy(log),
  describe:()=>Object.freeze({schema:'zarc-studio.virtual-someip-fabric/1',interpretation:'simulated in-process SOME/IP fabric; no external traffic',
   services:[...services.entries()].map(([serviceId,s])=>({serviceId,nodeId:s.nodeId,instanceId:s.instanceId,interfaceVersion:s.interfaceVersion,
    methods:[...s.methods].sort((a,b)=>a-b),eventgroups:[...s.eventgroups].sort((a,b)=>a-b),subscribers:[...s.subscribers].sort()}))}),
 });
}