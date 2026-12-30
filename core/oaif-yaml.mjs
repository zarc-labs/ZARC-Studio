// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* A dependency-free reader for the controlled YAML subset of the `restricted-yaml`
   read dialect.

   WHY THIS MODULE EXISTS, AND WHY IT IS NOT THE OTHER PARSER
   Studio already has a YAML reader, `parseYamlText` in
   `lab/comm-compatibility.mjs`. That reader admits a different subset on
   purpose: it refuses flow collections, because the communication-compatibility
   corpus it guards never contains one and silently accepting one would widen an
   admitted surface. This reader must accept flow collections, because the frozen
   OAIF candidate uses them (`errors: {}` appears in three contracts). The two
   subsets differ deliberately; neither is a general YAML implementation and
   neither may be relaxed to match the other.

   `core` also cannot import `domain`, so this module could not reuse that parser
   even if the subsets agreed: `architecture/boundaries.json` declares `core`
   with an empty `may_import` and `may_import_node: false`, which is what keeps
   `core` loadable in a browser. A second reader is therefore forced, not chosen
   for tidiness.

   THE ORACLE
   `parse_yaml` in `oaif/contract.py` at the pinned OAIF release (the one
   revision `core/oaif-revision.mjs` names), which composes with PyYAML's
   `BaseLoader` and then resolves every scalar itself. Scalar resolution here
   matches THAT function, because it is the path that produces a contract digest.
   It is not identical to PyYAML `safe_load`, which `oaif/models.py` uses: the
   frozen reader leaves `True`, `yes`, `y` and `~` as strings where `safe_load`
   yields a boolean or a null. Those spellings resolve the frozen reader's way,
   because a contract's identity IS the digest `contract.py` computes and a
   second resolution would silently invent a second identity for one contract.
   `examples/robot_observation.yaml` proves the point: it uses a bare `y` as a
   record field name and its pinned digest requires that key to stay text. The
   disagreement is documented in docs/oaif-2.0.0-candidate-consumer.md instead of
   being hidden here.

   Refusals are loud and name the construct. Nothing outside the admitted subset
   is guessed at. */

/** Copied from `oaif/contract.py`: MAX_BYTES, MAX_DEPTH, SAFE_INT. */
export const MAX_BYTES=1_048_576;
export const MAX_DEPTH=48;
export const SAFE_INT=Number.MAX_SAFE_INTEGER;
/* The third read-dialect ceiling of `specification/core.md` §2: "The reference parser limits encoded
   source to 1 MiB, nesting to 48 levels and parsed nodes to 50,000". Restated here rather than
   imported, exactly as the two ceilings above are, because `core/oaif-canonical.mjs` imports THIS
   module and must not be imported by it. `tests/wp13-paired-representation.test.mjs` compares all
   three against the pinned release document, and both readers are now held to the node ceiling:
   only `strict-json` enforced it, so one 700 KiB restricted-yaml document of 60,000 mapping entries
   was admitted where the identical JSON spelling refused. */
export const MAX_NODES=50_000;

/* One parse at a time, counted once per node the reader produces: each mapping and sequence
   collection and each scalar value, mapping keys excluded — the same accounting `parseStrictJson`
   does through its `bump`. A counted node is a value the canonical form will have to carry. */
let nodeCount=0;
function bumpNode(){
 nodeCount+=1;
 if(nodeCount>MAX_NODES)fail('NODE_LIMIT','parsed node limit exceeded');
}

/**
 * A refusal of a document this reader will not interpret.
 * `code` is a stable machine identifier for the refused rule, so a caller can
 * distinguish one refusal from another without matching on prose.
 */
export class OaifYamlRefusal extends Error{
 constructor(code,detail,line){
  super('oaif yaml refused: '+detail+(line?' (line '+line+')':''));
  this.name='OaifYamlRefusal';this.code=code;this.detail=detail;this.line=line??null;
 }
}

/* The arity below MUST mirror OaifYamlRefusal's own. It used to be (detail,line) while every
   call site that knows where it failed passes (code,detail,line) — 52 of the 62 sites here — so
   the rule name landed in `detail`, the human text landed in `line`, and the real line number was
   dropped by the arrow function before the constructor ever saw it. The result was that the
   `(line N)` the constructor formats was unreachable and `error.line` was `null` for every
   refusal the reader positions, including the duplicate-key and indentation refusals whose whole
   purpose is to tell an author where to look. */
const fail=(code,detail,line)=>{throw new OaifYamlRefusal(code,detail,line)};

/* `INT_RX` and `NUM_LIKE` from `oaif/contract.py`. */
const INT_RX=/^-?(?:0|[1-9][0-9]*)$/;
const NUM_LIKE=/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;

/* `contract.py` refuses these explicitly rather than letting them reach
   `allow_nan=False` in the serialiser. */
const NON_FINITE=new Set(['.nan','+.inf','-inf','.inf','+.inf','-.inf']);

/* MEASURED DIVERGENCE, RESOLVED IN FAVOUR OF THE DIGEST PATH
   The frozen contract reader and PyYAML `safe_load` disagree on the YAML 1.1
   boolean and null spellings: under `safe_load`, `y`, `yes`, `on`, `True` and
   `~` become a boolean or a null, while `contract.py` leaves them as text.
   Only one of the two can be the reader here, because a contract's identity IS
   the digest that `contract.py` computes.

   This is not hypothetical. `examples/robot_observation.yaml` uses a bare `y`
   as a record field name, and its pinned digest requires that key to stay the
   text "y". Refusing the token would reject a frozen example; resolving it the
   `safe_load` way would change the digest and silently invent a second identity
   for one contract. So `y`, `yes`, `on`, `True`, `~` and friends resolve to
   text, exactly as the frozen reader does, and the disagreement is recorded in
   the datasheet instead of being hidden. An author who wants a YAML 1.1 boolean
   anywhere else still gets text, never a surprise.

   The tokens where BOTH readers agree — lowercase `true`, `false`, `null` — are
   resolved to a boolean or a null, which is the only case where this reader
   produces a non-string plain scalar other than an integer. */

/**
 * Resolve one plain (unquoted) scalar exactly as `convert` in `contract.py`
 * does. Integers come back as numbers so the canonical form agrees; every other
 * plain scalar stays text.
 */
function resolvePlain(value,line){
 if(value==='true')return true;
 if(value==='false')return false;
 /* `null` is the only null spelling `contract.py` accepts, and `safe_load`
    agrees on it. An empty value is refused separately, never defaulted. */
 if(value==='null')return null;
 if(value==='')fail('PLAIN_EMPTY','empty plain scalar; use null or quoted empty string',line);
 if(INT_RX.test(value)){
  /* `strict_int`: canonical spelling, bounded length, interoperable range. */
  if(value==='-0')fail('INTEGER_NEGATIVE_ZERO','noncanonical or oversized integer token: -0',line);
  if(value.length>17)fail('INTEGER_NONCANONICAL','noncanonical or oversized integer token: '+value.slice(0,20),line);
  const asNumber=Number(value);
  if(!Number.isSafeInteger(asNumber))fail('INTEGER_BEYOND_SAFE_RANGE','integer token exceeds interoperable range; use a string for exact quantities',line);
  return asNumber;
 }
 if(NUM_LIKE.test(value)||NON_FINITE.has(value.toLowerCase()))fail('NUMERIC_TOKEN_REFUSED','non-integer or non-finite numeric token '+JSON.stringify(value.slice(0,40))+'; use a quoted exact value',line);
 return value;
}

const ESCAPES={'0':'\0','a':'\x07','b':'\b','t':'\t','n':'\n','v':'\v','f':'\f','r':'\r','e':'\x1b',' ':' ','"':'"','/':'/','\\':'\\','N':'\x85','_':'\xa0','L':'\u2028','P':'\u2029'};

/* Double-quoted scalar with the escapes YAML defines. A continuation backslash
   at end of line is refused rather than folded, because folding needs the full
   line-break grammar this subset does not carry. */
function readDoubleQuoted(text,index,line){
 let out='';
 index++;
 while(index<text.length){
  const ch=text[index];
  if(ch==='\\'){
   const next=text[index+1];
   if(next===undefined||next==='\n')fail('QUOTED_SCALAR_LINE_BREAK','a quoted scalar may not span lines in the controlled subset',line);
   if(next==='x'||next==='u'||next==='U'){
    const width=next==='x'?2:next==='u'?4:8;
    const hex=text.slice(index+2,index+2+width);
    if(hex.length!==width||!/^[0-9a-fA-F]+$/.test(hex))fail('ESCAPE_MALFORMED','malformed \\'+next+' escape',line);
    const code=parseInt(hex,16);
    if(code>0x10ffff)fail('ESCAPE_BEYOND_UNICODE','a quoted escape exceeds the Unicode range',line);
    /* A lone surrogate has no UTF-8 form, so `check_tree` would refuse the
       document later. Refuse it where it is introduced instead. */
    if(code>=0xd800&&code<=0xdfff)fail('ESCAPE_LONE_SURROGATE','a quoted escape must not produce a lone surrogate',line);
    out+=String.fromCodePoint(code);
    index+=2+width;
    continue;
   }
   const mapped=ESCAPES[next];
   if(mapped===undefined)fail('ESCAPE_UNKNOWN','unknown escape \\'+next,line);
   out+=mapped;index+=2;continue;
  }
  if(ch==='"')return [out,index+1];
  if(ch==='\n')fail('DOUBLE_QUOTE_UNTERMINATED_MULTILINE','an unterminated double-quoted scalar spans lines',line);
  out+=ch;index++;
 }
 return fail('DOUBLE_QUOTE_UNTERMINATED','unterminated double-quoted scalar',line);
}

/* Single-quoted scalar: `''` is the only escape, per YAML. */
function readSingleQuoted(text,index,line){
 let out='';
 index++;
 while(index<text.length){
  const ch=text[index];
  if(ch==="'"){
   if(text[index+1]==="'"){out+="'";index+=2;continue}
   return [out,index+1];
  }
  if(ch==='\n')fail('SINGLE_QUOTE_UNTERMINATED_MULTILINE','an unterminated single-quoted scalar spans lines',line);
  out+=ch;index++;
 }
 return fail('SINGLE_QUOTE_UNTERMINATED','unterminated single-quoted scalar',line);
}

const readQuoted=(text,index,line)=>text[index]==='"'?readDoubleQuoted(text,index,line):readSingleQuoted(text,index,line);
const isQuote=ch=>ch==='"'||ch==="'";

/* Strip a trailing comment. A `#` opens a comment only at the start of the
   content or after a space, and never inside a quoted scalar. */
function stripComment(text,line){
 let index=0;
 while(index<text.length){
  const ch=text[index];
  if(isQuote(ch)){index=readQuoted(text,index,line)[1];continue}
  if(ch==='#'&&(index===0||text[index-1]===' '||text[index-1]==='\t'))return text.slice(0,index).replace(/\s+$/,'');
  index++;
 }
 return text.replace(/\s+$/,'');
}

/* Split `key: value` outside quotes and outside a flow collection. Returns null
   when the content is not a mapping entry, which is how a plain scalar such as
   `urn:example:synthetic-observation-schema` stays a scalar: its colons are not
   followed by a space. A content that opens with a flow collection is never a
   block mapping entry, so `{a: 1}` cannot be mistaken for one. */
function splitEntry(content,line){
 if(content===''||content==='['||content==='{'||content.startsWith('[')||content.startsWith('{'))return null;
 let depth=0;
 let index=0;
 while(index<content.length){
  const ch=content[index];
  if(isQuote(ch)){index=readQuoted(content,index,line)[1];continue}
  if(ch==='['||ch==='{'){depth++;index++;continue}
  if(ch===']'||ch==='}'){depth--;index++;continue}
  if(depth>0){index++;continue}
  if(ch===':'&&(index===content.length-1||content[index+1]===' '||content[index+1]==='\t')){
   return [content.slice(0,index).replace(/\s+$/,''),content.slice(index+1).replace(/^[ \t]+/,''),index];
  }
  index++;
 }
 return null;
}

/** Resolve a mapping key. Quoted keys stay text; a plain key resolves as a
    plain scalar and must end up a string, matching "mapping keys must be
    strings" in `contract.py`. */
function resolveKey(content,line){
 const trimmed=content.trim();
 if(trimmed==='')fail('KEY_EMPTY','empty mapping key',line);
 if(isQuote(trimmed[0])){
  const [value,end]=readQuoted(trimmed,0,line);
  if(end!==trimmed.length)fail('KEY_TRAILING_CONTENT','trailing content after a quoted mapping key',line);
  if(value==='')fail('KEY_EMPTY','empty mapping key',line);
  return value;
 }
 if(/^[&*!%@`]/.test(trimmed))fail('KEY_INDICATOR_NOT_SUPPORTED','an anchor, alias, explicit tag or reserved indicator may not open a mapping key: '+JSON.stringify(trimmed.slice(0,40)),line);
 const key=resolvePlain(trimmed,line);
 if(typeof key!=='string')fail('KEY_NOT_STRING','mapping keys must be strings',line);
 return key;
}

/* A flow collection on one line. `{}` and `[]` are what the frozen candidate
   actually uses; the populated forms parse because they are the same grammar. */
function parseFlow(text,start,line){
 const open=text[start];
 const close=open==='['?']':'}';
 bumpNode();
 let index=start+1;
 const items=[];
 const pairs=[];
 const skip=()=>{while(index<text.length&&/[ \t]/.test(text[index]))index++};
 const atEnd=()=>index>=text.length;
 /* One flow node. Returns the value and, through `consumedColon`, whether it
    stopped on the `:` that makes it a flow-mapping key. */
 function node(){
  skip();
  if(atEnd())fail('FLOW_UNTERMINATED','unterminated flow collection',line);
  const ch=text[index];
  if(ch==='['||ch==='{'){const nested=parseFlow(text,index,line);index=nested.next;return [nested.value,false]}
  if(isQuote(ch)){
   const [out,end]=readQuoted(text,index,line);
   index=end;
   skip();
   if(text[index]===':'){
    const next=index+1>=text.length?'':text[index+1];
    if(next===''||next===' '||next==='\t'||next===','||next===']'||next==='}'){index++;return [out,true]}
   }
   bumpNode();
   return [out,false];
  }
  let token='';
  while(!atEnd()){
   const here=text[index];
   if(here===','||here===']'||here==='}'||isQuote(here))break;
   if(here===':'){
    const next=index+1>=text.length?'':text[index+1];
    if(next===''||next===' '||next==='\t'||next===','||next===']'||next==='}'){index++;return [resolvePlain(token.replace(/[ \t]+$/,''),line),true]}
   }
   token+=here;index++;
  }
  bumpNode();
  return [resolvePlain(token.replace(/[ \t]+$/,''),line),false];
 }
 skip();
 if(text[index]===close){
  if(index+1<text.length&&text.slice(index+1).trim()!=='')fail('FLOW_TRAILING_CONTENT','trailing content after a flow collection',line);
  return {value:open==='['?[]:{},next:index+1};
 }
 for(;;){
  if(open==='{'){
   const [key,hadColon]=node();
   if(!hadColon)fail('FLOW_MAPPING_ENTRY_INVALID','a flow mapping entry needs "key: value"',line);
   if(typeof key!=='string')fail('KEY_NOT_STRING','mapping keys must be strings',line);
   const [value]=node();
   pairs.push([key,value]);
  }else pairs.push([null,node()[0]]);
  skip();
  if(text[index]===','){index++;skip();if(text[index]===close)fail('FLOW_TRAILING_COMMA','a trailing comma is not admitted in a flow collection',line);continue}
  if(text[index]===close)break;
  fail('FLOW_MALFORMED','malformed flow collection',line);
 }
 if(index+1<text.length&&text.slice(index+1).trim()!=='')fail('FLOW_TRAILING_CONTENT','trailing content after a flow collection',line);
 if(open==='[')return {value:pairs.map(entry=>entry[1]),next:index+1};
 const out={};
 for(const [key,value] of pairs){
  if(Object.hasOwn(out,key))fail('KEY_DUPLICATE','duplicate key '+JSON.stringify(key),line);
  out[key]=value;
 }
 return {value:out,next:index+1};
}

/* The value after `key:` or `- `: a flow collection, a quoted scalar or a plain
   scalar. */
function parseInline(text,line){
 const trimmed=text.trim();
 if(trimmed==='')fail('PLAIN_EMPTY','empty plain scalar; use null or quoted empty string',line);
 const first=trimmed[0];
 if(first==='['||first==='{'){
  const opened=parseFlow(trimmed,0,line);
  return opened.value;
 }
 if(isQuote(first)){
  const [value,end]=readQuoted(trimmed,0,line);
  if(trimmed.slice(end).trim()!=='')fail('SCALAR_TRAILING_CONTENT','trailing content after a quoted scalar: '+JSON.stringify(trimmed.slice(end,end+20)),line);
  bumpNode();
  return value;
 }
 if(/^[|>][+-]?\d*$/.test(trimmed))fail('BLOCK_SCALAR_NOT_SUPPORTED','a block scalar is not supported in the controlled subset',line);
 /* Only a LEADING indicator is meaningful: `,`, `[`, `{`, `!` and `%` are
    flow-context or property indicators, so they are ordinary text in the middle
    of a block plain scalar. Several frozen descriptions rely on that, e.g.
    "Synthetic robot pose observation, not an actuation interface." */
 if(/^[&*!%@`]/.test(trimmed))fail('INDICATOR_NOT_SUPPORTED','an anchor, alias, explicit tag or reserved indicator is not supported: '+JSON.stringify(trimmed.slice(0,40)),line);
 bumpNode();
 return resolvePlain(trimmed,line);
}

const isSequenceEntry=content=>content==='-'||content.startsWith('- ')||content.startsWith('-\t');

/**
 * Read one controlled-YAML document into the structural value that
 * `oaif/contract.py` would hand to `canonical()`.
 * @param {string} text decoded UTF-8 document text
 * @returns {object} a plain object; the root is never an array or a scalar
 */
export function parseControlledYaml(text){
 if(typeof text!=='string')fail('INPUT_NOT_TEXT','document text must be a string');
 nodeCount=0;
 if(new TextEncoder().encode(text).length>MAX_BYTES)fail('DOCUMENT_TOO_LARGE','document exceeds 1 MiB');
 /* PyYAML treats a bare carriage return as a line break too. Silently folding it
    would move indentation, so CRLF is the only spelling admitted and a stray CR
    is refused. Tab is refused outright: YAML makes indentation a space-only
    concept, and a tab is the classic way one reader sees a key where another
    sees a continuation. */
 const normalised=text.replace(/\r\n/g,'\n');
 if(normalised.includes('\r'))fail('CARRIAGE_RETURN_NOT_ADMITTED','a bare carriage return is not admitted; use LF or CRLF');
 if(normalised.includes('\t'))fail('TAB_CHARACTER_NOT_ADMITTED','a tab character is not admitted in the controlled subset');
 for(let scan=0;scan<normalised.length;scan++){
  const code=normalised.charCodeAt(scan);
  if(code<0x20&&code!==0x0a)fail('CONTROL_CHARACTER_NOT_ADMITTED','a C0 control character is not admitted');
 }
 if(/[\u2028\u2029]/.test(normalised))fail('LINE_SEPARATOR_NOT_ADMITTED','U+2028/U+2029 line separators are not admitted');
 /* A lone surrogate has no UTF-8 scalar form, so `check_tree` in the frozen
    recipe refuses the document. Catching it here names the reader stage that
    introduced it instead of failing later at serialisation. */
 for(let scan=0;scan<normalised.length;scan++){
  const code=normalised.charCodeAt(scan);
  if(code>=0xd800&&code<=0xdbff){
   const next=normalised.charCodeAt(scan+1);
   if(!(next>=0xdc00&&next<=0xdfff))fail('LONE_SURROGATE_HIGH','a lone high surrogate is not admitted');
   scan++;
   continue;
  }
  if(code>=0xdc00&&code<=0xdfff)fail('LONE_SURROGATE_LOW','a lone low surrogate is not admitted');
 }

 /* Phase 1: physical lines to logical (indent, content) records. */
 const physical=normalised.split('\n');
 const lines=[];
 let sawStart=false;
 for(let number=0;number<physical.length;number++){
  const raw=physical[number];
  const indentLength=raw.length-raw.replace(/^[ ]+/,'').length;
  if(/^[ ]*\t/.test(raw))fail('TAB_INDENTATION','tab indentation is not admitted',number+1);
  const body=stripComment(raw.slice(indentLength),number+1);
  if(body==='')continue;
  if(body==='---'){
   if(sawStart||lines.length)fail('MULTIPLE_DOCUMENTS_NOT_SUPPORTED','multiple documents and YAML directives are not supported',number+1);
   sawStart=true;continue;
  }
  if(body==='...')fail('DOCUMENT_END_NOT_SUPPORTED','an explicit document end is not supported',number+1);
  if(body.startsWith('%'))fail('DIRECTIVE_NOT_SUPPORTED','a %YAML or %TAG directive is not supported',number+1);
  if(body==='?'||body.startsWith('? '))fail('EXPLICIT_KEY_NOT_SUPPORTED','a complex explicit mapping key is not supported',number+1);
  if(/^[|>][+-]?\d*$/.test(body))fail('BLOCK_SCALAR_NOT_SUPPORTED','a block scalar is not supported in the controlled subset',number+1);
  lines.push({indent:indentLength,content:body,number:number+1});
 }
 if(!lines.length)fail('DOCUMENT_EMPTY','empty document');

 /* Phase 2: recursive descent over the logical lines. */
 let depth=0;
 const enter=()=>{depth++;if(depth>MAX_DEPTH)fail('NESTING_LIMIT','document nesting limit exceeded');bumpNode()};
 const leave=()=>{depth--};

 function nodeAt(index,indent){
  const line=lines[index];
  if(isSequenceEntry(line.content))return sequence(index,indent);
  if(splitEntry(line.content,line.number))return mapping(index,indent);
  if(line.content.startsWith('[')||line.content.startsWith('{'))fail('FLOW_AT_BLOCK_ROOT_NOT_SUPPORTED','a flow collection may not open a block node in the controlled subset',line.number);
  if(/^[&*!]/.test(line.content))fail('ANCHOR_NOT_SUPPORTED','an anchor, alias or explicit tag is not supported',line.number);
  fail('BLOCK_NODE_INVALID','expected a block mapping entry or a block sequence entry, found '+JSON.stringify(line.content.slice(0,40)),line.number);
 }

 function mapping(index,indent){
  enter();
  const out={};
  while(index<lines.length){
   const line=lines[index];
   if(line.indent<indent)break;
   if(line.indent>indent)fail('INDENT_UNEXPECTED_MAPPING','unexpected indentation in a block mapping',line.number);
   if(isSequenceEntry(line.content))fail('SEQUENCE_AFTER_MAPPING_AMBIGUOUS','a block sequence may not follow a block mapping at the same indentation',line.number);
   const entry=splitEntry(line.content,line.number);
   if(!entry)fail('MAPPING_ENTRY_INVALID','expected "key: value" in a block mapping, found '+JSON.stringify(line.content.slice(0,40)),line.number);
   const key=resolveKey(entry[0],line.number);
   if(Object.hasOwn(out,key))fail('KEY_DUPLICATE','duplicate key '+JSON.stringify(key),line.number);
   const inline=entry[1];
   index++;
   if(inline!==''){
    out[key]=parseInline(inline,line.number);
    continue;
   }
   const next=lines[index];
   if(!next||next.indent<indent)fail('PLAIN_EMPTY','empty plain scalar; use null or quoted empty string',line.number);
   if(next.indent===indent){
    /* `key:` then `- item` at the same indentation is the block style the
       frozen candidate uses for every range and list. */
    if(!isSequenceEntry(next.content))fail('INDENT_UNEXPECTED_MAPPING','unexpected indentation in a block mapping',next.number);
    const [child,after]=sequence(index,indent);
    out[key]=child;index=after;
    continue;
   }
   const [child,after]=nodeAt(index,next.indent);
   out[key]=child;index=after;
  }
  leave();
  return [out,index];
 }

 function sequence(index,indent){
  enter();
  const out=[];
  while(index<lines.length){
   const line=lines[index];
   if(line.indent<indent)break;
   if(line.indent>indent)fail('INDENT_UNEXPECTED_SEQUENCE','unexpected indentation in a block sequence',line.number);
   if(!isSequenceEntry(line.content))break;
   const after=line.content.slice(1);
   const leading=after.length-after.replace(/^ +/,'').length;
   const rest=after.slice(leading);
   const itemIndent=line.indent+1+leading;
   if(rest===''){
    index++;
    const next=lines[index];
    if(!next||next.indent<=line.indent)fail('SEQUENCE_ENTRY_EMPTY','a block sequence entry may not be empty',line.number);
    const [child,follow]=nodeAt(index,next.indent);
    out.push(child);index=follow;continue;
   }
   if(rest.startsWith('-')&&rest[1]===' ')fail('NESTED_SEQUENCE_INLINE_NOT_SUPPORTED','a nested block sequence on one line is not supported',line.number);
   if(splitEntry(rest,line.number)){
    /* `- key: value` opens a mapping whose first entry sits at itemIndent. */
    lines[index]={indent:itemIndent,content:rest,number:line.number};
    const [child,follow]=mapping(index,itemIndent);
    out.push(child);index=follow;continue;
   }
   out.push(parseInline(rest,line.number));index++;
  }
  leave();
  return [out,index];
 }

 if(isSequenceEntry(lines[0].content)||lines[0].content.startsWith('[')||lines[0].content.startsWith('{'))fail('ROOT_NOT_A_MAPPING','load: top-level document must be an object',lines[0].number);
 const [root,consumed]=mapping(0,lines[0].indent);
 if(consumed!==lines.length)fail('CONTENT_UNCONSUMED','unconsumed content after the document root',lines[consumed].number);
 if(lines[0].indent!==0&&!sawStart)fail('ROOT_INDENT_INVALID','the root mapping must start at column zero',lines[0].number);
 return root;
}
