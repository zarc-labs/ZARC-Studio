// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

import {newDraft,validateDraft} from './draft-model.mjs';
const NS='http://www.omg.org/spec/ReqIF/20110401/reqif.xsd';
const PROFILE='ZARC-STUDIO-PROJECT-REQUIREMENTS-1';
const stamp='2000-01-01T00:00:00Z'; // deterministic exchange metadata, not execution time
const fields=['id','kind','statement','acceptance','links'];
const escapeXml=s=>{
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(s))throw Error('Unsupported XML character');
 return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&apos;").replaceAll('\r','&#13;').replaceAll('\n','&#10;').replaceAll('\t','&#9;');
};
const attribute=(name,value)=>' '+name+'="'+escapeXml(String(value))+'"';
const identified=(tag,id,content)=>'<'+tag+attribute('IDENTIFIER',id)+attribute('LAST-CHANGE',stamp)+'>'+content+'</'+tag+'>';
const element=(tag,content)=>'<'+tag+'>'+content+'</'+tag+'>';
const ref=(tag,id)=>element(tag,escapeXml(id));
/* Strict fallback reader for environments without DOMParser (e.g. Node tooling).
   It accepts only the narrow XML subset the canonical exporter can produce:
   one default namespace, no comments, processing instructions, DTDs, entity
   declarations or prefixed names. The nesting guard only bounds recursion on
   hostile input; it sits far above any document the canonical exporter emits.
   Acceptance of any import is still governed by the canonical re-export
   equality check in importReqIF. */
const parseCanonicalXml=text=>{
 const fail=m=>{throw Error(m)};
 const ENT={amp:"&",lt:"<",gt:">",quot:'"',apos:"'"};
 const ENTITY=/^&(?:amp|lt|gt|quot|apos|#\d{1,7}|#[x][0-9a-fA-F]{1,6});/;
 const decode=m=>{
  const body=m[0].slice(1,-1);
  if(body[0]!=="#")return ENT[body];
  const cp=body[1]==="x"?parseInt(body.slice(2),16):parseInt(body.slice(1),10);
  if(!Number.isInteger(cp)||cp<1||cp>0x10ffff|| (cp>=0xd800&&cp<=0xdfff)|| (cp<0x20&&cp!==9&&cp!==10&&cp!==13)||cp===0xfffe||cp===0xffff)fail("Invalid numeric character reference");
  return String.fromCodePoint(cp);
 };
 const CONTROL=/[\x00-\x08\x0b\x0c\x0e-\x1f]/;
 const NAME=/^[A-Za-z_][A-Za-z0-9_.-]*/;
 let i=0,depth=0;
 const expect=s=>{if(!text.startsWith(s,i))fail("Malformed XML");i+=s.length};
 expect('<?xml version="1.0" encoding="UTF-8"?>');
 expect('\n');
 const parseName=()=>{const m=NAME.exec(text.slice(i));if(!m)fail("Malformed XML");i+=m[0].length;if(m[0].includes(":"))fail("Prefixed names unsupported");return m[0]};
 const parseValue=()=>{ // current character is the opening double quote
  i++;let v="";
  for(;;){
   if(i>=text.length)fail("Unterminated attribute value");
   const c=text[i];
   if(c==='"'){i++;return v}
   if(c==="<")fail("Malformed XML");
   if(CONTROL.test(c))fail("Invalid XML character");
   if(c==="&"){const m=ENTITY.exec(text.slice(i));if(!m)fail("Invalid entity reference");v+=decode(m);i+=m[0].length;continue}
   v+=c;i++;
  }
 };
 const parseElement=()=>{
  if(++depth>512)fail("Document nesting depth limit");
  expect("<");
  if(text[i]==="?"||text[i]==="!"||text[i]==="%")fail("Comments, processing instructions and DTDs unsupported");
  const localName=parseName();
  const attributes=new Map();
  let selfClose=false;
  for(;;){
   while(text[i]===" "||text[i]==="\t"||text[i]==="\n"||text[i]==="\r")i++;
   if(text[i]==="/"&&text[i+1]===">"){i+=2;selfClose=true;break}
   if(text[i]===">"){i++;break}
   const name=parseName();
   if(attributes.has(name))fail("Duplicate attribute");
   if(text[i]!=="=")fail("Malformed XML");
   i++;
   while(text[i]===" "||text[i]==="\t")i++;
   if(text[i]!=='"')fail("Malformed XML");
   attributes.set(name,parseValue());
  }
  const node={localName,namespaceURI:null,attributes,children:[],text:"",hasAttribute:n=>attributes.has(n),getAttribute:n=>attributes.has(n)?attributes.get(n):null};
  if(selfClose){depth--;return node;}
  const parts=[];
  for(;;){
   if(i>=text.length)fail("Unterminated element");
   if(text[i]==="<"){
    if(text.startsWith("</",i)){
     i+=2;const close=parseName();
     if(close!==localName)fail("Mismatched closing tag");
     if(text[i]!==">")fail("Malformed XML");
     i++;depth--;node.text=parts.join("");return node;
    }
    if(text.startsWith("<!--",i))fail("Comments unsupported");
    node.children.push(parseElement());continue;
   }
   const c=text[i];
   if(CONTROL.test(c))fail("Invalid XML character");
   if(c==="&"){const m=ENTITY.exec(text.slice(i));if(!m)fail("Invalid entity reference");parts.push(decode(m));i+=m[0].length;continue}
   parts.push(c);i++;
  }
 };
 const root=parseElement();
 if(i<text.length&&!/^\s+$/.test(text.slice(i)))fail("Malformed XML");
 const ns=root.attributes.get("xmlns")??null;
 const finish=node=>{let s=node.text;for(const c of node.children)s+=finish(c);node.textContent=s;node.namespaceURI=ns;return s};
 finish(root);
 return {documentElement:root,getElementsByTagName:()=>[]};
};
export function exportReqIF(d){
 validateDraft(d);
 if(d.records.length>2000)throw Error('ReqIF profile record limit 2000');
 const datatype='<DATATYPE-DEFINITION-STRING IDENTIFIER="DT-STRING" LAST-CHANGE="'+stamp+'" MAX-LENGTH="1000000"/>';
 const attrs=fields.map(f=>identified('ATTRIBUTE-DEFINITION-STRING','AD-'+f,element('TYPE',ref('DATATYPE-DEFINITION-STRING-REF','DT-STRING')))).join('');
 const types=identified('SPEC-OBJECT-TYPE','OT-PROJECT',element('SPEC-ATTRIBUTES',attrs))+identified('SPECIFICATION-TYPE','ST-PROJECT','<SPEC-ATTRIBUTES/>');
 const values=r=>fields.map(f=>{
  const val=f==='links'?JSON.stringify(r.links):r[f];
  if(val.length>1000000)throw Error('ReqIF profile field limit');
  return '<ATTRIBUTE-VALUE-STRING'+attribute('THE-VALUE',val)+'>'+element('DEFINITION',ref('ATTRIBUTE-DEFINITION-STRING-REF','AD-'+f))+'</ATTRIBUTE-VALUE-STRING>';
 }).join('');
 const objects=d.records.map(r=>identified('SPEC-OBJECT','OBJ-'+r.id,element('VALUES',values(r))+element('TYPE',ref('SPEC-OBJECT-TYPE-REF','OT-PROJECT')))).join('');
 const children=new Map([[null,[]],...d.records.map(r=>[r.id,[]])]);
 for(const r of d.records)children.get(r.parent).push(r);
 const hierarchy=(parent,depth=0)=>{
  if(depth>100)throw Error('ReqIF hierarchy depth limit');
  return children.get(parent).map(r=>identified('SPEC-HIERARCHY','H-'+r.id,element('OBJECT',ref('SPEC-OBJECT-REF','OBJ-'+r.id))+(children.get(r.id).length?element('CHILDREN',hierarchy(r.id,depth+1)):''))).join('');
 };
 const spec=identified('SPECIFICATION','SPEC-PROJECT',element('TYPE',ref('SPECIFICATION-TYPE-REF','ST-PROJECT'))+element('CHILDREN',hierarchy(null)));
 const header='<REQ-IF-HEADER IDENTIFIER="HEADER-PROJECT">'+element('COMMENT',PROFILE)+element('CREATION-TIME',stamp)+element('REQ-IF-TOOL-ID',PROFILE)+element('REQ-IF-VERSION','1.0')+element('SOURCE-TOOL-ID','ZARC Studio')+element('TITLE','Local project requirements')+'</REQ-IF-HEADER>';
 const content=element('DATATYPES',datatype)+element('SPEC-TYPES',types)+element('SPEC-OBJECTS',objects)+'<SPEC-RELATIONS/>'+element('SPECIFICATIONS',spec)+'<SPEC-RELATION-GROUPS/>';
 const result='<?xml version="1.0" encoding="UTF-8"?>\n<REQ-IF xmlns="'+NS+'">'+element('THE-HEADER',header)+element('CORE-CONTENT',element('REQ-IF-CONTENT',content))+'</REQ-IF>\n';
 if(result.length>5000000)throw Error('ReqIF size limit');
 return result;
}
export function importReqIF(text,Parser=globalThis.DOMParser){
 if(typeof text!=='string'||text.length>5000000||/<!\s*(DOCTYPE|ENTITY)/i.test(text))throw Error('Invalid or unsupported XML');
 let doc;
 if(!Parser)doc=parseCanonicalXml(text);else doc=new Parser().parseFromString(text,'application/xml');
 if(doc.getElementsByTagName('parsererror').length)throw Error('Malformed XML');
 const root=doc.documentElement;
 const direct=(node,name)=>Array.from(node.children).filter(x=>x.namespaceURI===NS&&x.localName===name);
 const one=(node,name)=>{const a=direct(node,name);if(a.length!==1)throw Error('Expected one '+name);return a[0]};
 const textOf=(node,name)=>one(node,name).textContent;
 if(root.namespaceURI!==NS||root.localName!=='REQ-IF')throw Error('Not ReqIF');
 const header=one(one(root,'THE-HEADER'),'REQ-IF-HEADER');
 const toolId=textOf(header,'REQ-IF-TOOL-ID');
 if(toolId!==PROFILE)throw Error('Unsupported ReqIF profile: REQ-IF-TOOL-ID is "'+toolId.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,80)+'", not "'+PROFILE+'". This is Studio-to-Studio requirement exchange, not an interoperable vendor ReqIF import; a foreign STR/REQ-IF file needs a mapped importer. See docs/requirements-interchange.md.');
 const core=one(one(root,'CORE-CONTENT'),'REQ-IF-CONTENT');
 const objectNodes=one(core,'SPEC-OBJECTS'),specs=one(core,'SPECIFICATIONS');
 if(one(core,'SPEC-RELATIONS').children.length||one(core,'SPEC-RELATION-GROUPS').children.length)throw Error('Unsupported native relations');
 const byId=new Map();
 for(const node of objectNodes.children){
  if(node.namespaceURI!==NS||node.localName!=='SPEC-OBJECT'||textOf(one(node,'TYPE'),'SPEC-OBJECT-TYPE-REF')!=='OT-PROJECT')throw Error('Unsupported object type');
  const data=new Map();
  for(const val of one(node,'VALUES').children){
   if(val.namespaceURI!==NS||val.localName!=='ATTRIBUTE-VALUE-STRING')throw Error('Unsupported attribute value');
   const field=textOf(one(val,'DEFINITION'),'ATTRIBUTE-DEFINITION-STRING-REF').replace(/^AD-/,'');
   if(!fields.includes(field)||data.has(field)||!val.hasAttribute('THE-VALUE'))throw Error('Unknown or duplicate attribute');
   data.set(field,val.getAttribute('THE-VALUE'));
  }
  if(data.size!==fields.length)throw Error('Missing attribute');
  const id=data.get('id'),objectId=node.getAttribute('IDENTIFIER');
  if(objectId!=='OBJ-'+id||byId.has(objectId))throw Error('Duplicate or mismatched object identifier');
  byId.set(objectId,{id,kind:data.get('kind'),statement:data.get('statement'),acceptance:data.get('acceptance'),parent:null,links:JSON.parse(data.get('links'))});
 }
 if(byId.size>2000)throw Error('ReqIF profile record limit');
 const spec=one(specs,'SPECIFICATION');if(specs.children.length!==1||textOf(one(spec,'TYPE'),'SPECIFICATION-TYPE-REF')!=='ST-PROJECT')throw Error('Unsupported specification');
 const seen=new Set();
 const walk=(container,parent,depth=0)=>{
  if(depth>100)throw Error('ReqIF hierarchy depth limit');
  for(const node of container.children){
   if(node.namespaceURI!==NS||node.localName!=='SPEC-HIERARCHY')throw Error('Unsupported hierarchy node');
   const objectId=textOf(one(node,'OBJECT'),'SPEC-OBJECT-REF');
   if(!byId.has(objectId)||seen.has(objectId))throw Error('Missing or repeated object reference');
   seen.add(objectId);const r=byId.get(objectId);r.parent=parent;
   const kids=direct(node,'CHILDREN');if(kids.length>1)throw Error('Duplicate children');if(kids.length)walk(kids[0],r.id,depth+1);
  }
 };
 walk(one(spec,'CHILDREN'),null);
 if(seen.size!==byId.size)throw Error('Unreferenced objects');
 const draft={...newDraft(),records:[...byId.values()]};validateDraft(draft);
 // This deliberately narrow profile accepts only the exact canonical output of its own exporter.
 // Refuse unknown metadata or vendor extensions rather than silently discarding them.
 if(exportReqIF(draft).trim()!==text.trim())throw Error('Non-canonical or extended ReqIF profile; no silent import loss. Studio-to-Studio exchange only: the accepted document must re-serialize byte-for-byte to the ZARC Studio canonical profile, so any header, attribute, datatype or vendor extension difference is refused rather than partially imported.');
 return draft;
}
