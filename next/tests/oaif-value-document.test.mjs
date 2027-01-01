// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { admitValueDocument, parseValueDocumentInput } from "../../core/oaif-value-document.mjs";

test("typed values retain original numeric token distinctions", () => {
  const shape=(name,required)=>({$id:"urn:test:"+name,type:"object",required});
  const schemas={
    "value-document":shape("values",["semanticLibrary","entries"]),
    "semantic-library":shape("library",["units","quantities","frames","types"]),
    timing:shape("timing",["clocks","observations","budgets"]),
  };
  const evaluate=(type,raw)=>{
    const parsed=parseValueDocumentInput(
      '{"semanticLibrary":{"units":[],"quantities":[],"frames":[],"types":[{"id":"Octets","kind":"boundedBytes","maxBytes":2}]},"entries":[{"id":"sample","type":'+JSON.stringify(type)+',"value":'+raw+'}]}'
    );
    return admitValueDocument(parsed.document,schemas,parsed.isIntegerToken);
  };
  assert.equal(evaluate("bytes","[0,255]"),"ADMIT");
  assert.equal(evaluate("bytes","[1.0]"),"VALUE_TYPE");
  assert.equal(evaluate("bytes","[1e0]"),"VALUE_TYPE");
  assert.equal(evaluate("bytes","[true]"),"VALUE_TYPE");
  assert.equal(evaluate("@Octets","[256]"),"VALUE_LENGTH");
  assert.equal(evaluate("float64",'"7ff0000000000000"'),"VALUE_FLOAT");
});
