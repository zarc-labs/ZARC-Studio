/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded offline FIBEX (ASAM MCD-2 NET / FBX) read-and-validate profile in
// the house style of lab/dbc-profile.mjs and tools/standards-xml.py. Draft
// level only: the root element, namespace and declared version are identified
// exactly as tools/standards-xml.py identifies them (FIBEX root, namespace
// http://www.asam.net/xml/fbx), and a documented minimal structural subset is
// extracted: FIBEX > TOTOCOL-CLUSTER > {TOCOL-CONTROLLER, FRAME}. Every
// element that is not extracted is counted in ignoredElementCount and is never
// interpreted. This is NOT schema-validated, NOT FIBEX-conformant and makes no
// interoperability claim: no XSD validation, no reference resolution beyond
// the subset, no signal/pdu/datatype modelling, no FLASH or topology-section
// support. DTD, entities, comments, self-closing tags, prefixed namespaces and
// non-UTF-8 declarations are refused.
export const FIBEX_PROFILE_LIMITS=Object.freeze({maxChars:262144,maxLines:4096,maxLineChars:1024,
 maxElements:2048,maxClusters:8,maxControllersPerCluster:8,maxFramesPerCluster:64,maxFrameLengthBytes:64,maxNameChars:64});
export const FIBEX_NAMESPACE='http://www.asam.net/xml/fbx';

export function parseFibexProfile(text){
 const fail=(n,why)=>{throw new TypeError(`FIBEX line ${n}: ${why}`);};
 if(typeof text!=='string'||text.length>FIBEX_PROFILE_LIMITS.maxChars||/[^\x09\x0a\x0d\x20-\x7e]/.test(text))fail(0,'expected bounded ASCII text');
 const lines=text.replace(/\r\n/g,'\n').split('\n');
 if(lines.length>FIBEX_PROFILE_LIMITS.maxLines||lines.some(x=>x.length>FIBEX_PROFILE_LIMITS.maxLineChars||x.includes('\r')))fail(0,'line budget or invalid newline');
 const L=FIBEX_PROFILE_LIMITS;
 const ELEMENT='[A-Za-z][A-Za-z0-9-]*';
 const reOpen=new RegExp(`^<(${ELEMENT})([^>]*)>$`);
 const reClose=new RegExp(`^<\\/(${ELEMENT})>$`);
 const rePair=new RegExp(`^<(${ELEMENT})([^>]*)>([\\s\\S]*)<\\/\\1>$`);
 const reUint=/^(?:0|[1-9][0-9]*)$/;
 const reName=/^[A-Za-z_][A-Za-z0-9_. -]{0,63}$/;
 const reVersion=/^[0-9]+\.[0-9]+(?:\.[0-9]+)*$/;
 const decode=v=>{
  if(/&(?!amp;|lt;|gt;|quot;|apos;)/.test(v))fail(0,'unsupported entity reference');
  return v.replace(/&(amp|lt|gt|quot;|apos);/g,(_,e)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[e]));
 };
 const attrs=(s,n)=>{
  const out=[],re=/([A-Za-z_:][A-Za-z0-9_.:-]*)="([^"<]*)"/g;
  let pos=0,m;
  while((m=re.exec(s))!==null){
   if(s.slice(pos,m.index).trim()!=='')fail(n,'malformed attribute list');
   out.push([m[1],decode(m[2])]);pos=re.lastIndex;
  }
  if(s.slice(pos).trim()!=='')fail(n,'malformed attribute list');
  return out;
 };
 // Tracked kinds and the positions where each is admitted.
 const ROOT='FIBEX',CLUSTER='TOCOL-CLUSTER',CONTROLLER='TOCOL-CONTROLLER',FRAME='FRAME';
 const CHILDREN={[ROOT]:new Set([CLUSTER]),[CLUSTER]:new Set([CONTROLLER,FRAME])};
 const out={profile:'zarc-studio.fibex-draft/1',version:null,clusters:[],ignoredElementCount:0,
  completeness:'draft-subset',schemaValidated:false,sourcePreserved:false,externalReferencesResolved:false};
 const clusterIds=new Set(),controllerIds=new Set(),frameIds=new Set();
 let rootSeen=false,rootClosed=false,declared=false,elements=0;
 const stack=[]; // {kind, fields, ignored, record}
 const top=()=>stack.at(-1);
 // Clusters are registered when opened so their children can attach during
 // parsing; capacity and uniqueness are checked at that point.
 const openCluster=(fields,n)=>{
  if(typeof fields.ID!=='string'||!reName.test(fields.ID)||typeof fields.NAME!=='string'||!reName.test(fields.NAME))fail(n,'cluster requires a valid ID and NAME');
  if(clusterIds.has(fields.ID))fail(n,'duplicate cluster ID');
  clusterIds.add(fields.ID);
  if(out.clusters.length>=L.maxClusters)fail(n,'cluster capacity exceeded');
  const record={id:fields.ID,name:fields.NAME,controllers:[],frames:[]};
  out.clusters.push(record);
  return record;
 };
 const finalize=(entry,n)=>{
  const f=entry.fields;
  if(entry.kind===CONTROLLER){
   if(typeof f.ID!=='string'||!reName.test(f.ID)||typeof f.NAME!=='string'||!reName.test(f.NAME))fail(n,'controller requires a valid ID and NAME');
   if(controllerIds.has(f.ID))fail(n,'duplicate controller ID');
   controllerIds.add(f.ID);
   const cluster=out.clusters.at(-1);
   if(!cluster)fail(n,'controller outside a cluster');
   if(cluster.controllers.length>=L.maxControllersPerCluster)fail(n,'controller capacity exceeded');
   cluster.controllers.push({id:f.ID,name:f.NAME});
  }else if(entry.kind===FRAME){
   if(typeof f.ID!=='string'||!reName.test(f.ID)||typeof f.NAME!=='string'||!reName.test(f.NAME))fail(n,'frame requires a valid ID and NAME');
   if(frameIds.has(f.ID))fail(n,'duplicate frame ID');
   frameIds.add(f.ID);
   if(!reUint.test(f.LENGTH??""))fail(n,'frame requires a non-negative integer LENGTH');
   const length=Number(f.LENGTH);
   if(length<1||length>L.maxFrameLengthBytes)fail(n,'frame length outside 1..'+L.maxFrameLengthBytes);
   const cluster=out.clusters.at(-1);
   if(!cluster)fail(n,'frame outside a cluster');
   if(cluster.frames.length>=L.maxFramesPerCluster)fail(n,'frame capacity exceeded');
   cluster.frames.push({id:f.ID,name:f.NAME,lengthBytes:length});
  }
 };
 for(let i=0;i<lines.length;i++){
  const n=i+1,line=lines[i].trim();
  if(!line)continue;
  if(rootClosed)fail(n,'content after the root element');
  elements+=1;
  if(elements>L.maxElements)fail(n,'element budget exceeded');
  if(line.startsWith('<?')){
   if(declared||stack.length)fail(n,'XML declaration must appear once, before the root element');
   if(!/^<\?xml\b[^?]*\?>$/.test(line))fail(n,'malformed XML declaration');
   declared=true;continue;
  }
  if(line.includes('<!')||line.includes('-->'))fail(n,'comments, DTD and markup declarations are unsupported');
  if(line.endsWith('/>'))fail(n,'self-closing tags are unsupported');
  const closing=reClose.exec(line);
  if(closing){
   const name=closing[1];
   if(!top()||top().kind!==name)fail(n,'unbalanced closing tag');
   const entry=stack.pop();
   if(!entry.ignored)finalize(entry,n);
   if(name===ROOT){rootClosed=true;}
   continue;
  }
  if(!rootSeen){
   // The root may appear as a single-line pair; its content must be empty.
   const pairRoot=rePair.exec(line);
   if(pairRoot&&pairRoot[1]===ROOT){
    if(pairRoot[3].trim()!=='')fail(n,'the root element must be empty in this subset');
    const list=attrs(pairRoot[2],n);
    const ns=list.filter(a=>a[0]==='xmlns');
    if(ns.length!==1||ns[0][1]!==FIBEX_NAMESPACE)fail(n,'only the default FIBEX namespace '+FIBEX_NAMESPACE+' is supported');
    const version=list.find(a=>a[0]==='VERSION');
    if(!version||!reVersion.test(version[1]))fail(n,'a declared VERSION attribute is required');
    out.version=version[1];
    rootSeen=true;rootClosed=true;continue;
   }
   const open=reOpen.exec(line);
   if(!open||open[1]!==ROOT)fail(n,'expected the FIBEX root element');
   const list=attrs(open[2],n);
   const ns=list.filter(a=>a[0]==='xmlns');
   if(ns.length!==1||ns[0][1]!==FIBEX_NAMESPACE)fail(n,'only the default FIBEX namespace '+FIBEX_NAMESPACE+' is supported');
   const version=list.find(a=>a[0]==='VERSION');
   if(!version||!reVersion.test(version[1]))fail(n,'a declared VERSION attribute is required');
   out.version=version[1];
   rootSeen=true;stack.push({kind:ROOT,fields:{},ignored:false});continue;
  }
  const pair=rePair.exec(line);
  if(pair){
   const [,name,attrText,body]=pair;
   const allowed=top()&&!top().ignored&&CHILDREN[top().kind].has(name);
   if(!allowed||body.trim()!==''){out.ignoredElementCount+=1;continue;}
   const fields=Object.fromEntries(attrs(attrText,n));
   if(name===CLUSTER){openCluster(fields,n);continue;}
   finalize({kind:name,fields,ignored:false},n);
   continue;
  }
  const open=reOpen.exec(line);
  if(open){
   const name=open[1];
   attrs(open[2],n);
   const parentIgnored=top()?.ignored??false;
   const allowed=!parentIgnored&&top()&&Object.hasOwn(CHILDREN,top().kind)&&CHILDREN[top().kind].has(name);
   if(allowed){
    const fields=Object.fromEntries(attrs(open[2],n));
    const record=name===CLUSTER?openCluster(fields,n):null;
    stack.push({kind:name,fields,ignored:false,record});
   }else{
    out.ignoredElementCount+=1;
    stack.push({kind:name,fields:{},ignored:true});
   }
   continue;
  }
  fail(n,'unsupported FIBEX line');
 }
 if(!rootSeen||!rootClosed||stack.length)fail(lines.length,'unbalanced or incomplete FIBEX document');
 if(!out.clusters.length)fail(lines.length,'incomplete FIBEX profile: at least one cluster is required');
 out.elementCount=elements;
 return out;
}

// Validation surface: re-check an already-parsed model against the same
// declared budgets so a round-tripped model can never smuggle unsupported
// fields. Returns the canonical model; throws on any deviation.
export function validateFibexProfile(model){
 const fail=why=>{throw new TypeError('FIBEX model: '+why);};
 if(!model||model.profile!=='zarc-studio.fibex-draft/1')fail('unknown profile');
 if(typeof model.version!=='string'||!/^[0-9]+\.[0-9]+(?:\.[0-9]+)*$/.test(model.version))fail('invalid declared version');
 if(!Array.isArray(model.clusters)||!model.clusters.length||model.clusters.length>FIBEX_PROFILE_LIMITS.maxClusters)fail('invalid cluster budget');
 for(const c of model.clusters){
  if(!c||typeof c.id!=='string'||typeof c.name!=='string')fail('invalid cluster');
  if(!Array.isArray(c.controllers)||c.controllers.length>FIBEX_PROFILE_LIMITS.maxControllersPerCluster)fail('invalid controller budget');
  for(const e of c.controllers)if(!e||typeof e.id!=='string'||typeof e.name!=='string')fail('invalid controller');
  if(!Array.isArray(c.frames)||c.frames.length>FIBEX_PROFILE_LIMITS.maxFramesPerCluster)fail('invalid frame budget');
  for(const f of c.frames){
   if(!f||typeof f.id!=='string'||typeof f.name!=='string')fail('invalid frame');
   if(!Number.isSafeInteger(f.lengthBytes)||f.lengthBytes<1||f.lengthBytes>FIBEX_PROFILE_LIMITS.maxFrameLengthBytes)fail('invalid frame length');
  }
 }
 return model;
}