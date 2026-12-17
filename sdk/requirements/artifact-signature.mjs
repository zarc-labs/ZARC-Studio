// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

// Detached RSA-PSS/SHA-256 verification. Trust in the provided key is external.
export async function verifyArtifactSignature(data,spki,signature,cryptoProvider=globalThis.crypto){
 if(!cryptoProvider?.subtle)throw Error('Web Crypto unavailable');
 for(const [name,value,max] of [['data',data,5000000],['public key',spki,8192],['signature',signature,8192]]){
  if(!(value instanceof Uint8Array)||!value.byteLength||value.byteLength>max)throw Error('Invalid '+name+' size');
 }
 const subtle=cryptoProvider.subtle;
 const key=await subtle.importKey('spki',spki,{name:'RSA-PSS',hash:'SHA-256'},false,['verify']);
 if(key.algorithm.modulusLength<2048||key.algorithm.modulusLength>4096)throw Error('RSA key outside supported 2048–4096 bit profile');
 const hex=async v=>Array.from(new Uint8Array(await subtle.digest('SHA-256',v)),x=>x.toString(16).padStart(2,'0')).join('');
 const valid=await subtle.verify({name:'RSA-PSS',saltLength:32},key,signature,data);
 return {valid,algorithm:'RSA-PSS/SHA-256 saltLength=32',artifactSha256:await hex(data),keySha256:await hex(spki),trust:'KEY TRUST NOT ESTABLISHED',acceptance:'NOT ASSESSED'};
}
