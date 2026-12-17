/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// AST-014: sequence diagram representation over retained measurement traces.
// Participants, messages and lifelines are derived deterministically from the
// rows produced by eventTimeline (communication/simulation traces) or from
// compareRuns rows. Projection only: no inferred network route, no execution
// and no physical qualification is claimed.
import {EXECUTION_EVENT_TYPES} from '../core/contracts.mjs';

const SEQUENCE_SCHEMA='zarc-studio.sequence-diagram/1';
const MAX_PARTICIPANTS=64,MAX_MESSAGES=4096;
const OBSERVED_EVENT_SCHEMA='zarc-studio.observed-event/1';
const ORDERED_KINDS=Object.freeze(['communication','task','service','runtime']);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const order=(a,b)=>a<b?-1:a>b?1:0;
const fail=message=>{throw new TypeError(message)};

function admitTimeline(timeline,kind){
 if(!Array.isArray(timeline))fail('Sequence source must be an eventTimeline row array');
 if(kind!==null&&!ORDERED_KINDS.includes(kind))fail('Invalid timeline filter');
 if(timeline.length>MAX_MESSAGES)fail('Sequence diagram exceeds the '+MAX_MESSAGES+'-message limit');
 let clockDomain=null;
 const rows=[];
 for(const row of timeline){
  if(!plain(row)||Object.keys(row).length!==2||!Object.hasOwn(row,'event')||!Object.hasOwn(row,'provenance'))fail('Invalid eventTimeline row');
  const event=row.event;
  if(!plain(event)||event.version!==1||!plain(event.timestamp)||!plain(event.payload))fail('Invalid retained event envelope');
  if(!EXECUTION_EVENT_TYPES.includes(event.type))fail('Invalid retained event envelope');
  if(typeof event.timestamp.clockDomain!=='string'||!Number.isSafeInteger(event.timestamp.timeMs))fail('Invalid retained event envelope');
  if(clockDomain===null)clockDomain=event.timestamp.clockDomain;
  else if(clockDomain!==event.timestamp.clockDomain)fail('Mixed clock domains in one sequence source');
  rows.push(row);
 }
 return {rows,clockDomain};
}

function participant(id,label){return Object.freeze({id,label})}

export function sequenceDiagram(timeline,{kind=null}={}){
 const {rows,clockDomain}=admitTimeline(timeline,kind);
 const participants=[],messages=[],index=new Map();
 let ignoredSignals=0;
 const ensure=id=>{
  if(!index.has(id)){
   if(participants.length>=MAX_PARTICIPANTS)fail('Sequence diagram exceeds the '+MAX_PARTICIPANTS+'-participant limit');
   index.set(id,participants.length);participants.push(participant(id,id));
  }
  return index.get(id);
 };
 for(const row of rows){
  const event=row.event,payload=event.payload;
  if(event.type==='signal'){ignoredSignals++;continue}
  if(payload.schema!==OBSERVED_EVENT_SCHEMA){ignoredSignals++;continue}
  if(kind!==null&&payload.kind!==kind)continue;
  ensure(payload.sourceId);
  if(payload.kind==='communication'){
   ensure(payload.sender);ensure(payload.receiver);
   messages.push(Object.freeze({id:'m:'+event.sequence,from:payload.sender,to:payload.receiver,channel:payload.channel,
    label:payload.label,timeMs:event.timestamp.timeMs,sequence:event.sequence,kind:'communication'}));
  }else{
   messages.push(Object.freeze({id:'m:'+event.sequence,from:payload.sourceId,to:null,channel:null,
    label:payload.label,timeMs:event.timestamp.timeMs,sequence:event.sequence,kind:'self'}));
  }
 }
 return Object.freeze({schema:SEQUENCE_SCHEMA,scope:'retained-measurement-trace',source:'event-timeline',clockDomain,
  participants:Object.freeze(participants),messages:Object.freeze(messages),ignoredSignals,
  limitations:Object.freeze([
   'Retained measurement trace only; no execution, network route or physical qualification is inferred.',
   'Signal samples are not communication events and are excluded from messages.'])});
}

// compareRuns rows are co-temporal signal samples, not communication events.
// The projection keeps the two run identities as lifelines and shows the
// sample correlation without inferring any message exchange.
export function comparisonSequenceDiagram(comparison){
 if(!plain(comparison)||!Array.isArray(comparison.rows))fail('Unsupported comparison source');
 if(comparison.rows.length>MAX_MESSAGES)fail('Sequence diagram exceeds the '+MAX_MESSAGES+'-message limit');
 const left=plain(comparison.left)?comparison.left:null,right=plain(comparison.right)?comparison.right:null;
 if(!left||!right)fail('Unsupported comparison source');
 const participants=[participant('left-run',left.identity?.sessionId??'left'),participant('right-run',right.identity?.sessionId??'right')];
 const messages=comparison.rows.map((row,i)=>{
  if(!plain(row)||!Number.isSafeInteger(row.timeMs))fail('Invalid comparison row');
  const both=row.left&&row.right;
  return Object.freeze({id:'c:'+i,from:both?'left-run':row.left?'left-run':'right-run',to:both?'right-run':null,channel:null,
   label:'t='+row.timeMs+'ms delta='+(row.delta===null||row.delta===undefined?'null':row.delta),timeMs:row.timeMs,sequence:i,kind:'comparison'});
 });
 return Object.freeze({schema:SEQUENCE_SCHEMA,scope:'retained-measurement-trace',source:'comparison-run',clockDomain:null,
  participants:Object.freeze(participants),messages:Object.freeze(messages),ignoredSignals:0,
  limitations:Object.freeze([
   'Comparison rows are co-temporal signal samples; no message exchange or communication route is inferred.'])});
}

function admitDiagram(diagram){
 if(!plain(diagram)||diagram.schema!==SEQUENCE_SCHEMA)fail('Not a sequence diagram');
 for(const key of ['participants','messages'])if(!Array.isArray(diagram[key]))fail('Not a sequence diagram');
 return diagram;
}

export function renderSequenceText(diagram){
 admitDiagram(diagram);
 const lines=['sequence diagram (source: '+diagram.source+(diagram.clockDomain?', clock: '+diagram.clockDomain:'')+')'];
 lines.push('participants: '+diagram.participants.length);
 for(const p of diagram.participants)lines.push('  '+p.id+' as '+p.label);
 lines.push('messages: '+diagram.messages.length);
 for(const m of diagram.messages)lines.push('  t='+m.timeMs+' seq='+m.sequence+' '+m.from+(m.to?' -> '+m.to:' -> '+m.from)+' ['+(m.channel??'-')+'] '+m.label);
 lines.push('limitations:');
 for(const limitation of diagram.limitations)lines.push('  - '+limitation);
 return lines.join('\n');
}

const mermaidId=id=>{
 const safe=String(id).replace(/[^A-Za-z0-9_]/g,'_');
 return /^[A-Za-z_]/.test(safe)?safe:'p'+safe;
};
const mermaidLabel=label=>String(label).replaceAll('"','""').replace(/[\r\n]+/g,' ');

export function renderSequenceMermaid(diagram){
 admitDiagram(diagram);
 const lines=['sequenceDiagram'];
 for(const p of diagram.participants)lines.push('    participant '+mermaidId(p.id)+' as '+mermaidLabel(p.label));
 for(const m of diagram.messages){
  const to=m.to??m.from;
  lines.push('    '+mermaidId(m.from)+'->>'+mermaidId(to)+': '+mermaidLabel(m.label));
 }
 return lines.join('\n');
}

const xmlEscape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export function renderSequenceSvg(diagram){
 admitDiagram(diagram);
 const participants=diagram.participants,messages=diagram.messages;
 const width=Math.max(320,participants.length*180+40),height=Math.max(120,messages.length*28+80);
 const xOf=new Map(participants.map((p,i)=>[p.id,40+i*180]));
 const lines=['<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">'];
 lines.push('<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#333"/></marker></defs>');
 for(const p of participants){
  const x=xOf.get(p.id);
  lines.push('<text x="'+x+'" y="24" text-anchor="middle" font-size="12">'+xmlEscape(p.label)+'</text>');
  lines.push('<line x1="'+x+'" y1="32" x2="'+x+'" y2="'+(height-16)+'" stroke="#999" stroke-dasharray="4 4"/>');
 }
 messages.forEach((m,i)=>{
  const y=56+i*28,a=xOf.get(m.from),b=xOf.get(m.to??m.from);
  if(a===undefined||b===undefined)return;
  if(a===b){
   lines.push('<path d="M '+a+' '+y+' h 24 v 12 h -24" fill="none" stroke="#333" marker-end="url(#arrow)"/>');
  }else{
   lines.push('<line x1="'+a+'" y1="'+y+'" x2="'+b+'" y2="'+y+'" stroke="#333" marker-end="url(#arrow)"/>');
  }
  lines.push('<text x="'+((a+b)/2)+'" y="'+(y-6)+'" text-anchor="middle" font-size="10">'+xmlEscape(m.label)+'</text>');
 });
 lines.push('</svg>');
 return lines.join('\n');
}