/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual in-process MQTT broker and client simulator. No network sockets;
// all message exchange is in-memory with deterministic ordering. Supports
// QoS 0 and QoS 1 (at-least-once) with retained messages and topic filters.
// Documented subset of MQTT 3.1.1/5.0 behaviour; no conformance claim.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// MQTT QoS levels (subset).
export const QOS=Object.freeze({AT_MOST_ONCE:0,AT_LEAST_ONCE:1,EXACTLY_ONCE:2});

// MQTT message types (subset).
export const MSG_TYPES=Object.freeze({
 CONNECT:1,CONNACK:2,PUBLISH:3,PUBACK:4,PUBREC:5,PUBREL:6,PUBCOMP:7,
 SUBSCRIBE:8,SUBACK:9,UNSUBSCRIBE:10,UNSUBACK:11,
 PINGREQ:12,PINGRESP:13,DISCONNECT:14});

// Topic filter matching per MQTT spec. '+' matches one level, '#' matches
// zero or more remaining levels.
export function topicMatches(filter,topic){
 check(txt(filter)&&txt(topic),'Invalid topic or filter');
 const filterParts=filter.split('/');
 const topicParts=topic.split('/');
 let fi=0,ti=0;
 while(fi<filterParts.length&&ti<topicParts.length){
  if(filterParts[fi]==='#'){
   return ti===topicParts.length-1||filterParts[fi]==='#'&&fi===filterParts.length-1;
  }
  if(filterParts[fi]!==topicParts[ti]&&filterParts[fi]!=='+'){
   return false;
  }
  fi++;ti++;
 }
 return fi===filterParts.length&&ti===topicParts.length;
}

// Create a virtual MQTT broker with in-process client management.
export function createVirtualBroker({brokerId='zarc-virtual-mqtt',retainMessages=true,maxRetained=100}){
 check(txt(brokerId),'Invalid broker ID');
 check(typeof retainMessages==='boolean','Invalid retain flag');
 check(Number.isSafeInteger(maxRetained)&&maxRetained>0,'Invalid max retained');

 const subscriptions=new Map(); // clientId -> [{filter,qos}]
 const retained=new Map(); // topic -> {payload,qos}
 const messageLog=[];
 const clientSessions=new Map(); // clientId -> connected
 let sequence=0;

 function connect(clientId){
  check(txt(clientId),'Invalid client ID');
  check(!clientSessions.has(clientId),`Client ${clientId} already connected`);
  clientSessions.set(clientId,true);
  messageLog.push(Object.freeze({schema:'zarc-studio.mqtt-event/1',interpretation:'simulated MQTT connect',
   sequence:sequence++,clientId,event:'CONNECT',
   connack:{returnCode:0,sessionPresent:false}}));
  return Object.freeze({schema:'zarc-studio.mqtt-connack/1',interpretation:'simulated MQTT CONNACK',
   clientId,returnCode:0,sessionPresent:false});
 }

 function disconnect(clientId){
  check(txt(clientId),'Invalid client ID');
  check(clientSessions.has(clientId),`Client ${clientId} not connected`);
  clientSessions.delete(clientId);
  // Remove subscriptions.
  subscriptions.delete(clientId);
  messageLog.push(Object.freeze({schema:'zarc-studio.mqtt-event/1',interpretation:'simulated MQTT disconnect',
   sequence:sequence++,clientId,event:'DISCONNECT'}));
  return Object.freeze({schema:'zarc-studio.mqtt-disconnect/1',interpretation:'simulated MQTT DISCONNECT',clientId});
 }

 function publish({topic,payload,qos=QOS.AT_MOST_ONCE,retain=false}){
  check(txt(topic),'Invalid topic');
  check(payload instanceof Uint8Array||typeof payload==='string','Invalid payload');
  check([QOS.AT_MOST_ONCE,QOS.AT_LEAST_ONCE].includes(qos),'Only QoS 0 and 1 supported');
  const payloadBytes=typeof payload==='string'?new TextEncoder().encode(payload):payload;

  // Store retained message.
  if(retain&&retainMessages){
   retained.set(topic,{payload:copy(Array.from(payloadBytes)),qos});
   if(retained.size>maxRetained){
    const firstKey=retained.keys().next().value;
    retained.delete(firstKey);
   }
  }

  // Deliver to matching subscribers.
  const delivered=[];
  for(const [clientId,subs] of subscriptions){
   if(!clientSessions.has(clientId)) continue;
   for(const sub of subs){
    if(topicMatches(sub.filter,topic)){
     delivered.push({clientId,topic,payload:copy(Array.from(payloadBytes)),qos});
    }
   }
  }

  messageLog.push(Object.freeze({schema:'zarc-studio.mqtt-event/1',interpretation:'simulated MQTT publish',
   sequence:sequence++,topic,qos,retain,deliveryCount:delivered.length}));

  return Object.freeze({schema:'zarc-studio.mqtt-publish/1',interpretation:'simulated MQTT publish',
   topic,qos,retain,delivered:copy(delivered)});
 }

 function subscribe({clientId,filter,qos=QOS.AT_MOST_ONCE}){
  check(txt(clientId),'Invalid client ID');
  check(txt(filter),'Invalid topic filter');
  check([QOS.AT_MOST_ONCE,QOS.AT_LEAST_ONCE].includes(qos),'Only QoS 0 and 1 supported');
  check(clientSessions.has(clientId),`Client ${clientId} not connected`);

  if(!subscriptions.has(clientId)) subscriptions.set(clientId,[]);
  const subs=subscriptions.get(clientId);
  // Replace existing subscription for same filter.
  const existing=subs.findIndex(s=>s.filter===filter);
  const sub={filter,qos};
  if(existing>=0) subs[existing]=sub;
  else subs.push(sub);

  // Deliver retained messages.
  const retainedDeliveries=[];
  for(const [retainedTopic,retainedMsg] of retained){
   if(topicMatches(filter,retainedTopic)){
    retainedDeliveries.push({topic:retainedTopic,payload:copy(retainedMsg.payload),qos:retainedMsg.qos,retain:true});
   }
  }

  messageLog.push(Object.freeze({schema:'zarc-studio.mqtt-event/1',interpretation:'simulated MQTT subscribe',
   sequence:sequence++,clientId,filter,qos,retainedDeliveries:retainedDeliveries.length}));

  return Object.freeze({schema:'zarc-studio.mqtt-suback/1',interpretation:'simulated MQTT SUBACK',
   clientId,filter,grantedQos:qos,retainedDeliveries:copy(retainedDeliveries)});
 }

 function unsubscribe({clientId,filter}){
  check(txt(clientId),'Invalid client ID');
  check(txt(filter),'Invalid topic filter');
  check(clientSessions.has(clientId),`Client ${clientId} not connected`);

  const subs=subscriptions.get(clientId)||[];
  const idx=subs.findIndex(s=>s.filter===filter);
  if(idx>=0) subs.splice(idx,1);

  messageLog.push(Object.freeze({schema:'zarc-studio.mqtt-event/1',interpretation:'simulated MQTT unsubscribe',
   sequence:sequence++,clientId,filter}));

  return Object.freeze({schema:'zarc-studio.mqtt-unsuback/1',interpretation:'simulated MQTT UNSUBACK',
   clientId,filter});
 }

 function getRetained(topic){
  check(txt(topic),'Invalid topic');
  const msg=retained.get(topic);
  return msg?Object.freeze({schema:'zarc-studio.mqtt-retained/1',interpretation:'simulated retained message',
   topic,payload:copy(msg.payload),qos:msg.qos}):null;
 }

 function listSubscriptions(){
  const result=[];
  for(const [clientId,subs] of subscriptions){
   result.push({clientId,subscriptions:copy(subs)});
  }
  return Object.freeze(result);
 }

 return Object.freeze({
  get brokerId(){return brokerId;},
  connect,disconnect,publish,subscribe,unsubscribe,
  getRetained,listSubscriptions,
  log:()=>copy(messageLog),
 });
}

/** Virtual MQTT client connected to a broker. */
export function createVirtualClient({broker,clientId}){
 check(broker&&typeof broker.connect==='function','Invalid broker');
 check(txt(clientId),'Invalid client ID');
 let connected=false;
 const received=[];

 function connect(){
  const result=broker.connect(clientId);
  connected=true;
  return result;
 }

 function disconnect(){
  check(connected,'Client not connected');
  const result=broker.disconnect(clientId);
  connected=false;
  return result;
 }

 function publish(topic,payload,qos=QOS.AT_MOST_ONCE,retain=false){
  check(connected,'Client not connected');
  return broker.publish({topic,payload,qos,retain});
 }

 function subscribe(filter,qos=QOS.AT_MOST_ONCE){
  check(connected,'Client not connected');
  const result=broker.subscribe({clientId,filter,qos});
  // Add retained deliveries to received queue.
  for(const d of result.retainedDeliveries){
   received.push({topic:d.topic,payload:new Uint8Array(d.payload),qos:d.qos,retain:d.retain});
  }
  return result;
 }

 function unsubscribe(filter){
  check(connected,'Client not connected');
  return broker.unsubscribe({clientId,filter});
 }

 function receive(){
  // In virtual mode, messages are delivered synchronously via subscribe.
  // This method drains the received queue.
  const out=[...received];
  received.length=0;
  return Object.freeze(out.map(m=>Object.freeze({schema:'zarc-studio.mqtt-message/1',
   interpretation:'simulated received MQTT message',
   topic:m.topic,payload:copy(Array.from(m.payload)),qos:m.qos,retain:m.retain||false})));
 }

 return Object.freeze({
  get clientId(){return clientId;},
  get connected(){return connected;},
  connect,disconnect,publish,subscribe,unsubscribe,receive,
 });
}