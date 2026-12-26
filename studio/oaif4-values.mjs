// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Adapted mechanically from the pinned OAIF collection/dialect4/sdk-js-runtime.mjs.
// Each instance binds a validated declaration and pinned syntax vocabulary; no runtime binding.
export function createValueChecker(declaration, syntaxClasses) {
  const interaction = name => { if (!Object.hasOwn(declaration.interactions, name)) throw Error("unknown interaction"); return declaration.interactions[name]; };
// Exact offline value checking for the emitted declaration (not a transport binding).
function need(ok, detail) { if (!ok) throw new Error(detail); }
function gcd(a,b) { a = a < 0n ? -a : a; while (b) { const r=a%b; a=b; b=r; } return a; }
function numeric(v,t) {
  need(typeof v === "string" && v.length <= 80 && /^(?:0|-?[1-9][0-9]*)(?:\/[1-9][0-9]*)?$(?![\s\S])/.test(v), "invalid number");
  const parts=v.split("/"), n=BigInt(parts[0]), d=parts.length===2?BigInt(parts[1]):1n;
  need(parts.length===1 || (d>1n && gcd(n,d)===1n), "noncanonical number");
  if (t === "uint32" || t === "uint64") need(d===1n && n>=0n && n<(1n<<BigInt(t.slice(4))), "integer bound");
  if (t === "int32" || t === "int64") {const b=1n<<BigInt(Number(t.slice(3))-1);need(d===1n && n>=-b && n<b,"signed integer bound");}
  return [n,d];
}
function leq(a,b) { return a[0]*b[1] <= b[0]*a[1]; }
function owns(v,k) { return Object.hasOwn(v,k); }
function object(v) {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return false;
  return Reflect.ownKeys(v).every(k => typeof k === "string" &&
    Object.getOwnPropertyDescriptor(v,k).enumerable && owns(Object.getOwnPropertyDescriptor(v,k),"value"));
}
function denseArray(v,low,high) {
  if (!Array.isArray(v) || Object.getPrototypeOf(v) !== Array.prototype || v.length < low || v.length > high || Reflect.ownKeys(v).length !== v.length + 1) return false;
  for (let i=0; i<v.length; i++) {
    const descriptor=Object.getOwnPropertyDescriptor(v,String(i));
    if (!descriptor || !descriptor.enumerable || !owns(descriptor,"value")) return false;
  }
  return true;
}
function scalarText(v,limit) {
  need(typeof v === "string" && v.length <= limit, "bounded UTF-8 text required");
  let bytes=0, chars=0;
  for (const char of v) {
    const cp=char.codePointAt(0);
    need(cp < 0xd800 || cp > 0xdfff, "text contains an unpaired Unicode surrogate");
    bytes += cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
    chars++;
    need(bytes <= limit, "bounded UTF-8 text required");
  }
  return [bytes,chars];
}
function canonicalValue(v) {
  if (v === null || typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonicalValue).join(",") + "]";
  return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canonicalValue(v[k])).join(",") + "}";
}
const alphabetCache = new Map();
function syntaxChars(name) {
  if (alphabetCache.has(name)) return alphabetCache.get(name);
  const spec = syntaxClasses.alphabet_vocabulary[name];
  need(Array.isArray(spec), "unknown syntax alphabet");
  const out = [];
  for (const [low, high] of spec) for (let c = low.charCodeAt(0); c <= high.charCodeAt(0); c++) out.push(String.fromCharCode(c));
  alphabetCache.set(name, new Set(out));
  return alphabetCache.get(name);
}
function syntaxMatches(name, value) {
  const cls = syntaxClasses.classes[name];
  need(cls, "unknown identifier syntax class");
  let pos = 0;
  for (const part of cls.parts) {
    if (part.literal !== undefined) {
      if (value.slice(pos, pos + part.literal.length) !== part.literal) return false;
      pos += part.literal.length;
    } else if (part.alphabet !== undefined) {
      const allowed = syntaxChars(part.alphabet);
      let run = 0;
      while (pos + run < value.length && run < part.max && allowed.has(value[pos + run])) run++;
      if (run < part.min || run > part.max) return false;
      pos += run;
    } else {
      const s = part.segmented, allowed = syntaxChars(s.alphabet);
      let segments = 0, trailing = false;
      for (;;) {
        let run = 0;
        while (pos + run < value.length && run < s.max && allowed.has(value[pos + run])) run++;
        if (run < s.min || run > s.max) break;
        segments++; pos += run; trailing = false;
        if (pos >= value.length) break;
        if (value[pos] !== s.separator) break;
        trailing = true; pos += 1;
      }
      if (trailing && pos === value.length) return false;
      if (segments < s.count_min || segments > s.count_max) return false;
      if (pos !== value.length) return false;
    }
  }
  return pos === value.length;
}
function validateValue(t,v) {
  if (t === "bool") need(typeof v === "boolean","boolean required");
  else if (["uint32","uint64","int32","int64","rational"].includes(t)) numeric(v,t);
  else {
    need(owns(declaration.types,t),"unresolved type"); const d=declaration.types[t];
    switch (d.form) {
      case "text": {
        const [bytes,chars]=scalarText(v,d.limit);
        need(bytes>=(d.min_length??0) && bytes<=d.limit, "text bound");
        need(chars>=(d.min_chars??0) && chars<=(d.max_chars??d.limit), "text character bound");
        if (d.syntax !== undefined) need(syntaxMatches(d.syntax, v), "identifier syntax violated");
        break;
      }
      case "octets": need(typeof v==="string" && v.length%2===0 && v.length/2<=d.limit && /^[a-f0-9]*$(?![\s\S])/.test(v),"octet bound"); break;
      case "enum": need(typeof v==="string" && owns(d.symbols,v),"enum"); break;
      case "number": { const x=numeric(v,d.representation); need(leq(numeric(d.bounds[0],d.representation),x)&&leq(x,numeric(d.bounds[1],d.representation)),"range"); break; }
      case "list": { need(denseArray(v,d.min_length??0,d.limit),"list bound");
        const seen = d.unique ? new Set() : null;
        for (const x of v) { validateValue(d.element,x); if (seen) { const k=canonicalValue(x); need(!seen.has(k),"duplicate list element"); seen.add(k); } }
        break; }
      case "array": need(denseArray(v,d.length,d.length),"array length"); for (const x of v) validateValue(d.element,x); break;
      case "nullable": if(v!==null) validateValue(d.element,v);break;
      case "map": need(object(v)&&Object.keys(v).length<=d.limit,"map bound"); for(const [k,x] of Object.entries(v)) { const [length]=scalarText(k,d.key_limit); need(length>0&&length<=d.key_limit,"map key bound"); validateValue(d.element,x); } break;
      case "struct": need(object(v),"record required"); for(const k of Object.keys(v)) { need(owns(d.fields,k),"unknown field");validateValue(d.fields[k].type,v[k]); } for(const [k,f] of Object.entries(d.fields)) need(f.presence!=="required"||owns(v,k),"missing field"); break;
      case "choice": need(object(v)&&Object.keys(v).length===2&&owns(v,"tag")&&owns(v,"value")&&typeof v.tag==="string"&&owns(d.alternatives,v.tag),"choice");validateValue(d.alternatives[v.tag],v.value);break;
      default: throw new Error("unknown form");
    }
  }
  return v;
}
function validateObservation(name,value) {
  const d=interaction(name);need(["observation","notification"].includes(d.interaction),"not observation");return validateValue(d.value,value);
}
function validateRequest(name,value) {
  const d=interaction(name);need(d.interaction==="calculation","not calculation");return validateValue(d.request,value);
}
function validateResult(name,value) {
  const d=interaction(name);need(d.interaction==="calculation","not calculation");return validateValue(d.result,value);
}

function validateActionValue(name,phase,value) {
 const d=interaction(name);need(d.interaction==="local_action" && ["goal","feedback","result"].includes(phase),"invalid action phase");return validateValue(d[phase],value);
}
function validateSeriesSample(name,value) {
 const d=interaction(name);need(d.interaction==="sample_series","not series");return validateValue(d.sample,value);
}

return Object.freeze({validateValue,validateObservation,validateRequest,validateResult,validateActionValue,validateSeriesSample,syntaxMatches});
}
