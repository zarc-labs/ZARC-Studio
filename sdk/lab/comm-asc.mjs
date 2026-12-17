/* SPDX-License-Identifier: MIT */
// Virtual ASC (ASCII Trace) format parser and writer for CAN/LIN bus traces.
// Bounded subset: supports standard CAN frames with basic metadata. No
// conformance claim for full ASC specification. All parsing is in-memory
// with simulated basis labels.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// ASC line types (subset).
export const ASC_LINE_TYPES=Object.freeze({
 BASE:'base', // timestamp base
 CAN:'can', // CAN frame
 CANFD:'canfd', // CAN FD frame
 LIN:'lin', // LIN frame
 ERROR:'error', // error frame
 EVENT:'event', // events
 COMMENT:'comment', // comments
 INTERPRETATION:'interpretation' // interpretation block
});

/** Parse an ASC-format trace (bounded subset). */
export function parseAscTrace({content,protocol='can'}){
 // Trace content is multi-line text: newlines and carriage returns are part of
 // the format, so the control-character refusal admits exactly those.
 check(typeof content==='string'&&content.length>0&&content.length<=65536&&!/[^\x09\x0a\x0d\x20-\x7e]/.test(content),'Invalid trace content');
 check(['can','canfd','lin'].includes(protocol),'Invalid protocol');
 const lines=content.split('\n').filter(l=>l.trim().length>0);
 const frames=[];
 const errors=[];
 let timestampBase=0;

 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();

  // Skip date/header lines.
  if(line.startsWith('date')||line.startsWith('Begin')||line.startsWith('End')) continue;

  // Parse timestamp base.
  if(line.startsWith('base ')){
   const parts=line.split(/\s+/);
   if(parts.length>=2) timestampBase=parseFloat(parts[1])||0;
   continue;
  }

  // Parse CAN frame: <timestamp> <id> <dlc> <data> ...
  if(protocol==='can'||protocol==='canfd'){
   const match=line.match(/^([\d.]+)\s+([0-9a-fA-F]+)\s+(?:can\s+)?([0-9a-fA-F]+)\s+(?:CAN\s+)?(?:d=?\s*)?([\d\s]+)?/i);
   if(match){
    const timestamp=parseFloat(match[1]);
    const id=parseInt(match[2],16);
    const dlc=parseInt(match[3],16);
    const dataHex=match[4]?match[4].trim().split(/\s+/).filter(h=>h).map(h=>parseInt(h,16)):[];
    frames.push({
     type:protocol==='canfd'?'canfd':'can',
     timestamp,
     id,
     dlc,
     data:dataHex.slice(0,dlc),
     channel:0,
     line:i
    });
   }
  }

  // Parse LIN frame: <timestamp> <id> <dlc> <data> ...
  if(protocol==='lin'){
   const match=line.match(/^([\d.]+)\s+lin\s+([0-9a-fA-F]+)\s+([\d]+)\s+([\d\s]+)?/i);
   if(match){
    const timestamp=parseFloat(match[1]);
    const id=parseInt(match[2],16);
    const dlc=parseInt(match[3],10);
    const dataHex=match[4]?match[4].trim().split(/\s+/).filter(h=>h).map(h=>parseInt(h,16)):[];
    frames.push({
     type:'lin',
     timestamp,
     id,
     dlc,
     data:dataHex.slice(0,dlc),
     channel:0,
     line:i
    });
   }
  }

  // Parse error frames.
  if(line.includes('errorFrame')||line.includes('ErrorFrame')){
   errors.push({line:i,type:'error',content:line});
  }
 }

 return Object.freeze({schema:'zarc-studio.asc-parse/1',interpretation:'bounded ASC trace parse (simulated)',
  protocol,frameCount:frames.length,errorCount:errors.length,
  frames:copy(frames),errors:copy(errors),
  timestampBase,
  basis:BASIS,isolation:ISOLATION});
}

/** Write frames in ASC format (bounded subset). */
export function writeAscTrace({frames,protocol='can',timestampBase=0}){
 check(Array.isArray(frames),'Frames must be an array');
 check(['can','canfd','lin'].includes(protocol),'Invalid protocol');
 const lines=[];
 lines.push(`base ${timestampBase}`);

 for(const frame of frames){
  check(frame&&typeof frame==='object','Invalid frame');
  check(Number.isSafeInteger(frame.id),'Invalid frame ID');
  check(Number.isSafeInteger(frame.dlc)&&frame.dlc>=0,'Invalid DLC');
  check(Array.isArray(frame.data),'Data must be an array');

  const timestamp=frame.timestamp||0;
  const idHex=frame.id.toString(16).toUpperCase().padStart(protocol==='can'?3:8,'0');
  const dlcHex=frame.dlc.toString(16).toUpperCase().padStart(2,'0');
  const dataHex=frame.data.map(b=>b.toString(16).toUpperCase().padStart(2,'0')).join(' ');

  if(protocol==='can'){
   lines.push(`${timestamp.toFixed(6)} ${idHex} can ${dlcHex} ${dataHex}`);
  }else if(protocol==='canfd'){
   lines.push(`${timestamp.toFixed(6)} ${idHex} canfd ${dlcHex} ${dataHex}`);
  }else if(protocol==='lin'){
   lines.push(`${timestamp.toFixed(6)} lin ${idHex} ${frame.dlc} ${dataHex}`);
  }
 }

 return Object.freeze({schema:'zarc-studio.asc-write/1',interpretation:'ASC trace writer (simulated)',
  protocol,frameCount:frames.length,content:lines.join('\n'),
  basis:BASIS,isolation:ISOLATION});
}

/** Convert internal CAN frame format to ASC-compatible format. */
export function canFramesToAsc({frames}){
 check(Array.isArray(frames),'Frames must be an array');
 return writeAscTrace({
  frames:frames.map(f=>({
   timestamp:f.timestamp||0,
   id:f.id,
   dlc:f.data?f.data.length:0,
   data:f.data||[]
  })),
  protocol:'can'
 });
}

/** Convert ASC frames to internal format. */
export function ascToInternalFrames({ascResult}){
 check(ascResult&&ascResult.schema==='zarc-studio.asc-parse/1','Invalid ASC parse result');
 return Object.freeze({schema:'zarc-studio.internal-frames/1',interpretation:'internal frame format',
  frames:ascResult.frames.map(f=>({
   timestamp:f.timestamp,
   id:f.id,
   dlc:f.dlc,
   data:f.data,
   protocol:f.type
  })),
  basis:BASIS,isolation:ISOLATION});
}