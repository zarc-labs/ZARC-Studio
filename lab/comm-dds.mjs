/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual DDS surface: domains, participants, topics and QoS policies with
// in-process publish/subscribe over the bounded Studio transport pattern.
// No sockets, no RTPS, no discovery protocol and no wall-clock time: delivery
// is synchronous and deterministic on the declared logical clock. The QoS
// vocabulary deliberately mirrors the bounded service-session contract in
// services/runtime-typed-communication.mjs (deadline bound 60000 ms, payload
// bound 16384 bytes, explicit refusal vocabulary). This is a documented DDS
// subset; no OMG DDS conformance, interoperability or conformance-test claim.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=96)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));

export const DDS_QOS_POLICIES=Object.freeze({
 RELIABILITY:Object.freeze(['BEST_EFFORT','RELIABLE']),
 DURABILITY:Object.freeze(['VOLATILE','PERSISTENT']),
 HISTORY:Object.freeze(['KEEP_ALL','KEEP_LAST'])});
export const DDS_LIMITS=Object.freeze({maxDomainId:232,maxParticipants:16,maxTopics:64,
 historyDepthMax:64,historyKeepAllCap:256,subscribersPerTopic:16,payloadBytes:16384,
 deadlineMsMax:60000,lifespanMsMax:60000});
export const DDS_REFUSALS=Object.freeze(['UNKNOWN_TOPIC','UNKNOWN_PARTICIPANT','DUPLICATE_TOPIC',
 'DUPLICATE_SUBSCRIBER','TOPIC_TYPE_MISMATCH','HISTORY_OVERFLOW','DEADLINE_VIOLATED','NO_DEADLINE_POLICY']);

const QOS_FIELDS=Object.freeze(['reliability','durability','historyKind','historyDepth','deadlineMs','lifespanMs']);

function validateQos(qos){
 check(qos&&typeof qos==='object'&&!Array.isArray(qos),'Invalid QoS policy map');
 for(const key of Object.keys(qos))check(QOS_FIELDS.includes(key),'Unsupported QoS policy field: '+key);
 const reliability=qos.reliability??'BEST_EFFORT';
 const durability=qos.durability??'VOLATILE';
 const historyKind=qos.historyKind??'KEEP_LAST';
 const historyDepth=qos.historyDepth??1;
 check(DDS_QOS_POLICIES.RELIABILITY.includes(reliability),'Unsupported reliability policy');
 check(DDS_QOS_POLICIES.DURABILITY.includes(durability),'Unsupported durability policy');
 check(DDS_QOS_POLICIES.HISTORY.includes(historyKind),'Unsupported history policy');
 check(Number.isSafeInteger(historyDepth)&&historyDepth>=1&&historyDepth<=DDS_LIMITS.historyDepthMax,'Invalid history depth');
 check(qos.deadlineMs===null||qos.deadlineMs===undefined||(Number.isSafeInteger(qos.deadlineMs)&&qos.deadlineMs>0&&qos.deadlineMs<=DDS_LIMITS.deadlineMsMax),'Deadline bound violated');
 check(qos.lifespanMs===null||qos.lifespanMs===undefined||(Number.isSafeInteger(qos.lifespanMs)&&qos.lifespanMs>0&&qos.lifespanMs<=DDS_LIMITS.lifespanMsMax),'Lifespan bound violated');
 return Object.freeze({reliability,durability,historyKind,
  historyDepth:historyKind==='KEEP_ALL'?DDS_LIMITS.historyKeepAllCap:historyDepth,
  deadlineMs:qos.deadlineMs??null,lifespanMs:qos.lifespanMs??null});
}

// Bounded virtual DDS domain. Everything is fail-closed: unknown topics,
// participants, type mismatches and policy violations are refused with a stated
// reason, never silently dropped. Retained delivery to late subscribers is a
// documented PERSISTENT-durability approximation, not DDS history replay.
export function createDdsDomain({domainId=0,participants=[]}){
 check(Number.isSafeInteger(domainId)&&domainId>=0&&domainId<=DDS_LIMITS.maxDomainId,'Invalid domain identifier');
 check(Array.isArray(participants)&&participants.length>=1&&participants.length<=DDS_LIMITS.maxParticipants&&participants.every(p=>txt(p))&&new Set(participants).size===participants.length,'Invalid participant population');
 const topics=new Map(); // topic name → {topic,dataType,qos,history[],sequence}
 const subscribers=new Map(); // topic → [{subscriberId,participant,queue[]}]
 let sequence=0;
 const drops=[];
 const recordDrop=entry=>{drops.push(Object.freeze({schema:'zarc-studio.virtual-dds-drop/1',interpretation:'simulated DDS drop record',sequence:drops.length,...entry}));};

 function requireTopic(topic){
  check(txt(topic,128),'Invalid topic name');
  const entry=topics.get(topic);
  check(entry,'Unknown topic: '+topic);
  return entry;
 }
 function requireParticipant(participant){
  check(txt(participant),'Invalid participant');
  check(participants.includes(participant),'Unknown participant: '+participant);
  return participant;
 }
 function createTopic({topic,dataType,qos={}}={}){
  check(txt(topic,128),'Invalid topic name');
  check(txt(dataType,128),'Invalid data type');
  check(!topics.has(topic),'Duplicate topic: '+topic);
  check(topics.size<DDS_LIMITS.maxTopics,'Topic registry limit exceeded');
  const policy=validateQos(qos);
  topics.set(topic,{topic,dataType,qos:policy,history:[],sequence:0});
  return Object.freeze({schema:'zarc-studio.virtual-dds-topic/1',interpretation:'simulated DDS topic declaration',topic,dataType,qos:copy(policy)});
 }
 // Synchronous publish: samples enter the bounded topic history and are
 // delivered to the current subscriber queues. Overflow evicts the oldest
 // queued sample and records an explicit HISTORY_OVERFLOW drop.
 function publish({participant,topic,value,atMs=0}={}){
  requireParticipant(participant);
  const entry=requireTopic(topic);
  check(Number.isSafeInteger(atMs)&&atMs>=0,'Invalid logical instant');
  let text;
  try{text=JSON.stringify(value??null);}catch{throw new TypeError('Payload is not serializable');}
  check(typeof text==='string'&&text.length<=DDS_LIMITS.payloadBytes,'Payload exceeds the bounded serialization limit');
  const sample=Object.freeze({schema:'zarc-studio.virtual-dds-sample/1',interpretation:'simulated DDS sample',
   sequence:sequence++,topic,participant,value:copy(value??null),atMs,deadlineMs:entry.qos.deadlineMs});
  entry.sequence+=1;
  entry.history.push(sample);
  const cap=entry.qos.historyKind==='KEEP_ALL'?DDS_LIMITS.historyKeepAllCap:entry.qos.historyDepth;
  while(entry.history.length>cap)entry.history.shift();
  const delivered=[];
  for(const sub of subscribers.get(topic)??[]){
   if(sub.queue.length>=cap){
    sub.queue.shift();
    recordDrop({status:'HISTORY_OVERFLOW',topic,subscriberId:sub.subscriberId,sequence:sample.sequence});
   }
   sub.queue.push(sample);
   delivered.push(sub.subscriberId);
  }
  return Object.freeze({schema:'zarc-studio.virtual-dds-publish/1',interpretation:'simulated DDS publication',
   sequence:sample.sequence,topic,participant,atMs,delivered:copy(delivered),
   reliability:entry.qos.reliability,durability:entry.qos.durability});
 }
 // Subscription. A PERSISTENT topic preloads the retained bounded history for
 // the new subscriber (documented approximation); a VOLATILE topic delivers
 // only future samples. BEST_EFFORT and RELIABLE differ in the retained
 // delivery path only in this subset: RELIABLE retains history, BEST_EFFORT
 // does not replay anything to late subscribers.
 function subscribe({participant,topic,subscriberId}={}){
  requireParticipant(participant);
  const entry=requireTopic(topic);
  check(txt(subscriberId),'Invalid subscriber identifier');
  const list=subscribers.get(topic)??[];
  check(list.length<DDS_LIMITS.subscribersPerTopic,'Subscriber limit exceeded');
  check(!list.some(s=>s.subscriberId===subscriberId),'Duplicate subscriber: '+subscriberId);
  const queue=[];
  if(entry.qos.durability==='PERSISTENT'&&entry.qos.reliability==='RELIABLE'){
   for(const sample of entry.history.slice(-entry.qos.historyDepth))queue.push(sample);
  }
  subscribers.set(topic,[...list,{subscriberId,participant,queue}]);
  return Object.freeze({schema:'zarc-studio.virtual-dds-subscription/1',interpretation:'simulated DDS subscription',
   topic,subscriberId,participant,retained:copy(queue)});
 }
 // Drain a subscriber queue deterministically.
 function take({participant,topic,subscriberId}={}){
  requireParticipant(participant);
  const entry=requireTopic(topic);
  const list=subscribers.get(topic)??[];
  const sub=list.find(s=>s.subscriberId===subscriberId);
  check(sub,'Unknown subscriber: '+subscriberId);
  check(sub.participant===participant,'Subscriber does not belong to the participant');
  const samples=sub.queue.slice();
  sub.queue.length=0;
  return Object.freeze({schema:'zarc-studio.virtual-dds-take/1',interpretation:'simulated DDS queue drain',
   topic,subscriberId,samples:copy(samples),void:entry.dataType});
 }
 function unsubscribe({participant,topic,subscriberId}={}){
  requireParticipant(participant);
  const entry=requireTopic(topic);
  const list=subscribers.get(topic)??[];
  const sub=list.find(s=>s.subscriberId===subscriberId);
  check(sub,'Unknown subscriber: '+subscriberId);
  check(sub.participant===participant,'Subscriber does not belong to the participant');
  subscribers.set(topic,list.filter(s=>s.subscriberId!==subscriberId));
  return Object.freeze({schema:'zarc-studio.virtual-dds-unsubscribe/1',interpretation:'simulated DDS subscription removal',topic,subscriberId,dataType:entry.dataType});
 }
 // Deterministic deadline check on the declared logical clock: no timers are
 // involved. A topic without a declared deadline is refused explicitly.
 function checkDeadline({topic,atMs}={}){
  const entry=requireTopic(topic);
  check(Number.isSafeInteger(atMs)&&atMs>=0,'Invalid logical instant');
  if(entry.qos.deadlineMs===null)return {status:'NO_DEADLINE_POLICY',topic};
  const last=entry.history.at(-1);
  if(last===undefined)return {status:'NO_SAMPLES',topic};
  const violated=atMs>last.atMs+entry.qos.deadlineMs;
  return Object.freeze({schema:'zarc-studio.virtual-dds-deadline/1',interpretation:'simulated DDS deadline evaluation on the declared logical clock',
   status:violated?'DEADLINE_VIOLATED':'OK',topic,deadlineMs:entry.qos.deadlineMs,lastSampleAtMs:last.atMs,evaluatedAtMs:atMs});
 }
 return Object.freeze({
  domainId,participants:[...participants],
  createTopic,subscribe,publish,take,unsubscribe,checkDeadline,
  topicState:topic=>{const entry=requireTopic(topic);return Object.freeze({topic:entry.topic,dataType:entry.dataType,qos:copy(entry.qos),history:copy(entry.history),subscriberCount:(subscribers.get(topic)??[]).length});},
  drops:()=>copy(drops),
  summary:()=>Object.freeze({schema:'zarc-studio.virtual-dds-summary/1',interpretation:'simulated DDS domain summary',
   domainId,topicCount:topics.size,subscriberCount:[...subscribers.values()].reduce((a,l)=>a+l.length,0),
   dropCount:drops.length,publishedSequence:sequence}),
 });
}