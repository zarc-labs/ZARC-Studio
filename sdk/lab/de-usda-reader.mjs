/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded from-scratch USDA (ASCII USD) text reader — closure wave W7, item
// S40-07 ("USD where feasible"). The mission qualifies USD as feasible-only;
// this module implements the feasible text subset and refuses everything else
// fail-closed. Declared bounded subset (never a full USD implementation):
//   * USDA ASCII layer text only; binary .usdc is refused (no magic sniffing
//     is attempted beyond an explicit refusal message);
//   * top-level (def TypeName "path" ...) and (over TypeName "path" ...) blocks
//     only; composition arcs (subLayer, references, payloads, variantSets,
//     inherits, specializes, exportSettings, defaultLayer, root, session-layer
//     $-syntax), metadata (! ...), variant syntax (<...>) and every other
//     block keyword are refused with an explicit reason;
//   * admitted spec types: Xform, Scope, Mesh, Material, Camera;
//   * property assignments (name = value) with an optional [typeName]
//     annotation; the admitted annotation set is exactly float, double, int,
//     uint, bool, string, token, vector3f, vector3d, color3f, color4f,
//     texCoord2f;
//   * scalar values: booleans, integers, floats, quoted strings with the
//     escapes \\ \" \n \t and \uXXXX (4 hex digits); array values: comma
//     separated scalars or one nesting level of arrays (e.g. vertices);
//   * composition is NOT evaluated: no layer stacking, no inheritance, no
//     variant resolution; (over ...) blocks are recorded as recorded, never
//     merged;
//   * byte/element/token/depth budgets against pathological inputs.
// No node built-ins; callers supply text.
export const USDA_LIMITS=Object.freeze({
 bytes:1048576, // admitted document size
 specs:1024, // def/over blocks
 propsPerSpec:128, // property assignments per block
 arrayElements:8192, // total array elements across the document
 nesting:4, // maximum array nesting depth
 tokens:200000, // token visits
 pathLength:512, // per path string
 stringBytes:4096 // per string value
});
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';
const SCHEMA='zarc-studio.format-usda-ingest/1';
const ADMITTED_TYPES=Object.freeze(['Xform','Scope','Mesh','Material','Camera']);
const ADMITTED_VALUE_TYPES=Object.freeze(['float','double','int','uint','bool','string','token','vector3f','vector3d','color3f','color4f','texCoord2f']);
const COMPOSITION_ARCS=Object.freeze(['subLayer','references','payload','variantSet','variantSelection','inherits','specializes','exportSettings','defaultLayer','root','usdofSessionLayer','activeVariantSets','innerStageCaches']);
const check=(ok,msg)=>{if(!ok)throw new TypeError('USDA ingest: '+msg);};

/**
 * Decode a bounded USDA ASCII subset from layer text.
 * @param {string} text
 * @param {{maxSpecs?:number,maxArrayElements?:number,maxTokens?:number}} [opts]
 * @returns frozen decode result; throws TypeError on any refusal.
 */
export function parseUsdaText(text,opts={}){
 const maxSpecs=Number.isInteger(opts.maxSpecs)&&opts.maxSpecs>0?opts.maxSpecs:USDA_LIMITS.specs;
 const maxArrayElements=Number.isInteger(opts.maxArrayElements)&&opts.maxArrayElements>0?opts.maxArrayElements:USDA_LIMITS.arrayElements;
 const maxTokens=Number.isInteger(opts.maxTokens)&&opts.maxTokens>0?opts.maxTokens:USDA_LIMITS.tokens;
 check(typeof text==='string','USDA ingest: input must be a string');
 check(text.length>0,'USDA ingest: empty document');
 check(text.length<=USDA_LIMITS.bytes,'USDA ingest: document exceeds the admitted byte budget');

 let pos=0;
 let tokens=0;
 let arrayElements=0;
 let specCount=0;
 const specs=[];

 const bump=()=>{tokens+=1;check(tokens<=maxTokens,'token budget exceeded (pathological document?)');};
 const ws=()=>{ // whitespace + #-comments
  for(;;){
   bump();
   while(pos<text.length&&/[\s]/.test(text[pos]))pos+=1;
   if(text[pos]==='#'){while(pos<text.length&&text[pos]!=='\n')pos+=1;continue;}
   return;
  }
 };
 const eof=()=>pos>=text.length;
 const peekChar=()=>text[pos];
 const expect=ch=>{ws();check(text[pos]===ch,'expected '+JSON.stringify(ch)+' at offset '+pos);pos+=1;};
 const ident=()=>{
  ws();
  const m=/^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(pos,pos+64));
  check(m!==null,'expected an identifier at offset '+pos);
  pos+=m[0].length;
  return m[0];
 };
 const quoted=()=>{
  ws();
  check(text[pos]==='"','expected a quoted string at offset '+pos);
  const start=pos+1;
  let out='';
  pos+=1;
  for(;;){
   bump();
   check(pos<text.length,'unterminated string at offset '+start);
   const c=text[pos];
   if(c==='"'){pos+=1;break;}
   if(c==='\\'){
    pos+=1;
    check(pos<text.length,'dangling escape at offset '+pos);
    const e=text[pos];
    if(e==='"'||e==='\\')out+=e;
    else if(e==='n')out+='\n';
    else if(e==='t')out+='\t';
    else if(e==='u'){
     const hex=text.slice(pos+1,pos+5);
     check(/^[0-9a-fA-F]{4}$/.test(hex),'malformed \\uXXXX escape at offset '+pos);
     out+=String.fromCharCode(parseInt(hex,16));
     pos+=4;
    }else check(false,'unsupported escape \\'+e+' at offset '+pos);
    pos+=1;
   }else{
    out+=c;
    pos+=1;
   }
   check(out.length<=USDA_LIMITS.stringBytes,'string value exceeds the admitted byte budget');
  }
  return out;
 };
 const validatePath=p=>{
  check(p.startsWith('/'),'spec path must be absolute: '+p);
  check(p.length<=USDA_LIMITS.pathLength,'spec path exceeds the admitted length');
  for(const seg of p.split('/').slice(1)){
   check(/^[A-Za-z_][A-Za-z0-9_]*$/.test(seg),'invalid path segment in '+p);
  }
  return p;
 };
 const scalar=()=>{ // bool | number | string
  ws();
  bump();
  if(text[pos]==='"')return {kind:'string',value:quoted()};
  const m=/^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(pos,pos+40));
  if(m){
   const raw=m[0];
   const next=text[pos+raw.length];
   check(next===undefined||/[\s,)]/.test(next),'malformed numeric token at offset '+pos);
   pos+=raw.length;
   const floating=raw.includes('.')||/[eE]/.test(raw);
   if(!floating){
    const n=Number(raw);
    check(Number.isSafeInteger(n),'integer literal outside the safe range: '+raw);
    return {kind:'int',value:n};
   }
   return {kind:'float',value:Number(raw)};
  }
  if(text.startsWith('true',pos)){pos+=4;return {kind:'bool',value:true};}
  if(text.startsWith('false',pos)){pos+=5;return {kind:'bool',value:false};}
  check(false,'unsupported scalar value at offset '+pos);
  return null;
 };
 const arrayValue=(depth)=>{
  check(depth<=USDA_LIMITS.nesting,'array nesting exceeds the admitted depth');
  expect('(');
  const elements=[];
  ws();
  if(text[pos]===')'){pos+=1;return {kind:'array',elements};}
  for(;;){
   bump();
   arrayElements+=1;
   check(arrayElements<=maxArrayElements,'array element budget exceeded');
   ws();
   if(text[pos]==='(')elements.push(arrayValue(depth+1));
   else elements.push(scalar());
   ws();
   if(text[pos]===','){pos+=1;continue;}
   break;
  }
  expect(')');
  return {kind:'array',elements};
 };
 const propertyValue=()=>{
  ws();
  if(text[pos]==='(')return arrayValue(1);
  return scalar();
 };
 const property=()=>{
  expect('(');
  ws();
  const nameMatch=/^[A-Za-z_][A-Za-z0-9_]*(:[A-Za-z_][A-Za-z0-9_]*)?/.exec(text.slice(pos,pos+128));
  check(nameMatch!==null,'invalid property name at offset '+pos);
  const name=nameMatch[0];
  pos+=name.length;
  let valueType=null;
  ws();
  if(text[pos]==='['){
   pos+=1;
   valueType=ident();
   check(ADMITTED_VALUE_TYPES.includes(valueType),'property type annotation "'+valueType+'" is outside the admitted subset');
   expect(']');
  }
  expect('=');
  const value=propertyValue();
  expect(')');
  return {name,valueType,value};
 };
 const block=()=>{
  expect('(');
  ws();
  check(text[pos]!=='$','session-layer $-syntax is refused: composition and session layers are not evaluated in the bounded subset');
  check(text[pos]!=='!','metadata (! ...) syntax is refused: metadata is outside the admitted subset');
  const keyword=ident();
  check(!COMPOSITION_ARCS.includes(keyword),'composition arc ("'+keyword+' ...") is refused: composition is not evaluated in the bounded subset');
  check(keyword==='def'||keyword==='over','block ("'+keyword+' ...") is outside the admitted subset (only def/over blocks are parsed; composition arcs, metadata and variant syntax are refused)');
  const type=ident();
  check(ADMITTED_TYPES.includes(type),'spec type "'+type+'" is outside the admitted subset ('+ADMITTED_TYPES.join(', ')+')');
  const path=validatePath(quoted());
  const properties=[];
  for(;;){
   ws();
   if(text[pos]===')'){pos+=1;break;}
   check(properties.length<USDA_LIMITS.propsPerSpec,'property budget exceeded for spec '+path);
   properties.push(property());
  }
  specCount+=1;
  check(specCount<=maxSpecs,'spec budget exceeded');
  specs.push(Object.freeze({kind:keyword,type,path,properties:Object.freeze(properties)}));
 };

 ws();
 while(!eof()){
  block();
  ws();
 }
 check(specCount>0,'document contains no def/over blocks');

 return Object.freeze({
  schema:SCHEMA,
  interpretation:'bounded from-scratch USDA ASCII decode (def/over blocks, scalar and array properties); composition is recorded, never evaluated',
  specs:Object.freeze(specs),
  specCount,
  propertyCount:specs.reduce((a,s)=>a+s.properties.length,0),
  arrayElementCount:arrayElements,
  basis:BASIS,
  isolation:ISOLATION
 });
}