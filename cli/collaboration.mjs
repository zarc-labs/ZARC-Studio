// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicit operator-only launcher, provisioning and portable backup/recovery. */
import {readFile,lstat,realpath,open,stat,readdir} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {openProjectStore,openCollaborationMetadataStore} from '../services/storage.mjs';
import {createCollaborationService} from '../services/collaboration.mjs';
import {createConfiguredAuthenticator,createCollaborationHttpServer} from '../services/collaboration-http.mjs';
import {readCredentialRegistry,createFileAuthenticator,credentialIsolationStatus,credentialModeAdmission} from '../services/collaboration-credentials.mjs';
import {newCollaborationMetadata,serializeCollaborationMetadata,parseCollaborationMetadata,collaborationState,anchorCollaborationMetadata,assertCollaborationRevision} from '../services/collaboration-metadata.mjs';
import {t} from './cli-i18n.mjs';

const RECOVERY_MARKER='collaboration.recovery-review-required';
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const HEX=/^[a-f0-9]{64}$/;
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const requireAbsolute=path=>{if(typeof path!=='string'||!isAbsolute(path))throw Error(t('cliCollabAbsolutePath'));return path;};
/* Secret-file isolation. Measured at this file's guard (previously line 26):
   `secret && process.platform!=='win32' && (info.mode & 0o077)!==0` skips the
   owner-only mode assertion entirely on Windows, and skips it for any file the
   caller declares non-secret (the TLS certificate, which is public material).
   No Windows ACL control is implemented here; the skip is recorded and exposed
   so the operator sees that isolation was NOT enforced. See
   docs/credential-file-mode-platform-limitation.md. */
const secretIsolation={readsWithoutModeEnforcement:0,lastReason:null};
export function collaborationIsolationReport(platform=process.platform) {
 return Object.freeze({status:credentialIsolationStatus(platform),
  secretReadsWithoutModeEnforcement:secretIsolation.readsWithoutModeEnforcement,
  lastSkipReason:secretIsolation.lastReason,
  note:'Structural checks (regular file, one link, bounded size) still ran on every read.'});
}
function announceIsolation() {
 const report=collaborationIsolationReport();
 if(report.status.enforced)return;
 console.error('WARNING: credential isolation NOT ENFORCED on '+report.status.platform+
  ': operator secret files were accepted without an owner-only permission check'+
  ' ('+report.secretReadsWithoutModeEnforcement+' read(s) this process).'+
  ' Same-user processes may be able to read them. See docs/credential-file-mode-platform-limitation.md');
}
async function privateFile(path,limit,secret=true) {
 requireAbsolute(path);
 const info=await lstat(path);
 if(!info.isFile()||info.nlink!==1||info.size>limit)throw Error(t('cliCollabFileBounded'));
 if(secret) {
  const admission=credentialModeAdmission({mode:info.mode});
  if(!admission.admitted)throw Error(t('cliCollabFilePrivate'));
  if(!admission.enforced){secretIsolation.readsWithoutModeEnforcement++;secretIsolation.lastReason=admission.reason;}
 }
 const bytes=await readFile(path);
 if(bytes.length>limit)throw Error(t('cliCollabFileLimit'));
 return bytes;
}
async function writePrivate(path,text) {
 requireAbsolute(path);
 const file=await open(path,'wx',0o600);
 try{await file.writeFile(text,'utf8');await file.sync();}finally{await file.close();}
}
export async function readCollaborationConfig(path) {
 const config=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await privateFile(path,1_000_000)));
 const legacy=config?.version===1&&exact(config,['version','port','tls','projects','credentials']);
 const live=config?.version===2&&exact(config,['version','port','tls','projects','credentialsFile']);
 if((!legacy&&!live)||
    !Number.isInteger(config.port)||config.port<1||config.port>65535||
    !exact(config.tls,['origin','bindAddress','keyFile','certFile'])||
    !Array.isArray(config.projects)||!config.projects.length||config.projects.length>64||
    (legacy&&(!Array.isArray(config.credentials)||config.credentials.length>1024)))throw Error(t('cliCollabConfigInvalid'));
 const ids=new Set(),roots=new Set();
 const projects=[];
 for(const item of config.projects) {
  if(!exact(item,['id','directory','initialMembers'])||typeof item.id!=='string'||!ID.test(item.id)||ids.has(item.id))
   throw Error(t('cliCollabProjectIdInvalid'));
  const root=await realpath(requireAbsolute(item.directory));
  if(!(await stat(root)).isDirectory()||roots.has(root))throw Error(t('cliCollabDistinctDir'));
  newCollaborationMetadata(item.id,item.initialMembers);
  ids.add(item.id);roots.add(root);projects.push({...item,directory:root});
 }
 if(live)await readCredentialRegistry(requireAbsolute(config.credentialsFile));
 else createConfiguredAuthenticator({credentials:config.credentials});
 return {...config,projects};
}
async function requireReviewedDirectory(directory) {
 const entries=await readdir(directory);
 if(entries.includes(RECOVERY_MARKER))throw Error(t('cliCollabReviewRequired'));
}
async function openPair(item) {
 const store=await openProjectStore(item.directory);
 try{return {id:item.id,store,metadataStore:await openCollaborationMetadataStore(item.directory),members:item.initialMembers};}
 catch(error){await store.close();throw error;}
}
async function closePair(pair) {try{await pair.metadataStore.close();}finally{await pair.store.close();}}
async function readPair(pair) {
 const project=await pair.store.read(),metadata=await pair.metadataStore.read();
 if(project.state!=='VALID'||metadata.state!=='VALID'||metadata.metadata.projectId!==pair.id)
  throw Error(t('cliCollabValidRequired'));
 assertCollaborationRevision(metadata.metadata,project.sha256,{allowPending:true});
 return {project,metadata};
}
export async function provisionCollaborationProject(item) {
 const pair=await openPair(item);
 try{
  const project=await pair.store.read();
  if(project.state!=='VALID')throw Error(t('cliCollabProvisionValid'));
  if((await pair.metadataStore.read()).state!=='MISSING')throw Error(t('cliCollabNoReprovision'));
  await pair.metadataStore.save(serializeCollaborationMetadata(newCollaborationMetadata(item.id,item.initialMembers,project.sha256)),null);
 }finally{await closePair(pair);}
}
// The supplied initial digest must be independently established from trusted
// project evidence. Refuse mismatched or historically inconsistent ledgers.
export async function anchorLegacyCollaborationProject(item,{initialSha256,expectedProjectSha256,expectedMetadataSha256}={}) {
 const pair=await openPair(item);
 try{
  const {project,metadata}=await readPair(pair);
  if(project.sha256!==expectedProjectSha256||metadata.sha256!==expectedMetadataSha256)
   throw Error(t('cliCollabLedgerChanged'));
  const anchored=anchorCollaborationMetadata(metadata.metadata,initialSha256,project.sha256);
  const saved=await pair.metadataStore.save(serializeCollaborationMetadata(anchored),metadata.sha256);
  if(saved.state!=='VALID')throw Error(t('cliCollabAnchorUnconfirmed'));
  assertCollaborationRevision(saved.metadata,project.sha256,{requireAnchor:true});
  return {projectSha256:project.sha256,metadataSha256:saved.sha256};
 }finally{await closePair(pair);}
}
export async function backupCollaborationProject(item,output) {
 const pair=await openPair(item);
 try{
  const {project,metadata}=await readPair(pair);
  if(collaborationState(metadata.metadata).pending)throw Error(t('cliCollabResolvePending'));
  const preview=await pair.store.preview(JSON.stringify(project.project));
  if(preview.sha256!==project.sha256)throw Error(t('cliCollabDigestChanged'));
  await writePrivate(output,JSON.stringify({schema:'zarc.studio-collaboration-backup/1',
   projectId:item.id,sha256:preview.sha256,projectText:preview.text,metadata:metadata.metadata},null,2));
 }finally{await closePair(pair);}
}
export async function recoverCollaborationIntoNewDirectory({directory,backup,confirmCredentialRotation=false}) {
 if(confirmCredentialRotation!==true)throw Error(t('cliCollabRotationAck'));
 const root=await realpath(requireAbsolute(directory));
 if((await readdir(root)).length)throw Error(t('cliCollabRecoveryEmpty'));
 const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await privateFile(backup,14_000_000)));
 if(!exact(value,['schema','projectId','sha256','projectText','metadata'])||
    value.schema!=='zarc.studio-collaboration-backup/1'||typeof value.projectId!=='string'||!ID.test(value.projectId)||
    typeof value.sha256!=='string'||!HEX.test(value.sha256)||typeof value.projectText!=='string'||
    digest(value.projectText)!==value.sha256)throw Error(t('cliCollabBackupInvalid'));
 const metadata=parseCollaborationMetadata(JSON.stringify(value.metadata));
 if(metadata.projectId!==value.projectId||collaborationState(metadata).pending)throw Error(t('cliCollabBackupPending'));
 assertCollaborationRevision(metadata,value.sha256);
 await writePrivate(join(root,RECOVERY_MARKER),t('cliCollabMarkerText')+'\n');
 const pair=await openPair({id:value.projectId,directory:root});
 try{
  if((await pair.store.read()).state!=='MISSING'||(await pair.metadataStore.read()).state!=='MISSING')
   throw Error(t('cliCollabRecoveryFresh'));
  const preview=await pair.store.preview(value.projectText);
  if(preview.sha256!==value.sha256)throw Error(t('cliCollabBackupNotCanonical'));
  await pair.store.save(preview.text,null);
  await pair.metadataStore.save(serializeCollaborationMetadata(metadata),null);
  const restored=await readPair(pair);
  if(restored.project.sha256!==value.sha256)throw Error(t('cliCollabDigestMismatch'));
 }finally{await closePair(pair);}
}
export async function startConfiguredCollaboration(config) {
 const pairs=[];
 let host;
 try{
  for(const item of config.projects) {
   await requireReviewedDirectory(item.directory);
   const pair=await openPair(item);pairs.push(pair);
   const {project,metadata}=await readPair(pair);
   assertCollaborationRevision(metadata.metadata,project.sha256,{allowPending:true,requireAnchor:true});
  }
  if(config.version===2)await readCredentialRegistry(config.credentialsFile);
  const auth=config.version===2?createFileAuthenticator({file:config.credentialsFile}):
   createConfiguredAuthenticator({credentials:config.credentials});
  const service=createCollaborationService({enabled:true,authenticate:auth.authenticate,projects:pairs,enforceEntityBindings:true});
  host=await createCollaborationHttpServer({enabled:true,service,port:config.port,tls:{
   origin:config.tls.origin,bindAddress:config.tls.bindAddress,
   key:await privateFile(config.tls.keyFile,128_000),cert:await privateFile(config.tls.certFile,256_000,false)
  }});
 }catch(error){for(const pair of pairs.reverse())await closePair(pair).catch(()=>{});throw error;}
 let closing;
 return Object.freeze({origin:host.origin,close(){
  return closing??=(async()=>{
   try{await host.close();}finally{const results=await Promise.allSettled(pairs.reverse().map(closePair));if(results.some(r=>r.status==='rejected'))throw Error(t('cliCollabShutdownReview'));}
  })();
 }});
}
async function main() {
 const {values,positionals}=parseArgs({allowPositionals:true,options:{
  config:{type:'string'},project:{type:'string'},output:{type:'string'},backup:{type:'string'},directory:{type:'string'},
  'authorize-collaboration':{type:'boolean',default:false},
  'acknowledge-credential-rotation':{type:'boolean',default:false},
  'initial-project-sha256':{type:'string'},'expected-project-sha256':{type:'string'},'expected-metadata-sha256':{type:'string'}
 }});
 if(!values['authorize-collaboration']||positionals.length!==1)
  throw Error(t('cliCollabAuthorizeRequired'));
 const action=positionals[0];
 if(action==='recover-new'){
  await recoverCollaborationIntoNewDirectory({directory:values.directory,backup:values.backup,confirmCredentialRotation:values['acknowledge-credential-rotation']});
  announceIsolation();
  console.log(t('cliCollabRecovered'));return;
 }
 const config=await readCollaborationConfig(values.config);
 announceIsolation();
 if(action==='serve'){
  const host=await startConfiguredCollaboration(config);
  console.log(t('cliCollabServing',{origin:host.origin}));
  const stop=()=>host.close().catch(()=>{process.exitCode=1;});
  process.once('SIGINT',stop);process.once('SIGTERM',stop);return;
 }
 const item=config.projects.find(p=>p.id===values.project);
 if(!item)throw Error(t('cliCollabProjectRequired'));
 if(action==='initialize')await provisionCollaborationProject(item);
 else if(action==='backup')await backupCollaborationProject(item,values.output);
 else if(action==='anchor-legacy'){
  const result=await anchorLegacyCollaborationProject(item,{initialSha256:values['initial-project-sha256'],
   expectedProjectSha256:values['expected-project-sha256'],expectedMetadataSha256:values['expected-metadata-sha256']});
  console.log(t('cliCollabAnchored',{digest:result.metadataSha256}));
 }
 else throw Error(t('cliCollabUnknownAction'));
 console.log(t('cliCollabCompleted'));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 main().catch(()=>{console.error(t('cliCollabRefused'));process.exitCode=1;});
