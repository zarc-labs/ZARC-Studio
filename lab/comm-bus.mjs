/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Deterministic in-process virtual communication core. No sockets, no physical
// bus access, no wall-clock time. Every emitted artifact is tagged simulated.
// All timing uses integer nanoseconds so results are exactly reproducible.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const fields=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const txt=(x,max=96)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const ns=x=>Number.isSafeInteger(x)&&x>=0;
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// Bit timing requires the declared rate to divide one second into whole
// nanoseconds; the check is exact so every duration below is an integer.
export function bitsPerNanosecond(rateBps){
 check(Number.isSafeInteger(rateBps)&&rateBps>0&&rateBps<=100_000_000,'Invalid bit rate');
 check(1_000_000_000%rateBps===0,'Bit rate must divide 1e9 exactly into whole nanoseconds');
 return 1_000_000_000/rateBps;
}

// Documented frame-timing approximation for CAN/CAN FD (not ISO conformance):
// nominal field bits plus a deterministic stuffing approximation of one extra
// bit per four content bits. Arbitration is resolved separately by identifier
// priority (see createCanBus in can.mjs), never by this model.
export const CAN_STUFFING={contentDivision:4};
const FD_LENGTHS=[0,1,2,3,4,5,6,7,8,12,16,20,24,32,48,64];
export function canonicalFdLength(n){
 check(FD_LENGTHS.includes(n),'Invalid CAN FD canonical length');
 return n;
}
// Returns nominal bit-field layout. Arbitration phase covers SOF through the
// data length field; the data phase covers payload bits; the tail covers CRC,
// ACK, EOF and intermission. Stuffing approximation applies to the content.
export function canFrameBitLayout({protocol,idBits,dlcBytes,brs=false,fdDlcBytes=null}){
 check(['can','can-fd'].includes(protocol),'Unsupported CAN protocol');
 check([11,29].includes(idBits),'Invalid CAN identifier width');
 check(Number.isSafeInteger(dlcBytes)&&dlcBytes>=0&&dlcBytes<=(protocol==='can'?8:64),'Invalid DLC');
 if(protocol==='can-fd')canonicalFdLength(fdDlcBytes??dlcBytes);
 const contentBytes=protocol==='can'?dlcBytes:canonicalFdLength(fdDlcBytes??dlcBytes);
 const arbitrationBits=1+idBits+1+1+1+4; // SOF + ID + RTR + IDE + r0 + DLC field
 const dataBits=8*contentBytes;
 const tailBits=15+1+1+1+7+7; // CRC + CRC delimiter + ACK slot + ACK delimiter + EOF + IFS
 const stuffedContent=Math.ceil(dataBits/CAN_STUFFING.contentDivision);
 return Object.freeze({protocol,idBits,dlcBytes,contentBytes,arbitrationBits,dataBits,tailBits,stuffedContent,
  totalBits:arbitrationBits+dataBits+stuffedContent+tailBits});
}
// Two-phase duration: with bit-rate switching the arbitration phase and tail
// run at the arbitration rate while the data phase runs at the data rate.
export function canFrameDurationNs(layout,{arbitrationRateBps,dataRateBps=null}){
 const arbNs=bitsPerNanosecond(arbitrationRateBps);
 check(layout.protocol==='can'||dataRateBps!==null,'CAN FD requires a declared data-phase rate');
 const dataNs=layout.protocol==='can'?arbNs:bitsPerNanosecond(dataRateBps);
 return (layout.arbitrationBits*arbNs)+(layout.dataBits+layout.stuffedContent)*dataNs+layout.tailBits*arbNs;
}

// Deterministic synthetic clock. Time only ever moves forward and only by
// explicit caller-declared increments; nothing reads a system clock.
export function createSyntheticClock(startNs=0){
 check(ns(startNs),'Invalid clock start');
 let now=startNs;
 return Object.freeze({
  get nowNs(){return now;},
  advance(deltaNs){check(ns(deltaNs),'Invalid clock increment');now+=deltaNs;return now;},
  set(valueNs){check(ns(valueNs)&&valueNs>=now,'Clock must not move backwards');now=valueNs;return now;},
 });
}

// Message schedule admission. Periodic messages repeat from their offset;
// event messages fire only at declared trigger instants. Mixed schedules are
// one list containing both kinds. Nothing here transmits anything.
export function createMessageSchedule(messages,{maxMessages=256}={}){
 check(Array.isArray(messages)&&messages.length>=1&&messages.length<=maxMessages,'Invalid schedule size');
 const seen=new Set(),out=[];
 for(const m of messages){
  check(fields(m,['messageId','nodeId','kind'])&&txt(m.messageId)&&txt(m.nodeId),'Invalid schedule entry');
  const key=JSON.stringify([m.messageId,m.nodeId]);
  check(!seen.has(key),'Duplicate scheduled message');seen.add(key);
  const entry={messageId:m.messageId,nodeId:m.nodeId,offsetNs:m.offsetNs??0,kind:m.kind};
  check(ns(entry.offsetNs),'Invalid schedule offset');
  if(entry.kind==='periodic'){
   check(Number.isSafeInteger(m.periodNs)&&m.periodNs>0,'Invalid periodic schedule');
   check(m.count===undefined||(Number.isSafeInteger(m.count)&&m.count>=1&&m.count<=4096),'Invalid repeat count');
   entry.periodNs=m.periodNs;entry.count=m.count??null;
  }else if(entry.kind==='event'){
   check(Array.isArray(m.atNs)&&m.atNs.length>=1&&m.atNs.length<=4096&&m.atNs.every(ns),'Invalid event instants');
   const sorted=[...m.atNs].sort((a,b)=>a-b);
   check(sorted.every((v,i)=>i===0||v>sorted[i-1]),'Event instants must be unique and ordered');
   entry.atNs=sorted;entry.periodNs=null;entry.count=null;
  }else throw new TypeError('Unknown schedule kind: '+entry.kind);
  out.push(Object.freeze(entry));
 }
 return Object.freeze(out);
}

// Expand a schedule into planned transmissions on the synthetic clock.
// Deterministic: identical inputs produce identical ordered output.
export function planSchedule(schedule,{durationNs,startNs=0}={}){
 check(ns(durationNs)&&durationNs>0,'Invalid campaign duration');
 const planned=[];let sequence=0;
 for(const m of schedule){
  if(m.kind==='periodic'){
   const count=m.count??Math.floor((durationNs-m.offsetNs)/m.periodNs)+1;
   for(let i=0;i<count;i++){
    const atNs=m.offsetNs+i*m.periodNs;
    if(atNs<startNs||atNs>startNs+durationNs)continue;
    planned.push(Object.freeze({sequence:sequence++,atNs,messageId:m.messageId,nodeId:m.nodeId,kind:'periodic',occurrence:i}));
   }
  }else{
   for(const atNs of m.atNs){
    if(atNs<startNs||atNs>startNs+durationNs)continue;
    planned.push(Object.freeze({sequence:sequence++,atNs,messageId:m.messageId,nodeId:m.nodeId,kind:'event',occurrence:null}));
   }
  }
 }
 planned.sort((a,b)=>a.atNs-b.atNs||a.messageId<b.messageId?-1:a.messageId>b.messageId?1:0||a.nodeId<b.nodeId?-1:a.nodeId>b.nodeId?1:0);
 for(const [i,p] of planned.entries())Object.defineProperty(p,'sequence',{value:i});
 return Object.freeze(planned);
}

// Merge half-open busy intervals and measure occupancy. Bus load is computed
// from declared simulated frame durations, never inferred from counts.
export function measureBusLoad({channel,frames,durationNs}){
 check(txt(channel)&&ns(durationNs)&&durationNs>0,'Invalid bus-load window');
 check(Array.isArray(frames)&&frames.length<=10000,'Invalid frame population');
 const intervals=frames.map(f=>{
  check(fields(f,['startNs','endNs'])&&ns(f.startNs)&&ns(f.endNs)&&f.endNs>f.startNs&&f.startNs>=0&&f.endNs<=durationNs,'Invalid frame interval');
  return [f.startNs,f.endNs];
 }).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 let busy=0,from=null,to=null;
 for(const [s,e] of intervals){
  if(from===null){from=s;to=e;}
  else if(s<=to)to=Math.max(to,e);
  else{busy+=to-from;from=s;to=e;}
 }
 if(from!==null)busy+=to-from;
 return Object.freeze({schema:'zarc-studio.virtual-bus-load/1',interpretation:'simulated occupancy from declared frame durations; not measured wire load',
  measurementBasis:BASIS,isolation:ISOLATION,channel,busyNs:busy,durationNs,utilization:busy/durationNs,frameCount:intervals.length});
}

// Latency over explicit request/response pairs and jitter over either explicit
// period samples or delay samples. All values are caller-declared simulated
// observations; no wall clock and no inference from gaps.
export function measureLatency(samples){
 check(Array.isArray(samples)&&samples.length>=1&&samples.length<=10000,'Invalid latency samples');
 const latencies=samples.map(s=>{
  check(fields(s,['label','requestNs','responseNs'])&&txt(s.label)&&ns(s.requestNs)&&ns(s.responseNs)&&s.responseNs>=s.requestNs,'Invalid latency sample');
  return {label:s.label,latencyNs:s.responseNs-s.requestNs};
 });
 const values=latencies.map(s=>s.latencyNs);
 const sum=values.reduce((a,b)=>a+b,0);
 const min=Math.min(...values),max=Math.max(...values);
 return Object.freeze({schema:'zarc-studio.virtual-latency/1',interpretation:'simulated request-response latency; not measured network delay',
  measurementBasis:BASIS,isolation:ISOLATION,count:values.length,minNs:min,maxNs:max,meanNs:sum/values.length,
  delayVariationNs:max-min,samples:copy(latencies)});
}
export function measureJitter({intervals,nominalNs=null}){
 check(Array.isArray(intervals)&&intervals.length>=2&&intervals.length<=10000&&intervals.every(ns),'Invalid jitter intervals');
 check(nominalNs===null||(Number.isSafeInteger(nominalNs)&&nominalNs>0),'Invalid nominal period');
 const deviations=intervals.slice(1).map((v,i)=>nominalNs===null?Math.abs(v-intervals[i]):Math.abs(v-nominalNs));
 const sum=deviations.reduce((a,b)=>a+b,0);
 return Object.freeze({schema:'zarc-studio.virtual-jitter/1',interpretation:'simulated timing variation; not measured bus jitter',
  measurementBasis:BASIS,isolation:ISOLATION,basis:nominalNs===null?'successive-interval deviation':'declared nominal period',
  count:deviations.length,minNs:Math.min(...deviations),maxNs:Math.max(...deviations),meanNs:sum/deviations.length,deviationsNs:copy(deviations)});
}

// Deterministic communication filtering over planned or observed frames.
// Filters are explicit predicates over declared fields; unfiltered items are
// counted, never silently dropped from reporting.
export function filterTraffic(items,{channel=null,nodeId=null,messageId=null}={}){
 check(Array.isArray(items),'Invalid traffic population');
 check(channel===null||txt(channel),'Invalid channel filter');
 check(nodeId===null||txt(nodeId),'Invalid node filter');
 check(messageId===null||txt(messageId),'Invalid message filter');
 const kept=[],rejected=[];
 for(const item of items){
  const match=(channel===null||item.channel===channel)&&(nodeId===null||item.nodeId===nodeId)&&(messageId===null||item.messageId===messageId);
  (match?kept:rejected).push(copy(item));
 }
 return Object.freeze({schema:'zarc-studio.virtual-traffic-filter/1',interpretation:'explicit declared-field filtering only',kept,rejectedCount:rejected.length});
}

// Declared time-synchronization model over a virtual network. Sync messages
// carry the modeled one-way link delay; estimated node offsets accumulate the
// declared drift. Deterministic; every value is simulated.
export function modelTimeSynchronization({referenceNode,nodes,syncIntervalNs,rounds}){
 check(txt(referenceNode),'Invalid reference node');
 check(Number.isSafeInteger(syncIntervalNs)&&syncIntervalNs>0,'Invalid sync interval');
 check(Number.isSafeInteger(rounds)&&rounds>=1&&rounds<=1000,'Invalid sync round count');
 check(Array.isArray(nodes)&&nodes.length>=1&&nodes.length<=64,'Invalid node population');
 const out=[];
 for(const n of nodes){
  check(fields(n,['nodeId','linkDelayNs','driftPpm'])&&txt(n.nodeId)&&n.nodeId!==referenceNode&&ns(n.linkDelayNs)&&Number.isSafeInteger(n.driftPpm)&&n.driftPpm>=0&&n.driftPpm<=1000,'Invalid sync node declaration');
  const samples=[];
  for(let r=1;r<=rounds;r++){
   const atNs=r*syncIntervalNs;
   const observedNs=atNs+n.linkDelayNs+Math.floor(n.driftPpm*atNs/1_000_000);
   samples.push(Object.freeze({round:r,atNs,observedNs,estimatedOffsetNs:observedNs-atNs}));
  }
  out.push(Object.freeze({nodeId:n.nodeId,linkDelayNs:n.linkDelayNs,driftPpm:n.driftPpm,samples,
   finalEstimatedOffsetNs:samples.at(-1).estimatedOffsetNs,residualErrorNs:0}));
 }
 return Object.freeze({schema:'zarc-studio.virtual-time-sync/1',interpretation:'simulated deterministic synchronization model; no gPTP or PTP conformance claimed',
  measurementBasis:BASIS,isolation:ISOLATION,referenceNode,syncIntervalNs,rounds,nodes:copy(out)});
}