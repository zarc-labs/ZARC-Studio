// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* Verification of the vendored OAIF 2.0.0 candidate surface.

   This is what makes "a clean clone with no sibling OAIF checkout" a real claim.
   `examples/oaif-2.0.0/index.json` records, per file, the byte count and the
   SHA-256 that `tools/oaif200-pin.mjs` measured against the git object store at
   the pinned revision. Here those two identities are recomputed from the bytes
   that are actually on disk. Nothing is taken on trust from the index, and
   nothing is asked of a sibling checkout.

   Per-file rows only. There is no aggregate digest over the set: one changed
   file must name itself, not move a number nobody can attribute.

   `crypto` and `readFile` are injected, exactly as the canonical module injects
   `crypto`, because `core` holds no filesystem and no platform authority. A
   missing file, an unreadable file, a moved byte count and a changed digest are
   four different rows, and an empty index is a failure rather than a pass. */

import {verifyDigestHex} from './oaif200-canonical.mjs';

export const INDEX_SCHEMA='zarc-studio.oaif200-vendored-index/1';
/** The sorted key set one index row must carry, and nothing more. */
const INDEX_ROW_KEYS='bytes,gitBlob,originPath,path,sha256';
/** Outcomes are distinct so a missing file can never read as a matched one. */
export const PIN_STATUS=Object.freeze(['MATCHED','DIGEST_MISMATCH','BYTE_COUNT_MISMATCH','UNREADABLE','MISSING','INDEX_INVALID','NO_CRYPTO']);

const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;

/** Structural admission of an index document. Shape only, never content. */
export function checkIndexShape(index){
 const problems=[];
 if(!plain(index))return ['the index must be a mapping'];
 if(index.schema!==INDEX_SCHEMA)problems.push('unexpected index schema '+JSON.stringify(index.schema));
 if(!/^[0-9a-f]{40}$/.test(String(index.revision??'')))problems.push('the index records no 40-hex revision');
 if(index.normative_admission!==false)problems.push('the index must record normative_admission false');
 if(index.consumer_cutover!=='NOT_AUTHORIZED')problems.push('the index must record consumer_cutover NOT_AUTHORIZED');
 if(index.status!=='CANDIDATE_NOT_AUTHORIZED')problems.push('the index must record status CANDIDATE_NOT_AUTHORIZED');
 if(!Array.isArray(index.files)||!index.files.length)problems.push('the index lists no files');
 if(typeof index.file_count!=='number'||index.file_count!==(Array.isArray(index.files)?index.files.length:0))problems.push('the index file_count disagrees with its files array');
 if(Array.isArray(index.files))for(const [position,row] of index.files.entries()){
  if(!plain(row)){problems.push('index row '+position+' is not a mapping');continue}
  const keys=Object.keys(row).sort().join(',');
  if(keys!==INDEX_ROW_KEYS)problems.push('index row '+position+' carries an unexpected key set: '+keys);
  if(typeof row.path!=='string'||!row.path.length)problems.push('index row '+position+' has no path');
  if(typeof row.originPath!=='string'||!row.originPath.length)problems.push('index row '+position+' has no originPath');
  if(!Number.isSafeInteger(row.bytes)||row.bytes<0)problems.push('index row '+position+' has no byte count');
  if(!verifyDigestHex(row.sha256))problems.push('index row '+position+' has a malformed sha256');
  if(!/^[0-9a-f]{40}$/.test(String(row.gitBlob)))problems.push('index row '+position+' has a malformed gitBlob');
 }
 return problems;
}

/** Hex SHA-256 of `bytes` using the injected WebCrypto object. */
async function sha256Hex(bytes,crypto){
 const digest=await crypto.subtle.digest('SHA-256',new Uint8Array(bytes));
 return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

/**
 * Recompute every recorded identity from the bytes actually present.
 * @param {object} index the parsed `index.json`
 * @param {(path:string)=>Promise<Uint8Array>|Uint8Array} readFile reader for vendored paths
 * @param {{subtle:object}} crypto a WebCrypto-shaped object
 * @returns {Promise<object>} per-file rows plus counts; `ok` needs every row MATCHED
 */
export async function verifyPinnedSet({index,readFile,crypto}={}){
 const shape=checkIndexShape(index);
 if(shape.length)return {ok:false,reason:'the vendored index is inadmissible',problems:shape,rows:[],counts:{},fileCount:0,matched:0};
 if(typeof readFile!=='function')return {ok:false,reason:'a byte reader must be injected',problems:['readFile is not a function'],rows:[],counts:{},fileCount:0,matched:0};
 if(!crypto||!crypto.subtle||typeof crypto.subtle.digest!=='function')return {ok:false,reason:'SHA-256 verification is unavailable without an injected WebCrypto object',problems:['crypto.subtle.digest is missing'],rows:[],counts:{},fileCount:index.files.length,matched:0};

 const rows=[];
 const counts={MATCHED:0,DIGEST_MISMATCH:0,BYTE_COUNT_MISMATCH:0,UNREADABLE:0,MISSING:0};
 for(const entry of index.files){
  let bytes;
  try{bytes=await readFile(entry.path)}
  catch(error){
   const code=error&&error.code==='ENOENT'?'MISSING':'UNREADABLE';
   counts[code]++;
   rows.push(Object.freeze({path:entry.path,status:code,expectedBytes:entry.bytes,actualBytes:null,expectedSha256:entry.sha256,actualSha256:null,reason:code==='MISSING'?'the vendored file is absent':'the vendored file could not be read'}));
   continue;
  }
  if(!(bytes instanceof Uint8Array)){
   counts.UNREADABLE++;
   rows.push(Object.freeze({path:entry.path,status:'UNREADABLE',expectedBytes:entry.bytes,actualBytes:null,expectedSha256:entry.sha256,actualSha256:null,reason:'the reader must return a Uint8Array of actual bytes'}));
   continue;
  }
  const actual=await sha256Hex(bytes,crypto);
  const bytesMatched=bytes.length===entry.bytes;
  const digestMatched=actual===entry.sha256;
  /* A byte-count move and a digest move are reported separately: a same-length
     edit is the tamper case, and a truncated copy is not the same finding. */
  const status=bytesMatched&&digestMatched?'MATCHED':bytesMatched?'DIGEST_MISMATCH':'BYTE_COUNT_MISMATCH';
  counts[status]++;
  rows.push(Object.freeze({path:entry.path,status,expectedBytes:entry.bytes,actualBytes:bytes.length,expectedSha256:entry.sha256,actualSha256:actual,
   reason:status==='MATCHED'?null:status==='DIGEST_MISMATCH'?'the bytes differ from the recorded digest at an unchanged length':'the byte count differs from the record'}));
 }
 const fileCount=index.files.length;
 /* An empty measurement is never a success: every count must be accounted for,
    and a run that checked nothing cannot be reported as clean. */
 const accounted=Object.values(counts).reduce((total,value)=>total+value,0)===fileCount;
 return {
  ok:fileCount>0&&accounted&&counts.MATCHED===fileCount,
  revision:index.revision,
  origin_repository:index.origin_repository,
  status:'CANDIDATE_NOT_AUTHORIZED',
  normative_admission:false,
  consumer_cutover:'NOT_AUTHORIZED',
  fileCount,
  matched:counts.MATCHED,
  counts,
  rows:Object.freeze(rows),
  problems:accounted?[]:['the per-file rows do not account for every index entry'],
 };
}
