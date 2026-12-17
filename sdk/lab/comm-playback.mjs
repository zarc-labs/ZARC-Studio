/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Trace playback / timeline engine (mission §28, S28-15): re-feeds parsed
// CAN / CAN FD / LIN traces (ASC) and SocketCAN PCAP captures to a simulation
// consumer at scheduled rates. Deterministic and pure: logical time only, no
// wall clock, no sockets. Frames keep their parsed order on equal timestamps,
// so identical inputs replay byte-identically. Every record is labelled
// simulated; nothing here is a bus-timing measurement.
import {parseAscTrace,ascToInternalFrames} from './comm-asc.mjs';
import {parsePcap,pcapToCanFrames,PCAP_LINK_TYPES} from './comm-pcap.mjs';

const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';
export const PLAYBACK_LIMITS=Object.freeze({FRAMES:4096,TICKS:100000,TICK_US_MIN:1,TICK_US_MAX:1_000_000});

/** Normalize one parsed source into bounded integer-microsecond frames.
 * ASC timestamps are seconds (fractional); PCAP SocketCAN timestamps are
 * seconds too. Rounding to whole microseconds is deterministic. */
function normalizeFrames(source){
 check(source&&typeof source==='object','Invalid playback source');
 let frames;
 if(source.kind==='asc'){
  check(['can','canfd','lin'].includes(source.protocol),'Invalid ASC protocol');
  const parsed=parseAscTrace({content:source.content,protocol:source.protocol});
  frames=ascToInternalFrames({ascResult:parsed}).frames;
 }else if(source.kind==='pcap'){
  const parsed=parsePcap({bytes:source.bytes});
  check(parsed.linkType===PCAP_LINK_TYPES.CAN,'Playback source PCAP must be SocketCAN (link type 251)');
  frames=pcapToCanFrames({pcapResult:parsed}).frames.map(f=>({...f,protocol:'can'}));
 }else if(source.kind==='frames'){
  check(Array.isArray(source.frames),'Invalid explicit frame list');
  frames=source.frames;
 }else{
  check(false,'Unknown playback source kind');
 }
 check(frames.length>0&&frames.length<=PLAYBACK_LIMITS.FRAMES,'Playback frame count out of bounds');
 return frames.map((frame,index)=>{
  check(Number.isFinite(frame.timestamp),'Frame timestamp must be finite');
  const timestampUs=Math.round(frame.timestamp*1e6);
  check(timestampUs>=0,'Frame timestamp must not be negative');
  const id=frame.id??frame.canId;
  check(Number.isSafeInteger(id)&&id>=0,'Frame id must be a non-negative integer');
  const data=Array.isArray(frame.data)?frame.data.slice(0,64):[];
  check(data.every(b=>Number.isSafeInteger(b)&&b>=0&&b<=255),'Frame data must be bytes');
  return Object.freeze({index,id,dlc:Number.isSafeInteger(frame.dlc)?frame.dlc:data.length,
   protocol:frame.protocol??'can',timestampUs,data:Object.freeze(data)});
 });
}

/** Playback engine over one parsed trace source. */
export function createPlaybackEngine(source){
 const frames=normalizeFrames(source);
 const ordered=Object.freeze([...frames].sort((a,b)=>a.timestampUs-b.timestampUs||a.index-b.index));
 const durationUs=ordered.length?ordered[ordered.length-1].timestampUs:0;

 /** Deterministic schedule: for a logical tick interval, the ticks at which
   * each frame becomes due (ceil division; equal timestamps share a tick). */
 function schedule({tickUs}){
  check(Number.isSafeInteger(tickUs)&&tickUs>=PLAYBACK_LIMITS.TICK_US_MIN&&tickUs<=PLAYBACK_LIMITS.TICK_US_MAX,'Invalid tick interval');
  const byTick=new Map();
  // frameIndexes reference positions in the sorted frame sequence, not parse indexes.
  ordered.forEach((frame,pos)=>{
   const tick=Math.ceil(frame.timestampUs/tickUs);
   if(!byTick.has(tick))byTick.set(tick,[]);
   byTick.get(tick).push(pos);
  });
  return Object.freeze({schema:'zarc-studio.playback-schedule/1',interpretation:'simulated playback schedule; logical time only',
   tickUs,durationUs,
   ticks:Object.freeze([...byTick.keys()].sort((a,b)=>a-b).map(tick=>Object.freeze({tick,atUs:tick*tickUs,frameIndexes:Object.freeze(byTick.get(tick))}))),
   basis:BASIS,isolation:ISOLATION});
 }

 /** Deterministic replay: advance the logical clock by `tickUs` and hand every
   * due frame to `sink` in (time, parse-order) sequence. No frame is dropped;
   * the returned summary counts exactly what the sink received. */
 function play({tickUs,sink}){
  check(typeof sink==='function','Playback sink required');
  const plan=schedule({tickUs});
  let nowUs=0,delivered=0;
  const received=[];
  for(const entry of plan.ticks){
   nowUs=entry.atUs;
   for(const index of entry.frameIndexes){
    const frame=ordered[index];
    sink(Object.freeze({frame,atUs:nowUs,tick:entry.tick}));
    received.push(frame.index);
    delivered+=1;
    check(delivered<=PLAYBACK_LIMITS.FRAMES,'Playback delivery limit exceeded');
   }
  }
  return Object.freeze({schema:'zarc-studio.playback-run/1',interpretation:'simulated deterministic trace playback',
   sourceKind:source.kind,durationUs,tickUs,frameCount:ordered.length,delivered,
   orderDigest:received.join(','),
   basis:BASIS,isolation:ISOLATION,
   note:'Logical-time replay of parsed trace frames; not a physical bus-timing reproduction.'});
 }

 /** Engine inputs for lab/simulation-engine.mjs replayScenario: one input per
   * frame in playback order, so a provider can consume the trace step by step. */
 function engineInputs(){
  return Object.freeze(ordered.map(frame=>Object.freeze({version:1,playback:{frameIndex:frame.index,protocol:frame.protocol,id:frame.id,dlc:frame.dlc,data:copy(frame.data),atUs:frame.timestampUs}})));
 }

 return Object.freeze({
  schema:'zarc-studio.playback-engine/1',interpretation:'simulated trace playback engine',
  sourceKind:source.kind,frameCount:ordered.length,durationUs,
  schedule,play,engineInputs,
  frames:()=>copy(ordered),
 });
}