// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {admitDevelopmentSession,admitDevelopmentResult,admitDebugReport,prepareSemanticQuery,pinnedLocations,resolvePinnedLocation,digestSource} from "../src/development-review.mjs";
const id={workspaceId:"workspace-one",projectId:"project-one",sessionGeneration:1},source={name:"main.c",text:"int main() {\n  int sample = 1;\n  return sample;\n}\n"},pin={document:"src/main.c",sourceSha256:await digestSource(source.text)};
test("development capabilities require bounded scope and an allowlisted action",()=>{
 const valid={version:1,scope:id,actions:["documents","rename-preview"],interactiveDebug:true};
 assert.deepEqual(admitDevelopmentSession(valid),{scope:id,actions:valid.actions,interactiveDebug:true});
 for(const bad of [{...valid,scope:{...id,unexpected:true}},{...valid,actions:["shell"]},{...valid,actions:["documents","documents"]},{...valid,scope:{...id,sessionGeneration:-1}}])assert.throws(()=>admitDevelopmentSession(bad));
});
test("semantic position and native result must match exact local source",async()=>{
 const query=await prepareSemanticQuery(pin,source,source.text.indexOf("sample"),"rename-preview","replacement");
 assert.deepEqual(query,{...pin,line:1,character:6,newName:"replacement"});
 await assert.rejects(prepareSemanticQuery(pin,{...source,text:source.text+"\n"},0,"references",""));
 await assert.rejects(prepareSemanticQuery(pin,source,-1,"hover",""));
 await assert.rejects(prepareSemanticQuery(pin,source,0,"rename-preview","bad-name"));
 const result={version:1,action:"rename-preview",state:"COMPLETED",acceptance:"NOT RUN",sourceFile:pin.document,sourceSha256:pin.sourceSha256};
 assert.equal(admitDevelopmentResult(result,"rename-preview",query),result);
 assert.throws(()=>admitDevelopmentResult({...result,sourceFile:"src/other.c"},"rename-preview",query));
 assert.throws(()=>admitDevelopmentResult({...result,acceptance:"PASS"},"rename-preview",query));
});
test("navigation admits only pinned source ranges and exact unique local matches",async()=>{
 const row={...pin,line:1,character:6,endLine:1,endCharacter:12};
 assert.deepEqual(pinnedLocations({action:"references",locations:[row,{...row,sourceSha256:"b".repeat(64)}]},[pin]),[row]);
 const location=await resolvePinnedLocation(row,[source]);
 assert.equal(source.text.slice(location.start,location.end),"sample");
 await assert.rejects(resolvePinnedLocation(row,[source,source]));
 await assert.rejects(resolvePinnedLocation({...row,endCharacter:100},[source]));
});
test("debug action response preserves artifact identity and strictly advances request serial",()=>{
 const first={version:1,id:0,action:"start",state:"STOPPED",acceptance:"NOT RUN",sourceRevision:"a".repeat(40),studioRevision:"b".repeat(40),sourceSha256:"c".repeat(64),artifactSha256:"d".repeat(64),breakpoints:[1]};
 assert.equal(admitDebugReport(first,"start"),first);
 const next={...first,id:1,action:"next"};
 assert.equal(admitDebugReport(next,"next",first),next);
 assert.throws(()=>admitDebugReport({...next,id:0},"next",first));
 assert.throws(()=>admitDebugReport({...next,artifactSha256:"e".repeat(64)},"next",first));
 assert.throws(()=>admitDebugReport({...next,state:"RUNNING"},"next",first));
});
