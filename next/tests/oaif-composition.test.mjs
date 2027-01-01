// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { admitComposition } from "../../core/oaif-composition.mjs";

test("static configuration must preserve selected port cardinality",()=>{
  const library={library:"sample",version:"1.0.0",units:[],quantities:[],frames:[],types:[]};
  const schemas={"semantic-library":{type:"object"},composition:{type:"object"}};
  const document={library:{id:"sample",version:"1.0.0"},groups:[{id:"g"}],
    components:[{id:"source",version:"1.0.0",ports:[{id:"p",direction:"out",type:"bool"}]},
      {id:"sink",version:"1.0.0",ports:[{id:"p",direction:"in",type:"bool",cardinality:{minimum:1,maximum:1}}]}],
    instances:[{id:"s",component:"source",version:"1.0.0",group:"g"},
      {id:"t",component:"sink",version:"1.0.0",group:"g"}],
    links:[{id:"l",source:{instance:"s",port:"p"},target:{instance:"t",port:"p"}}],
    configurations:[{id:"c",instances:["s","t"],links:["l"]}]};
  assert.equal(admitComposition(document,library,schemas),"ADMIT");
  document.configurations[0].links=[];
  assert.equal(admitComposition(document,library,schemas),"CMP_CARDINALITY");
});
