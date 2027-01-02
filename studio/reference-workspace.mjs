// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {decodeOaifDocument} from '../core/oaif-encoding.mjs';
import {digestBytes,OAIF_RELEASE,admitBrowserBytes} from '../core/oaif-browser-admission.mjs';
import {parseDbcProfile,exportDbcProfile,parseArxmlProfile,exportArxmlProfile} from '../lab/dbc-profile.mjs';
import {parseLdfProfile,exportLdfProfile} from '../lab/legacy-format-metadata.mjs';
import {UPSTREAM_COMMIT,variants,cases,runTemperature} from './reference-temperature.mjs';
import {createContractSession,MAX_DOCUMENT_BYTES} from './contract-session.mjs';

// A projection only: use the strict OAIF encoding check first, then retain token
// spans instead of serializing JS numbers. Raw editing remains available for
// adding/removing members and changing container structure.
const scalarToken=/(?:"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/y;
const pointer=parts=>'/'+parts.map(p=>String(p).replaceAll('~','~0').replaceAll('/','~1')).join('/');
export function exactFields(raw,{limit=5000}={}){
 decodeOaifDocument(raw);
 let i=0;const fields=[];
 const ws=()=>{while(/[ \r\n\t]/.test(raw[i]??''))i++;};
 const scalar=()=>{scalarToken.lastIndex=i;const m=scalarToken.exec(raw);if(!m)throw new Error('Invalid scalar token');i=scalarToken.lastIndex;return m[0];};
 function visit(path,depth){
  if(depth>100||fields.length>=limit)throw new Error('Structured projection exceeds display bound; use raw editor.');
  ws();const start=i,kind=raw[i];
  if(kind==='{'||kind==='['){
   i++;ws();let index=0;const close=kind==='{'?'}':']';
   while(raw[i]!==close){
    let key=index++;
    if(kind==='{'){key=JSON.parse(scalar());ws();if(raw[i++]!==':')throw new Error('Missing colon');}
    visit([...path,key],depth+1);ws();if(raw[i]===close)break;if(raw[i++]!==',')throw new Error('Missing comma');ws();
   }
   i++;return;
  }
  const token=scalar();fields.push({path:pointer(path),start,end:i,token,kind:kind==='"'?'string':token==='null'?'null':token==='true'||token==='false'?'boolean':'number'});
 }
 visit([],0);return fields;
}
export function replaceExactField(raw,path,token){
 const field=exactFields(raw).find(item=>item.path===path);
 if(!field)throw new Error('Field is no longer available.');
 scalarToken.lastIndex=0;const match=scalarToken.exec(token);
 if(!match||match[0]!==token)throw new Error('Enter one exact JSON scalar token.');
 const result=raw.slice(0,field.start)+token+raw.slice(field.end);
 decodeOaifDocument(result);return result;
}

const profiles=Object.freeze({
 dbc:{parse:parseDbcProfile,write:exportDbcProfile,scope:'Classic CAN, Intel packing, explicit bounded signal declarations. Multiplexing, attributes and extensions refused.'},
 ldf:{parse:parseLdfProfile,write:exportLdfProfile,scope:'LIN 2.0–2.2 unconditional frames, nodes and signals; scheduling and unsupported sections refused.'},
 arxml:{parse:parseArxmlProfile,write:exportArxmlProfile,scope:'AUTOSAR r4.0 default namespace CAN subset. Ignored elements are counted, not validated or preserved in projection.'}
});
export async function inspectEngineeringArtifact(kind,bytes){
 if(!Object.hasOwn(profiles,kind))throw new Error('Unsupported specialist format.');
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>262144)throw new Error('Specialist artifact exceeds the bounded text profile.');
 const original=bytes.slice(),text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(original),profile=profiles[kind];
 const projection=profile.parse(text);
 let reconstructed=null,projectionEquivalent=false,roundTripReason=null;
 // A projection round trip is not a full external format or OAIF semantic equivalence.
 try{
  const candidate=profile.write(projection),reparsed=profile.parse(candidate);
  const tracked=p=>{const {ignoredElementCount,...fields}=p;return fields;};
  projectionEquivalent=JSON.stringify(tracked(projection))===JSON.stringify(tracked(reparsed));
  if(projectionEquivalent)reconstructed=candidate;else roundTripReason='Projected fields differ on re-import.';
 }catch(error){roundTripReason=error.message;}
 return {kind,sha256:await digestBytes(original),original,projection,reconstructed,projectionEquivalent,roundTripReason,
  scope:profile.scope,classification:'Inspection projection; no OAIF mapping or full equivalence asserted.'};
}

// Authoritative upstream plan envelopes are locally inspected, not executed or
// reinterpreted as a virtual vehicle schema. Reuse its sealed canonical record.
const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;
export async function inspectZarcPlan(bytes){
 const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 const {document:envelope,isIntegerToken}=decodeOaifDocument(raw);
 const {record,record_sha256:digest}=envelope;
 const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys.split(',').sort().join(',');
 if(!exact(envelope,'record,record_sha256')||!exact(record,'project,cases,native_execution,acceptance,conformance')||
  record.native_execution!=='NOT RUN'||record.acceptance!=='NOT RUN'||record.conformance!=='C0')throw new Error('Only sealed, not-run ZARC project plans are supported.');
 const p=record.project;
 if(!exact(p,'schema,name,source_commit,cases,timeout')||p.schema!=='zarc.local-studio-project/1'||p.source_commit!==UPSTREAM_COMMIT||
  !/^[\x20-\x7e]{1,80}$/.test(p.name)||!Number.isInteger(p.timeout)||!isIntegerToken(p,"timeout")||p.timeout<1||p.timeout>3600||!Array.isArray(p.cases)||!p.cases.length||p.cases.length>64||new Set(p.cases).size!==p.cases.length||
  !Array.isArray(record.cases)||record.cases.length!==p.cases.length)throw new Error('Unsupported ZARC revision or project projection.');
 const path=value=>typeof value==='string'&&/^[a-zA-Z0-9._/-]{1,250}$/.test(value)&&!value.startsWith('/')&&!value.split('/').includes('..');
 for(const [index,row] of record.cases.entries())if(!exact(row,'case,suite,images')||row.case!==p.cases[index]||!path(row.case)||!path(row.suite)||!Array.isArray(row.images)||!row.images.length||row.images.length>64||!row.images.every(path))throw new Error('Unsupported case projection.');
 if(await digestBytes(new TextEncoder().encode(JSON.stringify(ordered(record))))!==digest)throw new Error('ZARC plan record digest mismatch.');
 return {record,digest,sourceAuthentication:'NOT VERIFIED',interpretation:'Imported ZARC planning declaration, not a native execution record.'};
}

// Fictional coordinate model, not an engineering geometry specification.
const positions=Object.freeze({'Ambient sensor':[-1.25,0.6,2.1],'Central compute':[0,0.75,0.3],'Cockpit':[0,0.8,1.35],'Guest platform':[0,1.3,0.3],'Front zone':[0.95,0.45,1.75],'Rear zone':[0.95,0.45,-1.75]});
export function architectureGeometry(allocation){
 return Object.keys(allocation).map(name=>({name,position:[...positions[name]],size:name==='Central compute'?[.85,.4,.7]:[.45,.3,.45]}));
}
export function projectPoint([x,y,z],yaw,pitch,zoom=1){
 const a=yaw*Math.PI/180,b=pitch*Math.PI/180;
 const xx=x*Math.cos(a)-z*Math.sin(a),zz=x*Math.sin(a)+z*Math.cos(a);
 const yy=y*Math.cos(b)-zz*Math.sin(b),depth=y*Math.sin(b)+zz*Math.cos(b);
 return {x:xx*zoom,y:-yy*zoom,depth};
}
export function projectedBox(position,size,yaw,pitch,zoom){
 const vertices=[];
 for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])vertices.push(projectPoint(position.map((v,i)=>v+[x,y,z][i]*size[i]/2),yaw,pitch,zoom));
 return [[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[0,2,6,4],[1,5,7,3]].map(indices=>{
  const points=indices.map(index=>vertices[index]);return {points,depth:points.reduce((sum,p)=>sum+p.depth,0)/4};
 });
}

// Explicitly Studio-local, not an OAIF or upstream project contract. All
// committed documents are admitted again before a restored session can replace
// the current one. No automatic disk or browser-storage writes.
const BUNDLE_FORMAT='zarc.studio-local.reference-session/1';
const base64=bytes=>{let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);};
function unbase64(text){
 if(typeof text!=='string'||text.length>MAX_DOCUMENT_BYTES*2||!/^[A-Za-z0-9+/]*={0,2}$/.test(text))throw new Error('Invalid encoded artifact.');
 const bytes=Uint8Array.from(atob(text),c=>c.charCodeAt(0));if(base64(bytes)!==text)throw new Error('Non-canonical encoded artifact.');return bytes;
}
function verifySelection(variant,scenario,component){
 if(!Object.hasOwn(variants,variant)||!cases.includes(scenario)||!Object.hasOwn(variants[variant],component))throw new Error('Invalid reference selection.');
}
export function exportReferenceSession(sessions,variant,scenario,component,active){
 verifySelection(variant,scenario,component);
 if(!Array.isArray(sessions)||!sessions.length||sessions.length>8||!Number.isInteger(active)||active<0||active>=sessions.length||sessions.some(s=>s.dirty))throw new Error('Resolve staged drafts before exporting the session.');
 const records=sessions.map(s=>{const c=s.committed;return c?{name:c.name,sha256:c.sha256,source:base64(c.bytes),context:Object.fromEntries(Object.entries(c.context).map(([k,v])=>[k,base64(v)])),contextDigests:c.contextDigests}:null;});
 const bytes=new TextEncoder().encode(JSON.stringify({format:BUNDLE_FORMAT,variant,scenario,component,active,records}));
 if(bytes.length>MAX_DOCUMENT_BYTES)throw new Error('Session bundle exceeds the local 2 MiB limit. Export individual artifacts.');return bytes;
}
export async function restoreReferenceSession(bytes){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_DOCUMENT_BYTES)throw new Error('Invalid session bundle size.');
 const {document:data,isIntegerToken}=decodeOaifDocument(bytes);
 if(data.format!==BUNDLE_FORMAT||Object.keys(data).sort().join(',')!=='active,component,format,records,scenario,variant'||!Array.isArray(data.records)||!data.records.length||data.records.length>8||!Number.isInteger(data.active)||!isIntegerToken(data,'active')||data.active<0||data.active>=data.records.length)throw new Error('Unsupported local session.');
 verifySelection(data.variant,data.scenario,data.component);
 const sessions=[];
 for(const row of data.records){
  const session=createContractSession();sessions.push(session);if(row===null)continue;
  if(!row||Object.keys(row).sort().join(',')!=='context,contextDigests,name,sha256,source'||typeof row.name!=='string'||!row.name.length||row.name.length>255||!row.context||Array.isArray(row.context)||Object.keys(row.context).some(k=>!['libraryBytes','timingBytes'].includes(k)))throw new Error('Invalid session record.');
  session.stage(unbase64(row.source),Object.fromEntries(Object.entries(row.context).map(([k,v])=>[k,unbase64(v)])),row.name);
  const admitted=await session.validate();if(admitted.status!=='ADMIT'||admitted.sha256!==row.sha256||JSON.stringify(ordered(admitted.contextDigests))!==JSON.stringify(ordered(row.contextDigests)))throw new Error('Session artifact admission or digest failed.');session.apply();
 }
 return {sessions,active:data.active,variant:data.variant,scenario:data.scenario,component:data.component};
}

export async function inspectOaifTemplate(catalog,name){
 if(catalog?.oaif?.commit!==OAIF_RELEASE.commit||catalog.oaif.tree!==OAIF_RELEASE.tree||!Object.hasOwn(catalog.templates??{},name))throw new Error('Unsupported template inventory.');
 const entry=catalog.templates[name],encoder=new TextEncoder();
 const checked=async(key,record)=>{if(record?.source!=='contract/'+key||typeof record.text!=='string')throw new Error('Missing template source.');const bytes=encoder.encode(record.text);if(await digestBytes(bytes)!==record.sha256)throw new Error('Template byte digest mismatch.');return bytes;};
 const bytes=await checked(name,entry),context={};
 if(entry.library!==null){if(entry.library!=='semantic-library.example.json')throw new Error('Unexpected template context.');context.libraryBytes=await checked(entry.library,catalog.templates[entry.library]);}
 return {bytes,context,name};
}

// Compare a separately supplied admitted measurement against the fixed local
// oracle only when the complete semantic library and clock declaration match.
// This compares declared values, not the authenticity of their origin.
export async function compareReferenceMeasurement(bytes){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_DOCUMENT_BYTES)throw new Error('Invalid measurement artifact size.');
 const original=bytes.slice(),admission=await admitBrowserBytes(original);
 if(admission!=='ADMIT')throw new Error(admission);
 const {document}=decodeOaifDocument(original),expected=runTemperature('nominal').document;
 if(document.format!==expected.format)throw new Error('Expected native OAIF measurement document.');
 const same=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
 const semanticMatch=same(document.semanticLibrary,expected.semanticLibrary);
 const clockMatch=document.timing.id===expected.timing.id&&document.timing.version===expected.timing.version&&same(document.timing.clocks,expected.timing.clocks);
 const observations=new Map(document.timing.observations.map(o=>[o.id,o]));
 const received=new Map(document.measurements.map(m=>[m.id,m]));
 const rows=expected.measurements.map((baseline,tick)=>{
  const sample=received.get(baseline.id),observation=sample&&observations.get(sample.observation),expectedObservation=expected.timing.observations[tick];
  const base={tick,expected:baseline.canonicalValue,actual:sample?.canonicalValue??null,uncertainty:sample?.canonicalUncertainty??null,quality:sample?.quality??null,source:sample?.source??null,delta:null};
  if(!semanticMatch||!clockMatch||sample&&(sample.quantity!==baseline.quantity||sample.referenceFrame!==baseline.referenceFrame||!same(observation,expectedObservation)))return {...base,actual:null,uncertainty:null,outcome:'not-comparable'};
  if(!sample||sample.quality==='unavailable')return {...base,outcome:'missing'};
  // Cross multiplication preserves the admitted exact canonical rational.
  const a=sample.canonicalValue,b=baseline.canonicalValue;
  let n=BigInt(a.numerator)*BigInt(b.denominator)-BigInt(b.numerator)*BigInt(a.denominator),d=BigInt(a.denominator)*BigInt(b.denominator);
  const abs=n<0n?-n:n;const outside=abs*5n>d;let x=abs,y=d;while(y)[x,y]=[y,x%y];n/=x;d/=x;
  return {...base,delta:{numerator:String(n),denominator:String(d)},outcome:outside?'outside tolerance':'within tolerance'};
 });
 const unexpectedIds=document.measurements.filter(m=>!expected.measurements.some(b=>b.id===m.id)).map(m=>m.id);
 const totals=Object.fromEntries(['not-comparable','missing','outside tolerance','within tolerance'].map(key=>[key,rows.filter(r=>r.outcome===key).length]));
 return {original,sha256:await digestBytes(original),semanticMatch,clockMatch,rows,totals,unexpectedIds,verification:totals['not-comparable']?'blocked':totals.missing||totals['outside tolerance']||unexpectedIds.length?'failed':'passed',origin:'Imported declared measurement; source authenticity NOT VERIFIED',tolerance:{numerator:'1',denominator:'5'},comparisonUnit:'kelvin',qualification:'Internal comparison only'};
}

// Read-only bounded subprofile of the pinned ZARC studio_recording format.
// This validates the entire canonical seal, not source authenticity, platform
// execution, cross-clock alignment or independent acceptance. Printable ASCII
// identities are intentionally narrower than the upstream Python reader.
export async function inspectZarcRecording(bytes){
 const refuse=()=>{throw new Error('Unsupported or invalid sealed ZARC recording.');};
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_DOCUMENT_BYTES)refuse();
 const original=bytes.slice(),raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(original);
 if(!raw.endsWith('\n')||/[^\x20-\x7e\n]/.test(raw))refuse();
 const lines=raw.slice(0,-1).split('\n');
 if(lines.length<3||lines.length>10002||lines.some(line=>line.length+1>4096))refuse();
 function parse(line,keys,integers=[]){
  const {document:value}=decodeOaifDocument(line);
  if(Object.keys(value).sort().join(',')!==keys)refuse();
  const tokens=new Map(exactFields(line).map(f=>[f.path,f.token]));
  const canonical=Object.keys(value).sort().map(key=>{
   let encoded;
   if(integers.includes(key)){
    encoded=tokens.get('/'+key);if(!/^(?:0|-?[1-9]\d*)$/.test(encoded??''))refuse();
    const n=BigInt(encoded);if(n<-(2n**63n)||n>2n**63n-1n)refuse();
    value[key]=encoded;
   }else{
    if(typeof value[key]!=='string'&&typeof value[key]!=='boolean')refuse();
    if(typeof value[key]==='string'&&!/^[\x20-\x7e]+$/.test(value[key]))refuse();
    encoded=JSON.stringify(value[key]);
   }
   return JSON.stringify(key)+':'+encoded;
  });
  if('{'+canonical.join(',')+'}'!==line)refuse();return value;
 }
 const header=parse(lines[0],'acceptance,cross_clock_order,reverse_authority,schema,source_commit,source_revision_state');
 if(header.schema!=='zarc.studio-recording/2'||header.acceptance!=='NOT RUN'||header.cross_clock_order!=='NOT ASSERTED'||header.reverse_authority!==false||
  !/^[0-9a-f]{40}$/.test(header.source_commit)||!['MEASURED','PLACEHOLDER'].includes(header.source_revision_state)||
  (header.source_revision_state==='PLACEHOLDER')!==(header.source_commit==='0'.repeat(40)))refuse();
 const footer=parse(lines.at(-1),'rows,sha256',['rows']);
 if(footer.rows!==String(lines.length-2)||!/^[0-9a-f]{64}$/.test(footer.sha256)||await digestBytes(new TextEncoder().encode(lines.slice(0,-1).join('\n')+'\n'))!==footer.sha256)refuse();
 const channels=new Map(),domains=new Map(),observations=[];
 for(const [index,line] of lines.slice(1,-1).entries()){
  const primitive=decodeOaifDocument(line).document;
  const row=parse(line,'clock,domain,ordinal,provider,quality,signal,source,tick,unit,value',['ordinal','tick',...(typeof primitive.value==='boolean'?[]:['value'])]);
  if(row.ordinal!==String(index)||BigInt(row.tick)<0n||!['source','provider','domain','signal','unit'].every(key=>typeof row[key]==='string'&&row[key].length<=128))refuse();
  const valid=(['UART_LIVE','UART_REPLAY'].includes(row.provider)&&row.clock==='DEVICE_UPTIME_MS'&&row.quality==='UNVERIFIED_OBSERVATION')||
   (row.provider==='FUNCTIONAL_MODEL'&&row.clock==='LOGICAL_TICK'&&row.quality==='FUNCTIONAL_MODEL')||
   (row.provider==='P01_GRANT_CAPTURE'&&row.clock==='APPLICATION_LOGICAL_MS'&&row.quality==='NATIVE_CAPTURE_MATCHED');
  if(!valid)refuse();
  const domain=JSON.stringify([row.source,row.domain]),channel=JSON.stringify([row.source,row.domain,row.signal]);
  const domainSignature=JSON.stringify([row.provider,row.clock,row.quality]);
  if(domains.has(domain)&&domains.get(domain)!==domainSignature)refuse();domains.set(domain,domainSignature);
  const signature=JSON.stringify([row.provider,row.clock,row.unit,row.quality,typeof row.value]),previous=channels.get(channel);
  if(previous&&(previous.signature!==signature||previous.tick>=BigInt(row.tick)))refuse();
  if(!previous&&channels.size>=4096)refuse();channels.set(channel,{signature,tick:BigInt(row.tick)});observations.push(row);
 }
 return {original,sha256:await digestBytes(original),header,seal:footer.sha256,observations,sourceAuthentication:'NOT VERIFIED',alignment:'NOT ASSERTED',acceptance:'NOT RUN',classification:'Imported sealed recording; declared source and quality are not independent observation evidence.'};
}
