// Read-only projection of an admitted P01 measurement, not an authentication mechanism.
import {exportMeasurementJSON,signalKey} from './measurement.mjs';
export function nativeRoleObservation(record,timeMs){
 const r=JSON.parse(exportMeasurementJSON(record));
 if(r.identity.providerId!=='p01-native'||r.identity.mode!=='emulated'||!Number.isSafeInteger(timeMs)||timeMs<0)throw Error('Unsupported native hierarchy observation');
 const clockDomain='p01.application-grant',roles=['front','rear','body','power','hpc'];
 const signals=new Map(r.events.filter(e=>e.type==='signal'&&e.timestamp.clockDomain===clockDomain&&e.timestamp.timeMs===timeMs).map(e=>[e.payload.signalKey,e.payload]));
 return {classification:'host-admitted native emulation; not physical telemetry or independent authentication',identity:r.identity,provenance:r.provenance,timeMs,clockDomain,roles:roles.map(role=>({id:role,signals:r.catalog.filter(d=>d.sourceId==='p01.'+role+'.application-grant'&&d.clockDomain===clockDomain).map(d=>{const sample=signals.get(signalKey(d));return {id:d.localId,unit:d.unit,quality:sample?.quality??'unavailable',value:sample?.quality==='valid'?sample.value:null};})}))};
}
