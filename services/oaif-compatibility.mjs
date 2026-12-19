/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Studio-side draft revision comparison for OAIF compatibility analysis
// (mission §26, item S26-07). This is plain Studio logic over semver-shaped
// draft revisions: it orders revisions and summarises declared contract
// pairs. It establishes NO compatibility — OAIF draft contracts are
// REVIEW_ONLY and unapproved (mission §26), so every result here is tagged
// non-normative and never admits, qualifies or certifies anything.
//
// Pin resolution. A comparison is only meaningful against a source somebody can
// name, so the candidate-pin disposition below is reported beside every summary
// produced here. The pin is injected as data (docs/oaif-2.0.0-candidate-pin.json,
// read by tools/oaif-consume.mjs); this module holds no filesystem authority and
// imports nothing. When no pin is available the disposition is an explicit named
// unresolved state, never a quiet pass — and a comparison made against an
// unverified cache is reported unusable rather than summarised.

export const COMPARISON_SCHEMA='studio.oaif-draft-revision-comparison/1';
export const PIN_DISPOSITION_SCHEMA='studio.oaif-candidate-pin-disposition/1';
export const CANDIDATE_PIN_DOCUMENT='docs/oaif-2.0.0-candidate-pin.json';
export const CANDIDATE_PIN_SCHEMA='zarc-studio.oaif200-candidate-pin/1';

/** Distinct pin dispositions. Each one names itself; none is empty or silent. */
export const PIN_DISPOSITION=Object.freeze({
 VERIFIED:'PINNED_VERIFIED',
 ABSENT:'UNRESOLVED_PIN_ABSENT',
 INCOMPLETE:'UNRESOLVED_PIN_INCOMPLETE',
 SCHEMA:'UNRESOLVED_PIN_SCHEMA',
 CACHE_MISMATCH:'CACHE_DIGEST_MISMATCH',
 NOT_RUN:'VERIFICATION_NOT_RUN',
});

const semver=x=>typeof x==='string'&&/^\d+\.\d+\.\d+$/.test(x);

/** Compare two dotted revisions. Returns -1, 0, 1, or null when unusable. */
export function compareRevisions(left,right){
 if(!semver(left)||!semver(right))return null;
 const a=left.split('.').map(Number),b=right.split('.').map(Number);
 return a[0]-b[0]||a[1]-b[1]||a[2]-b[2];
}

/**
 * Summarise a declared draft contract pair as published in OAIF review
 * artifacts (for example the d06 negotiated-admission vectors). Every field
 * is declared surface; the summary admits nothing.
 */
export function analyzeContractPair(left,right){
 const usable=side=>side!==null&&typeof side==='object'&&typeof side.contract==='string'&&Array.isArray(side.revisions)
  &&side.revisions.every(revision=>revision!==null&&typeof revision==='object'&&semver(revision.revision));
 if(!usable(left)||!usable(right)){
  return {schema:COMPARISON_SCHEMA,normative:false,usable:false,reason:'a declared contract side with semver revisions is required'};
 }
 const common=left.revisions.filter(revision=>right.revisions.some(other=>other.revision===revision.revision));
 const digests=common.filter(revision=>right.revisions.some(other=>other.revision===revision.revision&&other.digest===revision.digest));
 const order=common.length?compareRevisions(left.revisions[0].revision,right.revisions[0].revision):null;
 return {
  schema:COMPARISON_SCHEMA,normative:false,review_only:true,usable:true,
  contract_match:left.contract===right.contract,
  left_contract:left.contract,right_contract:right.contract,
  common_revisions:common.map(revision=>revision.revision).sort(),
  digest_matches:digests.length,
  first_revision_order:order===null?'UNAVAILABLE':order===0?'SAME':order<0?'LEFT_OLDER':'LEFT_NEWER',
  acceptance:'NOT RUN',
 };
}

const isPlain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const isHex=(x,length)=>typeof x==='string'&&x.length===length*2&&/^[a-f0-9]+$/.test(x);

/**
 * Name the candidate-pin disposition of a comparison made against injected data.
 *
 * `pin` is the parsed CANDIDATE_PIN_DOCUMENT (or nothing when it is absent).
 * `verification` is the per-file verification result produced by
 * tools/oaif-consume.mjs, or nothing when no verification ran. The function never
 * claims compatibility, support or conformance: it records which source state a
 * comparison was made against, and reports an unusable comparison when that state
 * is unresolved or when a cache row failed its digest.
 *
 * @param {{pin?:object|null,verification?:object|null}} input injected data only
 * @returns {object} a frozen disposition record carrying a named state
 */
export function describeCandidatePinDisposition({pin=null,verification=null}={}){
 const base={
  schema:PIN_DISPOSITION_SCHEMA,document:CANDIDATE_PIN_DOCUMENT,
  normative:false,review_only:true,compatibility_claim:'NOT ESTABLISHED',
  pin_commit:null,candidate_version:null,file_count:0,matched:0,
  acceptance:'NOT RUN',independent_review:'NOT RUN',
  reviewer:'NOT_RECORDED',review_date:'NOT_RECORDED',
 };
 const fail=disposition=>Object.freeze({...base,disposition,usable:false});
 if(pin===null||pin===undefined)return fail(PIN_DISPOSITION.ABSENT);
 if(!isPlain(pin))return fail(PIN_DISPOSITION.INCOMPLETE);
 if(pin.schema!==CANDIDATE_PIN_SCHEMA)return fail(PIN_DISPOSITION.SCHEMA);
 const commit=isHex(pin.commit,20)?pin.commit:null;
 const files=Array.isArray(pin.files)?pin.files:[];
 if(!commit||!files.length)return fail(PIN_DISPOSITION.INCOMPLETE);
 const version=typeof pin.candidate_version==='string'&&pin.candidate_version.length<=32?pin.candidate_version:null;
 if(verification!==null&&verification!==undefined){
  if(!isPlain(verification))return fail(PIN_DISPOSITION.INCOMPLETE);
  const counts=verification.counts;
  if(isPlain(counts)&&Object.entries(counts).some(([status,count])=>status!=='MATCHED'&&count>0))return fail(PIN_DISPOSITION.CACHE_MISMATCH);
  const matched=typeof verification.matched==='number'?verification.matched:0;
  const fileCount=typeof verification.file_count==='number'?verification.file_count:files.length;
  if(!(fileCount>0&&verification.ok===true&&matched===fileCount))return fail(PIN_DISPOSITION.NOT_RUN);
  return Object.freeze({...base,disposition:PIN_DISPOSITION.VERIFIED,usable:true,
   pin_commit:commit,candidate_version:version,file_count:fileCount,matched});
 }
 return Object.freeze({...base,disposition:PIN_DISPOSITION.NOT_RUN,usable:false,
  pin_commit:commit,candidate_version:version,file_count:files.length,matched:0});
}

/**
 * Summarise a declared draft contract pair only against a resolvable pin.
 *
 * This is the pin-resolving counterpart of analyzeContractPair: with no usable
 * pin, or with a cache that failed verification, it returns the named unresolved
 * disposition and refuses to produce a comparison rather than degrading quietly.
 */
export function analyzeContractPairAgainstPin(left,right,{pin=null,verification=null}={}){
 const disposition=describeCandidatePinDisposition({pin,verification});
 if(!disposition.usable){
  return {schema:COMPARISON_SCHEMA,normative:false,review_only:true,usable:false,
   reason:'a resolvable candidate pin with verified digests is required',candidate_pin:disposition};
 }
 const comparison=analyzeContractPair(left,right);
 if(!comparison.usable)return comparison;
 return {...comparison,usable:true,candidate_pin:disposition};
}