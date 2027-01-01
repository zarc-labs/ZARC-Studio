// SPDX-License-Identifier: Apache-2.0
// Node-host admission boundary for original bytes; exact local schemas, no external resolution.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { OAIF_RELEASE, SCHEMA_DIGESTS, admitWithSchemas } from "../core/oaif-admission-core.mjs";
import { SCHEMA_TEXT } from "../core/oaif-schema-bundle.mjs";
import { decodeOaifDocument } from "../core/oaif-encoding.mjs";
export { OAIF_RELEASE };
export function loadPinnedSchemas(contractDirectory) {
  return Object.fromEntries(Object.entries(SCHEMA_DIGESTS).map(([name,digest])=>{
    const bytes=contractDirectory===undefined ? new TextEncoder().encode(SCHEMA_TEXT[name]) : readFileSync(join(contractDirectory,name+".schema.json"));
    if (createHash("sha256").update(bytes).digest("hex")!==digest) throw new Error("Frozen schema bytes differ: "+name);
    return [name,decodeOaifDocument(bytes).document];
  }));
}

export function admitBytes(raw,contractDirectory,context={}) {
  return admitWithSchemas(raw,loadPinnedSchemas(contractDirectory),context);
}
