// SPDX-License-Identifier: Apache-2.0
// Provenance labels describe evidence scope. A report cannot authenticate itself.
const origins=new Set(['simulation','native','emulated','recorded','planned']);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(x);
const revision=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uint=x=>Number.isSafeInteger(x)&&x>=0;
const need=(v,m)=>{if(!v)throw Error(m);};
const sameIdentity=(a,b)=>['sessionId','sourceId','origin','sourceRevision','artifactSha256','sequence','observedAtMs','value'].every(k=>a[k]===b[k]);

// receipt is supplied by the trusted host adapter AFTER it verifies the actual
// run and retained artifacts. Never populate it from an imported JSON payload.
export function admitObservation(input,{receipt=null,now=Date.now(),maxAgeMs=15000}={}){
  need(input&&origins.has(input.origin)&&id(input.sessionId)&&id(input.sourceId)&&uint(input.sequence),'INVALID_PROVENANCE');
  need(uint(now)&&uint(maxAgeMs),'INVALID_FRESHNESS_POLICY');
  const o={origin:input.origin,sessionId:input.sessionId,sourceId:input.sourceId,sequence:input.sequence};
  if(input.origin==='planned'){
    need(input.value===undefined&&input.observedAtMs===undefined,'PLANNED_HAS_NO_OBSERVATION');
    return {...o,quality:'PLANNED'};
  }
  need(uint(input.observedAtMs)&&input.observedAtMs<=now,'INVALID_OBSERVATION_TIME');
  o.observedAtMs=input.observedAtMs;
  if(input.value!==undefined){
    need(typeof input.value==='boolean'||typeof input.value==='string'&&input.value.length<=256||Number.isFinite(input.value),'INVALID_OBSERVATION_VALUE');
    o.value=input.value;
  }
  if(input.origin==='recorded'){
    need(['simulation','native','emulated'].includes(input.originalOrigin)&&digest(input.recordingSha256),'INVALID_RECORDING_IDENTITY');
    return {...o,originalOrigin:input.originalOrigin,recordingSha256:input.recordingSha256,quality:'HISTORICAL'};
  }
  if(input.origin==='native'||input.origin==='emulated'){
    need(revision(input.sourceRevision)&&digest(input.artifactSha256),'MISSING_EXECUTION_IDENTITY');
    need(receipt&&receipt.completed===true&&sameIdentity(input,receipt),'UNVERIFIED_EXECUTION_CLAIM');
    o.sourceRevision=input.sourceRevision;o.artifactSha256=input.artifactSha256;
  }
  return {...o,quality:now-o.observedAtMs>maxAgeMs?'STALE':input.origin==='simulation'?'MODELED':'HOST_ADMITTED'};
}

export class ObservationLedger{
  constructor(){this.sessions=new Map();}
  append(input,policy){
    const row=admitObservation(input,policy),key=JSON.stringify([row.sessionId,row.sourceId]);
    const old=this.sessions.get(key);
    if(old){
      need(old.origin===row.origin&&old.sourceRevision===row.sourceRevision&&old.artifactSha256===row.artifactSha256&&
        old.originalOrigin===row.originalOrigin&&old.recordingSha256===row.recordingSha256,'SOURCE_IDENTITY_CHANGED');
      need(row.sequence>old.sequence&&(row.observedAtMs??0)>=(old.observedAtMs??0),'OBSERVATION_OUT_OF_ORDER');
    }
    need(this.sessions.has(key)||this.sessions.size<1024,'PROVENANCE_SOURCE_LIMIT');
    this.sessions.set(key,structuredClone(row));return structuredClone(row);
  }
  snapshot(){return structuredClone([...this.sessions.values()]);}
}

// The workbench is a behavioral model. Browser events and attached captures
// cannot establish a fresh native execution claim. A live board is provisional.
export function missionProvenance(view,{sessionId,replay=false}={}){
  need(id(sessionId)&&view?.vehicle,'INVALID_MISSION_PROVENANCE');
  const rows=[{sourceId:'vehicle-model',sessionId,origin:replay?'recorded':'simulation',
    quality:replay?'HISTORICAL_MODEL':'MODELED',...(replay?{originalOrigin:'simulation'}:{})}];
  const b=view.board;
  if(b?.program==='native-capture'||b?.program==='native-live'){
    const c=b.capture??{},live=b.program==='native-live'&&!replay&&!b.disconnected;
    rows.push({sourceId:'board-output',sessionId,origin:live?'unverified':'recorded',
      quality:live?'PROVISIONAL_HOST_REPORT':b.disconnected?'UNAVAILABLE':'HISTORICAL',
      operationId:id(c.operationId)?c.operationId:null,
      sourceRevision:revision(c.sourceRevision)?c.sourceRevision:null,
      artifactSha256:digest(c.providerSha256)?c.providerSha256:null,
      originalOrigin:'host-reported',liveVerified:false});
  }
  return {schema:'zarc.studio.mission-provenance/1',sessionId,scope:replay?'REPLAY':'BEHAVIOURAL',sources:rows};
}
