// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync,writeFileSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPinnedSchemas } from "../src/oaif-admission.mjs";

test("substituted OAIF schema refused",()=>{
  const root=mkdtempSync(join(tmpdir(),"oaif-schema-"));
  try {
    writeFileSync(join(root,"semantic-library.schema.json"),"{}");
    assert.throws(()=>loadPinnedSchemas(root),/Frozen schema bytes differ/);
  } finally { rmSync(root,{recursive:true,force:true}); }
});
