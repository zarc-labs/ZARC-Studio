import {MeasurementSession,signalKey} from './measurement.mjs';
import {Recorder,validatePackage} from './domain.mjs';
// Authorized vendor supplies a declarative package AND recorded JSON data.
// No transport acquisition, arbitrary code, reverse engineering or raw bus decoding.
export function importVendorCapture(packages,data){
 if(!data||data.version!==1||typeof data.packageId!=='string'||typeof data.packageVersion!=='string'||typeof data.clockDomain!=='string'||!data.clockDomain||data.clockDomain.length>100||!Array.isArray(data.frames)||data.frames.length<1||data.frames.length>10000)throw Error('Invalid vendor recording');
 const m=packages.find(x=>x.id===data.packageId&&x.version===data.packageVersion);if(!m)throw Error('Install the exact authorized vendor definition first');validatePackage(m);
 const defs=new Map(m.signals.map(s=>[s.id,s])),r=new Recorder(data.frames.length);let last=-1;
 for(const frame of data.frames){
  if(!frame||!Number.isSafeInteger(frame.timestampMs)||frame.timestampMs<0||frame.timestampMs<last||!frame.values||typeof frame.values!=='object'||Array.isArray(frame.values))throw Error('Invalid vendor frame or ordering');
  last=frame.timestampMs;
  if(Object.keys(frame.values).some(k=>!defs.has(k)))throw Error('Unknown vendor signal; no inferred decoding');
  const samples=m.signals.map(s=>{
   const value=Object.hasOwn(frame.values,s.id)?frame.values[s.id]:null;
   if(value!==null&&!Number.isFinite(value))throw Error('Non-numeric vendor sample');
   return {id:m.id+'/v'+s.schemaVersion+'/'+s.id,originalId:s.id,providerVersion:m.version,schemaVersion:s.schemaVersion,source:m.id,unit:s.unit,timestampMs:frame.timestampMs,clockDomain:data.clockDomain,sourceKind:'recorded',quality:value===null?'unavailable':'valid',value}
  });
  r.add(samples)
 }
 return r
}

// Preserve legacy validation and require an explicit new recorded session.
// No inferred ranges, clock mapping, authenticated origin or raw decoding.
export function importVendorMeasurement(packages,data,identity,{artifactSha256=null}={}){
 const legacy=importVendorCapture(packages,data).export();
 const m=packages.find(x=>x.id===data.packageId&&x.version===data.packageVersion);
 if(identity.mode!=='recorded'||identity.providerId!==m.id)throw Error('Vendor execution identity mismatch');
 const catalog=m.signals.map(s=>({namespace:m.id,schemaVersion:s.schemaVersion,localId:s.id,sourceId:m.id,clockDomain:data.clockDomain,type:'number',unit:s.unit,min:null,max:null,staleAfterMs:null}));
 if(legacy.frames.length*catalog.length>10000)throw Error('Vendor measurement event limit exceeded');
 const session=new MeasurementSession({identity,provenance:{providerVersion:m.version,sourceRevision:null,artifactSha256,origin:'Caller-supplied authorized vendor capture; origin not independently verified'},catalog,capacity:Math.max(1,legacy.frames.length*catalog.length)});
 let sequence=0;
 for(const frame of legacy.frames)for(const [i,s] of frame.entries())session.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:s.clockDomain,timeMs:s.timestampMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(catalog[i]),quality:s.quality,value:s.value}});
 return session;
}
