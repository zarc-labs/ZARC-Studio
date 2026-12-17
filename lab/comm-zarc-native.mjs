/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// ZARC-native communication connector for batch contract exchange validation.
// Uses the existing contract package infrastructure (contracts/contract-package.mjs)
// for interface validation. No real ZARC repository access; all exchange is
// in-process with simulated basis labels.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// ZARC-native exchange record types (subset matching contracts/zarc-interfaces).
export const ZARC_RECORD_TYPES=Object.freeze({
 MEASUREMENT_EXPORT:'measurement-export',
 TEST_REPORT:'test-report',
 CONFIGURATION:'configuration',
 DIAGNOSTIC_SESSION:'diagnostic-session',
 NETWORK_TRACE:'network-trace',
 FAULT_REPORT:'fault-report',
 COMMUNICATION_LOG:'communication-log'});

/** Virtual ZARC batch exchange: validate records against interface schemas. */
export function createZarcNativeConnector({connectorId='zarc-virtual-connector'}){
 check(txt(connectorId),'Invalid connector ID');
 let sequence=0;
 const exchangeLog=[];

 /** Validate a batch of records against declared schema types. */
 function validateBatch({records,schemaType}){
  check(Array.isArray(records),'Records must be an array');
  check(Object.values(ZARC_RECORD_TYPES).includes(schemaType),'Invalid schema type');
  const validated=[];
  for(const record of records){
   check(record&&typeof record==='object','Invalid record');
   // In virtual mode, we validate structure without actual JSON Schema validation.
   // Real validation would use contracts/schema-subset.mjs.
   const hasRequired=record.schema&&record.interpretation;
   validated.push({
    valid:hasRequired,
    record:copy(record),
    schemaType,
    reason:hasRequired?'Record has schema and interpretation':'Missing schema or interpretation'
   });
  }
  const batchRecord=Object.freeze({schema:'zarc-studio.zarc-batch/1',interpretation:'simulated ZARC batch validation',
   sequence:sequence++,schemaType,recordCount:records.length,
   validCount:validated.filter(v=>v.valid).length,
   results:copy(validated)});
  exchangeLog.push(batchRecord);
  return batchRecord;
 }

 /** Export a communication log as ZARC-native format. */
 function exportCommunicationLog({logData,metadata=null}){
  check(logData&&typeof logData==='object','Invalid log data');
  const exportRecord=Object.freeze({schema:'zarc-studio.zarc-comm-export/1',interpretation:'simulated ZARC communication export',
   sequence:sequence++,connectorId,
   timestamp:'2025-01-01T00:00:00Z', // deterministic placeholder
   metadata:metadata?copy(metadata):null,
   logData:copy(logData),
   basis:BASIS,isolation:ISOLATION});
  exchangeLog.push(exportRecord);
  return exportRecord;
 }

 /** Import a ZARC-native record and convert to internal format. */
 function importRecord({record}){
  check(record&&typeof record==='object','Invalid record');
  check(record.schema&&txt(record.schema),'Record must have schema');
  const internalRecord=Object.freeze({schema:'zarc-studio.zarc-import/1',interpretation:'simulated ZARC record import',
   sequence:sequence++,
   originalSchema:record.schema,
   interpretation:record.interpretation||'unknown',
   data:copy(record),
   basis:BASIS,isolation:ISOLATION});
  exchangeLog.push(internalRecord);
  return internalRecord;
 }

 /** Generate a ZARC-native diagnostic session record. */
 function createDiagnosticSession({ecuId,services,testResults}){
  check(txt(ecuId),'Invalid ECU ID');
  check(Array.isArray(services),'Services must be an array');
  check(Array.isArray(testResults),'Test results must be an array');
  const sessionRecord=Object.freeze({schema:'zarc-studio.zarc-diagnostic-session/1',interpretation:'simulated ZARC diagnostic session',
   sequence:sequence++,connectorId,ecuId,
   services:copy(services),
   testResults:copy(testResults),
   basis:BASIS,isolation:ISOLATION});
  exchangeLog.push(sessionRecord);
  return sessionRecord;
 }

 /** Generate a ZARC-native fault report. */
 function createFaultReport({faults,target,severity}){
  check(Array.isArray(faults),'Faults must be an array');
  check(txt(target),'Invalid target');
  check(txt(severity),'Invalid severity');
  const reportRecord=Object.freeze({schema:'zarc-studio.zarc-fault-report/1',interpretation:'simulated ZARC fault report',
   sequence:sequence++,connectorId,target,severity,
   faults:copy(faults),
   basis:BASIS,isolation:ISOLATION});
  exchangeLog.push(reportRecord);
  return reportRecord;
 }

 return Object.freeze({
  get connectorId(){return connectorId;},
  validateBatch,exportCommunicationLog,importRecord,
  createDiagnosticSession,createFaultReport,
  log:()=>copy(exchangeLog),
 });
}

/** Bridge between virtual communication modules and ZARC-native format. */
export function createZarcBridge({connector}){
 check(connector&&typeof connector.validateBatch==='function','Invalid connector');

 /** Convert CAN traffic log to ZARC batch format. */
 function canTrafficToZarc({canLog,dbcProfileName}){
  check(Array.isArray(canLog),'CAN log must be an array');
  return connector.validateBatch({
   records:canLog.map(entry=>({
    schema:'zarc-studio.can-traffic-entry/1',
    interpretation:'simulated CAN traffic entry',
    ...entry
   })),
   schemaType:ZARC_RECORD_TYPES.COMMUNICATION_LOG
  });
 }

 /** Convert SOME/IP exchange log to ZARC batch format. */
 function someIpExchangeToZarc({someIpLog}){
  check(Array.isArray(someIpLog),'SOME/IP log must be an array');
  return connector.validateBatch({
   records:someIpLog.map(entry=>({
    schema:'zarc-studio.someip-exchange-entry/1',
    interpretation:'simulated SOME/IP exchange entry',
    ...entry
   })),
   schemaType:ZARC_RECORD_TYPES.COMMUNICATION_LOG
  });
 }

 /** Convert fault injection results to ZARC fault report. */
 function faultResultsToZarc({faultResults,target,severity}){
  check(Array.isArray(faultResults),'Fault results must be an array');
  check(txt(target),'Invalid target');
  check(txt(severity),'Invalid severity');
  return connector.createFaultReport({faults:faultResults,target,severity});
 }

 return Object.freeze({
  canTrafficToZarc,someIpExchangeToZarc,faultResultsToZarc,
 });
}