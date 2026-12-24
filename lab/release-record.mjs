// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STU-GOV-005: release record manifest model. Records approval status,
   scope, file hashes, dependency inventory and limitations, and refuses
   incomplete records. Never signs, approves or accepts: approval is a
   reference to a review record, and an unapproved release must say so
   honestly. Pure validation; no filesystem, network or git authority. */
import {isStrictPlainObject} from '../core/contracts.mjs';
function createReleaseRecordModel(){
 const fail=m=>{throw new Error(m)};
 const plain = isStrictPlainObject;
 const closed=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const bounded=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
 const SHA=/^[a-f0-9]{64}$/,REV=/^[a-f0-9]{40}$/;
 const MAX_FILES=64,MAX_DEPENDENCIES=4096,MAX_LIMITATIONS=32;

 // Dependency inventory derived only from the committed lockfile shape
 // (lockfileVersion 3 packages map); installed metadata is never read here.
 function dependencyInventory(lock){
  if(!plain(lock)||!plain(lock.packages)||Array.isArray(lock.packages))fail('Lockfile has no package map');
  const declared=lock.packages['']??{};
  if(!plain(declared))fail('Invalid lockfile root');
  const direct=new Set(['dependencies','optionalDependencies','devDependencies'].flatMap(k=>{
   if(declared[k]!==undefined&&!plain(declared[k]))fail('Invalid lockfile dependency map');
   return Object.keys(plain(declared[k])?declared[k]:{});
  }));
  return Object.keys(lock.packages).filter(k=>k.startsWith('node_modules/')).sort().map(k=>{
   const entry=lock.packages[k]??{},name=k.slice('node_modules/'.length);
   if(typeof entry.version!=='string'||!bounded(name,120)||entry.version.length>80)fail('Invalid lockfile entry');
   return {name,version:entry.version,scope:direct.has(name)?'direct':'transitive'};
  });
 }

 function validateApproval(approval){
  if(!closed(approval,['status','reference'])||!['PENDING','APPROVED'].includes(approval.status))fail('Invalid release approval');
  if(approval.status==='PENDING'){
   // An unapproved release must be recorded honestly: no reference yet.
   if(approval.reference!=='')fail('Pending release must not claim an approval reference');
   return {status:'PENDING',reference:'',approved:false};
  }
  if(!bounded(approval.reference,200))fail('Approved release requires a non-empty approval reference');
  return {status:'APPROVED',reference:approval.reference,approved:true};
 }

 function validateReleaseRecord(record){
  if(!closed(record,['schema','release','scope','sourceRevision','approval','files','dependencies','limitations']))fail('Invalid release record');
  if(record.schema!=='zarc.studio.release-record/1')fail('Unsupported release record schema');
  if(!bounded(record.release,120))fail('Invalid release identity');
  if(!bounded(record.scope,500))fail('Release scope must be declared');
  if(typeof record.sourceRevision!=='string'||!REV.test(record.sourceRevision))fail('Invalid source revision');
  const approval=validateApproval(record.approval);
  if(!Array.isArray(record.files)||record.files.length<1||record.files.length>MAX_FILES)fail('Release must list at least one file');
  const paths=new Set();
  const files=record.files.map(f=>{
   if(!closed(f,['path','sha256'])||!bounded(f.path,300)||f.path.includes('..')||!/^[A-Za-z0-9._-][A-Za-z0-9._/-]*$/.test(f.path)||paths.has(f.path)||typeof f.sha256!=='string'||!SHA.test(f.sha256))fail('Invalid release file');
   paths.add(f.path);
   return {path:f.path,sha256:f.sha256};
  });
  if(!Array.isArray(record.dependencies)||record.dependencies.length>MAX_DEPENDENCIES)fail('Invalid dependency inventory');
  const names=new Set();
  const dependencies=record.dependencies.map(d=>{
   if(!closed(d,['name','version','scope'])||!bounded(d.name,120)||names.has(d.name)||!bounded(d.version,80)||!['direct','transitive'].includes(d.scope))fail('Invalid dependency entry');
   names.add(d.name);
   return {name:d.name,version:d.version,scope:d.scope};
  });
  if(!Array.isArray(record.limitations)||record.limitations.length<1||record.limitations.length>MAX_LIMITATIONS||record.limitations.some(l=>!bounded(l,400)))fail('Release limitations must be declared');
  return Object.freeze({schema:record.schema,release:record.release,scope:record.scope,sourceRevision:record.sourceRevision,approval:Object.freeze(approval),files:Object.freeze(files),dependencies:Object.freeze(dependencies),limitations:Object.freeze([...record.limitations]),signing:'NOT_SIGNED',acceptance:'NOT RUN'});
 }

 return Object.freeze({validateReleaseRecord,dependencyInventory});
}

export const {validateReleaseRecord,dependencyInventory}=createReleaseRecordModel();