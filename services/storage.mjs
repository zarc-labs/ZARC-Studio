/* Trusted local operator storage. No renderer, network, provider, or implicit path access. */
import {constants} from 'node:fs';
import {open,lstat,realpath,rename,unlink} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {parseProject,serializeProject,MAX_PROJECT_BYTES} from '../lab/project.mjs';

export const PROJECT_STORE_FILES=Object.freeze({
 project:'project.json',previous:'project.previous.json',recovery:'project.recovery.json',lock:'.zarc-studio.lock'
});
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const digestPattern=/^[a-f0-9]{64}$/;
const sameIdentity=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const sameRevision=(a,b)=>sameIdentity(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
function checkExpected(value){
 if(value!==null&&(typeof value!=='string'||!digestPattern.test(value)))throw Error('Expected SHA-256 or null for a missing project');
}
function requireExpected(record,expected){
 if((record?.sha256??null)!==expected)throw Error('Stale project revision: reload before writing');
}
async function namedStat(path){
 try{return await lstat(path,{bigint:true})}catch(error){if(error.code==='ENOENT')return null;throw error}
}
async function readRecord(path,limit=MAX_PROJECT_BYTES){
 const named=await namedStat(path);
 if(!named)return null;
 if(!named.isFile()||named.nlink!==1n)throw Error('Storage entry must be a regular, non-linked file');
 if(named.size>BigInt(limit))throw Error('Storage entry exceeds the '+limit+'-byte limit');
 // NOFOLLOW and NONBLOCK are used where the host exposes them. The file
 // identity and type are checked again after opening and after the read.
 const file=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{
  const before=await file.stat({bigint:true});
  if(!before.isFile()||before.nlink!==1n||!sameRevision(named,before))throw Error('Storage entry changed before reading');
  if(before.size>BigInt(limit))throw Error('Storage entry exceeds the '+limit+'-byte limit');
  const buffer=Buffer.alloc(Number(before.size)+1);
  let used=0;
  while(used<buffer.length){
   const {bytesRead}=await file.read(buffer,used,buffer.length-used,null);
   if(!bytesRead)break;used+=bytesRead;
  }
  const after=await file.stat({bigint:true}),finalName=await namedStat(path);
  if(!finalName||!sameRevision(before,after)||!sameRevision(after,finalName)||after.nlink!==1n||BigInt(used)!==after.size)
   throw Error('Storage entry changed during reading');
  const bytes=buffer.subarray(0,used);
  return {bytes,sha256:sha256(bytes)};
 }finally{await file.close()}
}
function describe(record){
 if(!record)return {state:'MISSING',sha256:null,project:null};
 try{
  const text=new TextDecoder('utf-8',{fatal:true}).decode(record.bytes);
  const project=parseProject(text);serializeProject(project);
  return {state:'VALID',sha256:record.sha256,project};
 }catch(error){return {state:'CORRUPT',sha256:record.sha256,project:null,reason:error.message}}
}
async function syncDirectory(root){
 let handle;
 try{handle=await open(root,'r');await handle.sync();return true}
 catch{return false}
 finally{if(handle)await handle.close().catch(()=>{})}
}
export async function readPortableProjectFile(path){
 if(typeof path!=='string'||!isAbsolute(path))throw Error('Select an absolute project file');
 const record=await readRecord(path);
 if(!record)throw Error('Selected project file is missing');
 const state=describe(record);
 if(state.state!=='VALID')throw Error('Selected project file is invalid: '+state.reason);
 return serializeProject(state.project);
}

/* The root is chosen explicitly by the local operator. The lock coordinates
   instances of this service, not arbitrary writers or an adversarial filesystem.
   An interrupted owner leaves a lock for explicit operator recovery. */
export async function openProjectStore(directory){
 if(typeof directory!=='string'||!isAbsolute(directory))throw Error('Select an existing absolute project directory');
 const root=await realpath(directory),rootStat=await lstat(root,{bigint:true});
 if(!rootStat.isDirectory())throw Error('Selected project directory is not a directory');
 const path=key=>join(root,PROJECT_STORE_FILES[key]);
 const token=randomBytes(32).toString('hex'),tokenBytes=Buffer.from(token,'ascii');
 const lock=path('lock');
 let handle;
 try{handle=await open(lock,'wx',0o600)}
 catch(error){if(error.code==='EEXIST')throw Error('Project directory is locked; do not remove an active owner lock');throw error}
 let lockIdentity;
 try{
  await handle.writeFile(tokenBytes);await handle.sync();
  lockIdentity=await handle.stat({bigint:true});
 }finally{await handle.close()}
 await syncDirectory(root);
 async function assertOwned(){
  const actualRoot=await namedStat(root);
  if(!actualRoot?.isDirectory()||!sameIdentity(rootStat,actualRoot))throw Error('Project directory identity changed');
  const actualLock=await namedStat(lock);
  if(!actualLock||!sameIdentity(lockIdentity,actualLock))throw Error('Project directory lock ownership changed');
  const actual=await readRecord(lock,128);
  if(!actual||actual.sha256!==sha256(tokenBytes))throw Error('Project directory lock ownership changed');
 }
 // Serialize every read and mutation for this instance. Closing stops admission
 // immediately, then drains already admitted operations before releasing.
 let tail=Promise.resolve(),accepting=true,closing;
 function enqueue(operation){
  if(!accepting)return Promise.reject(Error('Project store is closed'));
  const result=tail.then(async()=>{await assertOwned();return operation()});
  tail=result.catch(()=>{});return result;
 }
 async function replaceFile(destination,bytes,expected){
  const temp=join(root,'.zarc-studio-write-'+randomUUID()+'.tmp');
  let file,created=false;
  try{
   await assertOwned();
   file=await open(temp,'wx',0o600);created=true;
   await file.writeFile(bytes);await file.sync();await file.close();file=null;
   await assertOwned();
   requireExpected(await readRecord(destination),expected);
   // All cooperative writers hold the same lock. A non-cooperating process can
   // still change the name after the last check; this is not a hostile-root CAS.
   await rename(temp,destination);created=false;
   return (await syncDirectory(root))?'FILE_AND_DIRECTORY_SYNCED':'FILE_SYNCED_DIRECTORY_UNCONFIRMED';
  }finally{
   if(file)await file.close().catch(()=>{});
   if(created)await unlink(temp).catch(()=>{});
  }
 }
 async function current(){return readRecord(path('project'))}
 async function previous(){return readRecord(path('previous'))}
 return Object.freeze({
  read:()=>enqueue(async()=>describe(await current())),
  save(text,expectedSha256){
   return enqueue(async()=>{
    checkExpected(expectedSha256);
    const project=parseProject(text),bytes=Buffer.from(serializeProject(project),'utf8');
    const before=await current();requireExpected(before,expectedSha256);
    if(before&&describe(before).state!=='VALID')throw Error('Current project is corrupt; use explicit recovery');
    if(before?.sha256===sha256(bytes))return {...describe(before),changed:false,durability:'UNCHANGED'};
    let backupDurability=null;
    if(before){
     const old=await previous();
     if(old&&describe(old).state!=='VALID')throw Error('Previous project is corrupt; preserve it before saving');
     if(old?.sha256!==before.sha256)backupDurability=await replaceFile(path('previous'),before.bytes,old?.sha256??null);
    }
    const durability=await replaceFile(path('project'),bytes,expectedSha256);
    return {state:'VALID',sha256:sha256(bytes),project,changed:true,durability,backupDurability};
   });
  },
  restorePrevious(expectedSha256){
   return enqueue(async()=>{
    checkExpected(expectedSha256);
    const before=await current();requireExpected(before,expectedSha256);
    const backup=await previous();
    if(!backup||describe(backup).state!=='VALID')throw Error('No valid previous project to restore');
    if(before?.sha256===backup.sha256)return {...describe(backup),changed:false,durability:'UNCHANGED'};
    let recoveryDurability=null;
    if(before){
     if(await namedStat(path('recovery')))throw Error('Recovery copy already exists; preserve or move it explicitly first');
     recoveryDurability=await replaceFile(path('recovery'),before.bytes,null);
    }
    const durability=await replaceFile(path('project'),backup.bytes,expectedSha256);
    return {...describe(backup),changed:true,durability,recoveryDurability};
   });
  },
  close(){
   if(closing)return closing;
   accepting=false;
   closing=tail.then(async()=>{await assertOwned();await unlink(lock);return {directorySynced:await syncDirectory(root)}});
   return closing;
  }
 });
}
