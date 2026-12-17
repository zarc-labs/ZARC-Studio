// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Bounded SPDX expression and binary packaging policy.
//
// Pure functions only: no file system, no clock, no network, no code evaluation. The inventory
// and the generated document live in `tools/licence.mjs`; this module owns what an expression
// means and what a binary admission record has to contain before an artefact may be launched.
//
// Grammar, left-associative, WITH binding tighter than AND, AND tighter than OR:
//   expression := and ( 'OR' and )*
//   and        := with ( 'AND' with )*
//   with       := identifier ( 'WITH' identifier )?
//   primary    := identifier | '(' expression ')'
//
// Default deny. An identifier is admitted only when it appears in PERMITTED, an exception only
// when that exact licence-exception pair has an owner decision, and every other input is
// 'review'. AND requires every operand; OR requires at least one admitted alternative and names
// the alternative it selected instead of declaring the whole expression permissive.

export const PERMITTED = Object.freeze([
 '0BSD','Apache-2.0','BSD-2-Clause','BSD-3-Clause','CC0-1.0','ISC','MIT','Unlicense','Zlib'
]);

// No licence-exception pair has an owner decision yet, so every WITH expression is refused.
// A pair is added here only after an owner records the decision; it is never inferred.
export const APPROVED_EXCEPTIONS = Object.freeze([]);

export const LIMITS = Object.freeze({length:512,tokens:128,depth:16,operands:64,identifier:64,source:512,notices:32});

const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;
const DIGEST = /^[0-9a-f]{64}$/;
const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const NOTICE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const PINNED_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?$/;
const BINARY_PLATFORMS = Object.freeze(['darwin','linux','win32']);
const BINARY_ARCHES = Object.freeze(['arm64','x64']);
export const BINARY_FIELDS = Object.freeze(['package','version','platform','arch','sha256','source','notices']);

// Plan metadata for a future desktop installation. None of these is installed, none has a
// licence decision, and none is an admission record: there is deliberately no digest, no source
// and no notice set here, so `validateBinaryAdmission` refuses every one of them.
export const plannedBinaries = Object.freeze([
 Object.freeze({package:'electron',plannedVersion:'45.7',state:'planned, not installed'}),
 Object.freeze({package:'@electron-forge/cli',plannedVersion:'8.0.1',state:'planned, not installed'}),
 Object.freeze({package:'@electron/fuses',plannedVersion:'2.1.3',state:'planned, not installed'}),
 Object.freeze({package:'playwright',plannedVersion:'1.66',state:'planned, not installed'})
]);

const error=(code,message,at=0)=>({ok:false,error:{code,message,at}});

function lexicalProblems(text){
 for(let at=0;at<text.length;at++){
  const code=text.charCodeAt(at);
  if(code<32||code===127)return {code:'control-character',message:'the expression contains a control character at offset '+at,at};
  if(code>126)return {code:'non-ascii',message:'the expression contains a non-ASCII character at offset '+at,at};
 }
 return null;
}

function lex(text,problems){
 if(problems)return error(problems.code,problems.message,problems.at);
 const tokens=[];
 let at=0;
 while(at<text.length){
  const char=text[at];
  if(char===' '){at++;continue}
  if(char==='('||char===')'){tokens.push({type:char,at});at++;if(tokens.length>LIMITS.tokens)return error('too-many-tokens','the expression has more than '+LIMITS.tokens+' tokens',at);continue}
  const start=at;
  while(at<text.length&&text[at]!==' '&&text[at]!=='('&&text[at]!==')')at++;
  const word=text.slice(start,at);
  if(word==='AND'||word==='OR'||word==='WITH')tokens.push({type:word,at:start});
  else tokens.push({type:'id',value:word,at:start});
  if(tokens.length>LIMITS.tokens)return error('too-many-tokens','the expression has more than '+LIMITS.tokens+' tokens',at);
 }
 return {ok:true,tokens};
}

const describe=token=>token&&token.type==='id'?'identifier "'+token.value+'"':'token '+token.type;

function parseTokens(tokens,text){
 let at=0,depth=0,operands=0;
 const peek=()=>tokens[at];
 const fail=(code,message,position)=>{throw Object.assign(new Error(message),{code,at:position})};

 function identifier(token){
  const value=token.value;
  if(/^(LicenseRef|DocumentRef)-/.test(value)||/^(licen[cs]eref|documentref)-/i.test(value))fail('licence-reference','licence references cannot be admitted without a published licence text',token.at);
  if(value.length>LIMITS.identifier)fail('invalid-identifier','an identifier is longer than '+LIMITS.identifier+' characters',token.at);
  if(!IDENTIFIER.test(value))fail('invalid-identifier','"'+value+'" is not a bounded licence identifier',token.at);
  if(++operands>LIMITS.operands)fail('too-many-operands','the expression has more than '+LIMITS.operands+' operands',token.at);
  return {type:'licence',id:value};
 }

 function primary(){
  const token=peek();
  if(!token)fail('unexpected-end','the expression ends where an operand was expected',text.length);
  if(token.type==='('){
   if(++depth>LIMITS.depth)fail('too-deep','the expression nests deeper than '+LIMITS.depth+' levels',token.at);
   at++;
   const inner=or();
   if(!peek()||peek().type!==')')fail('unbalanced-parenthesis','a "(" is never closed',token.at);
   at++;
   depth--;
   return inner;
  }
  if(token.type==='id'){at++;return identifier(token)}
  fail('unexpected-token','unexpected '+describe(token)+' where an operand was expected',token.at);
 }

 function with_(){
  const base=primary();
  if(!peek()||peek().type!=='WITH')return base;
  const operator=peek();
  if(base.type!=='licence')fail('invalid-with','WITH may only follow a single licence identifier',operator.at);
  at++;
  if(!peek()||peek().type!=='id')fail('unexpected-token','WITH must be followed by exactly one exception identifier',operator.at);
  const token=peek();
  at++;
  return {type:'with',licence:base.id,exception:identifier(token).id};
 }

 function and_(){
  const parts=[with_()];
  while(peek()&&peek().type==='AND'){at++;parts.push(with_())}
  if(parts.length===1)return parts[0];
  return {type:'and',operands:parts.flatMap(part=>part.type==='and'?part.operands:[part])};
 }

 function or(){
  const parts=[and_()];
  while(peek()&&peek().type==='OR'){at++;parts.push(and_())}
  if(parts.length===1)return parts[0];
  return {type:'or',operands:parts.flatMap(part=>part.type==='or'?part.operands:[part])};
 }

 try{
  if(!tokens.length)fail('missing-expression','the expression is empty',0);
  const ast=or();
  if(at<tokens.length){
   const token=peek();
   if(token.type===')')fail('unbalanced-parenthesis','a ")" has no matching "("',token.at);
   fail('unexpected-token','unexpected '+describe(token)+' where an operator was expected',token.at);
  }
  return {ok:true,ast};
 }catch(failure){
  return error(failure.code??'malformed-expression',failure.message,failure.at??0);
 }
}

function operandsOf(node,out=[]){
 if(node.type==='licence')out.push(node.id);
 else if(node.type==='with')out.push(node.licence+' WITH '+node.exception);
 else for(const operand of node.operands)operandsOf(operand,out);
 return out;
}

// Parses one expression and returns either the AST or a stable error code. Bounded by length,
// token count, nesting depth and operand count, so a hostile string costs linear time.
export function parseLicenceExpression(value){
 if(typeof value!=='string')return error('not-a-string','the expression is not a string',0);
 if(value.length>LIMITS.length)return error('expression-too-long','the expression is longer than '+LIMITS.length+' characters',0);
 const lexed=lex(value,lexicalProblems(value));
 if(!lexed.ok)return lexed;
 const parsed=parseTokens(lexed.tokens,value);
 if(!parsed.ok)return parsed;
 const seen=new Set();
 for(const operand of operandsOf(parsed.ast)){
  if(seen.has(operand))return error('duplicate-operand','the operand "'+operand+'" appears more than once',0);
  seen.add(operand);
 }
 return {ok:true,ast:parsed.ast};
}

function admit(node,context){
 if(node.type==='licence'){
  const id=node.id;
  if(id==='NONE'||id==='NOASSERTION')return {ok:false,denied:[id],reason:'declared as '+id+', which is not a licence grant'};
  if(context.permitted.includes(id))return {ok:true,selected:[id],reason:'allowlisted identifier'};
  const spelling=context.permitted.find(entry=>entry.toLowerCase()===id.toLowerCase());
  return {ok:false,denied:[id],reason:spelling?'not on the admitted allowlist; the admitted spelling is '+spelling:'not on the admitted allowlist'};
 }
 if(node.type==='with'){
  const pair=node.licence+' WITH '+node.exception;
  if(!context.permitted.includes(node.licence))return {ok:false,denied:[pair],reason:'licence '+node.licence+' is not on the admitted allowlist'};
  if(!context.approved.some(entry=>entry[0]===node.licence&&entry[1]===node.exception))return {ok:false,denied:[pair],reason:'no owner decision for the pair '+pair};
  return {ok:true,selected:[pair],reason:'approved licence-exception pair'};
 }
 if(node.type==='and'){
  const parts=node.operands.map(operand=>admit(operand,context));
  const denied=[...new Set(parts.flatMap(part=>part.denied??[]))];
  if(denied.length)return {ok:false,denied,reason:'AND needs every operand; '+denied.join(', ')+' not admitted'};
  return {ok:true,selected:[...new Set(parts.flatMap(part=>part.selected))],reason:'every AND operand is admitted'};
 }
 const parts=node.operands.map(operand=>admit(operand,context));
 const admitted=parts.filter(part=>part.ok),refused=parts.filter(part=>!part.ok);
 const denied=[...new Set(refused.flatMap(part=>part.denied??[]))];
 if(!admitted.length)return {ok:false,denied,reason:'no OR alternative is admitted ('+denied.join(', ')+')'};
 const selected=[...new Set(admitted.flatMap(part=>part.selected))];
 if(!denied.length)return {ok:true,selected,reason:'every OR alternative is admitted'};
 return {ok:true,selected,reason:'OR via the selected alternative '+selected.join(', ')+'; '+denied.join(', ')+' not admitted'};
}

// Classifies one licence value. `verdict` keeps the two historical values used by the check and
// the generated document; `selected` names the branch an OR was admitted through, and `reason`
// never claims that a disjunction as a whole is permissive.
export function evaluateLicenceExpression(value,options={}){
 const context={
  permitted:options.permitted??PERMITTED,
  approved:options.approvedExceptions??APPROVED_EXCEPTIONS
 };
 const text=typeof value==='string'?value.trim():'';
 if(!text)return {expression:'UNKNOWN',verdict:'review',code:'missing',reason:'no licence was declared',selected:[]};
 const parsed=parseLicenceExpression(text);
 if(!parsed.ok)return {expression:text,verdict:'review',code:parsed.error.code,reason:parsed.error.message,selected:[]};
 const result=admit(parsed.ast,context);
 return {
  expression:text,
  verdict:result.ok?'permitted':'review',
  code:result.ok?'admitted':'not-admitted',
  reason:result.reason,
  selected:result.ok?result.selected:[]
 };
}

const plainObject=value=>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const prototype=Object.getPrototypeOf(value);
 return prototype===Object.prototype||prototype===null;
};
const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);

// Checks one binary admission record and returns the problems it found. It issues no approval,
// no digest and no record: a caller may only report what is still missing before a launch.
export function validateBinaryAdmission(record){
 const problems=[];
 if(!plainObject(record))return {ok:false,problems:['the admission record must be a plain object with the seven declared fields']};
 for(const key of Object.keys(record).sort())if(!BINARY_FIELDS.includes(key))problems.push('unknown field '+key);
 for(const key of BINARY_FIELDS)if(!own(record,key)||record[key]===undefined)problems.push('missing field '+key);
 if(problems.length)return {ok:false,problems};

 const name=record.package,version=record.version,platform=record.platform,arch=record.arch,digest=record.sha256,source=record.source,notices=record.notices;
 if(typeof name!=='string'||name.length>100||!PACKAGE_NAME.test(name))problems.push('package must be a lower-case package name');
 if(typeof version!=='string'||!PINNED_VERSION.test(version))problems.push('version must be one pinned release, not a range or a channel');
 if(typeof platform!=='string'||!BINARY_PLATFORMS.includes(platform))problems.push('platform must be one of '+BINARY_PLATFORMS.join(', '));
 if(typeof arch!=='string'||!BINARY_ARCHES.includes(arch))problems.push('arch must be one of '+BINARY_ARCHES.join(', '));
 if(typeof digest!=='string'||!DIGEST.test(digest))problems.push('sha256 must be 64 lower-case hexadecimal characters');
 const rest=typeof source==='string'?source.slice('https://'.length):'';
 const parts=rest.split('/');
 if(typeof source!=='string'||source.length>LIMITS.source||!/^https:\/\//.test(source)||/[\s?#]/.test(rest)||parts[0].includes('@')||!parts[0].includes('.')||parts.length<2||!parts.slice(1).join('/'))problems.push('source must be one static https URL with a host and a path, without credentials, query or fragment');
 if(!Array.isArray(notices)||!notices.length)problems.push('notices must be a non-empty list of notice files');
 else if(notices.length>LIMITS.notices)problems.push('notices may list at most '+LIMITS.notices+' files');
 else{
  const seen=new Set();
  for(const notice of notices){
   if(!plainObject(notice)){problems.push('every notice must be a plain object with name and sha256');continue}
   for(const key of Object.keys(notice).sort())if(key!=='name'&&key!=='sha256')problems.push('unknown notice field '+key);
   if(!own(notice,'name')||!own(notice,'sha256')){problems.push('a notice needs name and sha256');continue}
   if(typeof notice.name!=='string'||!NOTICE_NAME.test(notice.name)||notice.name.length>64)problems.push('notice name must be a file name of at most 64 characters, without a path');
   if(typeof notice.sha256!=='string'||!DIGEST.test(notice.sha256))problems.push('notice sha256 must be 64 lower-case hexadecimal characters');
   if(typeof notice.name==='string'&&seen.has(notice.name))problems.push('duplicate notice '+notice.name);
   if(typeof notice.name==='string')seen.add(notice.name);
  }
 }
 return {ok:problems.length===0,problems};
}
