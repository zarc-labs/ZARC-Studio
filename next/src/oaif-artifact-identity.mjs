// SPDX-License-Identifier: Apache-2.0
// Canonical document identity for OAIF's restricted engineering value domain.
// This is content identity only, not provenance or authentication.
import { createHash } from "node:crypto";
import { OAIFValueError } from "./oaif-values.mjs";

function refuse() { throw new OAIFValueError("EP_CANONICAL_DOMAIN","Outside canonical artifact domain"); }
function scalar(value) {
  for (const c of value) { const n=c.codePointAt(0); if (n>=0xd800&&n<=0xdfff) refuse(); }
}
function quote(value) {
  scalar(value);
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"));
}
function scalarCompare(a,b) {
  const x=Array.from(a,c=>c.codePointAt(0)),y=Array.from(b,c=>c.codePointAt(0));
  for (let i=0;i<Math.min(x.length,y.length);i++) if (x[i]!==y[i]) return x[i]-y[i];
  return x.length-y.length;
}
export function canonicalArtifactText(document,isIntegerToken) {
  function encode(value,parent,key) {
    if (value===null||typeof value==="boolean") return JSON.stringify(value);
    if (typeof value==="string") return quote(value);
    if (typeof value==="number") {
      if (!Number.isSafeInteger(value)||!isIntegerToken||!isIntegerToken(parent,key)) refuse();
      return String(value);
    }
    if (Array.isArray(value)) return "["+value.map((item,i)=>encode(item,value,i)).join(",")+"]";
    if (value&&typeof value==="object") return "{"+Object.keys(value).sort(scalarCompare)
      .map(k=>quote(k)+":"+encode(value[k],value,k)).join(",")+"}";
    refuse();
  }
  return encode(document,null,null);
}
export function artifactDocumentDigest(document,isIntegerToken) {
  return createHash("sha256").update(canonicalArtifactText(document,isIntegerToken),"ascii").digest("hex");
}
