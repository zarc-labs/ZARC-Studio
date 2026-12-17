/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDbcProfile,exportDbcProfile,validateSemanticMapping} from '../lab/dbc-profile.mjs';
const fixture="VERSION \"synthetic-1\"\nNS_ :\nBS_:\nBU_: SyntheticSender SyntheticReceiver\nBO_ 100 ExampleFrame: 8 SyntheticSender\n SG_ ExampleValue : 0|16@1+ (0.25,0) [0|100] \"unit\" SyntheticReceiver\n SG_ ExampleSigned : 16|8@1- (1,-2) [-130|125] \"unit\" SyntheticReceiver\nBO_ 101 ExampleOther: 1 SyntheticSender\n SG_ ExampleFlag : 0|1@1+ (1,0) [0|1] \"\" SyntheticReceiver\n";
function compatibilityVectors(assert, parse, emit, map, fixture){
  let count=0;const check=(fn)=>{fn();count++;};
  check(()=>{const m=parse(fixture);assert.equal(m.messages.length,2);assert.equal(m.messages[0].signals[1].signed,true);assert.equal(m.messages[0].signals[0].factor,0.25);assert.deepEqual(parse(emit(m)),m);assert.equal(emit(parse(emit(m))),emit(m));});
  check(()=>assert.deepEqual(parse(fixture.replace(/\n/g,"\r\n")),parse(fixture)));
  for(const [from,to] of [
    ["@1+","@0+"],["0|16","63|16"],["16|8","15|8"],["BO_ 101","BO_ 100"],["BO_ 100","BO_ 2147483748"],["ExampleOther: 1","ExampleOther: 9"],["(0.25,0)","(0,0)"],["(0.25,0)","(1e999,0)"],["[0|100]","[100|0]"],["ExampleValue :","ExampleValue M :"],["SyntheticReceiver\n SG_","UnknownReceiver\n SG_"],["BS_:","BS_: 500"],["NS_ :","NS_ : CM_"],["ExampleSigned","ExampleValue"],["VERSION","NOT_VERSION"]
  ])check(()=>assert.throws(()=>parse(fixture.replace(from,to))));
  check(()=>assert.throws(()=>parse(fixture+'CM_ "ignored?";\n')));
  check(()=>assert.throws(()=>parse("x".repeat(262145))));
  check(()=>assert.throws(()=>parse(fixture.replace("synthetic-1","synthetic-\u00e9"))));
  check(()=>assert.throws(()=>emit({...parse(fixture),extra:"discarded?"})));
  check(()=>{const m=parse(fixture);m.messages[0].signals[0].byteOrder="motorola";assert.throws(()=>emit(m));});
  const mapping={schema:"zarc-studio.semantic-mapping/1",catalogueRevision:"synthetic-v1",catalogueSha256:"a".repeat(64),source:[{id:"synthetic.source",type:"number",unit:"unit"},{id:"unused",type:"boolean",unit:"1"}],target:[{path:"Vehicle.Example.Value",type:"number",unit:"unit"},{path:"Vehicle.Example.Unused",type:"boolean",unit:"1"}],mappings:[{sourceId:"synthetic.source",targetPath:"Vehicle.Example.Value"}]};
  check(()=>{const m=map(mapping);assert.deepEqual(m.unmappedSource,["unused"]);assert.deepEqual(m.unmappedTarget,["Vehicle.Example.Unused"]);assert.deepEqual(m.mappings,mapping.mappings);});
  for(const mutate of [
    x=>x.catalogueSha256="unknown",x=>x.target[0].unit="other",x=>x.target[0].type="integer",x=>x.mappings[0].targetPath="Vehicle.Unknown",x=>x.mappings[0].sourceId="unknown",x=>x.mappings.push({...x.mappings[0]}),x=>x.source.push({...x.source[0]}),x=>x.target[0].path="NotVehicle.Example",x=>x.mappings[0].scale=2,x=>x.target.push({...x.target[0]})
  ])check(()=>{const m=JSON.parse(JSON.stringify(mapping));mutate(m);assert.throws(()=>map(m));});
  return count;
}
test('offline compatibility golden and rejection vectors',()=>{assert.equal(compatibilityVectors(assert,parseDbcProfile,exportDbcProfile,validateSemanticMapping,fixture),33);});
