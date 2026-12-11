/* SPDX-License-Identifier: MIT */
// Protocol-neutral, offline observation adapter. No sockets or physical bus API.
import {MeasurementSession, importMeasurementJSON, exportMeasurementJSON, exportMeasurementCSV, QUALITY} from './measurement.mjs';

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
