/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Diagnostic result export (mission §32): one bounded, closed-shape bundle of
// the virtual diagnostic environment's artifacts with an explicit information
// class per section. Export never upgrades a class and never claims acceptance.
import {INFORMATION_CLASSES} from './session.mjs';

const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const MAX_EXPORT=2000000;

const SECTIONS=['environment','faultMemory','health','faultTreeEvaluation','recoveryVerification','history','sessionRequestLog'];

export function bundleDiagnosticResults({environmentId,informationClass='SIMULATED',environment,faultMemory,health,faultTreeEvaluation=null,recoveryVerification=null,history=null,sessionRequestLog=null}){
 check(identifier(environmentId),'Invalid environment identifier');
 check(INFORMATION_CLASSES.includes(informationClass),'Invalid information class');
 const sections={
  environment:environment==null?null:copy({environmentId,definedState:environment.definedState(),activeFaults:environment.activeFaults,faultRecords:environment.faultRecords,stepCount:environment.stepCount}),
  faultMemory:copy(faultMemory),
  health:copy(health),
  faultTreeEvaluation:faultTreeEvaluation===null?null:copy(faultTreeEvaluation),
  recoveryVerification:recoveryVerification===null?null:copy(recoveryVerification),
  history:history===null?null:copy(history),
  sessionRequestLog:sessionRequestLog===null?null:copy(sessionRequestLog)
 };
 const bundle={schema:'zarc-studio.diagnostic-results/1',environmentId,informationClass,sections,
  provenance:{note:'Virtual diagnostic environment export; every section keeps its own information class',classes:[...INFORMATION_CLASSES]},
  acceptance:'NOT RUN'};
 const text=JSON.stringify(bundle);
 check(text.length<=MAX_EXPORT,'Diagnostic result export exceeds the exchange limit');
 return copy(bundle);
}

export function exportDiagnosticResultsJSON(bundle){
 const output=JSON.stringify(validateDiagnosticResults(bundle));
 check(output.length<=MAX_EXPORT,'Diagnostic result export exceeds the exchange limit');
 return output;
}

export function validateDiagnosticResults(input){
 const bundle=typeof input==='string'?JSON.parse(input):input;
 check(fields(bundle,['schema','environmentId','informationClass','sections','provenance','acceptance'])&&bundle.schema==='zarc-studio.diagnostic-results/1'&&identifier(bundle.environmentId)&&INFORMATION_CLASSES.includes(bundle.informationClass)&&bundle.acceptance==='NOT RUN','Invalid diagnostic result bundle');
 check(plain(bundle.sections)&&Object.keys(bundle.sections).length===SECTIONS.length&&SECTIONS.every(k=>Object.hasOwn(bundle.sections,k)),'Invalid diagnostic result sections');
 const s=bundle.sections;
 check(s.environment===null||(fields(s.environment,['environmentId','definedState','activeFaults','faultRecords','stepCount'])&&s.environment.environmentId===bundle.environmentId),'Invalid environment section');
 check(fields(s.faultMemory,['schema','informationClass','entries','interpretation','acceptance'])&&s.faultMemory.schema==='zarc-studio.dtc-memory/1','Invalid fault-memory section');
 check(fields(s.health,['schema','informationClass','environmentId','ecus','activeFaultCount','interpretation','isolationLabel','acceptance'])&&s.health.schema==='zarc-studio.ecu-health-report/1','Invalid health section');
 check(s.faultTreeEvaluation===null||(fields(s.faultTreeEvaluation,['schema','informationClass','treeId','states','confirmedCauses','observedSymptoms','ruledOutCauses','interpretation','acceptance'])&&s.faultTreeEvaluation.schema==='zarc-studio.fault-tree-evaluation/1'),'Invalid fault-tree section');
 check(s.recoveryVerification===null||(fields(s.recoveryVerification,['schema','informationClass','environmentId','timeMs','verified','perChannel','measured','faults','isolationLabel','acceptance'])&&s.recoveryVerification.schema==='zarc-studio.recovery-verification/1'),'Invalid recovery section');
 check(s.history===null||s.history.schema==='zarc-studio.diagnostic-history/1','Invalid history section');
 check(s.sessionRequestLog===null||Array.isArray(s.sessionRequestLog),'Invalid session request log section');
 // The bundle label never overstates the section evidence: it must equal the
 // strongest information class actually present in the classed sections. A
 // relabelled (upgraded) bundle is refused; a synthetic section inside a
 // simulated bundle is fine, an unbacked claim is not.
 const rank=cls=>INFORMATION_CLASSES.indexOf(cls);
 const sectionClasses=[s.faultMemory,s.health,s.faultTreeEvaluation,s.recoveryVerification].filter(x=>x!==null).map(x=>x.informationClass);
 check(sectionClasses.length>0,'Diagnostic result bundle has no classed sections');
 const strongest=sectionClasses.reduce((best,cls)=>rank(cls)>rank(best)?cls:best,sectionClasses[0]);
 check(rank(strongest)===rank(bundle.informationClass),'Diagnostic result bundle information class does not match the section evidence: strongest section class is '+strongest+', bundle declares '+bundle.informationClass);
 return copy(bundle);
}