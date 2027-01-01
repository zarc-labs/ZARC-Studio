// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { encodingOutcome,decodeOaifDocument } from "../../core/oaif-encoding.mjs";

test("exact JSON object text and decoded member identity",()=>{
  assert.equal(encodingOutcome('{"x":"\\ud83d\\ude00"}'),"PARSE_ADMIT");
  assert.equal(encodingOutcome('{"x":1,"\\u0078":2}'),"PARSE_REFUSE");
  assert.equal(encodingOutcome('{"x":"\\ud800"}'),"PARSE_REFUSE");
  assert.equal(encodingOutcome('[]'),"PARSE_REFUSE");
  const parsed=decodeOaifDocument('{"x":[1,1.0]}');
  assert.equal(parsed.isIntegerToken(parsed.document.x,0),true);
  assert.equal(parsed.isIntegerToken(parsed.document.x,1),false);
});
