// SPDX-License-Identifier: Apache-2.0
import { OAIF_RELEASE, SCHEMA_DIGESTS, admitWithSchemas } from "./oaif-admission-core.mjs";
import { SCHEMA_TEXT } from "./oaif-schema-bundle.mjs";
import { decodeOaifDocument } from "./oaif-encoding.mjs";
export { OAIF_RELEASE };
export async function digestBytes(bytes) {
  if (!globalThis.crypto?.subtle) throw new TypeError("SHA-256 provider unavailable");
  return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes)), x=>x.toString(16).padStart(2,"0")).join("");
}
export async function admitBrowserBytes(raw,context={}) {
  const schemas = Object.create(null);
  for (const [name,digest] of Object.entries(SCHEMA_DIGESTS)) {
    const bytes = new TextEncoder().encode(SCHEMA_TEXT[name]);
    if (await digestBytes(bytes)!==digest) throw new TypeError("Frozen schema bytes differ: "+name);
    schemas[name]=decodeOaifDocument(bytes).document;
  }
  return admitWithSchemas(raw,schemas,context);
}
