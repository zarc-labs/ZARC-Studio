/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual LIN schedule-table simulator over the admitted bounded LDF subset.
// In-process only; deterministic timing from the declared LIN speed. The
// master header delay uses a deterministic pattern bounded by the declared
// jitter. This is a documented approximation, not LIN 2.x conformance.
import {parseLdfProfile} from './legacy-format-metadata.mjs';
import {bitsPerNanosecond, BASIS, ISOLATION} from './comm-bus.mjs';

const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=96)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
// Documented bit-budget approximation: a header costs 34 bit times (sync,
// protected identifier, two check bytes and spacing approximation); a response
// costs 34 bit times plus 8 bits per data byte.
export const LIN_BIT_MODEL={headerBits:34,responseOverheadBits:34};

export function createLinScheduleTable({profileText=null,profile=null,table}){
 const model=profile??parseLdfProfile(profileText??'');
 check(model.profile==='zarc-studio.ldf-unconditional/1','Expected the admitted LDF subset');
 check(txt(table?.name)&&Array.isArray(table?.slots)&&table.slots.length>=1&&table.slots.length<=64,'Invalid schedule table');
 const frames=new Map(model.frames.map(f=>[f.name,f]));
 const seen=new Set();
 const slots=table.slots.map((s,i)=>{
  check(txt(s.frame)&&frames.has(s.frame),'Unknown schedule frame: '+s.frame);
  check(!seen.has(s.frame),'Duplicate schedule frame');seen.add(s.frame);
  const frame=frames.get(s.frame);
  return Object.freeze({index:i,frame:frame.name,frameId:frame.id,publisher:frame.publisher,size:frame.size,
   headerBits:LIN_BIT_MODEL.headerBits,responseBits:LIN_BIT_MODEL.responseOverheadBits+8*frame.size});
 });
 return Object.freeze({schema:'zarc-studio.virtual-lin-table/1',interpretation:'simulated LIN schedule table over the admitted LDF subset; not LIN conformance',
  measurementBasis:BASIS,isolation:ISOLATION,name:table.name,master:model.master,slaves:[...model.slaves],speedKbps:model.speedKbps,
  timeBaseMs:model.timeBaseMs,jitterMs:model.jitterMs,slots});
}

// Run the table for whole cycles on the deterministic clock. Header delay is a
// deterministic pattern bounded by the declared master jitter; no randomness
// and no wall-clock time are involved.
export function runLinSchedule({table,cycles,startNs=0}){
 check(table&&Array.isArray(table.slots),'Invalid schedule table');
 check(Number.isSafeInteger(cycles)&&cycles>=1&&cycles<=64,'Invalid cycle count');
 check(Number.isSafeInteger(startNs)&&startNs>=0,'Invalid start');
 const bitNs=bitsPerNanosecond(Math.round(table.speedKbps*1000));
 const jitterWindowMs=2*table.jitterMs+1;
 const records=[];let sequence=0,now=startNs;
 for(let c=0;c<cycles;c++){
  for(const slot of table.slots){
   const jitterSteps=jitterWindowMs>1?(slot.index*7919)%jitterWindowMs:0; // deterministic bounded pattern
   const jitterNs=jitterSteps*1_000_000;
   const headerStart=now+jitterNs;
   const headerEnd=headerStart+slot.headerBits*bitNs;
   const responseStart=headerEnd;
   const responseEnd=responseStart+slot.responseBits*bitNs;
   records.push(Object.freeze({schema:'zarc-studio.virtual-lin-slot/1',interpretation:'simulated LIN slot timing',measurementBasis:BASIS,isolation:ISOLATION,
    sequence:sequence++,cycle:c,slotIndex:slot.index,frame:slot.frame,frameId:slot.frameId,publisher:slot.publisher,size:slot.size,
    headerStartNs:headerStart,headerEndNs:headerEnd,responseStartNs:responseStart,responseEndNs:responseEnd,
    durationNs:responseEnd-headerStart,jitterNs}));
   now=responseEnd;
  }
 }
 return Object.freeze({schema:'zarc-studio.virtual-lin-run/1',interpretation:'simulated LIN schedule run; deterministic bounded jitter pattern',
  measurementBasis:BASIS,isolation:ISOLATION,table:table.name,cycles,startNs,endNs:now,slots:copy(records)});
}