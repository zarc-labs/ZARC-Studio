// SPDX-License-Identifier: Apache-2.0
// Portable OAIF JSON encoding admission; this is not schema/value admission.
import { parseValueDocumentInput } from "./oaif-value-document.mjs";

function refuse() { throw new SyntaxError("Not one admitted OAIF JSON text"); }
function scalar(value) {
  for (const c of value) {
    const n=c.codePointAt(0);
    if (n>=0xd800&&n<=0xdfff) refuse();
  }
}
function whitespace(c) { return c===" "||c==="\n"||c==="\r"||c==="\t"; }

/** Native JSON.parse establishes grammar; scan decoded member names separately
 * because JSON.parse discards repeated names before its reviver runs.
 */
export function decodeOaifDocument(input) {
  const raw=typeof input==="string"?input:new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(input);
  const parsed=parseValueDocumentInput(raw);
  if (!parsed.document||typeof parsed.document!=="object"||Array.isArray(parsed.document)) refuse();
  const containers=[];
  for (let i=0;i<raw.length;i++) {
    const c=raw[i];
    if (c==="{") containers.push(new Set());
    else if (c==="[") containers.push(null);
    else if (c==="}"||c==="]") containers.pop();
    else if (c==='"') {
      const start=i++;
      while (i<raw.length&&raw[i]!=='"') {
        if (raw[i]==="\\") i++;
        i++;
      }
      const decoded=JSON.parse(raw.slice(start,i+1));
      scalar(decoded);
      let next=i+1;
      while (whitespace(raw[next])) next++;
      if (raw[next]===":") {
        const keys=containers.at(-1);
        if (!keys||keys.has(decoded)) refuse();
        keys.add(decoded);
      }
    }
  }
  return parsed;
}

export function encodingOutcome(input) {
  try {
    decodeOaifDocument(input);
    return "PARSE_ADMIT";
  } catch(error) {
    if (error instanceof SyntaxError||error instanceof TypeError) return "PARSE_REFUSE";
    throw error;
  }
}
