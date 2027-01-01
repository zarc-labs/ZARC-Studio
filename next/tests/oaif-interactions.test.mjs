// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { admitInteractions } from "../../core/oaif-interactions.mjs";

test("recorded query completion and exact named payload admission",()=>{
  const library={library:"sample",version:"1.0.0",units:[],quantities:[],frames:[],
    types:[{id:"Label",kind:"boundedText",maxUtf8Bytes:4}]};
  const schemas={"semantic-library":{type:"object"},interaction:{type:"object"}};
  const document={library:{id:"sample",version:"1.0.0"},
    queries:[{id:"q",requestType:"Label",outcomes:[{id:"yes",kind:"success",payloadType:"Label"},
      {id:"no",kind:"unavailable"},{id:"declined",kind:"declined"}]}],
    queryHistories:[{id:"h",query:"q",request:"x",outcome:"yes",payload:"é",complete:true}]};
  assert.equal(admitInteractions(document,library,schemas),"ADMIT");
  document.queryHistories[0].complete=false;
  assert.equal(admitInteractions(document,library,schemas),"IQ_COMPLETE");
  document.queryHistories[0].complete=true;
  document.queryHistories[0].payload="ééé";
  assert.equal(admitInteractions(document,library,schemas),"VALUE_LENGTH");
  document.queryHistories[0].payload="x";
  document.queryHistories[0].request=12;
  assert.equal(admitInteractions(document,library,schemas),"VALUE_LENGTH");
});
