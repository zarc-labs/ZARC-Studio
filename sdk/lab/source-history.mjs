/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// DEV-027: source history — per-file revision lineage over retained digests.
// This is deliberately distinct from terminal command history: it tracks the
// revision lineage of one source file using caller-supplied retained digests
// (for example SHA-256 values from the storage service). Content is not
// retained, so diffs are digest-identity only and no physical qualification is
// claimed.
export const SOURCE_HISTORY_SCHEMA='zarc-studio.source-history/1';
export const SOURCE_DIFF_SCHEMA='zarc-studio.source-diff/1';
export const MAX_HISTORY_ENTRIES=32;
export const MAX_FILE_ID_LENGTH=96;
const DIGEST=/^[0-9a-f]{64}$/;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const fail=message=>{throw new TypeError(message)};
const order=(a,b)=>a<b?-1:a>b?1:0;
const clone=x=>JSON.parse(JSON.stringify(x));

export function createSourceHistory({file}={}){
 if(typeof file!=='string'||!file||file.length>MAX_FILE_ID_LENGTH||/[\x00-\x1f\x7f]/.test(file))fail('Invalid source file identity');
 const entries=[];
 const byRevision=revision=>entries.find(e=>e.revision===revision)??null;
 const head=()=>entries.length?entries[entries.length-1].revision:null;
 function record({revision,digest,parent=null,message=null,timestampMs=null}={}){
  if(!Number.isSafeInteger(revision)||revision<1)fail('Revision must be a positive integer');
  if(typeof digest!=='string'||!DIGEST.test(digest))fail('Digest must be a 64-character lowercase hex SHA-256');
  if(parent!==null&&(!Number.isSafeInteger(parent)||parent<1||!byRevision(parent)))fail('Unknown parent revision');
  if(message!==null&&(typeof message!=='string'||!message||message.length>256||/[\x00-\x1f\x7f]/.test(message)))fail('Invalid revision message');
  if(timestampMs!==null&&(!Number.isSafeInteger(timestampMs)||timestampMs<0))fail('Invalid revision timestamp');
  if(byRevision(revision))fail('Duplicate revision in source history');
  if(entries.length>=MAX_HISTORY_ENTRIES)fail('Source history exceeds the '+MAX_HISTORY_ENTRIES+'-entry limit');
  entries.push(Object.freeze({revision,digest,parent,message,timestampMs}));
  entries.sort((a,b)=>order(a.revision,b.revision));
  return Object.freeze({revision,digest,parent,message,timestampMs});
 }
 function entriesView(){return Object.freeze(entries.map(clone))}
 function diff(from,to){
  const left=byRevision(from),right=byRevision(to);
  if(!left||!right)return Object.freeze({schema:SOURCE_DIFF_SCHEMA,file,from,to,status:'UNKNOWN_REVISION',
   fromDigest:left?.digest??null,toDigest:right?.digest??null,contentRetained:false,
   note:'Digest-identity diff only; source content is not retained.'});
  const identical=left.digest===right.digest;
  return Object.freeze({schema:SOURCE_DIFF_SCHEMA,file,from,to,status:identical?'IDENTICAL':'CHANGED',
   fromDigest:left.digest,toDigest:right.digest,contentRetained:false,
   note:identical?'Retained digests are identical; content identity is attested by digest only.'
    :'Retained digests differ; content identity cannot be compared because content is not retained.'});
 }
 function assertCurrent(expectedRevision){
  const current=head();
  if(current===null)fail('Source history is empty');
  if(expectedRevision!==current)fail('expectedRevision '+expectedRevision+' is not the current revision '+current+'; the lineage does not overwrite another revision');
  return expectedRevision;
 }
 return Object.freeze({file,record,entries:entriesView,head,diff,assertCurrent});
}