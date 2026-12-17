// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Declarative extension lifecycle store: controlled install/disable/uninstall/update/rollback,
// version coexistence with explicit conversion adapters, and proprietary closed-source
// attestation metadata. Admission reuses the runtime validatePackage boundary unchanged;
// adapters are declarative field mappings, attestations are validated metadata. No I/O,
// no network, no executable code.
import {validatePackage} from './domain.mjs';

export const EXTENSION_LIFECYCLE_V1=Object.freeze({
  apiVersion:1,states:Object.freeze(['enabled','disabled','retained','removed']),
  proprietaryImplementation:'proprietary-closed-source',
  maxRecords:64,maxHistory:32,maxAdapters:32,
  executable:false,signatureVerification:false
});

function createExtensionLifecycle(){
 const cp=x=>JSON.parse(JSON.stringify(x));
 const fail=m=>{throw new Error(m)};
 const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
   Object.keys(value).sort().join(',')===keys;
 const key=(id,version)=>id+'@'+version;
 const rank=version=>{const [major,minor,patch]=version.split('.').map(Number);return major*1e12+minor*1e6+patch};
 const signalKey=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(x);
 const unique=(list,pick)=>new Set(list.map(pick)).size===list.length;

 function createExtensionLifecycleStore(){
  const records=new Map(),adapters=new Map();let seq=0;
  const record=(id,version)=>{
   const entry=records.get(key(id,version));
   if(!entry||entry.state==='removed')fail('Unknown installed extension version: '+key(id,version));
   return entry;
  };
  const transition=(entry,action,to)=>{
   entry.state=to;
   entry.history.push({seq:++seq,action,packageId:entry.manifest.id,version:entry.manifest.version,from:entry.previousState??null,to});
   if(entry.history.length>EXTENSION_LIFECYCLE_V1.maxHistory)entry.history.shift();
  };
  function install(manifest){
   if(records.size>=EXTENSION_LIFECYCLE_V1.maxRecords)fail('Extension lifecycle record limit exceeded');
   validatePackage(manifest);
   const m=cp(manifest),k=key(m.id,m.version);
   if(records.has(k)&&records.get(k).state!=='removed')fail('Extension version already admitted: '+k);
   if([...records.values()].some(e=>e.state==='enabled'&&e.manifest.id===m.id))
    fail('Namespace conflict; disable or update the enabled version first: '+m.id);
   records.set(k,{manifest:m,state:'enabled',previousState:null,previousVersion:null,attestation:null,
    history:[{seq:++seq,action:'install',packageId:m.id,version:m.version,from:null,to:'enabled'}]});
   return snapshot();
  }
  function disable(id,version){
   const entry=record(id,version);
   if(entry.state!=='enabled')fail('Only an enabled version can be disabled');
   transition(entry,'disable','disabled');return snapshot();
  }
  function enable(id,version){
   const entry=record(id,version);
   if(entry.state!=='disabled')fail('Only a disabled version can be enabled');
   transition(entry,'enable','enabled');return snapshot();
  }
  function uninstall(id,version){
   const entry=record(id,version);
   transition(entry,'uninstall','removed');return snapshot();
  }
  function update(manifest){
   validatePackage(manifest);
   const m=cp(manifest),baseline=[...records.values()].find(e=>e.state==='enabled'&&e.manifest.id===m.id);
   if(!baseline)fail('Update requires an enabled baseline version of '+m.id);
   if(rank(m.version)<=rank(baseline.manifest.version))fail('Update must declare a strictly newer version');
   if(records.size>=EXTENSION_LIFECYCLE_V1.maxRecords)fail('Extension lifecycle record limit exceeded');
   const k=key(m.id,m.version);
   if(records.has(k)&&records.get(k).state!=='removed')fail('Extension version already admitted: '+k);
   records.set(k,{manifest:m,state:'enabled',previousState:'retained',previousVersion:baseline.manifest.version,
    attestation:null,history:[{seq:++seq,action:'update',packageId:m.id,version:m.version,from:baseline.manifest.version,to:'enabled'}]});
   baseline.previousState='enabled';
   transition(baseline,'update-baseline','retained');
   return snapshot();
  }
  function rollback(id){
   const enabled=[...records.values()].filter(e=>e.state==='enabled'&&e.manifest.id===id);
   if(enabled.length!==1)fail('Rollback requires exactly one enabled version of '+id);
   const current=enabled[0];
   if(!current.previousVersion)fail('No previous version to roll back');
   const previous=records.get(key(id,current.previousVersion));
   if(!previous||previous.state==='removed')fail('Previous version is not retained');
   transition(current,'rollback','retained');
   transition(previous,'rollback-restore','enabled');
   return snapshot();
  }
  function versions(id){
   return [...records.values()].filter(e=>e.manifest.id===id)
    .map(e=>({version:e.manifest.version,state:e.state,attested:e.attestation!==null}))
    .sort((a,b)=>rank(b.version)-rank(a.version));
  }
  function admitted(){
   return [...records.values()].filter(e=>e.state==='enabled')
    .map(e=>cp(e.manifest)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  }
  function registerConversionAdapter(adapter){
   if(!exact(adapter,'id,signals,source,target'))fail('Invalid conversion adapter shape');
   if(typeof adapter.id!=='string'||!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(adapter.id))fail('Invalid conversion adapter id');
   if(adapters.has(adapter.id))fail('Conversion adapter already registered: '+adapter.id);
   if(adapters.size>=EXTENSION_LIFECYCLE_V1.maxAdapters)fail('Conversion adapter limit exceeded');
   for(const endpoint of [adapter.source,adapter.target]){
    if(!exact(endpoint,'packageId,version'))fail('Invalid adapter endpoint');
    record(endpoint.packageId,endpoint.version);
   }
   if(!Array.isArray(adapter.signals)||adapter.signals.length<1||adapter.signals.length>128)fail('Invalid adapter signal mappings');
   for(const mapping of adapter.signals){
    if(!exact(mapping,'from,to')||!signalKey(mapping.from)||!signalKey(mapping.to))fail('Invalid adapter signal mapping');
   }
   if(!unique(adapter.signals,m=>m.from)||!unique(adapter.signals,m=>m.to))fail('Duplicate adapter signal mapping');
   const source=[...records.values()].find(e=>e.manifest.id===adapter.source.packageId&&e.manifest.version===adapter.source.version).manifest;
   const target=[...records.values()].find(e=>e.manifest.id===adapter.target.packageId&&e.manifest.version===adapter.target.version).manifest;
   const sourceIds=new Set(source.signals.map(s=>s.id)),targetIds=new Set(target.signals.map(s=>s.id));
   for(const mapping of adapter.signals){
    if(!sourceIds.has(mapping.from))fail('Adapter source signal not declared: '+mapping.from);
    if(!targetIds.has(mapping.to))fail('Adapter target signal not declared: '+mapping.to);
   }
   adapters.set(adapter.id,{adapter:cp(adapter),source:cp(source),target:cp(target)});
   return snapshot();
  }
  function convert(adapterId,values){
   const entry=adapters.get(adapterId);
   if(!entry)fail('Unknown conversion adapter: '+adapterId);
   if(values===null||typeof values!=='object'||Array.isArray(values))fail('Invalid conversion values');
   const byFrom=new Map(entry.source.signals.map(s=>[s.id,s])),out={};
   for(const [signal,value] of Object.entries(values)){
    const mapping=entry.adapter.signals.find(m=>m.from===signal);
    if(!mapping)fail('Unknown source signal; no inferred conversion: '+signal);
    if(value!==null&&(typeof value!=='number'||!Number.isFinite(value)))fail('Non-numeric conversion sample');
    out[mapping.to]=value??null;
   }
   for(const signal of entry.adapter.signals)if(!Object.hasOwn(out,signal.to))out[signal.to]=null;
   return Object.freeze({adapter:adapterId,
    source:{packageId:entry.source.id,version:entry.source.version},
    target:{packageId:entry.target.id,version:entry.target.version},values:Object.freeze(out)});
  }
  function attest(declaration){
   if(!exact(declaration,'authorized,implementation,interfaceSignals,packageId,packageVersion'))
    fail('Invalid proprietary attestation shape');
   if(declaration.implementation!==EXTENSION_LIFECYCLE_V1.proprietaryImplementation)
    fail('Only authorized proprietary closed-source implementations are attested');
   if(declaration.authorized!==true)fail('Attestation requires explicit authorization');
   const entry=record(declaration.packageId,declaration.packageVersion);
   if(entry.attestation)fail('Extension version already attested');
   if(!Array.isArray(declaration.interfaceSignals)||declaration.interfaceSignals.length<1||
     declaration.interfaceSignals.length>128||!unique(declaration.interfaceSignals,x=>x)||
     declaration.interfaceSignals.some(x=>!signalKey(x)))fail('Invalid interface signal declaration');
   const declared=new Set(entry.manifest.signals.map(s=>s.id));
   for(const signal of declaration.interfaceSignals)if(!declared.has(signal))
    fail('Interface signal not declared by the package: '+signal);
   entry.attestation=Object.freeze({packageId:entry.manifest.id,packageVersion:entry.manifest.version,
    implementation:declaration.implementation,authorized:true,
    interfaceSignals:Object.freeze(cp(declaration.interfaceSignals)),
    internalAlgorithmsDisclosed:false});
   return entry.attestation;
  }
  function attestation(id,version){return records.get(key(id,version))?.attestation??null}
  function snapshot(){
   return Object.freeze({apiVersion:EXTENSION_LIFECYCLE_V1.apiVersion,
    packages:Object.freeze([...records.values()].map(e=>Object.freeze({id:e.manifest.id,version:e.manifest.version,
     state:e.state,attested:e.attestation!==null,transitions:e.history.length}))
     .sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:rank(b.version)-rank(a.version))),
    adapters:Object.freeze([...adapters.keys()].sort()),
    events:Object.freeze([...records.values()].flatMap(e=>e.history.map(h=>cp(h))).sort((a,b)=>a.seq-b.seq))});
  }
  return {install,disable,enable,uninstall,update,rollback,versions,admitted,
   registerConversionAdapter,convert,attest,attestation,snapshot};
 }
 return {createExtensionLifecycleStore};
}

export const {createExtensionLifecycleStore}=createExtensionLifecycle();