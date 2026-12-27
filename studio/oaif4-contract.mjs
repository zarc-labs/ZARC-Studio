// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Offline OAIF normative declaration/typed-value admission. No network or provider execution.
import {authorityText, schemaText, syntaxText} from './oaif4-authority.mjs';
import {createValueChecker} from './oaif4-values.mjs';

export class Oaif4Refusal extends Error {}
const need=(ok,message)=>{if(!ok)throw new Oaif4Refusal(message);};
const own=(value,key)=>Object.hasOwn(value,key);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const utf8=new TextEncoder();
const pin=JSON.parse(authorityText);
export const OAIF_FORMAT=pin.format;
const scope='OFFLINE_DECLARATION_AND_VALUE_ONLY';
const limits=Object.freeze({...pin.limits});
const primitives=new Set(['uint32','uint64','int32','int64','bool','rational']);

export async function sha256(bytes, crypto=globalThis.crypto){
 need(bytes instanceof Uint8Array,'expected source bytes');
 need(crypto?.subtle,'SHA-256 provider required');
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}

// Decode exact JSON without duplicate-member loss, numeric rounding or prototype
// mutation. Only safe integer NUMBER TOKENS are admitted; domain numbers use
// exact strings under OAIF. The limits are local consumer ingress constraints.
export function parseContractJson(bytes){
 need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=limits.source_bytes,'JSON source byte limit');
 let s;
 try{s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}catch{throw new Oaif4Refusal('JSON source is not UTF-8');}
 need(!s.startsWith('\ufeff'),'JSON BOM refused');
 let i=0,nodes=0;
 const ws=()=>{while(i<s.length&&' \t\r\n'.includes(s[i]))i++;};
 const count=()=>need(++nodes<=limits.json_nodes,'JSON node limit');
 function readString(){
  need(s[i]==='"','expected JSON string');const start=i++;
  while(i<s.length){
   const c=s[i++];
   if(c==='\\'){need(i<s.length,'invalid JSON escape');i++;continue;}
   if(c==='"'){
    let value;try{value=JSON.parse(s.slice(start,i));}catch{throw new Oaif4Refusal('invalid JSON string');}
    for(const ch of value){const cp=ch.codePointAt(0);need(cp<0xd800||cp>0xdfff,'invalid Unicode scalar');}
    return value;
   }
  }
  throw new Oaif4Refusal('unterminated JSON string');
 }
 function value(depth){
  need(depth<=limits.json_depth,'JSON nesting limit');count();ws();
  if(s[i]==='"')return readString();
  if(s[i]==='{'){
   i++;ws();const out=Object.create(null);
   if(s[i]==='}'){i++;return out;}
   for(;;){
    count();ws();const key=readString();need(!own(out,key),'duplicate JSON member');ws();need(s[i++]===':','expected colon');
    out[key]=value(depth+1);ws();const next=s[i++];
    if(next==='}')return out;need(next===',','expected object delimiter');
   }
  }
  if(s[i]==='['){
   i++;ws();const out=[];if(s[i]===']'){i++;return out;}
   for(;;){out.push(value(depth+1));ws();const next=s[i++];if(next===']')return out;need(next===',','expected array delimiter');}
  }
  for(const [token,result] of [['true',true],['false',false],['null',null]]){
   if(s.startsWith(token,i)){i+=token.length;return result;}
  }
  const re=/-?(?:0|[1-9][0-9]*)/y;re.lastIndex=i;const match=re.exec(s);
  need(match,'invalid JSON token');i=re.lastIndex;
  need(i===s.length||' \t\r\n,]}'.includes(s[i]),'non-integer JSON number refused; use exact numeric strings');
  const number=Number(match[0]);need(Number.isSafeInteger(number),'JSON integer outside exact range');
  return number===0?0:number;
 }
 const result=value(0);ws();need(i===s.length,'trailing JSON data');
 return result;
}

function codePoints(a,b){
 const aa=Array.from(a,c=>c.codePointAt(0)),bb=Array.from(b,c=>c.codePointAt(0));
 for(let k=0;k<Math.min(aa.length,bb.length);k++)if(aa[k]!==bb[k])return aa[k]-bb[k];
 return aa.length-bb.length;
}
export function canonicalJson(value){
 if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(canonicalJson).join(',')+']';
 return '{'+Object.keys(value).sort(codePoints).map(k=>JSON.stringify(k)+':'+canonicalJson(value[k])).join(',')+'}';
}

let verified;
async function verifiedGrammar(){
 if(!verified)verified=(async()=>{
  for(const [path,raw] of [['schema.json',schemaText],['syntax-classes.json',syntaxText]]){
   const key='collection/dialect4/'+path, row=pin.files[key], bytes=utf8.encode(raw);
   need(bytes.length===row.bytes&&await sha256(bytes)===row.sha256,'OAIF authority digest mismatch: '+path);
  }
  const schema=parseContractJson(utf8.encode(schemaText)),syntax=parseContractJson(utf8.encode(syntaxText));
  need(schema.properties.format.const===OAIF_FORMAT,'OAIF format authority mismatch');
  need(syntax.format==='oaif.syntax-classes/'+OAIF_FORMAT.split('/')[1],'OAIF syntax authority mismatch');
  return {schema,syntax};
 })();
 return verified;
}
export async function releaseAuthority(){
 await verifiedGrammar();return JSON.parse(authorityText);
}

// The pinned schema uses this closed keyword subset, not an unrestricted JSON
// Schema evaluator. Refuse an unimplemented keyword rather than ignoring it.
const supported=new Set(['$id','$schema','title','type','const','enum','properties','propertyNames','required','additionalProperties','oneOf','items','minItems','maxItems','minProperties','minLength','minimum','maximum','pattern']);
function schemaCheck(value,schema,path='$'){
 need(object(schema),'unsupported schema at '+path);
 for(const key of Object.keys(schema))need(supported.has(key),'unsupported schema keyword '+key);
 if(own(schema,'oneOf')){
  let matches=0;for(const alternative of schema.oneOf){try{schemaCheck(value,alternative,path);matches++;}catch(e){if(!(e instanceof Oaif4Refusal))throw e;}}
  need(matches===1,'no unique schema alternative at '+path);
 }
 if(own(schema,'type')){
  const type=schema.type,ok=type==='object'?object(value):type==='array'?Array.isArray(value):type==='integer'?Number.isSafeInteger(value):typeof value===type;
  need(ok,'wrong type at '+path);
 }
 if(own(schema,'const'))need(value===schema.const,'constant mismatch at '+path);
 if(own(schema,'enum'))need(schema.enum.includes(value),'enum mismatch at '+path);
 if(own(schema,'minimum'))need(value>=schema.minimum,'minimum at '+path);
 if(own(schema,'maximum'))need(value<=schema.maximum,'maximum at '+path);
 if(own(schema,'minLength'))need(Array.from(value).length>=schema.minLength,'minimum length at '+path);
 if(own(schema,'pattern'))need(new RegExp(schema.pattern,'u').test(value),'pattern mismatch at '+path);
 if(Array.isArray(value)){
  if(own(schema,'minItems'))need(value.length>=schema.minItems,'minimum items at '+path);
  if(own(schema,'maxItems'))need(value.length<=schema.maxItems,'maximum items at '+path);
  if(own(schema,'items'))for(let k=0;k<value.length;k++)schemaCheck(value[k],schema.items,path+'[]');
 }
 if(object(value)){
  const keys=Object.keys(value);
  if(own(schema,'minProperties'))need(keys.length>=schema.minProperties,'minimum properties at '+path);
  for(const key of schema.required??[])need(own(value,key),'missing '+path+'.'+key);
  for(const key of keys){
   if(own(schema,'propertyNames'))schemaCheck(key,schema.propertyNames,path+' key');
   if(schema.properties&&own(schema.properties,key))schemaCheck(value[key],schema.properties[key],path+'.'+key);
   else if(schema.additionalProperties===false)throw new Oaif4Refusal('unknown field at '+path+'.'+key);
   else if(object(schema.additionalProperties))schemaCheck(value[key],schema.additionalProperties,path+'.'+key);
  }
 }
}
const name=s=>typeof s==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,79}$(?![\s\S])/.test(s);
const identity=s=>/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$(?![\s\S])/.test(s);
const revision=s=>/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$(?![\s\S])/.test(s);
// Python str.strip semantics in the pinned reference model (Unicode whitespace).
const trim=s=>s.replace(/^[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/gu,'');
function rational(value,rep,checker){
 checker.validateValue(rep,value);const [n,d='1']=value.split('/');return [BigInt(n),BigInt(d)];
}
function roleTypes(member){
 const result=Object.create(null);
 switch(member.interaction){
  case 'observation':case 'notification':result.value=member.value;break;
  case 'sample_series':result.value=member.sample;break;
  case 'calculation':result.request=member.request;result.result=member.result;break;
  case 'local_action':for(const k of ['goal','feedback','result'])result[k]=member[k];break;
  default:throw new Oaif4Refusal('unsupported interaction');
 }
 for(const [key,typ] of Object.entries(member.errors??{})){need(name(key),'invalid error name');result['error:'+key]=typ;}
 return result;
}
function semanticCheck(doc,syntax,checker){
 need(identity(doc.identity)&&revision(doc.revision)&&trim(doc.purpose).length>0,'invalid identity, revision or purpose');
 const refs=new Map();
 const ref=t=>need(typeof t==='string'&&(primitives.has(t)||own(doc.types,t)),'unresolved type');
 for(const [key,type] of Object.entries(doc.types)){
  need(name(key)&&!primitives.has(key),'invalid type name');
  const children=[];
  switch(type.form){
   case 'text':{
    const low=type.min_chars??0,high=Math.min(type.max_chars??type.limit,type.limit);
    need((type.min_length??0)<=type.limit&&low<=high&&(type.min_length??0)<=4*high,'inconsistent text bounds');
    if(own(type,'syntax'))need(own(syntax.classes,type.syntax),'unknown identifier syntax class');
    break;
   }
   case 'enum':{
    const entries=Object.entries(type.symbols);
    need(entries.every(([key])=>name(key))&&new Set(entries.map(([,v])=>v)).size===entries.length,'invalid or duplicate enum code');break;
   }
   case 'number':{
    const a=rational(type.bounds[0],type.representation,checker),b=rational(type.bounds[1],type.representation,checker);
    need(a[0]*b[1]<=b[0]*a[1],'reversed bounds');
    if(own(type,'unit'))need(type.unit===trim(type.unit)&&Array.from(type.unit).length>0&&Array.from(type.unit).length<=80,'invalid unit label');
    break;
   }
   case 'list':need((type.min_length??0)<=type.limit,'invalid list minimum');children.push(type.element);break;
   case 'array':case 'nullable':case 'map':children.push(type.element);break;
   case 'struct':for(const [field,descriptor] of Object.entries(type.fields)){need(name(field),'invalid field name');children.push(descriptor.type);}break;
   case 'choice':for(const [tag,target] of Object.entries(type.alternatives)){need(name(tag),'invalid choice tag');children.push(target);}break;
   case 'octets':break;
   default:throw new Oaif4Refusal('unknown type form');
  }
  children.forEach(ref);refs.set(key,children);
 }
 const heights=new Map();
 function visit(t,active){
  if(primitives.has(t))return 0;
  need(!active.has(t)&&active.size<=64,'recursive or excessively deep type');
  if(!heights.has(t)){const next=new Set(active).add(t);let height=0;for(const child of refs.get(t))height=Math.max(height,visit(child,next));heights.set(t,1+height);}
  need(heights.get(t)+active.size<=64,'type depth exceeds 64');return heights.get(t);
 }
 for(const key of refs.keys())visit(key,new Set());
 for(const [key,member] of Object.entries(doc.interactions)){
  need(name(key)&&trim(member.purpose).length>0,'invalid interaction name or purpose');
  Object.values(roleTypes(member)).forEach(ref);
 }
}

export async function openOaifContract(source,{sourceSha256=null}={}){
 need(source instanceof Uint8Array&&source.length>0&&source.length<=limits.source_bytes,'JSON source byte limit');
 const snapshot=new Uint8Array(source);
 const {schema,syntax}=await verifiedGrammar();
 const sourceDigest=await sha256(snapshot);
 if(sourceSha256!==null)need(sourceDigest===sourceSha256,'contract source digest mismatch');
 const doc=parseContractJson(snapshot);
 need(doc?.format===OAIF_FORMAT,'wrong dialect');
 schemaCheck(doc,schema);
 const checker=createValueChecker(doc,syntax);
 try{semanticCheck(doc,syntax,checker);}catch(e){throw new Oaif4Refusal(e.message);}
 const canonical=canonicalJson(doc),digest=await sha256(utf8.encode(canonical));
 const descriptor=()=>Object.fromEntries(Object.entries(doc.interactions).map(([name,member])=>[name,{kind:member.interaction,availability:member.availability,roles:roleTypes(member)}]));
 const info={status:'ACCEPTED',scope,format:OAIF_FORMAT,release:pin.release,oaif_commit:pin.source_commit,identity:doc.identity,revision:doc.revision,source_sha256:sourceDigest,declaration_sha256:digest,consumer_cutover:'NOT_AUTHORIZED',qualification:'NOT_RUN'};
 return Object.freeze({
  declarationSha256:digest,
  declaration:()=>parseContractJson(utf8.encode(canonical)),
  canonical:()=>canonical,
  inspect:()=>({...info,interactions:descriptor()}),
  async admit(interaction,role,payload,{declarationSha256}={}){
   need(declarationSha256===digest,'declaration digest mismatch');
   need(own(doc.interactions,interaction),'unknown interaction');
   const roles=roleTypes(doc.interactions[interaction]);need(own(roles,role),'unknown interaction role');
   const value=parseContractJson(payload);
   try{checker.validateValue(roles[role],value);}catch(e){throw new Oaif4Refusal(e.message);}
   return {status:'ACCEPTED',scope,format:OAIF_FORMAT,identity:doc.identity,revision:doc.revision,declaration_sha256:digest,interaction,role,type:roles[role],value,value_sha256:await sha256(utf8.encode(canonicalJson(value))),consumer_cutover:'NOT_AUTHORIZED',qualification:'NOT_RUN'};
  }
 });
}

export async function verifyReleaseSource(read){
 await verifiedGrammar();
 for(const [path,row] of Object.entries(pin.files)){
  const bytes=await read(path);need(bytes.length===row.bytes&&await sha256(bytes)===row.sha256,'OAIF source digest mismatch: '+path);
 }
 const contracts=new Map();
 for(const path of pin.declarations){
  const c=await openOaifContract(await read(path),{sourceSha256:pin.files[path].sha256});
  const name=c.inspect().identity;need(!contracts.has(name),'duplicate declaration identity');contracts.set(name,c);
 }
 return contracts;
}
export async function verifyOaifCorpus(contracts,source){
 need(source instanceof Uint8Array&&source.length>0&&source.length<=limits.source_bytes&&source.at(-1)===10,'incomplete or oversized corpus');
 const expected=new Set(),seen=new Set(),key=parts=>JSON.stringify(parts);
 for(const [id,c] of contracts)for(const [member,desc] of Object.entries(c.inspect().interactions))for(const [role,type] of Object.entries(desc.roles))for(const verdict of ['accept','reject'])expected.add(key([id,member,role,type,verdict]));
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(source);
 for(const line of text.slice(0,-1).split('\n')){
  const c=parseContractJson(utf8.encode(line));need(object(c),'malformed corpus case');
  const fields=['format','contract','revision','declaration_sha256','interaction','role','type','expected','value'];
  need(['accept','reject'].includes(c.expected),'invalid corpus verdict');
  if(c.expected==='reject'){fields.push('error');need(typeof c.error==='string'&&c.error.length>0,'missing rejection diagnostic');}
  need(Object.keys(c).length===fields.length&&fields.every(f=>own(c,f)),'malformed corpus case fields');
  need(c.format==='oaif.conformance-corpus/'+OAIF_FORMAT.split('/')[1],'corpus format mismatch');
  const k=key([c.contract,c.interaction,c.role,c.type,c.expected]);
  need(expected.has(k)&&!seen.has(k),'unknown or duplicate corpus role');
  const contract=contracts.get(c.contract),info=contract.inspect();
  need(info.revision===c.revision&&info.declaration_sha256===c.declaration_sha256,'corpus declaration identity mismatch');
  let accepted=true;
  try{await contract.admit(c.interaction,c.role,utf8.encode(canonicalJson(c.value)),{declarationSha256:c.declaration_sha256});}catch(e){if(!(e instanceof Oaif4Refusal))throw e;accepted=false;}
  need(accepted===(c.expected==='accept'),'corpus verdict mismatch');seen.add(k);
 }
 need(seen.size===expected.size,'corpus coverage incomplete');
 return {status:'PASS',scope,declarations:contracts.size,cases:seen.size,consumer_cutover:'NOT_AUTHORIZED',qualification:'NOT_RUN'};
}
