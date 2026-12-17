// Wave W3 engineering data platform: a bounded, in-memory record store with
// versioned schemas, typed engineering records, time-series channels, search,
// an index summary, canonical export with fail-closed re-import, retention
// review and provenance chains. Deterministic serialization: every document
// is built in a fixed field order and re-validated field by field on load.
// Storage authority (files, locks, durability) stays in services/storage.mjs;
// this module is pure data and rules with no filesystem or network access.
import {assessExpiry} from './retention-policy.mjs';

const encoder=new TextEncoder();
const size=text=>encoder.encode(text).length;
const need=(ok,message)=>{if(!ok)throw Error(message)};
const clone=value=>JSON.parse(JSON.stringify(value));
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value);
const ident=value=>text(value,96)&&/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value);
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const sha=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const finite=(value,min=-1e12,max=1e12)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const exactKeys=(object,expected)=>{
 const keys=Object.keys(object).sort();
 return keys.length===expected.length&&JSON.stringify(keys)===JSON.stringify([...expected].sort());
};

export const DATA_PLATFORM_SCHEMA='zarc-studio.data-platform/1';
export const DATA_RECORD_SCHEMA='zarc-studio.data-record/1';
export const DATA_EXPORT_SCHEMA='zarc-studio.data-export/1';
export const RECORD_KINDS=Object.freeze(['scenario','measurement','simulation-result','asset-metadata','requirement-metadata','test-evidence','engineering-fact']);
export const MAX_RECORDS=4096;
export const MAX_RECORD_BYTES=65536;
export const MAX_EXPORT_BYTES=8000000;
export const MAX_SERIES=256;
export const MAX_SAMPLES_PER_SERIES=8192;
export const MAX_DERIVED_FROM=64;

/* Per-kind payload validators. Exact field sets only, so an unsupported field
   can never ride along inside a record. */
const PAYLOAD_FIELDS={
 scenario:['description','name','steps'],
 measurement:['samples','source','unit'],
 'simulation-result':['metrics','model','status'],
 'asset-metadata':['assetId','bytes','format','sha256'],
 'requirement-metadata':['reqId','status','text'],
 'test-evidence':['evidence','result','testId'],
 'engineering-fact':['measured','statement']
};
function payload(kind,data){
 need(data&&typeof data==='object'&&!Array.isArray(data),'Record payload must be a JSON object');
 const fields=PAYLOAD_FIELDS[kind];
 need(exactKeys(data,fields),'Unsupported '+kind+' payload field');
 switch(kind){
  case 'scenario':{
   need(text(data.name,120)&&(data.description===null||text(data.description,1000)),'Invalid scenario name or description');
   need(Array.isArray(data.steps)&&data.steps.length<=512,'Scenario step limit is 512');
   for(const step of data.steps){
    need(step&&typeof step==='object'&&!Array.isArray(step)&&exactKeys(step,['action','tMs']),'Invalid scenario step field');
    need(integer(step.tMs)&&text(step.action,64),'Invalid scenario step');
   }
   break;
  }
  case 'measurement':{
   need(text(data.source,120)&&text(data.unit,32),'Invalid measurement source or unit');
   need(Array.isArray(data.samples)&&data.samples.length<=MAX_SAMPLES_PER_SERIES,'Measurement sample limit');
   for(const sample of data.samples){
    need(sample&&typeof sample==='object'&&!Array.isArray(sample)&&exactKeys(sample,['tMs','value']),'Invalid measurement sample field');
    need(integer(sample.tMs)&&finite(sample.value),'Invalid measurement sample');
   }
   break;
  }
  case 'simulation-result':{
   need(text(data.model,120)&&['complete','incomplete'].includes(data.status),'Invalid simulation result status');
   need(data.metrics&&typeof data.metrics==='object'&&!Array.isArray(data.metrics),'Invalid simulation metrics');
   const keys=Object.keys(data.metrics);
   need(keys.length>0&&keys.length<=32&&keys.every(key=>ident(key)&&finite(data.metrics[key])),'Invalid simulation metrics');
   break;
  }
  case 'asset-metadata':{
   need(ident(data.assetId)&&text(data.format,64)&&integer(data.bytes)&&(data.sha256===null||sha(data.sha256)),'Invalid asset metadata');
   break;
  }
  case 'requirement-metadata':{
   need(ident(data.reqId)&&text(data.text,2000)&&['draft','approved','verified'].includes(data.status),'Invalid requirement metadata');
   break;
  }
  case 'test-evidence':{
   need(ident(data.testId)&&['pass','fail','not-run'].includes(data.result)&&text(data.evidence,2000),'Invalid test evidence');
   break;
  }
  case 'engineering-fact':{
   need(text(data.statement,2000)&&typeof data.measured==='boolean','Invalid engineering fact');
   break;
  }
 }
 return clone(data);
}

export function createDataStore(){
 const records=new Map(),series=new Map();
 let order=0;
 function checkedProvenance(record,known){
  need(record&&typeof record==='object'&&!Array.isArray(record),'Invalid provenance');
  need(exactKeys(record,['derivedFrom','source']),'Unsupported provenance field');
  need(text(record.source,256),'Provenance source must be 1-256 characters');
  need(Array.isArray(record.derivedFrom)&&record.derivedFrom.length<=MAX_DERIVED_FROM,'Provenance derivation limit');
  const seen=new Set();
  for(const id of record.derivedFrom){
   need(ident(id),'Invalid provenance derivation id');
   need(!seen.has(id),'Duplicate provenance derivation id');
   seen.add(id);
   need(known.has(id),'Provenance derives from an unknown record: '+id);
  }
  return Object.freeze({source:record.source,derivedFrom:Object.freeze([...record.derivedFrom])});
 }
 function store(kind,id,recordedAtMs,tags,data,provenanceValue){
  need(RECORD_KINDS.includes(kind),'Unsupported record kind: '+JSON.stringify(kind));
  need(ident(id),'Record id must be 1-96 identifier characters');
  need(integer(recordedAtMs),'Record time must be a non-negative safe integer');
  need(Array.isArray(tags)&&tags.length<=16&&tags.every(tag=>text(tag,64)),'Invalid record tags');
  need(!records.has(id),'Duplicate record id: '+id);
  need(records.size<MAX_RECORDS,'Record store limit is '+MAX_RECORDS);
  const envelope={schema:DATA_RECORD_SCHEMA,kind,id,recordedAtMs,tags:[...tags],provenance:provenanceValue,data:payload(kind,data)};
  const canonical=JSON.stringify(envelope);
  need(size(canonical)<=MAX_RECORD_BYTES,'Record exceeds the byte limit');
  const stored=Object.freeze(JSON.parse(canonical));
  records.set(id,{stored,seq:order++});
  return {...stored};
 }
 return Object.freeze({
  count:()=>records.size,
  put(kind,{id,recordedAtMs,tags=[],data,provenance}){
   need(provenance&&typeof provenance==='object','Record provenance is required');
   return store(kind,id,recordedAtMs,tags,data,checkedProvenance(provenance,records));
  },
  get(id){
   const entry=records.get(id);
   need(entry,'Unknown record id: '+JSON.stringify(id));
   return clone(entry.stored);
  },
  list(kind=null){
   need(kind===null||RECORD_KINDS.includes(kind),'Unsupported record kind');
   return [...records.values()].filter(entry=>kind===null||entry.stored.kind===kind)
    .sort((a,b)=>a.seq-b.seq).map(entry=>clone(entry.stored));
  },
  /* Time-series channels: bounded samples, strictly ordered time, finite
     values. A channel never mixes units and never rewrites history. */
  createSeries(id,unit){
   need(ident(id)&&text(unit,32),'Invalid series identity or unit');
   need(!series.has(id),'Duplicate series id: '+id);
   need(series.size<MAX_SERIES,'Series limit is '+MAX_SERIES);
   series.set(id,{unit,samples:[],lastMs:null});
   return {id,unit};
  },
  appendSample(id,{tMs,value}){
   const channel=series.get(id);
   need(channel,'Unknown series id: '+JSON.stringify(id));
   need(integer(tMs)&&finite(value),'Invalid sample');
   need(channel.lastMs===null||tMs>=channel.lastMs,'Series time must not go backwards');
   need(channel.samples.length<MAX_SAMPLES_PER_SERIES,'Series sample limit is '+MAX_SAMPLES_PER_SERIES);
   channel.samples.push({tMs,value});
   channel.lastMs=tMs;
   return {id,tMs,value,unit:channel.unit};
  },
  window(id,t0,t1){
   const channel=series.get(id);
   need(channel,'Unknown series id: '+JSON.stringify(id));
   need(integer(t0)&&integer(t1)&&t0<=t1,'Invalid window');
   return Object.freeze({id,unit:channel.unit,samples:Object.freeze(channel.samples.filter(sample=>sample.tMs>=t0&&sample.tMs<=t1).map(sample=>({...sample})))});
  },
  /* Search: bounded, deterministic substring match over identity, kind, tags
     and payload text. Case-insensitive on NFC-normalized input. */
  search(query,{kind=null}={}){
   need(text(query,120),'Search query must be 1-120 characters');
   need(kind===null||RECORD_KINDS.includes(kind),'Unsupported record kind');
   const needle=query.normalize('NFC').toLowerCase();
   const matches=[];
   for(const entry of records.values()){
    const stored=entry.stored;
    if(kind!==null&&stored.kind!==kind)continue;
    const haystack=[stored.id,stored.kind,stored.data.source??'',stored.data.name??'',stored.data.model??'',stored.data.statement??'',stored.data.text??'',stored.data.evidence??'',...stored.tags].join('\u0000').normalize('NFC').toLowerCase();
    if(haystack.includes(needle))matches.push(Object.freeze({id:stored.id,kind:stored.kind}));
    if(matches.length>=256)break;
   }
   return Object.freeze(matches);
  },
  index(){
   const byKind={},tags=new Set();
   for(const entry of records.values()){
    byKind[entry.stored.kind]=(byKind[entry.stored.kind]??0)+1;
    for(const tag of entry.stored.tags)tags.add(tag);
   }
   return Object.freeze({schema:DATA_PLATFORM_SCHEMA,records:records.size,byKind:Object.freeze(byKind),tags:Object.freeze([...tags].sort()),series:Object.freeze([...series.keys()].sort())});
  },
  /* Canonical export: fixed field order everywhere, so the same logical store
     always serializes to the same bytes. Re-import re-validates every field. */
  exportText(){
   const document={schema:DATA_EXPORT_SCHEMA,platform:DATA_PLATFORM_SCHEMA,records:[...records.values()].sort((a,b)=>a.seq-b.seq).map(entry=>entry.stored),series:[...series.entries()].map(([id,channel])=>({id,unit:channel.unit,samples:channel.samples.map(sample=>({...sample}))}))};
   const canonical=JSON.stringify(document);
   need(size(canonical)<=MAX_EXPORT_BYTES,'Data export exceeds the byte limit');
   return canonical;
  },
  /* Integrity: re-run every validator over stored state and confirm the index
     agrees with the records. Returns a frozen summary or throws. */
  checkIntegrity(){
   const byKind={},seen=new Set();
   for(const entry of records.values()){
    const stored=entry.stored;
    need(!seen.has(stored.id),'Duplicate record id during integrity check');
    seen.add(stored.id);
    payload(stored.kind,stored.data);
    checkedProvenance(stored.provenance,records);
    byKind[stored.kind]=(byKind[stored.kind]??0)+1;
   }
   for(const [id,channel] of series){
    need(channel.samples.every((sample,index)=>Number.isFinite(sample.value)&&integer(sample.tMs)&&(index===0||sample.tMs>=channel.samples[index-1].tMs)),'Series integrity failure: '+id);
   }
   const index=this.index();
   need(index.records===records.size,'Index integrity failure');
   return Object.freeze({status:'INTACT',records:records.size,series:series.size,byKind:Object.freeze(byKind)});
  },
  /* Retention review delegates every expiry decision to the admitted
     retention policy; this store never deletes anything itself. Test evidence
     is always treated as required evidence, so it is never a disposal
     candidate. */
  retentionPlan({nowMs,rules}){
   need(integer(nowMs),'Retention review time must be a non-negative safe integer');
   need(Array.isArray(rules)&&rules.length<=RECORD_KINDS.length,'Retention rule limit');
   const byClass=new Map();
   for(const rule of rules){
    need(rule&&typeof rule==='object','Invalid retention rule');
    need(!byClass.has(rule.data_class),'Duplicate retention rule class');
    byClass.set(rule.data_class,rule);
   }
   const plan=[];
   for(const entry of records.values()){
    const stored=entry.stored;
    const record={data_class:stored.kind==='test-evidence'?'evidence-records':'engineering-facts',retention_start_ms:stored.recordedAtMs,active:false,required_evidence:stored.kind==='test-evidence',legal_hold:false};
    const result=assessExpiry(byClass.get(record.data_class)??null,record,nowMs);
    plan.push(Object.freeze({id:stored.id,kind:stored.kind,decision:result.decision,reason:result.reason}));
   }
   return Object.freeze(plan);
  },
  /* Provenance chain: deterministic depth-first walk back to origins through
     stored derivations. Cycle-safe because derivations may only reference
     records that already exist, and the walk never revisits an id. */
  provenanceOf(id){
   const entry=records.get(id);
   need(entry,'Unknown record id: '+JSON.stringify(id));
   const ancestors=[],visited=new Set([id]);
   const walk=current=>{
    for(const derived of records.get(current).stored.provenance.derivedFrom){
     if(visited.has(derived))continue;
     visited.add(derived);
     walk(derived);
     ancestors.push(derived);
    }
   };
   walk(id);
   return Object.freeze({id,source:entry.stored.provenance.source,derivedFrom:clone(entry.stored.provenance.derivedFrom),ancestors:Object.freeze(ancestors)});
  }
 });
}

/* Test-evidence admission helper: the platform-side entry point for turning
   a real test outcome into a bounded 'test-evidence' record. The caller must
   supply the honest result and evidence text; this helper never invents
   outcomes and never downgrades a 'fail' to a 'pass'. */
export function admitTestEvidence(store,{id,testId,result,evidence,recordedAtMs,tags=[],source,derivedFrom=[]}){
 need(store&&typeof store.put==='function','A data store is required');
 need(['pass','fail','not-run'].includes(result),'Invalid test result');
 need(text(evidence,2000),'Invalid evidence text');
 return store.put('test-evidence',{id,recordedAtMs,tags:[...tags,'test-evidence'],data:{testId,result,evidence},provenance:{source,derivedFrom}});
}

/* Unified asset catalog: binds asset identities to 'asset-metadata' records in
   a data store and keeps a digest index, so duplicate content across asset
   identities is visible as a group. The catalog adds identity uniqueness and
   the digest grouping on top of the record store; it never rewrites records. */
export function createAssetCatalog(store){
 need(store&&typeof store.put==='function'&&typeof store.get==='function','A data store is required');
 const byId=new Map(),byDigest=new Map();
 return Object.freeze({
  count:()=>byId.size,
  register({assetId,format,bytes,sha256=null,recordedAtMs,id=null,tags=[],source,derivedFrom=[]}={}){
   need(ident(assetId),'Asset id must be an identifier');
   need(text(format,64)&&integer(bytes),'Invalid asset format or byte count');
   need(sha256===null||sha(sha256),'Invalid asset digest');
   need(!byId.has(assetId),'Duplicate asset identity: '+assetId);
   const recordId=id??('asset.'+assetId);
   const record=store.put('asset-metadata',{id:recordId,recordedAtMs,tags:[...tags,'asset'],data:{assetId,bytes,format,sha256},provenance:{source,derivedFrom}});
   const entry=Object.freeze({assetId,recordId:record.id,format,bytes,sha256});
   byId.set(assetId,entry);
   if(sha256!==null){
    if(!byDigest.has(sha256))byDigest.set(sha256,[]);
    byDigest.get(sha256).push(assetId);
   }
   return {...entry};
  },
  get(assetId){
   need(byId.has(assetId),'Unknown asset: '+JSON.stringify(assetId));
   return {...byId.get(assetId)};
  },
  duplicates(){
   return [...byDigest.entries()].filter(([,ids])=>ids.length>1)
    .map(([digest,ids])=>Object.freeze({sha256:digest,assetIds:Object.freeze([...ids].sort())}))
    .sort((a,b)=>a.sha256<b.sha256?-1:1);
  },
  list(){
   return [...byId.values()].sort((a,b)=>a.assetId<b.assetId?-1:1).map(entry=>({...entry}));
  },
 });
}

/* Producer-side wiring for simulation result management: turn a
   SimulationEngine snapshot ({version,status,clock,model}, see
   lab/simulation-engine.mjs) into a bounded 'simulation-result' record.
   Metrics are derived from the engine clock (ticks, stepMs) plus optional
   caller-supplied finite scalars; the model name and provenance are the
   caller's honest declaration. Runs that never reached 'stopped' are
   admitted as 'incomplete' — nothing here fabricates provider output. */
export function admitSimulationResult(store,snapshot,{id,recordedAtMs,model,source,derivedFrom=[],metrics={}}={}){
 need(store&&typeof store.put==='function','A data store is required');
 need(snapshot&&typeof snapshot==='object'&&!Array.isArray(snapshot)&&snapshot.version===1,'Simulation engine snapshot required');
 need(['ready','running','paused','stopped'].includes(snapshot.status),'Invalid engine snapshot status');
 const clock=snapshot.clock;
 need(clock&&Number.isSafeInteger(clock.ticks)&&clock.ticks>=0&&Number.isSafeInteger(clock.stepMs)&&clock.stepMs>0,'Invalid engine clock');
 need(text(model,120),'Invalid simulation model name');
 const extra=metrics&&typeof metrics==='object'&&!Array.isArray(metrics)?metrics:{};
 const extraKeys=Object.keys(extra);
 need(extraKeys.length+2<=32,'Simulation metrics limit is 32');
 const derived={ticks:clock.ticks,stepMs:clock.stepMs};
 for(const key of extraKeys){
  need(ident(key),'Invalid simulation metric key');
  need(finite(extra[key]),'Invalid simulation metric value');
  derived[key]=extra[key];
 }
 return store.put('simulation-result',{id,recordedAtMs,tags:['simulation'],data:{metrics:derived,model,status:snapshot.status==='stopped'?'complete':'incomplete'},provenance:{source,derivedFrom}});
}

/* Re-import: build a fresh store from export text. Every record, series and
   provenance reference is re-validated before anything is admitted, so a
   tampered or drifted export fails closed instead of loading silently. */
export function restoreDataStore(text){
 need(typeof text==='string','Data export must be JSON text');
 need(size(text)<=MAX_EXPORT_BYTES,'Data export exceeds the byte limit');
 let source;
 try{source=JSON.parse(text)}catch{throw Error('Malformed data export JSON')}
 need(source&&typeof source==='object'&&!Array.isArray(source),'Data export must be a JSON object');
 need(exactKeys(source,['platform','records','schema','series']),'Unsupported data export field');
 need(source.schema===DATA_EXPORT_SCHEMA&&source.platform===DATA_PLATFORM_SCHEMA,'Unsupported data export schema');
 need(Array.isArray(source.records)&&source.records.length<=MAX_RECORDS,'Record inventory limit');
 need(Array.isArray(source.series)&&source.series.length<=MAX_SERIES,'Series inventory limit');
 const store=createDataStore();
 const ids=new Set();
 for(const record of source.records){
  need(record&&typeof record==='object'&&!Array.isArray(record),'Invalid stored record');
  need(exactKeys(record,['data','id','kind','provenance','recordedAtMs','schema','tags']),'Unsupported stored record field');
  need(record.schema===DATA_RECORD_SCHEMA,'Unsupported stored record schema');
  need(!ids.has(record.id),'Duplicate record id in export');
  ids.add(record.id);
  store.put(record.kind,{id:record.id,recordedAtMs:record.recordedAtMs,tags:record.tags,data:record.data,provenance:record.provenance});
 }
 const seriesIds=new Set();
 for(const channel of source.series){
  need(channel&&typeof channel==='object'&&!Array.isArray(channel),'Invalid stored series');
  need(exactKeys(channel,['id','samples','unit']),'Unsupported stored series field');
  need(!seriesIds.has(channel.id),'Duplicate series id in export');
  seriesIds.add(channel.id);
  store.createSeries(channel.id,channel.unit);
  let previous=null;
  for(const sample of channel.samples){
   need(sample&&typeof sample==='object'&&!Array.isArray(sample)&&exactKeys(sample,['tMs','value']),'Invalid stored sample field');
   need(previous===null||sample.tMs>=previous,'Series time must not go backwards');
   previous=sample.tMs;
   store.appendSample(channel.id,sample);
  }
 }
 return store;
}