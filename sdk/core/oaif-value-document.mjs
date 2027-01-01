// SPDX-License-Identifier: Apache-2.0
// Parsed typed engineering values against supplied frozen OAIF schemas.
import { OAIFValueError, interpretInteger, readExactRational, boundedText } from "./oaif-values.mjs";
import { admitSemanticLibrary } from "./oaif-semantics.mjs";
import { admitTimingDocument, matchOaifDeclarationStructure } from "./oaif-timing.mjs";

const integers = new Set(["int8","int16","int32","int64","uint8","uint16","uint32","uint64"]);
const objectValue = v => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (v,k) => Object.hasOwn(v,k);
const fail = code => { throw new OAIFValueError(code,"Typed engineering value refused"); };
const exactKeys = (value,keys) => objectValue(value) &&
  Object.keys(value).length === keys.length && keys.every(k => has(value,k));

/** Preserve original numerical token classification for parsed octet arrays.
 * This is not complete OAIF encoding admission (e.g. duplicate object names).
 */
export function parseValueDocumentInput(raw) {
  const tokens = new WeakMap();
  const document = JSON.parse(raw,function(key,value,context) {
    if (typeof value === "number") {
      if (typeof context?.source !== "string") throw new TypeError("JSON number source context required");
      let recorded = tokens.get(this);
      if (!recorded) { recorded = new Map(); tokens.set(this,recorded); }
      recorded.set(key,/^(?:0|-?[1-9][0-9]*)(?![\s\S])/.test(context.source));
    }
    return value;
  });
  return { document, isIntegerToken:(container,key) => tokens.get(container)?.get(String(key)) === true };
}
function scalar(value) {
  if (typeof value !== "string") fail("VALUE_TYPE");
  for (const c of value) {
    const n = c.codePointAt(0);
    if (n >= 0xd800 && n <= 0xdfff) fail("VALUE_TYPE");
  }
}
function octets(value,integerToken,maximum) {
  if (!Array.isArray(value)) fail("VALUE_TYPE");
  if (typeof integerToken !== "function") throw new TypeError("Original JSON integer token information required");
  if (value.some((item,index) => !Number.isInteger(item) || !integerToken(value,index))) fail("VALUE_TYPE");
  const bad = value.some(item => item < 0 || item > 255);
  if (maximum !== undefined && (value.length > maximum || bad)) fail("VALUE_LENGTH");
  if (bad) fail("VALUE_TYPE");
}
function floatBits(value,token) {
  const fields = {float16:[4,5n,10n],float32:[8,8n,23n],float64:[16,11n,52n]};
  const [digits,exponent,fraction] = fields[token];
  if (typeof value !== "string" || !new RegExp("^[0-9a-f]{"+digits+"}(?![\\s\\S])").test(value)) fail("VALUE_FLOAT");
  const bits = BigInt("0x"+value), mask=(1n<<exponent)-1n;
  if (((bits>>fraction)&mask) === mask) fail("VALUE_FLOAT");
}
function symbolValue(value,t) {
  const code = t.kind === "enum" ? "VALUE_ENUM" : "VALUE_FLAGS";
  if (typeof value !== "string" || !/^(?:0|[1-9][0-9]{0,19})(?![\s\S])/.test(value)) fail(code);
  const n=BigInt(value);
  if (n >= (1n<<BigInt(t.bits))) fail(code);
  const values=t.symbols.map(s=>BigInt(s.value));
  if (t.kind==="enum") {
    if (!values.includes(n)) fail(code);
  } else {
    const mask=values.reduce((result,bit)=>result|bit,0n);
    if ((n&~mask)!==0n) fail(code);
  }
}
function values(token,value,types,clocks,integerToken) {
  const tasks=[[token,value]];
  while (tasks.length) {
    [token,value]=tasks.pop();
    if (integers.has(token) || token==="duration") interpretInteger(token==="duration"?"int64":token,value);
    else if (["float16","float32","float64"].includes(token)) floatBits(value,token);
    else if (token==="bool") { if (typeof value!=="boolean") fail("VALUE_TYPE"); }
    else if (token==="string") scalar(value);
    else if (token==="bytes") octets(value,integerToken);
    else if (token==="timestamp") {
      if (!exactKeys(value,["clock","ticks"]) || !clocks.has(value.clock)) fail("VALUE_CLOCK");
      try { interpretInteger("int64",value.ticks); } catch(error) {
        if (error instanceof OAIFValueError) fail("VALUE_CLOCK"); throw error;
      }
    } else if (token.startsWith("@") && types.has(token.slice(1))) {
      const t=types.get(token.slice(1));
      switch(t.kind) {
        case "enum": case "flags": symbolValue(value,t); break;
        case "fixed": interpretInteger(t.storage,value); break;
        case "boundedText":
          if (typeof value !== "string") fail("VALUE_LENGTH");
          boundedText(value,t.maxUtf8Bytes); break;
        case "boundedBytes": octets(value,integerToken,t.maxBytes); break;
        case "rational": readExactRational(value); break;
        case "record": {
          if (!objectValue(value)) fail("VALUE_RECORD");
          const fields=new Map(t.fields.map(f=>[f.name,f]));
          if (t.fields.some(f=>!f.optional&&!has(value,f.name)) ||
              Object.keys(value).some(key=>!fields.has(key))) fail("VALUE_RECORD");
          for (const [key,item] of Object.entries(value)) tasks.push([fields.get(key).type,item]);
          break;
        }
        case "array": case "sequence": case "tensor": {
          if (!Array.isArray(value)) fail("VALUE_LENGTH");
          const count=BigInt(value.length);
          if ((t.kind==="array" && count!==BigInt(t.length)) ||
              (t.kind==="sequence" && count>BigInt(t.maxLength)) ||
              (t.kind==="tensor" && count!==t.shape.reduce((n,d)=>n*BigInt(d),1n))) fail("VALUE_LENGTH");
          for (const item of value) tasks.push([t.element,item]);
          break;
        }
        case "optional": if (value!==null) tasks.push([t.element,value]); break;
        case "variant": {
          if (!exactKeys(value,["tag","value"])) fail("VALUE_VARIANT");
          const alternative=t.alternatives.find(a=>a.tag===value.tag);
          if (!alternative) fail("VALUE_VARIANT");
          tasks.push([alternative.type,value.value]); break;
        }
        case "map":
          if (!objectValue(value) || Object.keys(value).length>t.maxEntries) fail("VALUE_MAP");
          for (const [key,item] of Object.entries(value)) {
            try { if (!key) fail("VALUE_MAP"); boundedText(key,t.maxKeyUtf8Bytes); }
            catch(error) { if (error instanceof OAIFValueError) fail("VALUE_MAP"); throw error; }
            tasks.push([t.valueType,item]);
          }
          break;
        default: fail("VALUE_TYPE");
      }
    } else fail("VALUE_TYPE");
  }
}

export function admitValueDocument(document,schemas,isIntegerToken) {
  if (!matchOaifDeclarationStructure(document,schemas["value-document"],
    [schemas["semantic-library"],schemas.timing])) return "SCHEMA";
  let outcome=admitSemanticLibrary(document.semanticLibrary,schemas["semantic-library"]);
  if (outcome!=="ADMIT") return outcome;
  if (document.timing!==undefined) {
    outcome=admitTimingDocument(document.timing,schemas.timing);
    if (outcome!=="ADMIT") return outcome;
  }
  const types=new Map(document.semanticLibrary.types.map(t=>[t.id,t]));
  const clocks=new Set((document.timing?.clocks??[]).map(c=>c.id));
  if (new Set(document.entries.map(e=>e.id)).size!==document.entries.length) return "VALUE_DUPLICATE";
  try {
    for (const e of document.entries) values(e.type,e.value,types,clocks,isIntegerToken);
    return "ADMIT";
  } catch(error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}


/** Admit one named value in an already-admitted library, with optional explicitly admitted timing context. */
export function admitNamedValue(library,type,value,isIntegerToken,timing=null) {
  try {
    values("@"+type,value,new Map(library.types.map(t=>[t.id,t])),new Set((timing?.clocks??[]).map(c=>c.id)),isIntegerToken);
    return "ADMIT";
  } catch(error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
