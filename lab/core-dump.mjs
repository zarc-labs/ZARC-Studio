/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-028 Core dump analysis: a bounded core-dump surface over a synthetic
   memory image plus metadata. A core dump here is a documented JSON envelope
   with named memory sections (lowercase hex), not a platform ELF core file;
   no Linux core pattern, no vendor symbol decoding and no physical target
   claim. Size limits are explicit; malformed, overlapping or oversized input
   is refused with a stated reason. Analysis is inventory, byte statistics and
   an honest address lookup that reports absence instead of guessing. */

export const CORE_DUMP_LIMITS=Object.freeze({maxInputChars:4000000,maxSections:64,maxSectionBytes:65536,maxImageBytes:262144,maxNameLength:64,maxLookupBytes:4096});
export const CORE_DUMP_SCHEMA='zarc-studio.core-dump/1';

const fail=message=>{throw new Error('Core dump analysis: '+message);};
const check=(ok,message)=>{if(!ok)fail(message);};
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const ident=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const uint=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const METADATA_KEYS=Object.freeze(['producedBy','targetClass','recordedAtMs','note']);

/* Parse and admit a bounded synthetic core dump. Refusals name the exact
   defect: bad schema or origin, undeclared or missing metadata, malformed or
   oversized section bytes, duplicate names, unordered or overlapping ranges. */
export function parseCoreDump(text){
 check(typeof text==='string'&&text.length>0&&text.length<=CORE_DUMP_LIMITS.maxInputChars,'Core dump input is missing or exceeds the admitted size limit');
 let dump;
 try{dump=JSON.parse(text);}catch{fail('Core dump is not valid JSON');}
 check(plain(dump),'Core dump is not a JSON object');
 check(exact(dump,['schema','origin','dumpId','metadata','sections'])&&dump.schema===CORE_DUMP_SCHEMA&&dump.origin==='SYNTHETIC','Unsupported core dump schema or origin; only synthetic recorded dumps are admitted');
 check(ident(dump.dumpId),'Invalid dump id');
 check(exact(dump.metadata,METADATA_KEYS),'Core dump metadata must be exactly '+METADATA_KEYS.join(', '));
 check(typeof dump.metadata.producedBy==='string'&&dump.metadata.producedBy.length>0&&dump.metadata.producedBy.length<=CORE_DUMP_LIMITS.maxNameLength,'Invalid producedBy');
 check(dump.metadata.targetClass==='virtual','Core dump target class must be virtual');
 check(uint(dump.metadata.recordedAtMs),'Invalid recordedAtMs');
 check(typeof dump.metadata.note==='string'&&dump.metadata.note.length<=200&&!/[\x00-\u0008\u000b\u000c\u000e-\u001f]/.test(dump.metadata.note),'Invalid note');
 check(Array.isArray(dump.sections)&&dump.sections.length>=1&&dump.sections.length<=CORE_DUMP_LIMITS.maxSections,'Invalid section population');
 let previousEnd=-1,imageBytes=0;
 const sections=dump.sections.map(section=>{
  check(exact(section,['name','baseAddress','bytesHex']),'Invalid section; expected closed name/baseAddress/bytesHex fields');
  check(ident(section.name),'Invalid section name');
  check(uint(section.baseAddress),'Invalid section base address');
  check(typeof section.bytesHex==='string'&&section.bytesHex.length>0&&section.bytesHex.length<=CORE_DUMP_LIMITS.maxSectionBytes*2&&/^[a-f0-9]+$/.test(section.bytesHex)&&section.bytesHex.length%2===0,'Section '+section.name+' carries malformed or oversized bytes; expected nonempty lowercase even-length hex');
  const sizeBytes=section.bytesHex.length/2;
  check(sizeBytes<=CORE_DUMP_LIMITS.maxSectionBytes,'Section '+section.name+' exceeds the per-section byte limit');
  const end=section.baseAddress+sizeBytes;
  check(end<=0x100000000,'Section '+section.name+' overflows the address space');
  check(section.baseAddress>=previousEnd,'Sections must be ordered and non-overlapping; '+section.name+' overlaps the previous section');
  previousEnd=end;imageBytes+=sizeBytes;
  check(imageBytes<=CORE_DUMP_LIMITS.maxImageBytes,'Core dump image exceeds the admitted total byte budget');
  return Object.freeze({name:section.name,baseAddress:section.baseAddress,sizeBytes,bytesHex:section.bytesHex});
 });
 check(new Set(sections.map(s=>s.name)).size===sections.length,'Duplicate section name');
 return Object.freeze({schema:dump.schema,origin:dump.origin,dumpId:dump.dumpId,metadata:Object.freeze({...dump.metadata}),sections,acceptance:'NOT RUN'});
}

/* Analysis surface over an admitted dump: ordered region inventory, honest
   byte statistics and explicit absence reporting. Nothing is decoded into
   symbols or guessed values. */
export function analyzeCoreDump(dump){
 check(plain(dump)&&dump.schema===CORE_DUMP_SCHEMA&&Array.isArray(dump.sections),'Invalid parsed core dump');
 const regions=dump.sections.map(s=>Object.freeze({name:s.name,baseAddress:s.baseAddress,sizeBytes:s.sizeBytes}));
 let nonZeroBytes=0,ffBytes=0;
 for(const s of dump.sections)for(let i=0;i<s.bytesHex.length;i+=2){
  const byte=s.bytesHex.slice(i,i+2);
  if(byte!=='00')nonZeroBytes++;
  if(byte==='ff')ffBytes++;
 }
 const totalBytes=dump.sections.reduce((total,s)=>total+s.sizeBytes,0);
 const sectionByName=new Map(dump.sections.map(s=>[s.name,s]));
 function lookupBytes({sectionName,address,length=16}){
  check(Number.isSafeInteger(address)&&address>=0,'Invalid lookup address');
  check(Number.isSafeInteger(length)&&length>=1&&length<=CORE_DUMP_LIMITS.maxLookupBytes,'Invalid lookup length');
  const section=sectionByName.get(sectionName);
  if(!section)return Object.freeze({present:false,reason:'UNKNOWN_SECTION',bytesHex:null});
  if(address<section.baseAddress||address+length>section.baseAddress+section.sizeBytes)return Object.freeze({present:false,reason:'ADDRESS_OUTSIDE_SECTION',bytesHex:null});
  const offset=(address-section.baseAddress)*2;
  return Object.freeze({present:true,reason:null,bytesHex:section.bytesHex.slice(offset,offset+length*2)});
 }
 return Object.freeze({
  schema:'zarc-studio.core-dump-analysis/1',origin:'SYNTHETIC',dumpId:dump.dumpId,
  metadata:Object.freeze({...dump.metadata}),
  regions,totalBytes,sectionCount:regions.length,
  statistics:Object.freeze({nonZeroBytes,ffBytes,zeroBytes:totalBytes-nonZeroBytes}),
  lookupBytes,
  acceptance:'NOT RUN',
  interpretation:'INVENTORY_AND_BYTE_STATISTICS_ONLY',
  note:'Synthetic core-dump inventory and byte statistics; no symbol decoding, no platform core format claim and absence is reported, never guessed.'
 });
}