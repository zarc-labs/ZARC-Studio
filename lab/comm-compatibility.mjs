/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Format compatibility records and validation for automotive data formats.
// Tracks supported formats, parse/write capabilities, and compatibility status.
// All operations are in-memory with simulated basis labels.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// Format support levels.
export const SUPPORT_LEVELS=Object.freeze({
 FULL:'full', // Complete read/write support
 PARSE_ONLY:'parse-only', // Read support only
 WRITE_ONLY:'write-only', // Write support only
 BOUNDED:'bounded', // Limited subset support
 NOT_SUPPORTED:'not-supported', // No support
 FEASIBILITY_PENDING:'feasibility-pending' // Awaiting feasibility verification
});

// Format registry (bounded subset).
export const FORMAT_REGISTRY=Object.freeze([
 {name:'DBC',category:'network-description',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/dbc-profile.mjs',notes:'Bounded subset: little-endian, 11-bit IDs, DLC≤8'},
 {name:'LDF',category:'network-description',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/legacy-format-metadata.mjs',notes:'Bounded subset: unconditional LIN frames'},
 {name:'ARXML',category:'network-description',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/dbc-profile.mjs',notes:'Bounded CAN subset only; writer emits the declared subset (parse/write round-trip tested)'},
 {name:'FIBEX',category:'network-description',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.NOT_SUPPORTED,
  module:null,notes:'Not implemented'},
 {name:'A2L',category:'calibration',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-a2l.mjs',notes:'Bounded metadata extraction'},
 {name:'MDF',category:'measurement',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.NOT_SUPPORTED,
  module:null,notes:'Metadata sniffing only (lab/legacy-format-metadata.mjs); use the MF4 bounded reader for MDF 4.x'},
 {name:'MF4',category:'measurement',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.NOT_SUPPORTED,
  module:'lab/de-mdf-reader.mjs',notes:'Bounded from-scratch subset: uncompressed ##DT data, byte-aligned numeric channels; no compression, VLSD, conversions or record IDs'},
 {name:'ASC',category:'trace',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-asc.mjs',notes:'Bounded CAN/LIN trace format'},
 {name:'BLF',category:'trace',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.NOT_SUPPORTED,
  module:null,notes:'Metadata sniffing only'},
 {name:'PCAP',category:'trace',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-pcap.mjs',notes:'Bounded PCAP with SocketCAN support'},
 {name:'CSV',category:'data',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-compatibility.mjs',notes:'Bounded RFC 4180 ingestion + exporter write support'},
 {name:'JSON',category:'data',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-compatibility.mjs',notes:'Bounded single-document ingestion + exporter write support'},
 {name:'XML',category:'data',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-compatibility.mjs',notes:'Bounded elements/attributes/text ingestion + exporter write support'},
 {name:'YAML',category:'data',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-compatibility.mjs',notes:'Bounded block-style ingestion + exporter write support'},
 {name:'Protobuf',category:'binary',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-protobuf.mjs',notes:'Bounded codec: varint, length-delimited, fixed-width'},
 {name:'C Header',category:'code-generation',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-compatibility.mjs',notes:'Bounded measurement-definition ingestion (exportMeasurementsCHeader shape) + export'},
 {name:'ZARC-native',category:'contract',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-zarc-native.mjs',notes:'Batch contract exchange validation'}
]);

/** Get format compatibility summary. */
export function formatCompatibilitySummary(){
 const byCategory={};
 for(const format of FORMAT_REGISTRY){
  if(!byCategory[format.category]) byCategory[format.category]=[];
  byCategory[format.category].push(format.name);
 }

 // FEASIBILITY_PENDING means feasibility verification is still outstanding:
 // it is never counted as supported in any bucket.
 const admitted=level=>level!==SUPPORT_LEVELS.NOT_SUPPORTED&&level!==SUPPORT_LEVELS.FEASIBILITY_PENDING;
 const supported=FORMAT_REGISTRY.filter(f=>admitted(f.parse)||admitted(f.write));
 const parseOnly=FORMAT_REGISTRY.filter(f=>admitted(f.parse)&&f.write===SUPPORT_LEVELS.NOT_SUPPORTED);
 const writeOnly=FORMAT_REGISTRY.filter(f=>f.parse===SUPPORT_LEVELS.NOT_SUPPORTED&&admitted(f.write));
 const notSupported=FORMAT_REGISTRY.filter(f=>f.parse===SUPPORT_LEVELS.NOT_SUPPORTED&&f.write===SUPPORT_LEVELS.NOT_SUPPORTED);
 const pending=FORMAT_REGISTRY.filter(f=>f.parse===SUPPORT_LEVELS.FEASIBILITY_PENDING||f.write===SUPPORT_LEVELS.FEASIBILITY_PENDING);

 return Object.freeze({schema:'zarc-studio.format-compatibility/1',interpretation:'format compatibility summary',
  totalFormats:FORMAT_REGISTRY.length,
  supportedCount:supported.length,
  parseOnlyCount:parseOnly.length,
  writeOnlyCount:writeOnly.length,
  notSupportedCount:notSupported.length,
  feasibilityPendingCount:pending.length,
  feasibilityPending:copy(pending.map(f=>f.name)),
  byCategory:copy(byCategory),
  supported:copy(supported.map(f=>f.name)),
  notSupported:copy(notSupported.map(f=>f.name)),
  basis:BASIS,isolation:ISOLATION});
}

/** Validate format support for a specific operation. */
export function validateFormatSupport({formatName,operation}){
 check(txt(formatName),'Invalid format name');
 check(['parse','write'].includes(operation),'Invalid operation');
 const format=FORMAT_REGISTRY.find(f=>f.name===formatName);
 if(!format){
  return Object.freeze({schema:'zarc-studio.format-validation/1',interpretation:'format support validation',
   formatName,operation,supported:false,reason:'Format not in registry'});
 }
 const supportLevel=operation==='parse'?format.parse:format.write;
 // A feasibility-pending format is not supported: verification is still
 // outstanding, so the honest answer is 'no' with the pending state stated.
 const supported=supportLevel!==SUPPORT_LEVELS.NOT_SUPPORTED&&supportLevel!==SUPPORT_LEVELS.FEASIBILITY_PENDING;
 return Object.freeze({schema:'zarc-studio.format-validation/1',interpretation:'format support validation',
  formatName,operation,supported,supportLevel,
  reason:supported?'Supported':supportLevel===SUPPORT_LEVELS.FEASIBILITY_PENDING?'Feasibility pending; not yet supported':'Not supported',
  notes:format.notes});
}

/** Round-trip validation check for formats with both parse and write. */
export function roundTripValidation({formatName}){
 check(txt(formatName),'Invalid format name');
 const format=FORMAT_REGISTRY.find(f=>f.name===formatName);
 if(!format){
  return Object.freeze({schema:'zarc-studio.round-trip-validation/1',interpretation:'round-trip validation',
   formatName,valid:false,reason:'Format not in registry'});
 }
 // Round-trip needs admitted parse AND write support; feasibility-pending is
 // never counted as supported.
 const admitted=level=>level!==SUPPORT_LEVELS.NOT_SUPPORTED&&level!==SUPPORT_LEVELS.FEASIBILITY_PENDING;
 const canRoundTrip=admitted(format.parse)&&admitted(format.write);
 return Object.freeze({schema:'zarc-studio.round-trip-validation/1',interpretation:'round-trip validation',
  formatName,valid:canRoundTrip,
  parseSupport:format.parse,writeSupport:format.write,
  reason:canRoundTrip?'Round-trip supported':'Missing parse or write support'});
}

// ---------------------------------------------------------------------------
// Bounded format ingestion (closure wave W7; mission §29). Every reader below
// is a declared bounded subset: fail-closed, byte/row/depth-bounded and never
// a full-format implementation. The W5 protocol-version rules are untouched;
// this region owns CSV/JSON/XML/YAML/C-header ingestion and the registry
// levels for the bounded MDF4 subset reader (lab/de-mdf-reader.mjs) and the
// bounded ARXML CAN-subset writer (lab/dbc-profile.mjs).
// ---------------------------------------------------------------------------
export const INGEST_LIMITS=Object.freeze({
 bytes:4194304,csvRows:4096,csvColumns:64,csvFieldBytes:4096,
 jsonDepth:32,jsonNodes:65536,
 xmlDepth:16,xmlNodes:4096,xmlTextBytes:65536,
 yamlLines:4096,yamlDepth:16,yamlIndent:32,yamlNodes:8192,
 cHeaderLines:4096,cHeaderDefines:256,
});

const ingestText=(text,label)=>{
 check(typeof text==='string',label+' input must be a string');
 check(text.length>0&&text.length<=INGEST_LIMITS.bytes,label+' input exceeds the admitted byte budget');
 return text.replace(/\r\n/g,'\n');
};
const ingestNum=(v,label)=>{const n=Number(v);check(v!==''&&Number.isFinite(n),label+': nonfinite numeric token');return n;};

/** Bounded RFC 4180 CSV ingestion: header row + uniform-width records. */
export function parseCsvText(text,{maxRows=INGEST_LIMITS.csvRows,maxColumns=INGEST_LIMITS.csvColumns}={}){
 const body=ingestText(text,'CSV');
 check(Number.isSafeInteger(maxRows)&&maxRows>0&&maxRows<=INGEST_LIMITS.csvRows,'Invalid CSV row budget');
 check(Number.isSafeInteger(maxColumns)&&maxColumns>0&&maxColumns<=INGEST_LIMITS.csvColumns,'Invalid CSV column budget');
 const rows=[];let row=[],field='',quoted=false,fieldBytes=0;
 const endField=()=>{check(fieldBytes<=INGEST_LIMITS.csvFieldBytes,'CSV field exceeds the admitted byte budget');row.push(field);field='';fieldBytes=0;};
 const endRow=()=>{endField();
  check(row.length>0&&!(row.length===1&&row[0]===''),'CSV empty record');
  rows.push(row);
  check(rows.length<=maxRows,'CSV record count exceeds the admitted budget');
  row=[];};
 for(let i=0;i<body.length;i++){
  const c=body[i];
  if(quoted){
   if(c==='"'){
    if(body[i+1]==='"'){field+='"';fieldBytes++;i++;}
    else quoted=false;
   }else{field+=c;fieldBytes++;check(!/[\x00-\x08\x0b-\x1f\x7f]/.test(c),'CSV control character inside a quoted field');}
   continue;
  }
  if(c==='"'){check(field==='','CSV quote appears inside an unquoted field');quoted=true;continue;}
  if(c===','){endField();check(row.length<maxColumns,'CSV column count exceeds the admitted budget');continue;}
  if(c==='\n'){endRow();continue;}
  if(c==='\t'){field+=c;fieldBytes++;continue;}
  check(!/[\x00-\x1f\x7f]/.test(c),'CSV control character outside a quoted field');
  field+=c;fieldBytes++;
 }
 check(!quoted,'CSV document ends inside a quoted field');
 if(field!==''||row.length>0)endRow();
 const columns=rows[0];
 check(columns.every(col=>col!==''&&col!==undefined),'CSV header contains an empty column name');
 for(const record of rows.slice(1))check(record.length===columns.length,'CSV record width differs from the header row');
 return Object.freeze({schema:'zarc-studio.format-csv-ingest/1',interpretation:'bounded CSV ingestion (header + uniform records; RFC 4180 quoting subset)',
  columns:Object.freeze(columns.slice()),rowCount:rows.length-1,
  records:Object.freeze(rows.slice(1).map(record=>Object.freeze(record.slice()))),
  basis:BASIS,isolation:ISOLATION});
}

const jsonDepthCheck=(value,depth,budget,counter)=>{
 check(depth<=budget.depth,'JSON nesting depth exceeds the admitted budget');
 counter.count+=1;check(counter.count<=budget.nodes,'JSON node count exceeds the admitted budget');
 if(Array.isArray(value)){for(const item of value)jsonDepthCheck(item,depth+1,budget,counter);}
 else if(value&&typeof value==='object'){for(const key of Reflect.ownKeys(value))jsonDepthCheck(value[key],depth+1,budget,counter);}
};

/** Bounded JSON ingestion: one JSON document, depth/node budgets, no coercion. */
export function parseJsonText(text){
 const body=ingestText(text,'JSON');
 let document;
 try{document=JSON.parse(body);}catch{throw new TypeError('JSON input is not valid JSON');}
 const budget=Object.freeze({depth:INGEST_LIMITS.jsonDepth,nodes:INGEST_LIMITS.jsonNodes});
 const counter={count:0};
 jsonDepthCheck(document,1,budget,counter);
 return Object.freeze({schema:'zarc-studio.format-json-ingest/1',interpretation:'bounded JSON ingestion (single document, depth/node budgets)',
  document,nodeCount:counter.count,basis:BASIS,isolation:ISOLATION});
}

const XML_ENTITIES=Object.freeze({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"});
const decodeXmlEntities=value=>value.replace(/&(amp|lt|gt|quot|apos);/g,(whole,name)=>XML_ENTITIES[name]);

/**
 * Bounded XML ingestion: declaration (optional), one root element, elements,
 * attributes, text and the five predefined entities. Comments, CDATA, DOCTYPE,
 * processing instructions and namespaces beyond the recorded name are refused.
 */
export function parseXmlText(text){
 const body=ingestText(text,'XML');
 const lines=body.split('\n');
 check(lines.length<=INGEST_LIMITS.xmlNodes*4,'XML line budget exceeded');
 let pos=0,root=null,depth=0,nodes=0,textBytes=0;
 const declared=/^<\?xml\s[^?]*\?>\n?/.exec(body);
 if(declared){pos=declared[0].length;check(!body.slice(pos).includes('<?'),'Multiple XML declarations are unsupported');}
 check(!body.slice(pos).includes('<!')&&!body.slice(pos).includes('-->'),'XML comments, DOCTYPE and markup declarations are unsupported');
 const skipWhitespace=()=>{while(pos<body.length&&/[\s]/.test(body[pos]))pos+=1;};
 const readName=()=>{
  const match=/^[A-Za-z_][A-Za-z0-9_.-]*:[A-Za-z_][A-Za-z0-9_.-]*|^[A-Za-z_][A-Za-z0-9_.-]*/.exec(body.slice(pos));
  check(match&&match[0].length>0,'XML element or attribute name expected');
  pos+=match[0].length;return match[0];
 };
 const readAttributes=()=>{
  const attributes={};
  for(;;){
   skipWhitespace();
   if(pos>=body.length)throw new TypeError('XML attribute list is unterminated');
   if(body[pos]==='/'||body[pos]==='>')break;
   const name=readName();
   check(!Object.hasOwn(attributes,name),'XML duplicate attribute '+name);
   check(body[pos]==='=','XML attribute '+name+' lacks =');
   pos+=1;skipWhitespace();
   const quote=body[pos];
   check(quote==='"'||quote==="'",'XML attribute '+name+' must be quoted');
   pos+=1;
   const start=pos;
   while(pos<body.length&&body[pos]!==quote)pos+=1;
   check(pos<body.length,'XML attribute '+name+' is unterminated');
   const raw=body.slice(start,pos);pos+=1;
   check(!raw.includes('&')||/&(amp|lt|gt|quot|apos);/.test(raw),'XML attribute '+name+' uses an unsupported entity');
   attributes[name]=decodeXmlEntities(raw);
  }
  return attributes;
 };
 const parseElement=()=>{
  check(body[pos]==='<','XML element expected');
  pos+=1;
  const name=readName();
  const attributes=readAttributes();
  nodes+=1;check(nodes<=INGEST_LIMITS.xmlNodes,'XML node count exceeds the admitted budget');
  depth+=1;check(depth<=INGEST_LIMITS.xmlDepth,'XML nesting depth exceeds the admitted budget');
  const selfClosing=body[pos]==='/'&&body[pos+1]==='>';
  if(selfClosing){pos+=2;depth-=1;return {name,attributes,text:'',children:[]};}
  pos+=1;
  const children=[];let text='';
  for(;;){
   skipWhitespace();
   check(pos<body.length,'XML element <'+name+'> is never closed');
   if(body[pos]==='<'){
    if(body[pos+1]==='/'){
     pos+=2;
     const closeName=readName();
     check(closeName===name,'XML closing tag </'+closeName+'> does not match <'+name+'>');
     skipWhitespace();
     check(body[pos]==='>','XML closing tag is malformed');
     pos+=1;depth-=1;
     return {name,attributes,text:text.trim(),children};
    }
    check(body[pos+1]!=='!','XML comments and markup declarations are unsupported');
    children.push(parseElement());
    continue;
   }
   const start=pos;
   while(pos<body.length&&body[pos]!=='<')pos+=1;
   const chunk=body.slice(start,pos);
   check(!chunk.includes('&')||/&(amp|lt|gt|quot|apos);/.test(chunk),'XML text uses an unsupported entity');
   text+=decodeXmlEntities(chunk);
   textBytes+=chunk.length;
   check(textBytes<=INGEST_LIMITS.xmlTextBytes,'XML text budget exceeded');
  }
 };
 skipWhitespace();
 root=parseElement();
 skipWhitespace();
 check(pos>=body.length,'XML content follows the root element');
 return Object.freeze({schema:'zarc-studio.format-xml-ingest/1',interpretation:'bounded XML ingestion (elements/attributes/text subset; no DTD, comments, CDATA or namespace processing)',
  root,nodeCount:nodes,basis:BASIS,isolation:ISOLATION});
}

const yamlScalar=raw=>{
 const value=raw.trim();
 if(value==='')return null;
 if(/^".*"$/.test(value)){
  const inner=value.slice(1,-1);
  check(!inner.includes('\\'),'YAML double-quoted escape sequences are outside the bounded subset');
  return inner;
 }
 if(/^'.*'$/.test(value)){check(!value.includes("''"),"YAML single-quote escaping is outside the bounded subset");return value.slice(1,-1);}
 if(value==='true')return true;
 if(value==='false')return false;
 if(value==='null'||value==='~')return null;
 if(/^-?(?:0|[1-9][0-9]*)$/.test(value))return Number(value);
 if(/^-?(?:[0-9]+\.[0-9]+|[0-9]+\.[0-9]*[1-9]|[0-9]+\.[0-9]+[eE][+-]?[0-9]+)$/.test(value))return Number(value);
 check(!/^[\[\{]/.test(value)&&!/[}\]]$/.test(value),'YAML flow collections are outside the bounded subset');
 return value;
};

/**
 * Bounded YAML ingestion: block mappings, block sequences, scalars, comments
 * and a single leading '---' document separator. Anchors, aliases, tags, flow
 * collections, multi-line scalars and multi-document streams are refused
 * explicitly — never silently misparsed.
 */
export function parseYamlText(text){
 const body=ingestText(text,'YAML');
 const rawLines=body.split('\n');
 check(rawLines.length<=INGEST_LIMITS.yamlLines,'YAML line budget exceeded');
 const lines=[];
 let separators=0;
 for(const raw of rawLines){
  check(!raw.includes('\t'),'YAML tab indentation is unsupported');
  check(!raw.includes('&')&&!raw.includes('*')&&!raw.includes('!'),'YAML anchors, aliases and tags are outside the bounded subset');
  check(!raw.includes('{')&&!raw.includes('}'),'YAML flow collections are outside the bounded subset');
  let out='',quote=null;
  for(let i=0;i<raw.length;i++){
   const c=raw[i];
   if(quote){out+=c;if(c===quote)quote=null;continue;}
   if(c==='"'||c==="'"){quote=c;out+=c;continue;}
   if(c==='#')break;
   out+=c;
  }
  const line=out.replace(/\s+$/,'');
  if(!line.trim())continue;
  if(line.trim()==='---'){separators+=1;check(separators===1&&lines.length===0,'YAML multi-document streams are outside the bounded subset');continue;}
  const indent=line.length-line.trimStart().length;
  check(indent<=INGEST_LIMITS.yamlIndent,'YAML indentation exceeds the admitted budget');
  lines.push({indent,text:line.trim()});
 }
 let cursor=0,nodeCount=0;
 const count=()=>{nodeCount+=1;check(nodeCount<=INGEST_LIMITS.yamlNodes,'YAML node count exceeds the admitted budget');};
 const isItem=line=>line.text==='-'||line.text.startsWith('- ');
 const parseMappingEntries=(indent,container,depth)=>{
  while(cursor<lines.length&&lines[cursor].indent===indent&&!isItem(lines[cursor])){
   const entry=lines[cursor];
   const pair=/^([^:]+):(?:\s+(.*))?$/.exec(entry.text);
   check(pair,'YAML line is neither a mapping entry nor a sequence item: '+entry.text);
   const key=pair[1].trim();
   check(!/^[-?]/.test(key),'YAML complex mapping keys are outside the bounded subset');
   check(!Object.hasOwn(container,key),'YAML duplicate key '+key);
   cursor+=1;count();
   const value=pair[2]??'';
   const next=lines[cursor];
   if(value===''){
    if(next&&(next.indent>indent||(next.indent===indent&&isItem(next))))container[key]=parseBlock(next.indent,depth+1);
    else container[key]=null;
   }else{
    check(!value.startsWith('- '),'YAML inline sequence values are outside the bounded subset');
    container[key]=yamlScalar(value);
   }
  }
 };
 const parseBlock=(indent,depth)=>{
  check(depth<=INGEST_LIMITS.yamlDepth,'YAML nesting depth exceeds the admitted budget');
  const first=lines[cursor];
  if(!first||first.indent<indent)return null;
  if(isItem(first)){
   const container=[];
   while(cursor<lines.length&&lines[cursor].indent===indent&&isItem(lines[cursor])){
    const item=lines[cursor];
    const rest=item.text==='-'?'':item.text.slice(2);
    cursor+=1;count();
    if(rest===''){
     const child=parseBlock(item.indent+2,depth+1);
     check(child!==null,'YAML sequence item has no nested content');
     container.push(child);
     continue;
    }
    const pair=/^([^:]+):(?:\s+(.*))?$/.exec(rest);
    if(!pair){container.push(yamlScalar(rest));continue;}
    const child={};
    const keyIndent=item.indent+2;
    const value=pair[2]??'';
    if(value===''){
     const next=lines[cursor];
     if(next&&next.indent>item.indent)child[pair[1].trim()]=parseBlock(next.indent,depth+1);
     else child[pair[1].trim()]=null;
    }else{
     check(!value.startsWith('- '),'YAML inline sequence values are outside the bounded subset');
     child[pair[1].trim()]=yamlScalar(value);
    }
    parseMappingEntries(keyIndent,child,depth+1);
    check(!(cursor<lines.length&&lines[cursor].indent>keyIndent),'YAML deeper indentation than its sequence item at entry '+String(cursor+1));
    container.push(child);
   }
   return container;
  }
  const container={};
  parseMappingEntries(indent,container,depth);
  check(!(cursor<lines.length&&lines[cursor].indent>indent),'YAML deeper indentation than its parent at entry '+String(cursor+1));
  return container;
 };
 check(lines.length===0||lines[0].indent===0,'YAML top-level structure must start at column 0');
 const document=lines.length?parseBlock(0,1):{};
 check(cursor>=lines.length,'YAML document was not fully consumed');
 return Object.freeze({schema:'zarc-studio.format-yaml-ingest/1',interpretation:'bounded YAML ingestion (block mappings/sequences/scalars/comments; no anchors, tags, flow style or multi-document streams)',
  document:document??{},nodeCount,basis:BASIS,isolation:ISOLATION});
}

/**
 * Bounded C-header ingestion for measurement definitions: recognises exactly
 * the shape emitted by lab/comm-exporters.mjs exportMeasurementsCHeader
 * (guard macro, extern declarations, _ADDRESS defines and the snapshot
 * structure). Unknown directives are counted, never interpreted.
 */
export function parseMeasurementsCHeader(text){
 const body=ingestText(text,'C header');
 const lines=body.split('\n');
 check(lines.length<=INGEST_LIMITS.cHeaderLines,'C header line budget exceeded');
 let guard=null,guardDefined=false,inStruct=false,snapshotType=null;
 const measurements=[],ignored=[];
 let defines=0;
 const reGuard=/^#ifndef\s+([A-Za-z_][A-Za-z0-9_]*)$/;
 const reDefine=/^#define\s+([A-Za-z_][A-Za-z0-9_]*)\s*(.*)$/;
 const reExtern=/^extern\s+([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*);?$/;
 const reAddress=/^([A-Za-z_][A-Za-z0-9_]*)_ADDRESS$/;
 const reField=/^([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*);?$/;
 const reStruct=/^typedef\s+struct\s*\{$/;
 for(const rawLine of lines){
  const line=rawLine.trim();
  if(!line||line.startsWith('//')||line.startsWith('/*')||line.startsWith('*'))continue;
  if(line.startsWith('#include')){ignored.push(line);continue;}
  const ifndef=reGuard.exec(line);
  if(ifndef){check(guard===null,'C header has multiple include guards');guard=ifndef[1];continue;}
  if(guard!==null&&line==='#define '+guard){guardDefined=true;continue;}
  const define=reDefine.exec(line);
  if(define){
   defines+=1;check(defines<=INGEST_LIMITS.cHeaderDefines,'C header define budget exceeded');
   const address=reAddress.exec(define[1]);
   if(address){
    const entry=measurements.find(measurement=>measurement.name===address[1]);
    check(entry,'C header _ADDRESS define '+define[1]+' has no matching extern declaration');
    check(/^0[xX][0-9A-Fa-f]+$/.test(define[2].trim()),'C header address define is not hexadecimal');
    check(entry.address===null,'C header duplicate address define for '+address[1]);
    entry.address=Number(define[2].trim());
   }
   continue;
  }
  const extern=reExtern.exec(line);
  if(extern){
   check(!measurements.some(measurement=>measurement.name===extern[2]),'C header duplicate measurement '+extern[2]);
   measurements.push({name:extern[2],dataType:extern[1],address:null});
   continue;
  }
  if(reStruct.test(line)){inStruct=true;continue;}
  if(inStruct){
   if(line.startsWith('}')){snapshotType=line.slice(1).trim().replace(/;$/,'');inStruct=false;check(/^[A-Za-z_][A-Za-z0-9_]*$/.test(snapshotType),'C header snapshot typedef name is invalid');continue;}
   const field=reField.exec(line);
   check(field,'C header structure member is not a plain declaration');
   check(snapshotType===null,'C header snapshot structure has no typedef yet');
   measurements.push({name:field[2],dataType:field[1],address:null,fromSnapshot:true});
   continue;
  }
  ignored.push(line);
 }
 check(guard!==null&&guardDefined,'C header has no matched include guard');
 check(!inStruct,'C header structure is never closed');
 const declared=measurements.filter(measurement=>!measurement.fromSnapshot);
 const snapshot=measurements.filter(measurement=>measurement.fromSnapshot);
 check(snapshot.length===declared.length,'C header snapshot structure does not match the extern declarations');
 for(let i=0;i<snapshot.length;i++){
  check(snapshot[i].name===declared[i].name&&snapshot[i].dataType===declared[i].dataType,'C header snapshot member order differs from the extern declarations');
 }
 return Object.freeze({schema:'zarc-studio.format-cheader-ingest/1',interpretation:'bounded C-header ingestion of measurement definitions (exportMeasurementsCHeader shape only)',
  guard,measurements:Object.freeze(declared.map(measurement=>Object.freeze({name:measurement.name,dataType:measurement.dataType,address:measurement.address}))),
  snapshotType:snapshotType??(declared.length?declared[0].dataType+' _placeholder; see snapshot':''),
  ignoredLineCount:ignored.length,
  basis:BASIS,isolation:ISOLATION});
}
// ---------------------------------------------------------------------------
// Protocol-version compatibility rules (mission §28, S28-18; W5-owned region).
// Bounded, deterministic rules over declared version/capability descriptors.
// These are modelling rules, not certification: they never claim standards
// conformance and never measure anything on a wire.
// ---------------------------------------------------------------------------

export const COMPAT_PROTOCOLS=Object.freeze(['someip-interface','can-family','uds-session','doip-activation']);

const ver=(x,label)=>{check(Number.isSafeInteger(x)&&x>=0&&x<=255,label+' must be a small integer version');return x;};

/** SOME/IP interface-version rule: major versions must match exactly (implicit
 * major-version conversion is forbidden, matching the fabric refusal); a
 * requested minor version must not exceed the offered minor version, so a
 * newer client never silently depends on behaviour the provider lacks. */
export function checkSomeIpInterfaceVersion({offeredMajor,offeredMinor,requestedMajor,requestedMinor}){
 ver(offeredMajor,'offeredMajor');ver(offeredMinor,'offeredMinor');
 ver(requestedMajor,'requestedMajor');ver(requestedMinor,'requestedMinor');
 const majorMatch=offeredMajor===requestedMajor;
 const minorOk=requestedMinor<=offeredMinor;
 const compatible=majorMatch&&minorOk;
 return Object.freeze({schema:'zarc-studio.protocol-compat-someip/1',interpretation:'bounded SOME/IP interface-version rule; not AUTOSAR conformance',
  protocol:'someip-interface',compatible,
  reason:compatible?'Major versions match and the requested minor version is offered':
   (!majorMatch?'Interface major-version mismatch; implicit conversion forbidden':'Requested minor version exceeds the offered minor version')});
}

/** CAN-family mixing rule over a declared network format: a CAN FD network
 * admits only FD-capable nodes; a classic CAN network admits only classic
 * nodes; FD nodes on a classic network are refused rather than downgraded. */
export function checkCanFamilyMixing({networkFormat,nodes}){
 check(networkFormat==='can'||networkFormat==='can-fd','Invalid CAN network format');
 check(Array.isArray(nodes)&&nodes.length>=1&&nodes.length<=64,'Invalid node list');
 const problems=[];
 for(const node of nodes){
  check(txt(node.id,64)&&typeof node.canFdCapable==='boolean','Invalid node descriptor');
  if(networkFormat==='can-fd'&&!node.canFdCapable)problems.push({nodeId:node.id,problem:'classic-CAN-only node on a CAN FD network'});
  if(networkFormat==='can'&&node.canFdCapable&&!node.classicMode)problems.push({nodeId:node.id,problem:'FD node on a classic CAN network without declared classic mode'});
 }
 return Object.freeze({schema:'zarc-studio.protocol-compat-can/1',interpretation:'bounded CAN/CAN FD mixing rule; not ISO 11898 conformance',
  protocol:'can-family',networkFormat,compatible:problems.length===0,problems:copy(problems),
  reason:problems.length===0?'Every node admits the declared network format':'Node/network format mixing refused'});
}

/** UDS session-layer rule: the tester's declared session version must be
 * offered by the ECU (bounded descriptor comparison, no ISO 14229 claim). */
export function checkUdsSessionVersion({ecuVersion,testerVersion}){
 ver(ecuVersion,'ecuVersion');ver(testerVersion,'testerVersion');
 const compatible=testerVersion<=ecuVersion;
 return Object.freeze({schema:'zarc-studio.protocol-compat-uds/1',interpretation:'bounded UDS session-version rule; not ISO 14229 conformance',
  protocol:'uds-session',compatible,
  reason:compatible?'Tester session version is offered by the ECU':'Tester session version exceeds the ECU version'});
}

/** DoIP routing-activation rule: the declared protocol year must match on both
 * sides of the activation (bounded subset, no ISO 13400 claim). */
export function checkDoIpActivationVersion({vehicleProtocolYear,testerProtocolYear}){
 ver(vehicleProtocolYear,'vehicleProtocolYear');ver(testerProtocolYear,'testerProtocolYear');
 const compatible=vehicleProtocolYear===testerProtocolYear;
 return Object.freeze({schema:'zarc-studio.protocol-compat-doip/1',interpretation:'bounded DoIP activation-version rule; not ISO 13400 conformance',
  protocol:'doip-activation',compatible,
  reason:compatible?'Protocol years match':'Protocol-year mismatch; activation refused'});
}

/** Dispatch one bounded protocol-version compatibility check. */
export function checkProtocolVersionCompatibility({protocol,...params}){
 check(COMPAT_PROTOCOLS.includes(protocol),'Unknown protocol for version-compatibility check');
 switch(protocol){
  case 'someip-interface':return checkSomeIpInterfaceVersion(params);
  case 'can-family':return checkCanFamilyMixing(params);
  case 'uds-session':return checkUdsSessionVersion(params);
  case 'doip-activation':return checkDoIpActivationVersion(params);
 }
}

/** Deterministic summary of the protocol-version rule surface. */
export function protocolVersionRuleSummary(){
 return Object.freeze({schema:'zarc-studio.protocol-version-rules/1',interpretation:'bounded protocol-version compatibility rule summary',
  protocols:copy(COMPAT_PROTOCOLS),ruleCount:COMPAT_PROTOCOLS.length,
  basis:BASIS,isolation:ISOLATION,
  note:'Rules model declared version/capability compatibility only; no standards conformance or wire measurement is claimed.'});
}
