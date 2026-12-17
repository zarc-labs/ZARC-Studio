// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Trusted-operator credential registry; no network or renderer-controlled paths. */
import {constants} from 'node:fs';
import {open,lstat} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';

const MAX_BYTES=1_000_000;
const HEX=/^[a-f0-9]{64}$/;
const SUBJECT=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const isHex=value=>typeof value==='string'&&HEX.test(value);
const digest=value=>createHash('sha256').update(value,'utf8').digest('hex');
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
export function createConfiguredAuthenticator({credentials,now=Date.now}={}) {
 if(!Array.isArray(credentials)||credentials.length>1024||typeof now!=='function')
  throw Error('Credential configuration required');
 const records=new Map();
 for(const record of credentials) {
  if(!exact(record,['subject','tokenSha256','expiresAt']))throw Error('Invalid collaboration credential');
  const {subject,tokenSha256,expiresAt}=record;
  if(typeof subject!=='string'||!SUBJECT.test(subject)||!isHex(tokenSha256)||
     !Number.isSafeInteger(expiresAt)||expiresAt<=0||records.has(tokenSha256))
   throw Error('Invalid collaboration credential');
  records.set(tokenSha256,{subject,expiresAt});
 }
 return Object.freeze({
  authenticate(token) {
   if(!isHex(token))return null;
   const time=now(),record=records.get(digest(token));
   return Number.isSafeInteger(time)&&time>=0&&record&&record.expiresAt>time?record.subject:null;
  },
  revoke(tokenSha256){return records.delete(tokenSha256);}
 });
}
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&
 a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&a.mode===b.mode;
function privateRecord(info) {
 return info.isFile()&&info.nlink===1n&&info.size>0n&&info.size<=BigInt(MAX_BYTES)&&
  (process.platform==='win32'||(info.mode&0o077n)===0n);
}
export async function readCredentialRegistry(file) {
 if(typeof file!=='string'||!isAbsolute(file))throw Error('Explicit absolute credential registry path required');
 const before=await lstat(file,{bigint:true});
 if(!privateRecord(before))throw Error('Credential registry must be private, bounded and regular');
 const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try {
  const opened=await handle.stat({bigint:true});
  if(!privateRecord(opened)||!same(before,opened))throw Error('Credential registry changed');
  const bytes=Buffer.alloc(Number(opened.size)+1);
  let length=0;
  while(length<bytes.length){
   const {bytesRead}=await handle.read(bytes,length,bytes.length-length,null);
   if(bytesRead===0)break;
   length+=bytesRead;
  }
  const after=await handle.stat({bigint:true}),named=await lstat(file,{bigint:true});
  if(BigInt(length)!==opened.size||!privateRecord(after)||!same(opened,after)||!same(after,named))
   throw Error('Credential registry changed during read');
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,length)));
  if(!exact(data,['version','credentials'])||data.version!==1||!Array.isArray(data.credentials)||
    data.credentials.length>1024||!data.credentials.every(record=>exact(record,['subject','tokenSha256','expiresAt'])))
   throw Error('Invalid credential registry');
  createConfiguredAuthenticator({credentials:data.credentials});
  return data.credentials;
 }finally{await handle.close();}
}

// Reload at every authorization boundary. Missing, invalid, unreadable or
// interrupted registry replacement denies new operations, never reuses cache.
// The service resolves authentication within its per-project operation queue.
export function createFileAuthenticator({file,now=Date.now}={}) {
 if(typeof file!=='string'||!isAbsolute(file)||typeof now!=='function')
  throw Error('Explicit operator credential registry required');
 return Object.freeze({
  async authenticate(token) {
   if(typeof token!=='string'||!HEX.test(token))return null;
   try {
    const credentials=await readCredentialRegistry(file);
    return createConfiguredAuthenticator({credentials,now}).authenticate(token);
   }catch{return null;}
  }
 });
}
