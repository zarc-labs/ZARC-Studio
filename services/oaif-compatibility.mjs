/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Studio-side draft revision comparison for OAIF compatibility analysis
// (mission §26, item S26-07). This is plain Studio logic over semver-shaped
// draft revisions: it orders revisions and summarises declared contract
// pairs. It establishes NO compatibility — OAIF draft contracts are
// REVIEW_ONLY and unapproved (mission §26), so every result here is tagged
// non-normative and never admits, qualifies or certifies anything.

export const COMPARISON_SCHEMA='studio.oaif-draft-revision-comparison/1';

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