// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Deterministic test report generation (mission §41, W3-TESTING).

   This module renders a test campaign into a stable markdown report and a stable
   JSON report. It is the publication layer: it serialises what the execution
   accounting actually recorded and it adds nothing.

   Rules that keep the report honest:

   * The report is a pure function of its inputs. Identical inputs render byte
     identical output, so a report can be diffed across runs and a drift is
     visible instead of hidden.
   * Every ratio is labelled as computed from recorded outcomes; a zero
     denominator renders as an explicit "not assessed", never as 0% or 100%.
   * The basis of each outcome is carried through (measured / simulated /
     declared). A simulated or declared result is never presented as a
     measurement, and no physical-qualification claim is made.
   * A campaign that did not run renders as NOT RUN; the report never implies a
     result that was not recorded.
   * The limitations section is part of the report, not an afterthought: it
     states what this accounting layer cannot claim.

   The module is pure: no Node built-in, no file system, no clock, no network. */
import {CODES,expect} from '../core/errors.mjs';
import {isPlainObject} from './w3-test-model.mjs';

export const TEST_REPORT='zarc-test-report/1';

function needs(value,fields,path){
 expect(isPlainObject(value),CODES.INVALID_INPUT,path+' must be a plain object');
 for(const field of fields){
  expect(Object.prototype.hasOwnProperty.call(value,field)&&value[field]!==undefined,
   CODES.INVALID_INPUT,path+' is missing the field '+field);
 }
 return value;
}

function ratio(value){
 /* A computed ratio, rendered honestly. null renders as not-assessed. */
 return value===null||value===undefined?'not assessed':(Math.round(value*10000)/100).toFixed(2)+'% (computed)';
}

function escapeCell(value){
 return String(value).replace(/\|/g,'\\|').replace(/\r?\n/g,' ');
}

/* Render the deterministic markdown report. `meta` carries campaign identity
   (campaign id, contract schema, generated-at note supplied by the caller); the
   module never invents a timestamp. */
export function renderReportMarkdown(execution,coverage,visualization,meta){
 needs(execution,['accounting','planId','total','totals','byKind','byBasis','outcomes'],'execution');
 needs(coverage,['total','verified','linked','unlinked','verifiedRatio','ratioNote'],'coverage');
 needs(visualization,['accounting','planId','statusCounts','kindBreakdown','basisBreakdown','passRate','coverage'],'visualization');
 needs(meta,['campaignId'],'meta');
 let lines=[
  '# Test campaign report',
  '',
  'Generated deterministically by `lab/w3-test-report.mjs`. This report is a pure',
  'function of the recorded outcomes; it adds no result and no metric that was not',
  'recorded. Campaign: `'+escapeCell(meta.campaignId)+'`.',
  meta.contractSchema?'\nContract surface: `'+escapeCell(meta.contractSchema)+'`.':null,
  '',
  '## Execution summary',
  '',
  '| Metric | Value |',
  '| --- | --- |',
  '| Plan | `'+escapeCell(execution.planId)+'` |',
  '| Cases accounted | '+execution.total+' |',
  '| Passed | '+execution.totals.passed+' |',
  '| Failed | '+execution.totals.failed+' |',
  '| Errored | '+execution.totals.errored+' |',
  '| Skipped | '+execution.totals.skipped+' |',
  '| Pass rate | '+ratio(visualization.passRate.value)+' |',
  '',
  'A skipped case is an honest non-result: it states that the case did not run and',
  'why, and it is never counted as a pass.',
  '',
  '## Outcome basis',
  '',
  'Each outcome carries the basis of its claim. A measured outcome ran; a simulated',
  'outcome is modelled; a declared outcome did not run. None is a physical',
  'qualification.',
  '',
  '| Basis | Outcomes |',
  '| --- | --- |',
 ];
 for(const basis of Object.keys(visualization.basisBreakdown).sort()){
  lines.push('| '+basis+' | '+visualization.basisBreakdown[basis]+' |');
 }
 lines.push(
  '',
  '## Breakdown by test kind',
  '',
  '| Kind | Cases |',
  '| --- | --- |');
 for(const kind of Object.keys(visualization.kindBreakdown).sort()){
  lines.push('| '+kind+' | '+visualization.kindBreakdown[kind]+' |');
 }
 lines.push(
  '',
  '## Per-case outcomes',
  '',
  '| Case | Kind | State | Basis | Detail |',
  '| --- | --- | --- | --- | --- |');
 for(const outcome of execution.outcomes){
  lines.push('| `'+escapeCell(outcome.caseId)+'` | '+escapeCell(outcome.kind)+' | '+outcome.state+' | '+outcome.basis+' | '+escapeCell(outcome.detail??outcome.reason??'')+' |');
 }
 lines.push(
  '',
  '## Requirement coverage',
  '',
  'Coverage is derived only from recorded case-to-requirement links and recorded',
  'outcomes. No link is inferred and no percentage is invented.',
  '',
  '| Metric | Value |',
  '| --- | --- |',
  '| Requirements | '+coverage.total+' |',
  '| Verified | '+coverage.verified+' |',
  '| Linked, not verified | '+coverage.linked+' |',
  '| Unlinked | '+coverage.unlinked+' |',
  '| Verified ratio | '+ratio(coverage.verifiedRatio)+' |',
  '',
  coverage.ratioNote,
  '');
 if(coverage.total>0){
  lines.push('| Requirement | Status | Linked cases |','| --- | --- | --- |');
  for(const row of coverage.requirements){
   lines.push('| `'+escapeCell(row.requirementId)+'` | '+row.status+' | '+(row.linkedCases.length?row.linkedCases.map(id=>'`'+escapeCell(id)+'`').join(', '):'none')+' |');
  }
  lines.push('');
 }
 lines.push(
  '## Limitations',
  '',
  '- This report accounts for executed outcomes only. It does not bind source-file',
  '  digests; that binding is owned by the controlled register.',
  '- Measured outcomes are produced by the headless runner against the published',
  '  contract tables in this repository; they are not independent or physical',
  '  qualification.',
  '- Simulated and declared outcomes are modelled or unexecuted claims and are',
  '  labelled as such wherever they appear.',
  '- Requirement coverage is not assessed when no case-to-requirement link is',
  '  recorded; the report states that instead of implying coverage.',
  '');
 return lines.filter(line=>line!==null).join('\n');
}

/* Render the deterministic JSON report. Keys are emitted in a stable order and
   the structure mirrors the markdown so a machine consumer and a human reader
   see the same facts. */
export function renderReportJson(execution,coverage,visualization,meta){
 needs(execution,['accounting','planId','total','totals','byKind','byBasis','outcomes'],'execution');
 needs(coverage,['total','verified','linked','unlinked','verifiedRatio','ratioNote','requirements'],'coverage');
 needs(visualization,['accounting','planId','statusCounts','kindBreakdown','basisBreakdown','passRate','coverage'],'visualization');
 needs(meta,['campaignId'],'meta');
 const document={
  report:TEST_REPORT,
  campaignId:meta.campaignId,
  contractSchema:meta.contractSchema??null,
  execution:{
   accounting:execution.accounting,
   planId:execution.planId,
   total:execution.total,
   totals:{...execution.totals},
   byKind:{...execution.byKind},
   byBasis:{...execution.byBasis},
   outcomes:execution.outcomes.map(outcome=>({
    caseId:outcome.caseId,kind:outcome.kind,state:outcome.state,basis:outcome.basis,
    detail:outcome.detail??null,reason:outcome.reason??null,
   })),
  },
  coverage:{
   total:coverage.total,verified:coverage.verified,linked:coverage.linked,unlinked:coverage.unlinked,
   verifiedRatio:coverage.verifiedRatio,ratioNote:coverage.ratioNote,
   requirements:coverage.requirements.map(row=>({
    requirementId:row.requirementId,status:row.status,linkedCases:[...row.linkedCases],
   })),
  },
  passRate:{value:visualization.passRate.value,computed:visualization.passRate.computed,note:visualization.passRate.note},
  limitations:[
   'Outcomes only; source digests are not asserted here.',
   'Measured outcomes are headless runs against the published contract tables, not independent or physical qualification.',
   'Simulated and declared outcomes are modelled or unexecuted claims.',
   'Coverage is not assessed without recorded case-to-requirement links.',
  ],
 };
 return JSON.stringify(document,null,2)+'\n';
}