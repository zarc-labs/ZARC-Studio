/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Read-only structural inspection; semantic verification remains upstream.
import {loadContractPackage,admitDeliveryRecord,DELIVERY_SCHEMA_PATH} from '../contracts/contract-package.mjs';
import {validateBoundedJson} from '../core/contracts.mjs';

export const MAX_DELIVERY_BYTES=2*1024*1024;
const SHA=/^[a-f0-9]{64}$/;

// JSON.parse validates the grammar. Inspect its string and container tokens
// as well, since JSON.parse alone silently collapses repeated member names.
function rejectDuplicateNames(text){
 const stack=[];
 for(const token of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\]]/g)){
  const value=token[0];
  if(value==='{')stack.push(new Set());
  else if(value==='[')stack.push(null);
  else if(value==='}'||value===']')stack.pop();
  else if(stack.at(-1) instanceof Set){
   let end=token.index+value.length;
   while(end<text.length&&/[\t\n\r ]/.test(text[end]))end++;
   if(text[end]!==':')continue;
   const name=JSON.parse(value),members=stack.at(-1);
   if(members.has(name))throw Error('Duplicate JSON member name');
   members.add(name);
  }
  if(stack.length>64)throw Error('Delivery nesting exceeds inspection bound');
 }
}
export async function inspectDelivery(bytes,{expectedFileSha256,expectedSourceSha256,readFile,crypto=globalThis.crypto}={}){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_DELIVERY_BYTES)
  throw Error('Delivery exceeds the bounded input scope');
 if(typeof expectedFileSha256!=='string'||!SHA.test(expectedFileSha256)||
    typeof expectedSourceSha256!=='string'||!SHA.test(expectedSourceSha256))
  throw Error('Explicit expected file and source SHA-256 pins required');
 if(!crypto?.subtle)throw Error('SHA-256 provider required');
 const fileSha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  b=>b.toString(16).padStart(2,'0')).join('');
 if(fileSha256!==expectedFileSha256)throw Error('Delivery file SHA-256 mismatch');
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 const delivery=JSON.parse(text);
 rejectDuplicateNames(text);
 validateBoundedJson(delivery,'delivery');
 const pkg=await loadContractPackage({readFile,crypto});
 const admitted=admitDeliveryRecord(pkg,delivery),record=admitted.record_envelope.record;
 if(record.source_manifest_sha256!==expectedSourceSha256)throw Error('Declared source manifest SHA-256 mismatch');
 return {
  schema:'zarc-studio.recipient-delivery-inspection/1',
  scope:'SYNTHETIC STRUCTURAL PREVIEW ONLY',
  fileSha256,declaredSourceSha256:record.source_manifest_sha256,
  contractSourceRevision:pkg.integrity.source_commit,
  contractSha256:pkg.digests[DELIVERY_SCHEMA_PATH].sha256,
  recipientId:record.recipient_id,configurationId:record.configuration_id,
  declaredChecks:record.checks.map(check=>({id:check.check_id,action:check.action,
   result:check.observation.record.result})),
  structuralValidation:'PASS',sourceAuthentication:'NOT VERIFIED',
  canonicalRecordDigests:'NOT VERIFIED',semanticVerification:'NOT RUN',
  recipientDecision:'NOT_RECORDED',acceptance:'NOT RUN',conformance:'C0'
 };
}
