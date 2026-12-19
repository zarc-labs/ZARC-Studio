// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* The display model of one validated OAIF 2.0.0 candidate contract.

   DATA ONLY. This module returns a plain frozen object and touches no DOM, no
   document, no formatter and no translated string: what a panel shows is ST-B's
   job. Keeping the wording out is what holds this package clear of the i18n
   gate and of the browser-smoke source list, and it means the model can be
   asserted in a test and rendered by a view without either side owning the
   other's concern.

   The banner is not decoration. `AUTHORITY_BANNER` is a value the view must
   carry, because a contract rendered without it reads as an approved interface.
   This is a Milestone A candidate path: admission, release, review, approval,
   audit and qualification are all NOT_RUN or NOT_AUTHORIZED here, and nothing in
   this module may imply otherwise. */

import {MEMBER_KINDS,PRIMITIVES} from './oaif200-validate.mjs';

export const MODEL_SCHEMA='zarc-studio.oaif200-contract-model/1';
/** The OAIF candidate version this path is built against, never a Studio version. */
export const CANDIDATE_VERSION='2.0.0';
/** Every consumer of this model must surface this string, not a paraphrase. */
export const AUTHORITY_BANNER='CANDIDATE_NOT_AUTHORIZED';
export const SOURCE_AUTHORITY='zarc-labs/OAIF';
/** Fixed dispositions. Each is a non-claim, stated as such. */
export const DISPOSITIONS=Object.freeze({
 normative_admission:'NOT_APPROVED',
 consumer_cutover:'NOT_AUTHORIZED',
 release_authorization:'NOT_GRANTED',
 rights_clearance:'NOT_RECORDED',
 independent_review:'NOT_RUN',
 semantic_equivalence:'NOT_ESTABLISHED',
 runtime_conformance:'NOT_ASSESSED',
 external_semantics:'NOT_ASSESSED',
 reviewer:'NOT_RECORDED',
 review_date:'NOT_RECORDED',
});

const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;

/** The scalar domain a member resolves to, for display and for nothing else. */
function resolveDomain(typeName,types){
 if(PRIMITIVES.includes(typeName))return {primitive:typeName,named:null};
 const spec=plain(types)?types[typeName]:null;
 if(plain(spec)&&spec.kind==='scalar')return {primitive:spec.base,named:typeName};
 return {primitive:null,named:typeof typeName==='string'?typeName:null};
}

/**
 * Build the display model of a contract that `validateContract` already admitted.
 * @param {object} contract a decoded interface-contract document
 * @param {object} profilesDocument the profiles document the contract was validated against
 * @param {object} report the `{ok,findings}` report for this contract
 * @param {string|null} digest the canonical SHA-256 hex, if one was computed
 */
export function buildDisplayModel({contract,profilesDocument,report,digest=null}={}){
 if(!plain(contract))throw new TypeError('a contract document is required');
 if(!plain(profilesDocument))throw new TypeError('a profiles document must be passed in');
 const registry=plain(profilesDocument.profiles)?profilesDocument.profiles:{};
 const types=plain(contract.types)?contract.types:{};
 const members=plain(contract.members)?contract.members:{};
 const facets=plain(contract.facets)?contract.facets:{};
 const declared=Array.isArray(contract.profiles)?contract.profiles:[];
 const validated=report===undefined?null:report;

 const memberTable=Object.entries(members).map(([name,member])=>{
  if(!plain(member))return null;
  const position=(member.kind==='property'||member.kind==='event'||member.kind==='stream')?'type':'input';
  const referenced=typeof member[position]==='string'?member[position]:null;
  const domain=referenced?resolveDomain(referenced,types):{primitive:null,named:null};
  return Object.freeze({
   name,
   kind:MEMBER_KINDS.includes(member.kind)?member.kind:'UNKNOWN',
   /* The declared reference, plus what it resolves to when it is a scalar alias,
      so a view can show `Cabin` and `float32` without re-deriving either. */
   type:referenced,
   scalarDomain:domain.primitive,
   namedAlias:domain.named,
   unit:typeof member.unit==='string'?member.unit:null,
   range:Array.isArray(member.range)&&member.range.every(endpoint=>typeof endpoint==='string')
    ?Object.freeze([member.range[0],member.range[1]]):null,
   access:typeof member.access==='string'?member.access:null,
   availability:typeof member.availability==='string'?member.availability:'required',
   effect:typeof member.effect==='string'?member.effect:'read_only',
   execution:typeof member.execution==='string'?member.execution:null,
   errors:plain(member.errors)?Object.freeze(Object.keys(member.errors)):null,
   description:typeof member.description==='string'?member.description:null,
  });
 }).filter(Boolean);

 /* A profile's obligation set comes from the passed-in registry. Satisfaction is
    computed against the facets actually declared, never against a remembered
    list, so an upstream profile addition changes this output with no edit here. */
 const profileRows=declared.map(name=>{
  const spec=plain(registry[name])?registry[name]:null;
  const required=Array.isArray(spec?.required_facets)?spec.required_facets:[];
  const missing=required.filter(facet=>!Object.hasOwn(facets,facet));
  return Object.freeze({
   profile:typeof name==='string'?name:String(name),
   known:Object.hasOwn(registry,name),
   requiredFacets:Object.freeze([...required]),
   presentFacets:Object.freeze(required.filter(facet=>Object.hasOwn(facets,facet))),
   missingFacets:Object.freeze(missing),
   satisfied:Object.hasOwn(registry,name)&&!missing.length,
  });
 });

 const extensions=plain(contract.extensions)?contract.extensions:{};
 const requiredExtensions=plain(contract.required_extensions)?contract.required_extensions:{};
 const externalTypes=Object.entries(types).filter(([,spec])=>plain(spec)&&spec.kind==='external').map(([name])=>name);

 return Object.freeze({
  schema:MODEL_SCHEMA,
  identity:Object.freeze({
   format:typeof contract.format==='string'?contract.format:null,
   id:typeof contract.id==='string'?contract.id:null,
   version:typeof contract.version==='string'?contract.version:null,
   description:typeof contract.description==='string'?contract.description:null,
   /* The digest is the contract's identity, and it is only reported when it was
      actually computed. An unavailable SHA-256 is null, never a placeholder. */
   digest:typeof digest==='string'?digest:null,
   digestComputed:typeof digest==='string',
   sourceAuthority:SOURCE_AUTHORITY,
  }),
  authority:Object.freeze({
   banner:AUTHORITY_BANNER,
   milestone:'A',
   candidate_version:CANDIDATE_VERSION,
   state:'FROZEN_REVIEW_CANDIDATE',
   ...DISPOSITIONS,
  }),
  validation:Object.freeze({
   ok:validated?validated.ok!==false:null,
   findingCount:validated&&Array.isArray(validated.findings)?validated.findings.length:0,
   findings:validated&&Array.isArray(validated.findings)?Object.freeze(validated.findings):Object.freeze([]),
  }),
  members:Object.freeze(memberTable),
  memberCount:memberTable.length,
  memberKindCounts:Object.freeze(MEMBER_KINDS.reduce((counts,kind)=>{
   counts[kind]=memberTable.filter(row=>row.kind===kind).length;
   return counts;
  },{})),
  types:Object.freeze(Object.entries(types).map(([name,spec])=>Object.freeze({
   name,
   kind:plain(spec)&&typeof spec.kind==='string'?spec.kind:null,
   base:plain(spec)&&typeof spec.base==='string'?spec.base:null,
   unit:plain(spec)&&typeof spec.unit==='string'?spec.unit:null,
  }))),
  profiles:Object.freeze(profileRows),
  facets:Object.freeze({
   declared:Object.freeze(Object.keys(facets).sort()),
  }),
  /* Informational extension data stays canonical data — it is in the digest —
     but it is given no policy effect, and the model says so as a state value. */
  extensions:Object.freeze({
   informational:Object.freeze(Object.keys(extensions).sort()),
   informationalPolicyEffect:'NONE',
   required:Object.freeze(Object.keys(requiredExtensions).sort()),
   requiredState:Object.keys(requiredExtensions).length?'UNSUPPORTED_REQUIRED_EXTENSION':'NONE_DECLARED',
  }),
  /* An `external` named type carries semantics this candidate does not have, so
     its presence is reported rather than smoothed over. */
  externalTypes:Object.freeze(externalTypes),
  externalTypeState:externalTypes.length?'EXTERNAL_SEMANTICS_NOT_ASSESSED':'NONE_DECLARED',
 });
}
