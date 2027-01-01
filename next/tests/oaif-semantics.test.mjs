// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { admitSemanticLibrary } from "../../core/oaif-semantics.mjs";

test("exact canonical units and composite dependency cycles", () => {
  // Minimal structural fixture isolates semantic behavior.
  const schema = {type:"object",required:["units","quantities","frames","types"]};
  const dimension = [1,0,0,0,0,0,0];
  const document = {
    units:[{id:"metre",dimension,scale:{numerator:"1",denominator:"1"},
      offset:{numerator:"0",denominator:"1"}}],
    quantities:[{id:"length",unit:"metre",dimension}],
    frames:[], types:[{id:"vector",kind:"tensor",element:"int16",shape:[2,3]}],
  };
  assert.equal(admitSemanticLibrary(document,schema),"ADMIT");
  assert.equal(admitSemanticLibrary({},schema),"SCHEMA");
  document.units[0].scale.numerator = "2";
  assert.equal(admitSemanticLibrary(document,schema),"SEM_CANONICAL_UNIT");
  document.units[0].scale.numerator = "1";
  document.types[0].shape = [1024,1025];
  assert.equal(admitSemanticLibrary(document,schema),"SEM_TENSOR_SIZE");
  document.types = [{id:"loop",kind:"optional",element:"@loop"}];
  assert.equal(admitSemanticLibrary(document,schema),"SEM_TYPE_CYCLE");
});
