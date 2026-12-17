// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Native display preferences only; never persists a credential or project. */
import {randomUUID} from 'node:crypto';
import {fstatSync,readSync,lstatSync,openSync,writeFileSync,fsyncSync,closeSync,renameSync,unlinkSync,constants} from 'node:fs';
import {join} from 'node:path';
import {validateWindowSession} from './window-manager.mjs';
const limit=16384;
export function openNativeSession(directory){
 const filename=join(directory,'zarc-native-windows-v1.json');
 function read(){
  let stat;try{stat=lstatSync(filename);}catch(e){if(e.code==='ENOENT')return null;throw e;}
  if(!stat.isFile()||stat.nlink!==1||stat.size>limit)throw Error('Invalid retained native window session');
  const fd=openSync(filename,constants.O_RDONLY|(constants.O_NOFOLLOW??0));try{const opened=fstatSync(fd);if(!opened.isFile()||opened.dev!==stat.dev||opened.ino!==stat.ino||opened.nlink!==1||opened.size>limit)throw Error('Retained native window session changed');const bytes=Buffer.alloc(limit+1);let used=0;while(used<bytes.length){const n=readSync(fd,bytes,used,bytes.length-used,null);if(!n)break;used+=n;}if(used>limit)throw Error('Retained native window session exceeds limit');return validateWindowSession(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,used))));}finally{closeSync(fd);}
 }
 function save(session){
  const bytes=Buffer.from(JSON.stringify(validateWindowSession(session))+'\n');if(bytes.length>limit)throw Error('Native window session exceeds limit');
  const temp=join(directory,'.zarc-native-'+randomUUID()+'.tmp');let fd,created=false;
  try{fd=openSync(temp,'wx',0o600);created=true;writeFileSync(fd,bytes);fsyncSync(fd);closeSync(fd);fd=undefined;renameSync(temp,filename);created=false;}
  finally{if(fd!==undefined)closeSync(fd);if(created)try{unlinkSync(temp);}catch{}}
 }
 return Object.freeze({read,save});
}
