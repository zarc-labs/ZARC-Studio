// SPDX-License-Identifier: Apache-2.0
// Portable declared representation classifications and finite deterministic trials.
import { OAIFValueError } from "./oaif-values.mjs";
import { admitSemanticLibrary } from "./oaif-semantics.mjs";
import { matchOaifDeclarationStructure } from "./oaif-timing.mjs";
import { admitNamedValue } from "./oaif-value-document.mjs";

const reasons={exact:"exact-value-domain",unsupported:"kind-mismatch",conditional:"restricted-integer-domain",lossy:"explicit-prefix-loss"};
const limit=(1n<<53n)-1n;
const fail=code=>{throw new OAIFValueError(code,"Representation declaration refused");};
function classification(m,t) {
  const domain=m.representation,kind=t.kind;
  if (Object.hasOwn(m,"maxUtf8Bytes")!==(domain==="utf8-prefix")) fail("BM_PARAMETER");
  if (domain==="json-integer-53" && ["enum","flags"].includes(kind)) {
    const symbols=t.symbols.map(s=>BigInt(s.value));
    const maximum=kind==="enum"?symbols.reduce((a,b)=>a>b?a:b,0n):symbols.reduce((a,b)=>a+b,0n);
    return maximum<=limit?"exact":"conditional";
  }
  if (domain==="utf8-prefix"&&kind==="boundedText") return m.maxUtf8Bytes>=t.maxUtf8Bytes?"exact":"lossy";
  if ((domain==="decimal-integer-text"&&["enum","flags"].includes(kind))||
      (domain==="utf8-text"&&kind==="boundedText")||(domain==="octets"&&kind==="boundedBytes")) return "exact";
  return "unsupported";
}
function prefix(value,maximum) {
  const encoder=new TextEncoder(); let bytes=0; const result=[];
  for (const scalar of value) {
    bytes+=encoder.encode(scalar).length;
    if (bytes>maximum) break;
    result.push(scalar);
  }
  return result.join("");
}
export function admitRepresentations(document,library,schemas,isIntegerToken) {
  if (!matchOaifDeclarationStructure(document,schemas.representations)) return "SCHEMA";
  const result=admitSemanticLibrary(library,schemas["semantic-library"]);
  if (result!=="ADMIT") return result;
  try {
    if (document.library.id!==library.library||document.library.version!==library.version) fail("BM_LIBRARY");
    const types=new Map(library.types.map(t=>[t.id,t])), mappings=new Map(document.mappings.map(m=>[m.id,m]));
    if (mappings.size!==document.mappings.length) fail("BM_ID");
    const pairs=new Set();
    for (const m of mappings.values()) {
      if (!types.has(m.type)) fail("BM_TYPE");
      const pair=JSON.stringify([m.type,m.representation]);
      if (pairs.has(pair)) fail("BM_PAIR");
      pairs.add(pair);
      const actual=classification(m,types.get(m.type));
      if (actual!==m.classification) fail("BM_CLASSIFICATION");
      if (reasons[actual]!==m.reason) fail("BM_REASON");
    }
    const trials=document.trials??[];
    if (new Set(trials.map(t=>t.id)).size!==trials.length) fail("BM_TRIAL_ID");
    for (const trial of trials) {
      if (!mappings.has(trial.mapping)) fail("BM_TRIAL_REFERENCE");
      const m=mappings.get(trial.mapping),source=trial.input;
      const admitted=admitNamedValue(library,m.type,source,isIntegerToken);
      if (admitted!=="ADMIT") fail(admitted);
      let refused=m.classification==="unsupported",output=source,loss=false;
      if (!refused&&m.representation==="json-integer-53") {
        const n=BigInt(source); refused=n>limit;
        if (!refused) output=Number(n);
      } else if (!refused&&m.representation==="utf8-prefix") {
        output=prefix(source,m.maxUtf8Bytes); loss=output!==source;
      }
      if (trial.outcome!==(refused?"refused":"represented")) fail("BM_TRIAL_OUTCOME");
      if (!refused) {
        if (JSON.stringify(output)!==JSON.stringify(trial.output)) fail("BM_TRIAL_OUTPUT");
        if (typeof output==="number"&&(!isIntegerToken||!isIntegerToken(trial,"output"))) fail("BM_TRIAL_OUTPUT");
        if (Array.isArray(output)&&(!isIntegerToken||trial.output.some((_,i)=>!isIntegerToken(trial.output,i)))) fail("BM_TRIAL_OUTPUT");
        if (loss!==trial.loss) fail("BM_TRIAL_LOSS");
      }
    }
    return "ADMIT";
  } catch(error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
