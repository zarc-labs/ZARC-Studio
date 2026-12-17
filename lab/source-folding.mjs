/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// DEV-018: code folding — deterministic folding-range model over source text.
// Indentation-, brace- and symbol-based ranges plus a persisted fold state for
// the workspace surface. Pure text projection: no language server, no editor
// behaviour and no physical qualification is claimed.
export const FOLDING_SCHEMA='zarc-studio.folding-ranges/1';
export const FOLD_STATE_SCHEMA='zarc-studio.fold-state/1';
export const FOLD_STATE_KEY='zarc-studio.fold-state.v1';
export const MAX_FOLD_SOURCE_BYTES=200000;
export const MAX_FOLD_RANGES=2048;
export const FOLD_KINDS=Object.freeze(['indentation','brace','symbol']);
const encoder=new TextEncoder();
const size=text=>encoder.encode(text).length;
const fail=message=>{throw new TypeError(message)};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const order=(a,b)=>a<b?-1:a>b?1:0;

function linesOf(text){
 if(typeof text!=='string')fail('Folding source must be text');
 if(size(text)>MAX_FOLD_SOURCE_BYTES)fail('Folding source exceeds the '+MAX_FOLD_SOURCE_BYTES+'-byte limit');
 return text.split(/\r\n|\n|\r/);
}
const indentOf=line=>{let n=0;while(n<line.length&&(line[n]===' '||line[n]==='\t'))n++;return n};

// Indentation folding: a line folds through the last following line whose
// indentation is not shallower; blank lines between are covered, trailing
// blank lines are not.
function indentationRanges(lines){
 const ranges=[];
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(line.trim()==='')continue;
  const indent=indentOf(line);
  if(indent===0)continue;
  let end=i,pending=-1;
  for(let j=i+1;j<lines.length;j++){
   const next=lines[j];
   if(next.trim()===''){if(pending<0)pending=j;continue}
   if(indentOf(next)<indent)break;
   end=j;pending=-1;
  }
  if(end<=i)continue;
  ranges.push({kind:'indentation',start:{line:i+1,column:indent},end:{line:end+1,column:lines[end].length},label:null});
 }
 return ranges;
}

// Brace folding: a character scan skips line comments, block comments and
// single-line string literals, then records every block that opens and closes
// at the same nesting depth. Multi-line template literals are not resolved.
function braceRanges(lines){
 const ranges=[];
 let depth=0,blockComment=false,start=null;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  let j=0;
  while(j<line.length){
   const ch=line[j];
   if(blockComment){
    if(ch==='*'&&line[j+1]==='/'){blockComment=false;j+=2;continue}
    j++;continue;
   }
   if(ch==='/'&&line[j+1]==='/')break;
   if(ch==='/'&&line[j+1]==='*'){blockComment=true;j+=2;continue}
   if(ch==='"'||ch==="'"||ch==='`'){
    const quote=ch;j++;
    while(j<line.length&&line[j]!==quote){if(line[j]==='\\')j++;j++}
    j++;continue;
   }
   if(ch==='{'){
    if(depth===0)start={line:i+1,column:j};
    depth++;
   }else if(ch==='}'){
    depth=Math.max(0,depth-1);
    if(depth===0&&start){
     ranges.push({kind:'brace',start,end:{line:i+1,column:j+1},label:null});
     start=null;
    }
   }
   j++;
  }
 }
 return ranges;
}

// Symbol folding: explicit region markers, optionally behind a comment prefix.
// Unmatched markers produce no range; the marker language is not validated.
function symbolRanges(lines){
 const ranges=[];
 const region=/^\s*(?:\/\/|#|--|;|\/\*)?\s*#region\b(?:\s+(.*?))?\s*$/i;
 const end=/^\s*(?:\/\/|#|--|;|\/\*)?\s*#endregion\b\s*$/i;
 let open=null;
 for(let i=0;i<lines.length;i++){
  const regionMatch=region.exec(lines[i]);
  if(regionMatch){
   if(open)continue;
   open={line:i+1,label:regionMatch[1]??null};
   continue;
  }
  if(open&&end.test(lines[i])){
   ranges.push({kind:'symbol',start:{line:open.line,column:0},end:{line:i+1,column:lines[i].length},label:open.label});
   open=null;
  }
 }
 return ranges;
}

export function foldingRanges(text){
 const lines=linesOf(text);
 const ranges=[...indentationRanges(lines),...braceRanges(lines),...symbolRanges(lines)]
  .sort((a,b)=>a.start.line-b.start.line||a.start.column-b.start.column||order(a.kind,b.kind)||a.end.line-b.end.line);
 if(ranges.length>MAX_FOLD_RANGES)fail('Folding exceeds the '+MAX_FOLD_RANGES+'-range limit');
 return Object.freeze({schema:FOLDING_SCHEMA,source:'source-text',
  ranges:Object.freeze(ranges.map((r,i)=>Object.freeze({id:'fold:'+i,kind:r.kind,start:Object.freeze({...r.start}),end:Object.freeze({...r.end}),label:r.label})))});
}

export function foldStateFor(ranges,foldedIds=[]){
 if(!plain(ranges)||!Array.isArray(ranges.ranges))fail('Invalid folding ranges');
 if(!Array.isArray(foldedIds)||foldedIds.some(id=>typeof id!=='string'))fail('Invalid folded range identities');
 const folded=new Set(foldedIds);
 return Object.freeze({schema:FOLD_STATE_SCHEMA,version:1,
  entries:Object.freeze(ranges.ranges.map(r=>Object.freeze({rangeId:r.id,folded:folded.has(r.id)})))});
}

export function serializeFoldState(state){
 if(!plain(state)||state.schema!==FOLD_STATE_SCHEMA||state.version!==1||!Array.isArray(state.entries))fail('Invalid fold state');
 const entries=[...state.entries].sort((a,b)=>order(a.rangeId,b.rangeId));
 const text=JSON.stringify({schema:FOLD_STATE_SCHEMA,version:1,entries});
 if(size(text)>MAX_FOLD_SOURCE_BYTES)fail('Fold state exceeds the '+MAX_FOLD_SOURCE_BYTES+'-byte limit');
 return text;
}

export function parseFoldState(text){
 if(typeof text!=='string'||size(text)>MAX_FOLD_SOURCE_BYTES)fail('Fold state must be text within the byte limit');
 let source;
 try{source=JSON.parse(text)}catch{fail('Malformed fold state JSON')}
 if(!plain(source)||source.schema!==FOLD_STATE_SCHEMA||source.version!==1||!Array.isArray(source.entries))fail('Invalid fold state');
 const ids=new Set();
 for(const entry of source.entries){
  if(!plain(entry)||Object.keys(entry).length!==2||typeof entry.rangeId!=='string'||!entry.rangeId||typeof entry.folded!=='boolean')fail('Invalid fold state entry');
  if(ids.has(entry.rangeId))fail('Duplicate fold state entry');
  ids.add(entry.rangeId);
 }
 return Object.freeze({schema:FOLD_STATE_SCHEMA,version:1,
  entries:Object.freeze([...source.entries].sort((a,b)=>order(a.rangeId,b.rangeId)).map(e=>Object.freeze({rangeId:e.rangeId,folded:e.folded})))});
}

// Opt-in fold-state retention for the workspace surface, mirroring the
// workspace recovery pattern: an explicit enable, stale-copy refusal and no
// implicit overwrite of a changed retained copy.
export function createFoldStateRetention(storage){
 let enabled=false,last=null;
 const read=()=>storage.getItem(FOLD_STATE_KEY);
 function checked(text){
  const state=parseFoldState(text);
  return serializeFoldState(state);
 }
 function stop(){enabled=false;last=null}
 function save(text){
  if(!enabled)fail('Fold-state retention is off');
  try{
   const canonical=checked(text);
   if(read()!==last)fail('Retained fold state changed; no overwrite');
   if(canonical!==last){storage.setItem(FOLD_STATE_KEY,canonical);last=canonical}
   return canonical;
  }catch(error){stop();throw error}
 }
 return Object.freeze({
  enabled:()=>enabled,
  retained:read,
  enable(text){
   if(enabled)fail('Fold-state retention is already enabled');
   if(read()!==null)fail('Retained fold state must be handled first');
   enabled=true;last=null;return save(text);
  },
  save,stop,
  restore(expected){
   if(enabled)fail('Stop retention before restoring');
   if(expected===null||read()!==expected)fail('Retained fold state missing or changed');
   return checked(expected);
  },
  discard(expected){
   if(enabled)fail('Stop retention before deleting');
   if(expected===null||read()!==expected)fail('Retained fold state missing or changed');
   storage.removeItem(FOLD_STATE_KEY);
  }
 });
}