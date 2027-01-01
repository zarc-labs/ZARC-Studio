// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { admitRepresentations } from "../../core/oaif-representations.mjs";

test("explicit prefix preserves complete Unicode scalars and reports loss",()=>{
  const library={library:"sample",version:"1.0.0",units:[],quantities:[],frames:[],
    types:[{id:"Label",kind:"boundedText",maxUtf8Bytes:16}]};
  const schemas={"semantic-library":{type:"object"},representations:{type:"object"}};
  const document={library:{id:"sample",version:"1.0.0"},
    mappings:[{id:"p",type:"Label",representation:"utf8-prefix",maxUtf8Bytes:4,
      classification:"lossy",reason:"explicit-prefix-loss"}],
    trials:[{id:"trial",mapping:"p",input:"aé猫",outcome:"represented",output:"aé",loss:true}]};
  assert.equal(admitRepresentations(document,library,schemas),"ADMIT");
  document.trials[0].loss=false;
  assert.equal(admitRepresentations(document,library,schemas),"BM_TRIAL_LOSS");
});
