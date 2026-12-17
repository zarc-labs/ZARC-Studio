/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Local offline archive; no live provider, target writes, or authentication claim.
import {mkdirSync,openSync,closeSync,writeFileSync,readSync,fstatSync,fsyncSync,constants} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {TextDecoder} from 'node:util';
import {createArchive} from '../lab/measurement-analysis.mjs';
import {exportMeasurementJSON,importMeasurementJSON} from '../lab/measurement.mjs';
import {readRecording} from './measurement-inspect.mjs';

const MAX_FILE=16_000_000,MAX_TOTAL=128_000_000,MAX_SNAPSHOTS=64;
const check=(ok,message)=>{if(!ok)throw Error(message);};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const name=i=>'snapshot-'+String(i).padStart(3,'0')+'.json';
export function readBounded(path,limit=MAX_FILE){
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
 try{
  const stat=fstatSync(fd);check(stat.isFile()&&stat.size<=limit,'Expected bounded regular archive file');
  const parts=[];let total=0;
  while(true){const b=Buffer.alloc(Math.min(65536,limit-total+1)),n=readSync(fd,b,0,b.length,null);if(!n)break;total+=n;check(total<=limit,'Archive file exceeds byte limit');parts.push(b.subarray(0,n));}
  return Buffer.concat(parts,total);
 }finally{closeSync(fd);}
}
function exclusiveWrite(path,bytes){
 const fd=openSync(path,'wx',0o600);
 try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
}
const decode=bytes=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
export function buildArchive(directory,paths){
 check(Array.isArray(paths)&&paths.length>=1&&paths.length<=MAX_SNAPSHOTS,'Expected 1–64 ordered snapshot files');
 const archive=createArchive(),entries=[];let total=0;
 // An existing directory is never overwritten. An interrupted write has no
 // valid final manifest and must not be used as a completed archive.
 mkdirSync(directory,{mode:0o700});
 for(const [i,path] of paths.entries()){
  const record=readRecording(path),bytes=Buffer.from(exportMeasurementJSON(record),'utf8');
  total+=bytes.length;check(bytes.length<=MAX_FILE&&total<=MAX_TOTAL,'Archive byte capacity exceeded');
  archive.append(record);
  const file=name(i);
  exclusiveWrite(join(directory,file),bytes);
  entries.push({file,bytes:bytes.length,sha256:digest(bytes),totalEvents:archive.length});
 }
 const manifest={schema:'zarc-studio.offline-archive/1',snapshots:entries,totalBytes:total,totalEvents:archive.length,interpretation:'Local integrity checks only; no source authentication or live recording'};
 exclusiveWrite(join(directory,'manifest.json'),Buffer.from(JSON.stringify(manifest,null,2)+'\n','utf8'));
 return manifest;
}
export function openArchive(directory){
 const manifest=JSON.parse(decode(readBounded(join(directory,'manifest.json'),65536)));
 check(manifest&&manifest.schema==='zarc-studio.offline-archive/1'&&Array.isArray(manifest.snapshots)&&manifest.snapshots.length>=1&&manifest.snapshots.length<=MAX_SNAPSHOTS,'Invalid archive manifest');
 let total=0;const archive=createArchive();
 for(const [i,entry] of manifest.snapshots.entries()){
  check(entry&&entry.file===name(i)&&Number.isSafeInteger(entry.bytes)&&entry.bytes>=1&&entry.bytes<=MAX_FILE&&typeof entry.sha256==='string'&&/^[a-f0-9]{64}$/.test(entry.sha256),'Invalid archive entry');
  total+=entry.bytes;check(total<=MAX_TOTAL,'Archive byte capacity exceeded');
  const bytes=readBounded(join(directory,name(i)),entry.bytes);
  check(bytes.length===entry.bytes&&digest(bytes)===entry.sha256,'Archive digest or length mismatch');
  const record=importMeasurementJSON(decode(bytes));
  check(archive.append(record)===entry.totalEvents,'Archive event count mismatch');
 }
 check(total===manifest.totalBytes&&archive.length===manifest.totalEvents,'Archive manifest accounting mismatch');
 return Object.freeze({manifest,page:(offset,limit)=>archive.page(offset,limit),length:archive.length});
}
const count=s=>{check(typeof s==='string'&&/^(0|[1-9][0-9]*)$/.test(s)&&Number.isSafeInteger(Number(s)),'Expected nonnegative safe integer');return Number(s);};
export function archiveCommand(args){
 const [command,directory,...rest]=args;
 check(typeof directory==='string'&&directory.length>0,'Expected archive directory');
 if(command==='build')return buildArchive(directory,rest);
 if(command==='verify'&&rest.length===0){const archive=openArchive(directory);return {verifiedIntegrity:true,totalEvents:archive.length,manifest:archive.manifest};}
 if(command==='page'&&rest.length===2)return openArchive(directory).page(count(rest[0]),count(rest[1]));
 throw Error('Usage: build <new-directory> <record...> | verify <directory> | page <directory> <offset> <limit>');
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{process.stdout.write(JSON.stringify(archiveCommand(process.argv.slice(2)),null,2)+'\n');}
 catch(error){process.stderr.write('Archive refused: '+String(error.message).replace(/[\x00-\x1f\x7f]/g,'?')+'\n');process.exitCode=1;}
}
