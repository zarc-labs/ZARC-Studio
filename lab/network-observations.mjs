/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Protocol-neutral, offline observation adapter. No sockets or physical bus API.
import {MeasurementSession, importMeasurementJSON, exportMeasurementJSON, exportMeasurementCSV, QUALITY} from './measurement.mjs';
import {parseDbcProfile} from './dbc-profile.mjs';

const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const fields=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(x,max=96)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const domain=x=>text(x)&&/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(x);
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const copy=x=>JSON.parse(JSON.stringify(x));
const key=(channel,clockDomain)=>JSON.stringify([channel,clockDomain]);
const MAX_CHANNELS=64;

export function createCommunicationChannels(channels){
 check(Array.isArray(channels)&&channels.length>=1&&channels.length<=MAX_CHANNELS,'Invalid channel count');
 const seen=new Set();
 return channels.map(c=>{
  check(fields(c,['channel','clockDomain'])&&text(c.channel)&&domain(c.clockDomain),'Invalid channel declaration');
  const k=key(c.channel,c.clockDomain);
  check(!seen.has(k),'Duplicate channel and clock domain');seen.add(k);
  return copy(c);
 });
}

// Fixed offline source. Selection is explicit; unconfigured observations remain
// counted and the original recording is never modified or silently rewritten.
export function openRecordedCommunication(record,channels){
 const r=importMeasurementJSON(exportMeasurementJSON(record));
 check(['synthetic','recorded'].includes(r.identity.mode),'Offline adapter accepts synthetic or recorded identity only');
 const config=createCommunicationChannels(channels);
 const groups=new Map(config.map(c=>[key(c.channel,c.clockDomain),[]]));
 let unconfigured=0,observed=0;
 for(const e of r.events){
  if(e.type==='signal'||e.payload.kind!=='communication')continue;
  observed++;
  const group=groups.get(key(e.payload.channel,e.timestamp.clockDomain));
  if(group)group.push(e);else unconfigured++;
 }
 const retention={capacity:r.capacity,retained:r.events.length,dropped:r.dropped,droppedSignals:r.droppedSignals,firstSequence:r.events[0]?.sequence??null,lastSequence:r.events.at(-1)?.sequence??null};
 const describe=()=>copy({schema:'zarc-studio.communication-adapter/1',access:'offline-read-only',identity:r.identity,provenance:r.provenance,retention,observedEvents:observed,unconfiguredEvents:unconfigured,channels:config.map(c=>({...c,observations:groups.get(key(c.channel,c.clockDomain)).length}))});
 function read(channel,clockDomain,position=0,count=100){
  check(text(channel)&&domain(clockDomain),'Invalid channel selection');
  const events=groups.get(key(channel,clockDomain));
  check(events!==undefined,'Channel and clock domain not declared');
  check(integer(position)&&position<=events.length&&integer(count)&&count>=1&&count<=1000,'Invalid retained channel window');
  const nextPosition=Math.min(position+count,events.length);
  return copy({schema:'zarc-studio.communication-window/1',identity:r.identity,provenance:r.provenance,channel,clockDomain,retention,position,nextPosition,complete:nextPosition===events.length,events:events.slice(position,nextPosition)});
 }
 // Count declared observation quality, not protocol errors or inferred wire loss.
 function qualityReport(){
  const rows=config.map(c=>{
   const events=groups.get(key(c.channel,c.clockDomain));
   const quality=Object.fromEntries(QUALITY.map(q=>[q,0]));
   for(const e of events)quality[e.payload.quality]++;
   return {...c,observations:events.length,quality,firstTimeMs:events[0]?.timestamp.timeMs??null,lastTimeMs:events.at(-1)?.timestamp.timeMs??null};
  });
  return copy({schema:'zarc-studio.communication-quality/1',interpretation:'retained observation quality only; not wire errors or network loss',
   identity:r.identity,provenance:r.provenance,retention,observedEvents:observed,unconfiguredEvents:unconfigured,channels:rows,
   busLoad:{status:'unavailable',reason:'No admitted wire duration or link-rate evidence'},clockSynchronization:{status:'unknown',reason:'No admitted clock mapping evidence'}});
 }
 // Export the entire admitted record, not a renumbered filtered subset.
 function exportRecording(format){
  check(format==='json'||format==='csv','Unsupported recording export format');
  return format==='json'?exportMeasurementJSON(r):exportMeasurementCSV(r);
 }
 return Object.freeze({describe,read,qualityReport,exportRecording});
}

// Local fixture producer for isolated simulation, not a bus simulator or sender.
// Input observations use the existing measurement session admission and clocks.
export function createVirtualCommunication({identity,provenance,channels,capacity=1200}){
 check(identity?.mode==='synthetic','Virtual observations require synthetic identity');
 const config=createCommunicationChannels(channels);
 const allowed=new Set(config.map(c=>key(c.channel,c.clockDomain)));
 const session=new MeasurementSession({identity,provenance,catalog:[],capacity});
 const who=session.export().identity;
 let sequence=0;
 function observe(row){
  check(fields(row,['channel','clockDomain','timeMs','sourceId','sender','receiver','eventId','quality','label']),'Invalid virtual observation fields');
  check(text(row.channel)&&domain(row.clockDomain)&&allowed.has(key(row.channel,row.clockDomain))&&integer(row.timeMs)&&QUALITY.includes(row.quality),'Invalid virtual observation channel, time or quality');
  session.append({version:1,identity:who,sequence,timestamp:{clockDomain:row.clockDomain,timeMs:row.timeMs},type:'diagnostic',payload:{schema:'zarc-studio.observed-event/1',kind:'communication',sourceId:row.sourceId,eventId:row.eventId,quality:row.quality,sender:row.sender,receiver:row.receiver,channel:row.channel,label:row.label}});
  sequence++;
 }
 return Object.freeze({observe,recording:()=>session.export(),open:()=>openRecordedCommunication(session.export(),config)});
}

// Metadata-only subset for offline Classical CAN and CAN FD data observations.
// No bytes, wire-frame construction, traffic acquisition or transmit operation.
// The caller supplies declared metadata; a valid shape is not protocol evidence.
const FD_LENGTHS=Object.freeze([0,1,2,3,4,5,6,7,8,12,16,20,24,32,48,64]);
export function validateCanDataFrameMetadata(frame){
 check(fields(frame,['schema','protocol','identifierFormat','identifier','payloadLength','bitRateSwitch']),'Invalid CAN data metadata fields');
 check(frame.schema==='zarc-studio.can-data-metadata/1'&&['classical-can','can-fd'].includes(frame.protocol),'Unsupported CAN metadata protocol');
 check(['standard','extended'].includes(frame.identifierFormat)&&integer(frame.identifier)&&frame.identifier<=(frame.identifierFormat==='standard'?0x7ff:0x1fffffff),'Invalid CAN identifier');
 check(typeof frame.bitRateSwitch==='boolean'&&integer(frame.payloadLength),'Invalid CAN metadata length or flag');
 if(frame.protocol==='classical-can'){
  check(frame.payloadLength<=8&&!frame.bitRateSwitch,'Invalid Classical CAN data metadata');
 }else{
  check(FD_LENGTHS.includes(frame.payloadLength),'Invalid CAN FD data length');
 }
 return copy(frame);
}

// Explicit synthetic byte-aligned fixture definitions. No proprietary database
// inference, physical capture, frame construction or network access.
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const DB_SCHEMA='zarc-studio.synthetic-message-database/1';
export function createSyntheticMessageDatabase(database){
 check(fields(database,['schema','messages'])&&database.schema===DB_SCHEMA&&Array.isArray(database.messages)&&database.messages.length>=1&&database.messages.length<=128,'Invalid synthetic message database');
 const messages=new Map();
 for(const m of database.messages){
  check(fields(m,['id','length','signals'])&&text(m.id)&&integer(m.length)&&m.length>=1&&m.length<=64&&Array.isArray(m.signals)&&m.signals.length>=1&&m.signals.length<=64,'Invalid synthetic message definition');
  check(!messages.has(m.id),'Duplicate message ID');
  const ids=new Set(),occupied=new Set();
  for(const s of m.signals){
   check(fields(s,['id','offset','width','byteOrder','signed','scale','bias','unit'])&&text(s.id)&&integer(s.offset)&&[1,2,4].includes(s.width)&&s.offset<=m.length-s.width&&['little','big'].includes(s.byteOrder)&&typeof s.signed==='boolean'&&finite(s.scale)&&s.scale!==0&&finite(s.bias)&&text(s.unit,100),'Invalid byte-aligned signal definition');
   check(!ids.has(s.id),'Duplicate signal ID');ids.add(s.id);
   for(let i=s.offset;i<s.offset+s.width;i++){check(!occupied.has(i),'Overlapping signal definitions');occupied.add(i);}
  }
  messages.set(m.id,copy(m));
 }
 return Object.freeze({
  describe:()=>({schema:DB_SCHEMA,messages:copy([...messages.values()])}),
  decode(messageId,bytes){
   check(text(messageId)&&messages.has(messageId),'Unknown synthetic message ID');
   const m=messages.get(messageId);
   check(Array.isArray(bytes)&&bytes.length===m.length&&Array.from(bytes).every(b=>integer(b)&&b<=255),'Invalid synthetic message bytes');
   const signals=m.signals.map(s=>{
    let raw=0;
    for(let i=0;i<s.width;i++)raw=raw*256+bytes[s.offset+(s.byteOrder==='big'?i:s.width-1-i)];
    if(s.signed&&raw>=2**(s.width*8-1))raw-=2**(s.width*8);
    const value=raw*s.scale+s.bias;
    check(finite(value),'Nonfinite decoded value');
    return {id:s.id,raw,value,unit:s.unit};
   });
   return {schema:'zarc-studio.synthetic-message-decoding/1',interpretation:'synthetic fixture only; declared definitions, not verified physical signal semantics',messageId,signals};
  }
 });
}

// Analyze explicit synthetic occupancy intervals, never estimate wire load
// from counts or inter-observation gaps. Intervals are half-open [start,end).
export function summarizeSyntheticOccupancy(input){
 check(fields(input,['schema','channel','clockDomain','startUs','endUs','complete','intervals'])&&input.schema==='zarc-studio.synthetic-occupancy/1'&&text(input.channel)&&domain(input.clockDomain)&&integer(input.startUs)&&integer(input.endUs)&&input.endUs>input.startUs&&typeof input.complete==='boolean'&&Array.isArray(input.intervals)&&input.intervals.length<=10000,'Invalid synthetic occupancy input');
 const sorted=Array.from(input.intervals,i=>{
  check(fields(i,['startUs','endUs'])&&integer(i.startUs)&&integer(i.endUs)&&i.startUs>=input.startUs&&i.endUs<=input.endUs&&i.startUs<i.endUs,'Invalid occupancy interval');
  return copy(i);
 }).sort((a,b)=>a.startUs-b.startUs||a.endUs-b.endUs);
 let busyUs=0,from=null,to=null;
 for(const i of sorted){
  if(from===null){from=i.startUs;to=i.endUs;}
  else if(i.startUs<=to)to=Math.max(to,i.endUs);
  else{busyUs+=to-from;from=i.startUs;to=i.endUs;}
 }
 if(from!==null)busyUs+=to-from;
 const durationUs=input.endUs-input.startUs;
 return {schema:'zarc-studio.synthetic-occupancy-summary/1',interpretation:'declared synthetic occupancy; no physical bus-load inference',channel:input.channel,clockDomain:input.clockDomain,startUs:input.startUs,endUs:input.endUs,durationUs,observedBusyUs:busyUs,intervalCount:sorted.length,complete:input.complete,utilization:input.complete?busyUs/durationUs:null,lowerBound:busyUs/durationUs};
}

// Model only a declared synthetic topology; no route computation, forwarding
// policy, physical endpoint discovery or communication side effects.
export function validateSyntheticTopology(topology){
 check(fields(topology,['schema','nodes','links','gateways'])&&topology.schema==='zarc-studio.synthetic-topology/1'&&Array.isArray(topology.nodes)&&topology.nodes.length>=1&&topology.nodes.length<=128&&Array.isArray(topology.links)&&topology.links.length<=128&&Array.isArray(topology.gateways)&&topology.gateways.length<=128,'Invalid synthetic topology');
 const nodes=new Set(),links=new Map(),gateways=new Set();
 for(const n of topology.nodes){check(text(n)&&!nodes.has(n),'Invalid or duplicate node');nodes.add(n);}
 for(const l of topology.links){
  check(fields(l,['id','members'])&&text(l.id)&&!links.has(l.id)&&Array.isArray(l.members)&&l.members.length>=2&&l.members.length<=128,'Invalid or duplicate synthetic link');
  const members=new Set();
  for(const n of l.members){check(nodes.has(n)&&!members.has(n),'Unknown or duplicate link member');members.add(n);}
  links.set(l.id,members);
 }
 for(const g of topology.gateways){
  check(fields(g,['node','links'])&&nodes.has(g.node)&&!gateways.has(g.node)&&Array.isArray(g.links)&&g.links.length>=2&&g.links.length<=128,'Invalid or duplicate gateway declaration');
  const declared=new Set();
  for(const id of g.links){check(links.has(id)&&links.get(id).has(g.node)&&!declared.has(id),'Unknown, disconnected or duplicate gateway link');declared.add(id);}
  gateways.add(g.node);
 }
 return copy(topology);
}

// Reproduce caller-supplied synthetic observations in their original order.
// Reject entire fixture if any observation is invalid; no partial result.
export function recordSyntheticScenario({identity,provenance,channels,observations,capacity=1200}){
 check(Array.isArray(observations)&&observations.length<=10000,'Invalid synthetic observation count');
 const v=createVirtualCommunication({identity,provenance,channels,capacity});
 for(const row of observations)v.observe(row);
 return v.recording();
}

const SERVICE_SCHEMA='zarc-studio.synthetic-service-interface/1';
function normalizeSyntheticInterface(contract){
 check(fields(contract,['schema','id','version','operations'])&&contract.schema===SERVICE_SCHEMA&&text(contract.id)&&integer(contract.version)&&contract.version>=1&&Array.isArray(contract.operations)&&contract.operations.length<=128,'Invalid synthetic service interface');
 const operations=new Map();
 for(const op of contract.operations){
  check(fields(op,['id','input','output'])&&text(op.id)&&!operations.has(op.id),'Invalid or duplicate operation');
  const normalizeFields=items=>{
   check(Array.isArray(items)&&items.length<=64,'Invalid interface field list');
   const ids=new Set();
   return Array.from(items,f=>{
    check(fields(f,['id','type','unit'])&&text(f.id)&&!ids.has(f.id)&&['integer','number','boolean','string'].includes(f.type)&&text(f.unit,100),'Invalid or duplicate interface field');
    ids.add(f.id);return copy(f);
   });
  };
  operations.set(op.id,{id:op.id,input:normalizeFields(op.input),output:normalizeFields(op.output)});
 }
 return {id:contract.id,version:contract.version,operations};
}

// Strict declarative compatibility only. Field order is significant; operation
// order is not. No protocol binding, service discovery or invocation.
export function compareSyntheticServiceInterfaces(expected,actual){
 const a=normalizeSyntheticInterface(expected),b=normalizeSyntheticInterface(actual),differences=[];
 if(a.id!==b.id)differences.push({kind:'interface-id'});
 if(a.version!==b.version)differences.push({kind:'interface-version'});
 const ids=[...new Set([...a.operations.keys(),...b.operations.keys()])].sort();
 for(const id of ids){
  const x=a.operations.get(id),y=b.operations.get(id);
  if(!x||!y){differences.push({kind:x?'missing-operation':'unexpected-operation',operation:id});continue;}
  for(const direction of ['input','output']){
   const left=x[direction],right=y[direction];
   if(left.length!==right.length||left.some((f,i)=>f.id!==right[i]?.id||f.type!==right[i]?.type||f.unit!==right[i]?.unit))differences.push({kind:'field-contract-mismatch',operation:id,direction});
  }
 }
 return {schema:'zarc-studio.synthetic-service-comparison/1',interpretation:'strict declared fixture contract only; no runtime or wire compatibility claim',compatible:differences.length===0,differences};
}

// Decode caller-supplied bytes with an admitted little-endian DBC profile.
// Per the Vector/CANdb++ DBC text convention the byte-order flag is @1 = Intel
// (little-endian) and @0 = Motorola (big-endian); only the parser's @1 (intel)
// signals are representable here, so Motorola/@0, multiplexed and attributed
// records never reach this decoder. Declared metadata over caller bytes only:
// no wire timing, protocol conformance or physical semantics.
export function decodeDbcMessage(profileText,messageId,bytes){
 const profile=parseDbcProfile(profileText);
 check(Number.isSafeInteger(messageId)&&messageId>=0&&messageId<=0x1fffffff,'Invalid DBC message identifier');
 check(Array.isArray(bytes)&&bytes.length>=1&&bytes.length<=8&&bytes.every(b=>integer(b)&&b<=255),'Invalid DBC message bytes');
 const message=profile.messages.find(m=>m.id===messageId);
 check(message!==undefined,'Unknown DBC message identifier');
 check(bytes.length===message.dlc,'DBC byte length does not match the declared message DLC');
 const signals=message.signals.map(s=>{
  let raw=0;
  for(let i=0;i<s.length;i++){
   const position=s.start+i;
   raw+=((bytes[position>>3]>>(position&7))&1)*2**i;
  }
  if(s.signed&&raw>=2**(s.length-1))raw-=2**s.length;
  const value=raw*s.factor+s.offset;
  check(finite(value),'Nonfinite decoded DBC value');
  return {name:s.name,raw,value,signed:s.signed,min:s.min,max:s.max,unit:s.unit};
 });
 return copy({schema:'zarc-studio.dbc-message-decoding/1',interpretation:'declared little-endian DBC metadata over caller-supplied fixture bytes; no physical signal semantics, wire timing or protocol conformance claimed',messageId,dlc:message.dlc,signals});
}

// Deterministic structural view of a declared synthetic topology. Ordering is
// derived only from declared identifiers; no routing, reachability, physical
// connectivity or endpoint discovery is computed or implied.
export function buildSyntheticTopologyView(topology){
 const t=validateSyntheticTopology(topology);
 const adjacency=new Map(t.nodes.map(n=>[n,[]]));
 for(const l of t.links)for(const n of l.members)adjacency.get(n).push(l.id);
 const gateways=new Map(t.gateways.map(g=>[g.node,[...g.links].sort()]));
 const connected=new Set(t.links.flatMap(l=>l.members));
 return copy({schema:'zarc-studio.synthetic-topology-view/1',interpretation:'declared synthetic topology structure only; deterministic identifier ordering; no routing, reachability or physical connectivity inference',
  nodeCount:t.nodes.length,linkCount:t.links.length,
  nodes:[...t.nodes].sort(),
  links:t.links.map(l=>({id:l.id,memberCount:l.members.length,members:[...l.members].sort()})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),
  adjacency:[...t.nodes].sort().map(n=>({node:n,links:adjacency.get(n).sort()})),
  gatewayNodes:[...gateways.keys()].sort(),
  gatewayLinks:[...gateways.entries()].map(([node,links])=>({node,links})).sort((a,b)=>a.node<b.node?-1:a.node>b.node?1:0),
  isolatedNodes:t.nodes.filter(n=>!connected.has(n)).sort()});
}

// Read-only software boundary declaration for a future physical adapter. The
// declaration is a frozen, offline descriptor: it admits no endpoint, transport,
// transmit or write operation, and physical compatibility is never claimed.
const ADAPTER_CAPABILITIES=Object.freeze(['observe','record','decode-metadata','inspect-history','export-metadata']);
export function declareReadOnlyAdapterBoundary(declaration){
 check(fields(declaration,['schema','adapterId','interface','capabilities','declaredFor'])&&declaration.schema==='zarc-studio.physical-adapter-boundary/1'&&domain(declaration.adapterId)&&declaration.interface==='read-only-observation'&&text(declaration.declaredFor,128),'Invalid physical adapter boundary declaration');
 check(Array.isArray(declaration.capabilities)&&declaration.capabilities.length>=1&&declaration.capabilities.length<=16&&new Set(declaration.capabilities).size===declaration.capabilities.length&&declaration.capabilities.every(c=>ADAPTER_CAPABILITIES.includes(c)),'Invalid or duplicate adapter capability; write, transmit or transport capabilities are not admissible');
 return Object.freeze({schema:'zarc-studio.physical-adapter-boundary/1',adapterId:declaration.adapterId,interface:'read-only-observation',capabilities:Object.freeze(copy(declaration.capabilities)),declaredFor:declaration.declaredFor,physicalCompatibility:'NOT CLAIMED',adapterCertification:'NOT CLAIMED',liveAccess:false,transmitAuthority:false,writeAuthority:false,endpoints:Object.freeze([]),acceptance:'NOT RUN',interpretation:'frozen offline boundary descriptor for future virtual verification; no physical adapter is represented, compatible or certified'});
}

/* Mission S47-12: automatic reconnection/recovery flow for runtime
   disconnections. Detection already exists; this adds the bounded automatic
   recovery state machine on a caller-supplied virtual clock: every transition
   is recorded, backoff is deterministic and bounded, exhausted attempts end in
   a loud 'failed' state — never a silent drop. Pure model: no sockets, no
   physical bus behaviour, labelled as modelled. */
export const RECONNECTION_LIMITS=Object.freeze({maxAttempts:8,baseBackoffMs:600000,backoffFactor:16,maxBackoffMs:600000,maxHistory:64});
export function createReconnectionController({connectionId,maxAttempts=5,baseBackoffMs=100,backoffFactor=2,maxBackoffMs=30000,historyLimit=32}={}){
 check(text(connectionId),'Invalid connection id');
 check(integer(maxAttempts)&&maxAttempts>=1&&maxAttempts<=RECONNECTION_LIMITS.maxAttempts,'Invalid attempt budget');
 check(integer(baseBackoffMs)&&baseBackoffMs>=1&&baseBackoffMs<=RECONNECTION_LIMITS.baseBackoffMs,'Invalid base backoff');
 check(Number.isSafeInteger(backoffFactor)&&backoffFactor>=1&&backoffFactor<=RECONNECTION_LIMITS.backoffFactor,'Invalid backoff factor');
 check(integer(maxBackoffMs)&&maxBackoffMs>=baseBackoffMs&&maxBackoffMs<=RECONNECTION_LIMITS.maxBackoffMs,'Invalid backoff ceiling');
 check(integer(historyLimit)&&historyLimit>=1&&historyLimit<=RECONNECTION_LIMITS.maxHistory,'Invalid history budget');
 let state='connected',attempts=0,backoffMs=baseBackoffMs,nextAttemptAt=null,seq=0;
 const history=[];
 const transition=(action,to,detail=null)=>{
  history.push({seq:++seq,action,from:state,to,detail});
  if(history.length>historyLimit)history.shift();
  state=to;
 };
 const virtualAt=x=>{check(integer(x),'Invalid virtual time');return x;};
 const snapshot=()=>Object.freeze({connectionId,state,attempts,maxAttempts,backoffMs,nextAttemptAt,
  history:Object.freeze(copy(history)),basis:'modelled-virtual-clock',measuredHere:false});
 return Object.freeze({
  connectionId,
  detectDisconnection(at,reason='disconnection detected'){
   virtualAt(at);
   check(state==='connected','Disconnection detected outside an established connection');
   attempts=0;backoffMs=baseBackoffMs;nextAttemptAt=null;
   transition('detect','disconnected',text(reason)?String(reason).slice(0,200):'disconnection detected');
   return snapshot();
  },
  scheduleReconnection(at){
   virtualAt(at);
   check(attempts<maxAttempts,'Attempt budget exhausted; controller is failed');
   check(state==='disconnected','Reconnection scheduled outside a disconnection');
   nextAttemptAt=at+backoffMs;
   transition('schedule','reconnecting','next attempt at '+nextAttemptAt+' (backoff '+backoffMs+'ms)');
   return snapshot();
  },
  completeReconnection(at){
   virtualAt(at);
   check(state==='reconnecting','Completion reported outside a reconnection');
   attempts+=1;
   transition('recovered','connected',null);
   nextAttemptAt=null;backoffMs=baseBackoffMs;
   return snapshot();
  },
  failReconnection(at){
   virtualAt(at);
   check(state==='reconnecting','Failure reported outside a reconnection');
   attempts+=1;
   if(attempts>=maxAttempts){
    transition('failed','failed','attempt budget exhausted after '+attempts+' attempts');
    nextAttemptAt=null;
   }else{
    backoffMs=Math.min(backoffMs*backoffFactor,maxBackoffMs);
    transition('backoff','disconnected','attempt '+attempts+' failed; next backoff '+backoffMs+'ms');
    nextAttemptAt=null;
   }
   return snapshot();
  },
  snapshot,
 });
}
