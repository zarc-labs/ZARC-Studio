// SPDX-License-Identifier: Apache-2.0
// Node-host admission boundary for original bytes; exact local schemas, no external resolution.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { OAIF_RELEASE } from "./oaif-values.mjs";
import { decodeOaifDocument } from "./oaif-encoding.mjs";
import { admitSemanticLibrary } from "./oaif-semantics.mjs";
import { admitTimingDocument } from "./oaif-timing.mjs";
import { admitComposition } from "./oaif-composition.mjs";
import { admitInteractions } from "./oaif-interactions.mjs";
import { admitRepresentations } from "./oaif-representations.mjs";
import { admitValueDocument } from "./oaif-value-document.mjs";
import { admitMeasurementDocument } from "./oaif-measurement-document.mjs";
import { admitDomainCatalog } from "./oaif-domain-catalog.mjs";
import { admitModuleSet } from "./oaif-module-set.mjs";
import { admitEngineeringPackage } from "./oaif-engineering-package.mjs";

export { OAIF_RELEASE };
const SCHEMA_DIGESTS=Object.freeze({
  "semantic-library": "47315c4fdf6b216a9538387b1f13c8c4a1a108fff4016a121d90f83016fb61cf",
  "timing": "13d6901fc6481dc136df235bf3c891ada88806f57a46c37b04a117cc96d56b71",
  "composition": "2daeb941293387b88c3e7ed9b63449ce3ee177ee77e919ffcb09c8fc03118770",
  "interaction": "7ffb03d0a484e7f12bd22e7c8972df87b3466122f631ce54ea638f234e89a73d",
  "representations": "11cc34810ccfad77b8a4efeb3eac0e7732a2679a4181c3cf4f0ec52bbd188647",
  "value-document": "fd97a5ffdf1adc243b89309e6d54ac32778002f45d56f89a83725bb88fa899ad",
  "measurement-document": "f0d5c4026ccffbd09cc08660f310ceaa2a311e7bbe75f2da48a8597af45d7212",
  "domain-catalog": "16e9147d30b4de8f56a2fe129f76f09cf9bac99eefc60d3d8123726949aad725",
  "module-set": "07a8e369a94123c3ad93488154b19d543c14583f5d16373d9c839373ad1aad11",
  "engineering-package": "889a8145354e0bf27c77a1cb94bc2141c678e7b3b8fa3b503fe06c9e750a963a"
});
export function loadPinnedSchemas(contractDirectory) {
  return Object.fromEntries(Object.entries(SCHEMA_DIGESTS).map(([name,digest])=>{
    const bytes=readFileSync(join(contractDirectory,name+".schema.json"));
    if (createHash("sha256").update(bytes).digest("hex")!==digest) throw new Error("Frozen schema bytes differ: "+name);
    return [name,decodeOaifDocument(bytes).document];
  }));
}

export function admitBytes(raw,contractDirectory,{libraryBytes,timingBytes}={}) {
  const schemas=loadPinnedSchemas(contractDirectory);
  let parsed;
  try { parsed=decodeOaifDocument(raw); } catch(error) {
    if (error instanceof SyntaxError||error instanceof TypeError) return "PARSE_REFUSE";
    throw error;
  }
  const {document,isIntegerToken}=parsed;
  const kind=Object.keys(schemas).find(name=>schemas[name].properties.format.const===document.format);
  if (!kind) return "SCHEMA";
  if (["composition","interaction","representations"].includes(kind)) {
    if (libraryBytes===undefined) return "CONTEXT_REQUIRED";
    let library,timing;
    try {
      library=decodeOaifDocument(libraryBytes).document;
      if (timingBytes!==undefined) timing=decodeOaifDocument(timingBytes).document;
    } catch(error) {
      if (error instanceof TypeError||error instanceof SyntaxError) return "PARSE_REFUSE";
      throw error;
    }
    let status=admitSemanticLibrary(library,schemas["semantic-library"]);
    if (status!=="ADMIT") return status;
    if (timing!==undefined) {
      if (kind!=="interaction") return "CONTEXT_UNEXPECTED";
      status=admitTimingDocument(timing,schemas.timing);
      if (status!=="ADMIT") return status;
    }
    if (kind==="composition") return admitComposition(document,library,schemas);
    if (kind==="interaction") return admitInteractions(document,library,schemas,isIntegerToken,timing);
    return admitRepresentations(document,library,schemas,isIntegerToken);
  }
  if (libraryBytes!==undefined||timingBytes!==undefined) return "CONTEXT_UNEXPECTED";
  if (kind==="semantic-library") return admitSemanticLibrary(document,schemas[kind]);
  if (kind==="timing") return admitTimingDocument(document,schemas[kind]);
  return ({"value-document":admitValueDocument,"measurement-document":admitMeasurementDocument,
    "domain-catalog":admitDomainCatalog,"module-set":admitModuleSet,"engineering-package":admitEngineeringPackage})[kind](document,schemas,isIntegerToken);
}
