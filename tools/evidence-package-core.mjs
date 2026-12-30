// SPDX-License-Identifier: Apache-2.0
// Portable integrity envelope. Digests establish byte consistency, not authenticity.
import {createHash} from 'node:crypto';

const SCHEMA='zarc.studio.evidence-package/1';
const ORIGINS=['NATIVE','SIMULATED','REPLAY','SUPPLIED','PLANNED'];
const STATES=['PASS','FAIL','SKIPPED','NOT_RUN','INCOMPLETE'];
const KINDS=['LIFECYCLE','SIGNAL','FRAME','FAULT','RECOVERY','UPDATE','CHECK','COMMAND','OTHER'];
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const revision=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const uint=x=>Number.isSafeInteger(x)&&x>=0;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function requireThat(ok,reason){if(!ok)throw Error(reason);}
function keys(x,allowed){
  requireThat(object(x)&&Object.keys(x).every(k=>allowed.includes(k)),'UNRECOGNIZED_FIELD');
}
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
// Stable serialization is used only after validation into the closed schema.
function canonical(x){
  if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
  if(object(x))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  return JSON.stringify(x);
}
function normalize(input){
  keys(input,['session','studioRevision','upstreamRevision','sources','events','checks','artifacts']);
  requireThat(id(input.session)&&revision(input.studioRevision)&&
    (input.upstreamRevision===null||revision(input.upstreamRevision)),'INVALID_IDENTITY');
  for(const [name,max] of [['sources',256],['events',100000],['checks',10000],['artifacts',1000]])
    requireThat(Array.isArray(input[name])&&input[name].length<=max,'INVALID_'+name.toUpperCase());
  const sources=new Map();
  for(const s of input.sources){
    keys(s,['id','origin','revision','artifactSha256']);
    requireThat(id(s.id)&&!sources.has(s.id)&&ORIGINS.includes(s.origin)&&
      (s.revision===null||revision(s.revision))&&(s.artifactSha256===null||digest(s.artifactSha256)),
      'INVALID_SOURCE');
    // Native declarations require an artifact and revision, but remain declarations.
    requireThat(s.origin!=='NATIVE'||(s.revision!==null&&s.artifactSha256!==null),'UNBOUND_NATIVE_SOURCE');
    sources.set(s.id,s);
  }
  let last=-1;
  const eventIds=new Set();
  for(const e of input.events){
    keys(e,['sequence','timeMs','source','kind','cause']);
    requireThat(uint(e.sequence)&&e.sequence>last&&uint(e.timeMs)&&sources.has(e.source)&&
      KINDS.includes(e.kind)&&(e.cause===null||eventIds.has(e.cause)),'INVALID_EVENT');
    last=e.sequence;eventIds.add(e.sequence);
  }
  const checkIds=new Set();
  for(const c of input.checks){
    keys(c,['id','status','source']);
    requireThat(id(c.id)&&!checkIds.has(c.id)&&STATES.includes(c.status)&&
      (c.source===null||sources.has(c.source)),'INVALID_CHECK');
    checkIds.add(c.id);
  }
  const artifactIds=new Set();
  for(const a of input.artifacts){
    keys(a,['id','sha256','bytes']);
    requireThat(id(a.id)&&!artifactIds.has(a.id)&&digest(a.sha256)&&uint(a.bytes),'INVALID_ARTIFACT');
    artifactIds.add(a.id);
  }
  for(const s of sources.values())if(s.origin==='NATIVE')
    requireThat(input.artifacts.some(a=>a.sha256===s.artifactSha256),'NATIVE_ARTIFACT_NOT_DECLARED');
  return JSON.parse(JSON.stringify(input));
}
function summary(payload){
  const checks=Object.fromEntries(STATES.map(s=>[s,payload.checks.filter(c=>c.status===s).length]));
  const origins=Object.fromEntries(ORIGINS.map(s=>[s,payload.sources.filter(c=>c.origin===s).length]));
  return {checks,origins,events:payload.events.length,artifacts:payload.artifacts.length};
}
export function createEvidencePackage(input){
  const payload=normalize(input);
  const manifest={schema:SCHEMA,payloadSha256:sha256(canonical(payload)),summary:summary(payload)};
  return {manifest,payload,packageSha256:sha256(canonical(manifest))};
}
export function verifyEvidencePackage(pkg,{expectedSha256,artifacts}={}){
  try{
    keys(pkg,['manifest','payload','packageSha256']);
    const rebuilt=createEvidencePackage(pkg.payload);
    requireThat(canonical(pkg.manifest)===canonical(rebuilt.manifest),'MANIFEST_MISMATCH');
    requireThat(pkg.packageSha256===rebuilt.packageSha256,'PACKAGE_DIGEST_MISMATCH');
    if(expectedSha256!==undefined)
      requireThat(digest(expectedSha256)&&expectedSha256===pkg.packageSha256,'TRUSTED_PIN_MISMATCH');
    let verifiedArtifacts=0;
    if(artifacts!==undefined){
      requireThat(artifacts instanceof Map,'INVALID_ARTIFACT_BYTES');
      for(const a of rebuilt.payload.artifacts){
        const bytes=artifacts.get(a.id);
        requireThat(bytes instanceof Uint8Array&&bytes.byteLength===a.bytes&&sha256(bytes)===a.sha256,
          'ARTIFACT_MISMATCH:'+a.id);
        verifiedArtifacts++;
      }
    }
    return {status:'CONSISTENT',packageSha256:rebuilt.packageSha256,summary:rebuilt.manifest.summary,
      trustedPinMatched:expectedSha256!==undefined,verifiedArtifacts,authenticity:'NOT_ESTABLISHED',
      acceptance:'NOT_RUN'};
  }catch(error){return {status:'REFUSED',reason:error.message,authenticity:'NOT_ESTABLISHED',acceptance:'NOT_RUN'};}
}
// Export only event category, time and sequence. Free text, command arguments,
// paths, captures, credentials and arbitrary telemetry never enter the package.
export function projectMissionEvidence(mission,{session,studioRevision,upstreamRevision=null}){
  requireThat(object(mission)&&Array.isArray(mission.events)&&mission.events.length<=100000,'INVALID_MISSION');
  const classify=kind=>kind==='command'?'COMMAND':kind==='fault'||kind==='sensor-fault'?'FAULT':
    kind==='lifecycle'?'LIFECYCLE':kind==='signal'?'SIGNAL':kind==='frame'?'FRAME':
    typeof kind==='string'&&kind.startsWith('ota')?'UPDATE':'OTHER';
  const events=mission.events.map((e,i)=>{
    requireThat(object(e)&&uint(e.timeMs),'INVALID_MISSION_EVENT');
    return {sequence:i,timeMs:e.timeMs,source:'mission',kind:classify(e.kind),cause:null};
  });
  return createEvidencePackage({session,studioRevision,upstreamRevision,
    sources:[{id:'mission',origin:'SIMULATED',revision:studioRevision,artifactSha256:null}],
    events,checks:[],artifacts:[]});
}
