// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Bounded deterministic test-execution accounting (mission §41, W3-TESTING).

   This module turns a scheduled campaign and the outcomes of running it into an
   execution record, an evidence appendix, an honest requirement-coverage
   account and a deterministic result visualization. It is the accounting layer:
   it aggregates only outcomes that were actually supplied and it never invents
   a result, a coverage percentage or a source digest.

   Rules that keep the accounting honest:

   * An outcome states the basis of its claim: 'measured' when the case really
     ran, 'simulated' when the result is modelled, 'declared' when nothing ran.
     The module never upgrades a basis and never presents a simulated result as
     a measurement.
   * Every outcome must name a case from the plan; an outcome for an unknown
     case is refused, and a scheduled case without an outcome is refused, so a
     campaign can never report a partial run as complete.
   * Totals are counted from the outcomes present. Nothing is imputed.
   * Coverage is derived only from recorded case-to-requirement links. A
     requirement with no link is reported unlinked; the ratio is computed from
     real counts and is labelled as computed, and a zero denominator yields null
     with a note instead of a fabricated percentage.
   * Evidence records bind a case to its outcome and state plainly that source
     digests are not asserted here; binding source hashes is the register's job.

   The module is pure: no Node built-in, no file system, no clock, no network. */
import {CODES,expect} from '../core/errors.mjs';
import {BASES,TEST_KINDS,isPlainObject,LIMITS} from './w3-test-model.mjs';

export const EXECUTION_ACCOUNTING='zarc-test-execution/1';

/* The states an outcome can carry. 'skipped' is an honest non-result: it states
   that the case did not run and why, and it is never counted as a pass. */
export const OUTCOME_STATES=Object.freeze(['passed','failed','errored','skipped']);

const FORBIDDEN_KEYS=new Set(['__proto__','constructor','prototype']);

function closedShape(value,path,required,optional){
 expect(isPlainObject(value),CODES.INVALID_INPUT,path+' must be a plain object');
 const admitted=new Set(required.concat(optional||[]));
 for(const key of Object.keys(value)){
  expect(!FORBIDDEN_KEYS.has(key),CODES.INVALID_INPUT,path+' must not carry the key '+key);
  expect(admitted.has(key),CODES.INVALID_INPUT,path+' carries an unknown field '+key);
 }
 for(const key of required)expect(Object.prototype.hasOwnProperty.call(value,key),CODES.INVALID_INPUT,path+' is missing the field '+key);
 return value;
}

function text(value,path,limit){
 expect(typeof value==='string'&&value.trim().length>0,CODES.INVALID_INPUT,path+' must be a non-blank string');
 expect(value.length<=limit,CODES.LIMIT_EXCEEDED,path+' exceeds the '+limit+'-character limit');
 return value;
}

function identifier(value,path){
 expect(typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(value),
  CODES.INVALID_INPUT,path+' must be an identifier');
 return value;
}

function choice(value,allowed,path){
 expect(allowed.includes(value),CODES.INVALID_INPUT,path+' must be one of '+allowed.join(', '));
 return value;
}

function deepFreeze(value){
 if(value!==null&&typeof value==='object'){
  for(const key of Object.keys(value))deepFreeze(value[key]);
  Object.freeze(value);
 }
 return value;
}

const frozen=value=>deepFreeze(JSON.parse(JSON.stringify(value)));

/* One outcome. A case that did not run is 'skipped' with a reason; it is never
   reported as passed. */
export function createOutcome(value){
 closedShape(value,'outcome',['caseId','state','basis'],['detail','reason']);
 identifier(value.caseId,'outcome.caseId');
 choice(value.state,OUTCOME_STATES,'outcome.state');
 choice(value.basis,BASES,'outcome.basis');
 /* A skipped outcome must state why; it is an honest non-result and is never
    counted as a pass downstream. A supplied detail or reason must be bounded
    text; neither is imputed. */
 if(value.state==='skipped'){
  expect(typeof value.reason==='string'&&value.reason.trim().length>0,
   CODES.INVALID_INPUT,'outcome.reason must be stated for a skipped outcome');
  text(value.reason,'outcome.reason',LIMITS.TEXT);
 }
 if(Object.prototype.hasOwnProperty.call(value,'detail'))text(value.detail,'outcome.detail',LIMITS.TEXT);
 if(Object.prototype.hasOwnProperty.call(value,'reason')&&value.state!=='skipped')text(value.reason,'outcome.reason',LIMITS.TEXT);
 return Object.freeze(frozen(value));
}

/* Record an execution. The plan supplies the case identities and kinds; the
   outcomes supply what actually happened. The record is a deterministic
   aggregation of the outcomes present, and it refuses a plan that is only
   partially accounted for. */
export function recordExecution(plan,outcomes){
 closedShape(plan,'plan',['id','cases']);
 identifier(plan.id,'plan.id');
 expect(Array.isArray(plan.cases),CODES.INVALID_INPUT,'plan.cases must be a list');
 expect(plan.cases.length>0,CODES.INVALID_INPUT,'plan.cases must not be empty');
 expect(plan.cases.length<=LIMITS.CASES,CODES.LIMIT_EXCEEDED,'plan.cases exceeds the '+LIMITS.CASES+' limit');
 const kinds=new Map();
 for(const entry of plan.cases){
  closedShape(entry,'plan.cases entry',['id','kind']);
  identifier(entry.id,'plan.cases entry.id');
  choice(entry.kind,TEST_KINDS,'plan.cases entry.kind');
  expect(!kinds.has(entry.id),CODES.CONFLICT,'plan repeats case '+entry.id);
  kinds.set(entry.id,entry.kind);
 }
 expect(Array.isArray(outcomes),CODES.INVALID_INPUT,'outcomes must be a list');
 expect(outcomes.length<=LIMITS.CASES,CODES.LIMIT_EXCEEDED,'outcomes exceeds the '+LIMITS.CASES+' limit');
 const byCase=new Map();
 for(const value of outcomes){
  const outcome=createOutcome(value);
  expect(kinds.has(outcome.caseId),CODES.UNKNOWN_IDENTIFIER,'outcome names unknown case '+outcome.caseId);
  expect(!byCase.has(outcome.caseId),CODES.CONFLICT,'outcome repeats case '+outcome.caseId);
  byCase.set(outcome.caseId,outcome);
 }
 for(const id of kinds.keys()){
  expect(byCase.has(id),CODES.CONFLICT,'scheduled case '+id+' has no outcome; the run is incomplete');
 }
 /* Deterministic order: outcomes are reported in plan case order. */
 const ordered=kinds.keys().reduce((list,id)=>{
  const outcome=byCase.get(id);
  list.push({...outcome,kind:kinds.get(id)});
  return list;
 },[]);
 const totals={passed:0,failed:0,errored:0,skipped:0};
 const byKind={};const byBasis={};
 for(const outcome of ordered){
  totals[outcome.state]+=1;
  byKind[outcome.kind]=(byKind[outcome.kind]||0)+1;
  byBasis[outcome.basis]=(byBasis[outcome.basis]||0)+1;
 }
 return Object.freeze({
  accounting:EXECUTION_ACCOUNTING,
  planId:plan.id,
  total:ordered.length,
  totals:Object.freeze(totals),
  byKind:Object.freeze(byKind),
  byBasis:Object.freeze(byBasis),
  complete:ordered.length===kinds.size,
  outcomes:Object.freeze(ordered),
 });
}

/* Check that an internally produced record carries the fields a consumer needs.
   These records are produced by this module, so the check asserts presence and
   version rather than refusing every extra field. */
function needs(value,fields,path){
 expect(isPlainObject(value),CODES.INVALID_INPUT,path+' must be a plain object');
 for(const field of fields){
  expect(Object.prototype.hasOwnProperty.call(value,field)&&value[field]!==undefined,
   CODES.INVALID_INPUT,path+' is missing the field '+field);
 }
 return value;
}

/* Collect an evidence appendix from an execution record. The appendix binds each
   case to its outcome and states its basis. It explicitly does not assert source
   digests; that binding belongs to the controlled register, and claiming it here
   would be a fabricated provenance. */
export function collectEvidence(execution){
 needs(execution,['accounting','planId','total','totals','outcomes'],'execution');
 expect(execution.accounting===EXECUTION_ACCOUNTING,CODES.UNSUPPORTED_VERSION,'unknown execution accounting '+String(execution.accounting));
 const records=execution.outcomes.map(outcome=>({
  caseId:outcome.caseId,
  state:outcome.state,
  basis:outcome.basis,
  detail:outcome.detail??'',
  reason:outcome.reason??null,
 }));
 return Object.freeze({
  accounting:EXECUTION_ACCOUNTING+'-evidence/1',
  planId:execution.planId,
  recordCount:records.length,
  records:Object.freeze(records.map(record=>Object.freeze(record))),
  provenance:Object.freeze({
   sourceDigestsAsserted:false,
   note:'This appendix binds cases to outcomes only. Source-file digests are not asserted here; that binding is owned by the controlled register in requirements/evidence.json.',
  }),
 });
}

/* Honest requirement coverage. Coverage is computed only from the recorded
   links and the recorded outcomes; no link is inferred and no percentage is
   invented. A requirement is 'verified' when at least one linked case passed,
   'linked' when its cases ran but none passed, and 'unlinked' when no case is
   recorded against it. */
export function accountCoverage(requirements,links,outcomes){
 expect(Array.isArray(requirements),CODES.INVALID_INPUT,'requirements must be a list');
 expect(requirements.length<=LIMITS.REQUIREMENTS,CODES.LIMIT_EXCEEDED,'requirements exceeds the '+LIMITS.REQUIREMENTS+' limit');
 const ids=requirements.map(entry=>{
  closedShape(entry,'requirements entry',['id']);
  return identifier(entry.id,'requirements entry.id');
 });
 expect(new Set(ids).size===ids.length,CODES.CONFLICT,'requirements contains duplicates');
 expect(Array.isArray(links),CODES.INVALID_INPUT,'links must be a list');
 const linkMap=new Map();
 for(const value of links){
  closedShape(value,'links entry',['caseId','requirementId']);
  identifier(value.caseId,'links entry.caseId');
  identifier(value.requirementId,'links entry.requirementId');
  expect(ids.includes(value.requirementId),CODES.UNKNOWN_IDENTIFIER,'link names unknown requirement '+value.requirementId);
  if(!linkMap.has(value.requirementId))linkMap.set(value.requirementId,new Set());
  linkMap.get(value.requirementId).add(value.caseId);
 }
 expect(Array.isArray(outcomes),CODES.INVALID_INPUT,'outcomes must be a list');
 const passed=new Set();
 for(const value of outcomes){
  closedShape(value,'outcomes entry',['caseId','state']);
  identifier(value.caseId,'outcomes entry.caseId');
  choice(value.state,OUTCOME_STATES,'outcomes entry.state');
  if(value.state==='passed')passed.add(value.caseId);
 }
 const rows=ids.map(id=>{
  const linked=[...(linkMap.get(id)??[])].sort();
  const verified=linked.some(caseId=>passed.has(caseId));
  return Object.freeze({
   requirementId:id,
   linkedCases:Object.freeze(linked),
   linkedCount:linked.length,
   status:linked.length===0?'unlinked':(verified?'verified':'linked'),
  });
 });
 const verified=rows.filter(row=>row.status==='verified').length;
 const linked=rows.filter(row=>row.status==='linked').length;
 const unlinked=rows.filter(row=>row.status==='unlinked').length;
 const total=rows.length;
 return Object.freeze({
  accounting:EXECUTION_ACCOUNTING+'-coverage/1',
  total,verified,linked,unlinked,
  /* A computed ratio, labelled as computed. A zero denominator yields null with
     a note; it never yields a fabricated 0% or 100%. */
  verifiedRatio:total===0?null:verified/total,
  ratioNote:total===0?'no requirements were provided; coverage is not assessed':'ratio computed from recorded links and passed outcomes',
  requirements:Object.freeze(rows),
 });
}

/* Deterministic result visualization data. Every number is a count of recorded
   outcomes or a computed ratio labelled as computed; nothing is a synthetic
   metric. The structure is stable so a graphical surface can render it without
   re-deriving anything. */
export function visualizeResults(execution,coverage){
 needs(execution,['accounting','planId','total','totals','byKind','byBasis','outcomes'],'execution');
 needs(coverage,['total','verified','linked','unlinked','verifiedRatio','ratioNote'],'coverage');
 const statusCounts={};
 for(const state of OUTCOME_STATES)statusCounts[state]=execution.totals[state];
 const passRate=execution.total===0?null:execution.totals.passed/execution.total;
 return Object.freeze({
  accounting:EXECUTION_ACCOUNTING+'-visualization/1',
  planId:execution.planId,
  total:execution.total,
  statusCounts:Object.freeze(statusCounts),
  kindBreakdown:Object.freeze({...execution.byKind}),
  basisBreakdown:Object.freeze({...execution.byBasis}),
  passRate:Object.freeze({value:passRate,computed:execution.total>0,note:execution.total===0?'no outcomes recorded':'computed from recorded outcomes'}),
  coverage:Object.freeze({
   total:coverage.total,verified:coverage.verified,linked:coverage.linked,unlinked:coverage.unlinked,
   verifiedRatio:coverage.verifiedRatio,ratioNote:coverage.ratioNote,
  }),
 });
}