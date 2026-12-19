// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* Deterministic canonical JSON for OAIF 2.0.0 interface contracts.

   This module reproduces the frozen candidate's canonical form byte for byte.
   The authoritative recipe is `canonical()` in `oaif/contract.py` at
   zarc-labs/OAIF revision 932cdee7d47ff94adbf844ca27daca90bb932a30:

     json.dumps(doc, ensure_ascii=False, sort_keys=True,
                separators=(",", ":"), allow_nan=False).encode("utf-8")

   preceded by `check_tree(doc)`. Four properties follow from those arguments
   and each is enforced here rather than assumed:

   - `separators=(",", ":")` means no insignificant whitespace and no trailing
     newline is ever produced.
   - `sort_keys=True` orders object keys by Unicode CODE POINT. JavaScript's
     default `Array.prototype.sort` compares UTF-16 code units, which reorders
     a key containing a supplementary-plane character against a key containing
     a high surrogate half, so `compareCodePoints` below walks code points
     explicitly instead of calling `.sort()`.
   - `ensure_ascii=False` means non-ASCII characters are emitted raw, so the
     result must be UTF-8 encoded, not ASCII-escaped.
   - `allow_nan=False` means a non-finite number is refused. Numbers cannot
     reach that argument anyway, because `check_tree` rejects every non-integer
     before serialisation; both refusals are kept.

   Zero dependencies, no Node built-in and no `crypto`: the `core` layer is
   environment-neutral so the same module runs in the browser and under Node.
   Hashing therefore takes an injected WebCrypto object; see `digestHex`. */

/** Structural limits copied from `oaif/contract.py` (MAX_DEPTH, MAX_NODES, SAFE_INT). */
export const MAX_DEPTH=48;
export const MAX_NODES=50_000;
export const SAFE_INT=Number.MAX_SAFE_INTEGER;

/**
 * A refusal of an input that OAIF also refuses. Never a semantic finding.
 * `code` is a stable machine identifier for the refused rule; `clause` names the
 * upstream function the rule comes from.
 */
export class Oaif200Refusal extends Error{
 constructor(code,clause,detail,where){
  super('oaif200 canonical refused ('+clause+'): '+detail+(where?' at '+where:''));
  this.name='Oaif200Refusal';this.code=code;this.clause=clause;this.detail=detail;this.where=where??null;
 }
}

const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const DIGEST_HEX=/^[0-9a-f]{64}$/;

/** True for a 64-character lower-case hexadecimal SHA-256 digest. Shape only. */
export const verifyDigestHex=value=>typeof value==='string'&&DIGEST_HEX.test(value);

/* Python `str.__lt__` ordering: compare code points, then remaining length. */
export function compareCodePoints(a,b){
 let i=0,j=0;
 while(i<a.length&&j<b.length){
  const ca=a.codePointAt(i),cb=b.codePointAt(j);
  if(ca!==cb)return ca<cb?-1:1;
  i+=ca>0xffff?2:1;
  j+=cb>0xffff?2:1;
 }
 if(i<a.length)return 1;
 if(j<b.length)return -1;
 return 0;
}

/* `json.dumps` control-character escapes: the five short forms, otherwise
   \u00xx with lower-case hexes. `/` and U+2028/U+2029 are NOT escaped by
   CPython, so they are not escaped here either. */
const SHORT={'"':'\\"','\\':'\\\\','\b':'\\b','\f':'\\f','\n':'\\n','\r':'\\r','\t':'\\t'};
function encodeString(value){
 let out='"';
 for(let i=0;i<value.length;i++){
  const ch=value[i],code=value.charCodeAt(i);
  if(ch==='\\'||ch==='"'||code<0x20){
   const short=SHORT[ch];
   if(short!==undefined){out+=short;continue}
   out+='\\u'+code.toString(16).padStart(4,'0');
   continue;
  }
  /* `check_tree`: "invalid Unicode surrogate". A lone surrogate has no UTF-8
     scalar value, so it is refused rather than replaced. */
  if(code>=0xd800&&code<=0xdbff){
   const next=value.charCodeAt(i+1);
   if(!(next>=0xdc00&&next<=0xdfff))throw new Oaif200Refusal('SURROGATE_HIGH','check_tree: invalid Unicode surrogate','lone high surrogate');
   out+=ch+value[i+1];i++;continue;
  }
  if(code>=0xdc00&&code<=0xdfff)throw new Oaif200Refusal('SURROGATE_LOW','check_tree: invalid Unicode surrogate','lone low surrogate');
  out+=ch;
 }
 return out+'"';
}

function serialize(value,depth,path){
 if(value===null)return 'null';
 const type=typeof value;
 if(type==='boolean')return value?'true':'false';
 if(type==='string')return encodeString(value);
 if(type==='number'){
  /* `check_tree`: an int outside the interoperable range is refused, and a
     float hits its final `else` as an "unsupported structural value". Exact
     quantities in OAIF are therefore always strings. */
  if(!Number.isFinite(value))throw new Oaif200Refusal('NUMBER_NON_FINITE','check_tree: unsupported structural value','non-finite number requires a quoted exact value',path);
  if(!Number.isInteger(value))throw new Oaif200Refusal('NUMBER_NON_INTEGER','check_tree: unsupported structural value','a JSON number must be an integer; exact quantities are strings',path);
  if(Object.is(value,-0))throw new Oaif200Refusal('INTEGER_NEGATIVE_ZERO','strict_int: noncanonical integer token','-0 is not canonical',path);
  if(Math.abs(value)>SAFE_INT)throw new Oaif200Refusal('INTEGER_BEYOND_SAFE_RANGE','check_tree: integer exceeds interoperable range','use a string for exact quantities',path);
  return String(value);
 }
 if(type!=='object')throw new Oaif200Refusal('STRUCTURE_UNSUPPORTED','check_tree: unsupported structural value','a ' + type + ' has no canonical form',path);
 if(depth>MAX_DEPTH+1)throw new Oaif200Refusal('DEPTH_LIMIT','check_tree: document node or depth limit exceeded','depth exceeds MAX_DEPTH',path);
 if(Array.isArray(value)){
  const parts=[];
  for(let i=0;i<value.length;i++)parts.push(serialize(value[i],depth+1,path+'['+i+']'));
  return '['+parts.join(',')+']';
 }
 if(!plain(value))throw new Oaif200Refusal('PROTOTYPE_NOT_PLAIN','check_tree: unsupported structural value','objects must be plain prototypes',path);
 const keys=Object.keys(value);
 /* `unique_dict`/`check_tree`: mapping keys must be strings. Object.keys
    cannot yield a non-string, so an array or a Map never reaches here —
    both are refused above as non-plain. */
 keys.sort(compareCodePoints);
 const parts=[];
 for(const key of keys)parts.push(encodeString(key)+':'+serialize(value[key],depth+1,path+'.'+key));
 return '{'+parts.join(',')+'}';
}

let nodeBudget=0;
function countNodes(value,depth,path){
 if(nodeBudget<=0)throw new Oaif200Refusal('NODE_LIMIT','check_tree: parsed node or depth limit exceeded','MAX_NODES='+MAX_NODES,path);
 nodeBudget--;
 if(depth>MAX_DEPTH+1)throw new Oaif200Refusal('DEPTH_LIMIT','check_tree: parsed node or depth limit exceeded','depth exceeds MAX_DEPTH',path);
 if(value===null||typeof value==='boolean'||typeof value==='string'||typeof value==='number')return;
 if(Array.isArray(value)){for(let i=0;i<value.length;i++)countNodes(value[i],depth+1,path+'['+i+']');return}
 if(!plain(value))throw new Oaif200Refusal('STRUCTURE_UNSUPPORTED','check_tree: unsupported structural value','arrays and objects only',path);
 for(const key of Object.keys(value)){countNodes(key,depth+1,path+'.'+key);countNodes(value[key],depth+1,path+'.'+key)}
}

/**
 * The canonical bytes of one decoded document.
 *
 * Mirrors `canonical()`: `check_tree` runs first, so a structurally
 * inadmissible document is refused before a single byte is produced.
 * @returns {Uint8Array} never carries a trailing newline
 */
export function canonicalBytes(value){
 if(!plain(value))throw new Oaif200Refusal('ROOT_NOT_A_MAPPING','load: top-level document must be an object','a contract is a mapping','$');
 nodeBudget=MAX_NODES;
 countNodes(value,1,'$');
 nodeBudget=0;
 const text=serialize(value,1,'$');
 /* `ensure_ascii=False` plus `.encode("utf-8")`. TextEncoder is a shared
    Web/Node global, not a module import, so `core` stays environment-neutral. */
 return new TextEncoder().encode(text);
}

/**
 * Hex SHA-256 of the canonical bytes, using an injected WebCrypto object.
 * Injection is deliberate: `core` holds no platform authority, and the caller
 * decides whether a SHA-256 implementation is available at all.
 * @param {Uint8Array} bytes output of `canonicalBytes`
 * @param {{subtle:object}} crypto a WebCrypto-shaped object
 */
export async function digestBytes(bytes,crypto){
 if(!(bytes instanceof Uint8Array))throw new Oaif200Refusal('BYTES_REQUIRED','canonicalBytes: expected bytes','a Uint8Array is required');
 if(!crypto||!crypto.subtle||typeof crypto.subtle.digest!=='function')throw new Oaif200Refusal('CRYPTO_UNAVAILABLE','digest: SHA-256 unavailable','a WebCrypto-shaped crypto must be injected');
 const view=new Uint8Array(bytes);
 const digest=await crypto.subtle.digest('SHA-256',view);
 let out='';
 for(const byte of new Uint8Array(digest))out+=byte.toString(16).padStart(2,'0');
 if(!verifyDigestHex(out))throw new Oaif200Refusal('DIGEST_OUTPUT_INVALID','digest: malformed output','SHA-256 did not render as 64 lower-case hex characters');
 return out;
}

/** Canonicalise then digest a document with the injected `crypto`. */
export const digestHex=async(value,crypto)=>digestBytes(canonicalBytes(value),crypto);
