// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
// Candidate declaration logic uses the writer-generated pinned authority.
import {EDITION6_SOURCE,BUNDLE_SCHEMA_TEXT,SPEED_EXAMPLE_TEXT,RESULT_SCHEMA_TEXT} from './edition6-candidate-authority.mjs';
export {EDITION6_SOURCE,BUNDLE_SCHEMA_TEXT,SPEED_EXAMPLE_TEXT,RESULT_SCHEMA_TEXT};

// Structural checking deliberately does not implement the upstream semantic pass.
// Only the vocabulary used by the pinned schema is implemented; changing the
// authority requires reviewing its keyword inventory and the authored cases.
const schema = JSON.parse(BUNDLE_SCHEMA_TEXT);
const meta = new Set(['$schema','$id','$defs','x-oaif-profiles','x-oaif-mappings']);
const keywords = new Set(['type','pattern','required','properties','minimum','maximum','items',
 'additionalProperties','minItems','maxItems','const','$ref','enum','if','then','contains',
 'uniqueItems','oneOf','allOf']);
function kind(v) {
 if(v===null)return 'null';
 if(Array.isArray(v))return 'array';
 return typeof v;
}
function typeMatch(v,t) {
 if(t==='integer')return typeof v==='number'&&Number.isSafeInteger(v);
 if(t==='number')return typeof v==='number'&&Number.isFinite(v);
 return kind(v)===t;
}
function canonical(v) {
 if(v===null||typeof v!=='object')return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
export const edition6CanonicalText=canonical;
const same=(a,b)=>a===undefined||b===undefined?a===b:canonical(a)===canonical(b);
const pathOf=(base,key)=>base+'/'+String(key).replaceAll('~','~0').replaceAll('/','~1');
function refTarget(ref) {
 if(!ref.startsWith('#/'))throw new TypeError('SCHEMA_REF_UNSUPPORTED');
 let at=schema;
 for(const part of ref.slice(2).split('/')){
  const key=part.replaceAll('~1','/').replaceAll('~0','~');
  if(!Object.hasOwn(at,key))throw new TypeError('SCHEMA_REF_UNKNOWN');
  at=at[key];
 }
 return at;
}
function evaluate(v,s,path,issues) {
 if(issues.length>=200)return;
 const add=(code,detail='')=>issues.push({path,code,detail});
 if(typeof s==='boolean'){if(!s)add('FALSE_SCHEMA');return;}
 for(const name of Object.keys(s)){
  if(!meta.has(name)&&!keywords.has(name))throw new TypeError('SCHEMA_KEYWORD_UNSUPPORTED:'+name);
 }
 if(s.$ref)evaluate(v,refTarget(s.$ref),path,issues);
 if(s.type&&!(Array.isArray(s.type)?s.type:[s.type]).some(t=>typeMatch(v,t))){add('TYPE',JSON.stringify(s.type));return;}
 if(Object.hasOwn(s,'const')&&!same(v,s.const))add('CONST',JSON.stringify(s.const));
 if(s.enum&&!s.enum.some(x=>same(v,x)))add('ENUM',JSON.stringify(s.enum));
 if(typeof v==='number'){
  if(s.minimum!==undefined&&v<s.minimum)add('MINIMUM',String(s.minimum));
  if(s.maximum!==undefined&&v>s.maximum)add('MAXIMUM',String(s.maximum));
 }
 if(typeof v==='string'&&s.pattern&&!new RegExp(s.pattern,'u').test(v))add('PATTERN',s.pattern);
 if(Array.isArray(v)){
  if(s.minItems!==undefined&&v.length<s.minItems)add('MIN_ITEMS',String(s.minItems));
  if(s.maxItems!==undefined&&v.length>s.maxItems)add('MAX_ITEMS',String(s.maxItems));
  if(s.uniqueItems&&new Set(v.map(canonical)).size!==v.length)add('UNIQUE_ITEMS');
  if(s.items)v.forEach((value,i)=>evaluate(value,s.items,pathOf(path,i),issues));
  if(s.contains&&!v.some(value=>passes(value,s.contains)))add('CONTAINS');
 }
 if(kind(v)==='object'){
  for(const key of s.required??[])if(!Object.hasOwn(v,key))issues.push({path:pathOf(path,key),code:'REQUIRED',detail:''});
  for(const [key,value] of Object.entries(v)){
   if(Object.hasOwn(s.properties??{},key))evaluate(value,s.properties[key],pathOf(path,key),issues);
   else if(s.additionalProperties===false)issues.push({path:pathOf(path,key),code:'ADDITIONAL_PROPERTY',detail:''});
   else if(typeof s.additionalProperties==='object')evaluate(value,s.additionalProperties,pathOf(path,key),issues);
  }
 }
 if(s.allOf)for(const branch of s.allOf)evaluate(v,branch,path,issues);
 if(s.oneOf&&s.oneOf.filter(branch=>passes(v,branch)).length!==1)add('ONE_OF');
 if(s.if&&passes(v,s.if)&&s.then)evaluate(v,s.then,path,issues);
}
function passes(value,s){const issues=[];evaluate(value,s,'',issues);return issues.length===0;}
export function checkEdition6Structure(bundle){
 const issues=[];
 evaluate(bundle,schema,'',issues);
 return {status:issues.length?'STRUCTURE_REFUSED':'STRUCTURE_ACCEPTED',issues:issues.slice(0,200),
  semantic_admission:'NOT_RUN',qualification:'NOT_RUN',source:EDITION6_SOURCE};
}

// Result records are declarations of evidence, not proof of that evidence.
const resultSchema=JSON.parse(RESULT_SCHEMA_TEXT);
export function checkEdition6ResultStructure(record){
 const issues=[];
 evaluate(record,resultSchema,'',issues);
 return {status:issues.length?'RESULT_STRUCTURE_REFUSED':'RESULT_STRUCTURE_ACCEPTED',
  issues:issues.slice(0,200),evidence_verification:'NOT_RUN',qualification:'NOT_RUN'};
}

// Scoped declaration checks from Edition 6 LANGUAGE.md sections Definitions and
// values, Interaction, and Profiles. This does not claim the full semantic pass.
function uniqueEntries(items,key,path,issues){
 const seen=new Set();
 items.forEach((item,index)=>{
  const value=typeof key==='function'?key(item):item[key];
  if(seen.has(value))issues.push({path:pathOf(path,index),code:'DUPLICATE',detail:String(value)});
  seen.add(value);
 });
}
function namedReferences(definition){
 const refs=[];
 const add=(value,key)=>{if(typeof value==='string'&&value.startsWith('@'))refs.push({name:value.slice(1),key});};
 for(const k of ['element','key','value','storage'])add(definition[k],k);
 (definition.fields??[]).forEach((field,index)=>add(field.type,'fields/'+index+'/type'));
 return refs;
}
function compareDecimal(a,b){
 const parts=value=>{
  const negative=value.startsWith('-');
  const [whole,fraction='']=value.replace(/^-/,'').split('.');
  return {negative:negative&&/[1-9]/.test(whole+fraction),whole,fraction:fraction.replace(/0+$/,'')};
 };
 const left=parts(a),right=parts(b);
 if(left.negative!==right.negative)return left.negative?-1:1;
 const order=(x,y)=>x===y?0:x<y?-1:1;
 const width=Math.max(left.fraction.length,right.fraction.length);
 const magnitude=order(left.whole.length,right.whole.length)||order(left.whole,right.whole)||
  order(left.fraction.padEnd(width,'0'),right.fraction.padEnd(width,'0'));
 return left.negative?-magnitude:magnitude;
}
export function checkEdition6CoreRules(bundle,structure=checkEdition6Structure(bundle)){
 if(structure.status!=='STRUCTURE_ACCEPTED')return {status:'CORE_RULES_NOT_RUN',issues:[],semantic_admission:'NOT_RUN'};
 const issues=[],contract=bundle.contract,types=contract.types??[],members=contract.members;
 const add=(path,code,detail='')=>issues.push({path,code,detail});
 uniqueEntries(types,'name','/contract/types',issues);
 uniqueEntries(members,'name','/contract/members',issues);
 const named=new Map(types.map((type,index)=>[type.name,{type,index}]));
 const references=new Map();
 for(const [name,{type,index}] of named){
  const at='/contract/types/'+index,refs=namedReferences(type);
  references.set(name,refs.filter(ref=>named.has(ref.name)).map(ref=>ref.name));
  for(const ref of refs)if(!named.has(ref.name))add(at+'/'+ref.key,'UNKNOWN_TYPE',ref.name);
  if(type.fields){
   uniqueEntries(type.fields,'name',at+'/fields',issues);
   if(type.kind==='variant')type.fields.forEach((field,i)=>{if(field.optional)add(at+'/fields/'+i+'/optional','VARIANT_OPTIONAL');});
  }
  if(type.symbols){
   uniqueEntries(type.symbols,'name',at+'/symbols',issues);
   uniqueEntries(type.symbols,'value',at+'/symbols',issues);
   type.symbols.forEach((symbol,i)=>{
    const value=BigInt(symbol.value),max=(1n<<BigInt(type.bits))-1n;
    if(value>max)add(at+'/symbols/'+i+'/value','ENUM_WIDTH',String(type.bits));
    if(type.kind==='flags'&&(value===0n||(value&(value-1n))!==0n))add(at+'/symbols/'+i+'/value','FLAG_SINGLE_BIT');
   });
  }
  if(type.kind==='tensor'){
   if(type.shape.length>8)add(at+'/shape','TENSOR_DIMENSIONS','8');
   if(type.shape.reduce((product,v)=>product*BigInt(v),1n)>BigInt(Number.MAX_SAFE_INTEGER))add(at+'/shape','TENSOR_ELEMENT_COUNT');
  }
 }
 // Remove leaves first; compute longest dependency chains without recursive
 // traversal of user-authored graphs. Nodes left over depend on a cycle.
 const remaining=new Map(),dependants=new Map(),depths=new Map(),ready=[];
 for(const [name,refs] of references){
  const distinct=new Set(refs);
  remaining.set(name,distinct.size);depths.set(name,1);
  if(!distinct.size)ready.push(name);
  for(const next of distinct){
   if(!dependants.has(next))dependants.set(next,[]);
   dependants.get(next).push(name);
  }
 }
 for(let cursor=0;cursor<ready.length;cursor++){
  const name=ready[cursor],length=depths.get(name);
  if(length>64)add('/contract/types/'+named.get(name).index,'TYPE_DEPTH','64');
  for(const dependent of dependants.get(name)??[]){
   depths.set(dependent,Math.max(depths.get(dependent),length+1));
   const count=remaining.get(dependent)-1;
   remaining.set(dependent,count);
   if(!count)ready.push(dependent);
  }
 }
 for(const [name,count] of remaining)if(count)add('/contract/types/'+named.get(name).index,'TYPE_CYCLE_OR_DEPENDENCY',name);
 function ref(type,path){if(type.startsWith('@')&&!named.has(type.slice(1)))add(path,'UNKNOWN_TYPE',type);}
 members.forEach((member,index)=>{
  const at='/contract/members/'+index;
  ref(member.type,at+'/type');
  if(member.range&&compareDecimal(member.range[0],member.range[1])>0)add(at+'/range','RANGE_ORDER');
  if(member.kind==='operation'){
   if(member.access!=='invoke')add(at+'/access','OPERATION_ACCESS','invoke');
   if(!member.call)add(at+'/call','OPERATION_CALL_REQUIRED');
  }else{
   if(member.access==='invoke')add(at+'/access','INVOKE_REQUIRES_OPERATION');
   if(member.call)add(at+'/call','CALL_REQUIRES_OPERATION');
  }
  if(member.call){
   const call=member.call;
   for(const key of ['inputs','errors']){
    uniqueEntries(call[key],'name',at+'/call/'+key,issues);
    call[key].forEach((field,i)=>ref(field.type,at+'/call/'+key+'/'+i+'/type'));
   }
   if(call.retries>0&&!call.idempotent)add(at+'/call/retries','RETRY_REQUIRES_IDEMPOTENCE');
   if(call.mode==='oneway'){
    if(member.type!=='void'||call.errors.length||call.cancellable)add(at+'/call','ONEWAY_RESULT');
   }else if(member.type==='void')add(at+'/type','RESULT_REQUIRED');
   const direction={'client-stream':'in','server-stream':'out',duplex:'duplex'}[call.mode];
   if(direction&&member.flow?.direction!==direction)add(at+'/flow/direction','CALL_FLOW_DIRECTION',direction);
  }
  if(member.flow?.delivery==='at-least-once'&&member.flow.overflow==='drop-oldest')add(at+'/flow/overflow','FLOW_DELIVERY_CONFLICT');
 });
 for(const profile of bundle.profiles??[]){
  for(const section of schema['x-oaif-profiles'][profile]??[]){
   if(!Object.hasOwn(bundle,section))add('/'+section,'PROFILE_SECTION_REQUIRED',profile);
  }
  if(profile==='embedded')members.forEach((member,index)=>{if(!member.wire)add('/contract/members/'+index+'/wire','EMBEDDED_WIRE_REQUIRED');});
 }
 return {status:issues.length?'CORE_RULES_REFUSED':'CORE_RULES_CHECKED',issues:issues.slice(0,200),
  semantic_admission:'NOT_RUN',scope:'NAMED_TYPES_MEMBER_DECLARATIONS_PROFILES_ONLY'};
}

// Conservative old-consumer comparison, not a rollout/admission decision.
// Compare actual declaration fields and flag every changed side section.
export function compareEdition6Bundles(oldBundle,newBundle){
 const oldStructure=checkEdition6Structure(oldBundle),newStructure=checkEdition6Structure(newBundle);
 if(oldStructure.status!=='STRUCTURE_ACCEPTED'||newStructure.status!=='STRUCTURE_ACCEPTED')
  return {status:'COMPARISON_REFUSED',member_result:'NOT_RUN',rows:[],side_sections:[],admission:'NOT_RUN'};
 const oldCore=checkEdition6CoreRules(oldBundle,oldStructure),newCore=checkEdition6CoreRules(newBundle,newStructure);
 if(oldCore.status!=='CORE_RULES_CHECKED'||newCore.status!=='CORE_RULES_CHECKED')
  return {status:'COMPARISON_REFUSED',member_result:'NOT_RUN',rows:[],side_sections:[],admission:'NOT_RUN'};
 const from=oldBundle.contract,to=newBundle.contract;
 if(from.id!==to.id)return {status:'DIFFERENT_CONTRACT',member_result:'NOT_RUN',rows:[],side_sections:[],admission:'NOT_RUN'};
 const oldMembers=new Map(from.members.map(member=>[member.name,member]));
 const newMembers=new Map(to.members.map(member=>[member.name,member]));
 const rows=[];
 for(const [name,oldMember] of oldMembers){
  const next=newMembers.get(name);
  if(!next)rows.push({name,kind:'REMOVED',fields:[]});
  else if(!same(oldMember,next))rows.push({name,kind:'CHANGED',fields:[...new Set([...Object.keys(oldMember),...Object.keys(next)])].filter(key=>!same(oldMember[key],next[key]))});
 }
 for(const name of newMembers.keys())if(!oldMembers.has(name))rows.push({name,kind:'ADDED',fields:[]});
 if(!same(from.types??[],to.types??[]))rows.push({name:'contract.types',kind:'CHANGED',fields:[]});
 const side_sections=[...new Set([...Object.keys(oldBundle),...Object.keys(newBundle)])].filter(key=>
  key!=='format'&&key!=='contract'&&!same(oldBundle[key],newBundle[key]));
 const member_result=rows.some(row=>row.kind!=='ADDED')?'BREAKING':'COMPATIBLE_MEMBER_SCOPE';
 const status=member_result==='BREAKING'?'BREAKING':side_sections.length?'REASSESS_SIDE_SECTIONS':rows.length?'MEMBER_ADDITIONS':'MEMBER_SCOPE_UNCHANGED';
 return {status,member_result,rows,side_sections,from_version:from.version,to_version:to.version,admission:'NOT_RUN'};
}

// Catalogue metadata only; this list does not implement a protocol or a
// native projection. Return independent objects so an editor cannot mutate the pin.
export function edition6MappingCatalogue(){
 return schema['x-oaif-mappings'].map(row=>({...row}));
}

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exactKeys=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const migrationFields=['kind','type','access','unit','range'];
function explicitMeaningMap(names,meanings){
 if(!exactKeys(meanings,names)||names.some(name=>typeof meanings[name]!=='string'||!meanings[name].trim()))
  throw new TypeError('MIGRATION_EXPLICIT_MEANINGS_REQUIRED');
}
function requireMigrationSubset(bundle){
 if(checkEdition6Structure(bundle).status!=='STRUCTURE_ACCEPTED'||
    checkEdition6CoreRules(bundle).status!=='CORE_RULES_CHECKED')throw new TypeError('MIGRATION_INVALID_DECLARATION');
 if(!exactKeys(bundle,['format','contract'])||
    !exactKeys(bundle.contract,['id','version','description','members']))
  throw new TypeError('MIGRATION_UNSUPPORTED_METADATA');
 for(const member of bundle.contract.members){
  if(!exactKeys(member,[...migrationFields,'name','meaning'])||
     member.kind!=='property'||member.type!=='float32'||member.access!=='read')
   throw new TypeError('MIGRATION_UNSUPPORTED_MEMBER');
 }
}
// Reversible semantic subset from OAIF INTEGRATION.md; never infer meaning or
// discard unknown fields. Original bytes remain the caller's responsibility.
export function migrateEdition6TemperatureSubset(legacy,meanings){
 if(!exactKeys(legacy,['format','id','version','description','members'])||
    legacy.format!=='oaif/3.0.0'||!object(legacy.members))
  throw new TypeError('MIGRATION_UNSUPPORTED_LEGACY');
 const names=Object.keys(legacy.members);
 explicitMeaningMap(names,meanings);
 const members=names.map(name=>{
  const member=legacy.members[name];
  if(!exactKeys(member,migrationFields))throw new TypeError('MIGRATION_UNSUPPORTED_MEMBER');
  return {...member,range:Array.isArray(member.range)?[...member.range]:member.range,name,meaning:meanings[name]};
 });
 const bundle={format:'oaif/6.0.0',contract:{id:legacy.id,version:legacy.version,description:legacy.description,members}};
 requireMigrationSubset(bundle);
 return bundle;
}
export function restoreEdition6TemperatureSubset(bundle,meanings){
 requireMigrationSubset(bundle);
 const {id,version,description,members}=bundle.contract;
 explicitMeaningMap(members.map(member=>member.name),meanings);
 const legacyMembers=Object.fromEntries(members.map(member=>{
  if(member.meaning!==meanings[member.name])throw new TypeError('MIGRATION_MEANING_MISMATCH');
  const {name,meaning,...legacy}=member;
  return [name,{...legacy,range:[...legacy.range]}];
 }));
 return {format:'oaif/3.0.0',id,version,description,members:legacyMembers};
}
