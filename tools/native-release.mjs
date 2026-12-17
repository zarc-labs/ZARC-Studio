// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Offline release verification. Never downloads, installs, launches or signs. */
import {createHash,timingSafeEqual} from 'node:crypto';
import {open,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {verifyArtifactSignature} from '../requirements/artifact-signature.mjs';
const SHA=/^[a-f0-9]{64}$/,REV=/^[a-f0-9]{40}$/;
const targets=Object.freeze({'windows-x64':'exe','linux-x64':'deb','linux-arm64':'deb','macos-x64':'dmg','macos-arm64':'dmg'});
const MAX=2_000_000_000,metadataLimit=32768,life=90*24*60*60*1000;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const hex=(bytes)=>createHash('sha256').update(bytes).digest('hex');
const matches=(a,b)=>typeof a==='string'&&typeof b==='string'&&SHA.test(a)&&SHA.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
export function validateReleaseManifest(v){
 if(!exact(v,['schema','product','channel','sequence','issuedAt','expiresAt','sourceRevision','artifacts'])||v.schema!==1||v.product!=='ZARC Studio'||v.channel!=='candidate'||!integer(v.sequence,1,Number.MAX_SAFE_INTEGER)||!integer(v.issuedAt,1,Number.MAX_SAFE_INTEGER)||!integer(v.expiresAt,v.issuedAt+1,v.issuedAt+life)||!REV.test(v.sourceRevision)||!Array.isArray(v.artifacts)||v.artifacts.length<1||v.artifacts.length>5)throw Error('Invalid release manifest');
 const seen=new Set();const artifacts=Array.from(v.artifacts,a=>{if(!exact(a,['target','filename','bytes','sha256','inventorySha256'])||typeof a.target!=='string'||!Object.hasOwn(targets,a.target)||seen.has(a.target)||a.filename!=='zarc-studio-'+v.sourceRevision.slice(0,12)+'-'+a.target+'-unsigned.'+targets[a.target]||!integer(a.bytes,1,MAX)||!SHA.test(a.sha256)||!SHA.test(a.inventorySha256))throw Error('Invalid release artifact');seen.add(a.target);return {...a};});
 return {...v,artifacts};
}
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
async function readVerified(path,limit,collect=false){
 const named=await lstat(path,{bigint:true});if(!named.isFile()||named.nlink!==1n||named.size<1n||named.size>BigInt(limit))throw Error('Refused nonregular or oversized release input');
 const file=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{const before=await file.stat({bigint:true});if(!before.isFile()||before.nlink!==1n||!same(named,before))throw Error('Release input changed before read');const hash=createHash('sha256'),parts=[],buf=Buffer.alloc(65536);let bytes=0;
  for(;;){const {bytesRead}=await file.read(buf,0,buf.length,null);if(!bytesRead)break;bytes+=bytesRead;if(bytes>limit)throw Error('Release input exceeds limit');const chunk=buf.subarray(0,bytesRead);hash.update(chunk);if(collect)parts.push(Buffer.from(chunk));}
  const after=await file.stat({bigint:true}),last=await lstat(path,{bigint:true});if(!same(before,after)||!same(after,last)||last.nlink!==1n||BigInt(bytes)!==after.size)throw Error('Release input changed during read');return {sha256:hash.digest('hex'),bytes,...(collect?{data:Buffer.concat(parts)}:{})};
 }finally{await file.close();}
}
export async function verifyNativeRelease({manifestPath,signaturePath,keyPath,pinnedKeySha256,target,minimumSequence,artifactPath,inventoryPath,now=Date.now()}){
 if(!SHA.test(pinnedKeySha256)||!Object.hasOwn(targets,target)||!integer(minimumSequence,0,Number.MAX_SAFE_INTEGER)||!integer(now,1,Number.MAX_SAFE_INTEGER))throw Error('Explicit trusted key pin, target and minimum sequence required');
 const [m,s,k]=await Promise.all([readVerified(manifestPath,metadataLimit,true),readVerified(signaturePath,8192,true),readVerified(keyPath,8192,true)]);
 if(!matches(k.sha256,pinnedKeySha256))throw Error('Untrusted release key');
 const proof=await verifyArtifactSignature(m.data,k.data,s.data);if(!proof.valid||!matches(proof.keySha256,pinnedKeySha256))throw Error('Release signature invalid');
 const v=validateReleaseManifest(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(m.data)));
 if(v.sequence<=minimumSequence||v.issuedAt>now||v.expiresAt<=now)throw Error('Expired, future or non-increasing release sequence');
 const expected=v.artifacts.find(a=>a.target===target);if(!expected||basename(artifactPath)!==expected.filename||basename(inventoryPath)!==expected.filename+'.inventory.json')throw Error('Wrong platform or artifact filename');
 const [artifact,inventory]=await Promise.all([readVerified(artifactPath,expected.bytes),readVerified(inventoryPath,metadataLimit,true)]);
 if(artifact.bytes!==expected.bytes||!matches(artifact.sha256,expected.sha256)||!matches(inventory.sha256,expected.inventorySha256))throw Error('Release artifact or inventory digest mismatch');
 const inv=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(inventory.data));if(inv.schema!==1||inv.target!==target||inv.sourceRevision!==v.sourceRevision||inv.signing!=='NOT_SIGNED'||inv.qualification!=='NOT_RUN'||!SHA.test(inv.electronArchiveSha256))throw Error('Inconsistent candidate inventory');
 return {schema:1,sequence:v.sequence,target,sourceRevision:v.sourceRevision,artifactSha256:artifact.sha256,inventorySha256:inventory.sha256,manifestSha256:m.sha256,keySha256:k.sha256,status:'VERIFIED_CANDIDATE_BYTES_ONLY',platformSigning:'NOT_SIGNED',acceptance:'NOT RUN',nextAction:'MANUAL_REVIEW_ONLY'};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{const {values}=parseArgs({options:{manifest:{type:'string'},signature:{type:'string'},key:{type:'string'},'key-sha256':{type:'string'},target:{type:'string'},'minimum-sequence':{type:'string'},artifact:{type:'string'},inventory:{type:'string'}}});if(!/^(0|[1-9][0-9]*)$/.test(values['minimum-sequence']??''))throw Error('Supply last accepted release sequence explicitly');console.log(JSON.stringify(await verifyNativeRelease({manifestPath:values.manifest,signaturePath:values.signature,keyPath:values.key,pinnedKeySha256:values['key-sha256'],target:values.target,minimumSequence:Number(values['minimum-sequence']),artifactPath:values.artifact,inventoryPath:values.inventory}),null,2));}catch(e){console.error('Release refused: '+e.message);process.exitCode=1;}
}
