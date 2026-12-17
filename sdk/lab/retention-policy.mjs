// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* CR-006 / STU-DATA-003: pure expiry review, never storage or transfer authority. */
const CLASSES=new Set(['engineering-facts','configuration-records','runtime-observations',
 'evidence-records','model-ai-data','calibration-policy','provenance-licence']);
export const DAY_MS=86400000;
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const fields=(obj,names)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)
 &&Object.keys(obj).length===names.length&&names.every(k=>Object.hasOwn(obj,k));
export function assessExpiry(rule,record,nowMs){
 if(!integer(nowMs))throw Error('invalid review time');
 const flags=['active','required_evidence','legal_hold'];
 if(!fields(record,['data_class','retention_start_ms',...flags])
 ||!CLASSES.has(record.data_class)||!integer(record.retention_start_ms)
 ||record.retention_start_ms>nowMs||flags.some(k=>typeof record[k]!=='boolean'))
  throw Error('invalid or unclassified record');
 const result={decision:'RETAIN',reason:'POLICY_UNAVAILABLE',deletion_authority:false,
  external_transfer_authority:false};
 for(const key of ['legal_hold','required_evidence','active']){
  if(record[key])return {...result,reason:key.toUpperCase()};
 }
 if(rule===null)return result;
 const durations=['minimum_days','maximum_days','retention_days'];
 if(!fields(rule,['data_class',...durations,'approval_ref'])
 ||rule.data_class!==record.data_class||typeof rule.approval_ref!=='string'||!rule.approval_ref.trim()
 ||durations.some(k=>!integer(rule[k])||rule[k]>Math.floor(Number.MAX_SAFE_INTEGER/DAY_MS))
 ||rule.minimum_days>rule.retention_days||rule.retention_days>rule.maximum_days)
  throw Error('invalid retention rule');
 if(nowMs-record.retention_start_ms<rule.retention_days*DAY_MS)return {...result,reason:'NOT_EXPIRED'};
 return {...result,decision:'DISPOSAL_CANDIDATE',reason:'EXPIRED'};
}
