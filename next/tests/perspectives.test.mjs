// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {perspectiveIds,perspectiveDescriptor} from "../../lab/w3-ux-perspectives.mjs";
import {Project,template,scenario,Recorder} from "../../lab/domain.mjs";
import {inspectArchitecture} from "../../lab/architecture-model.mjs";
import {newDraft,changeDraft,validateDraft} from "../../requirements/draft-model.mjs";
import {findSource,formatSourceWhitespace,parseCompilerDiagnostics} from "../../core/source-workbench.mjs";
test("twenty perspective presets reference admitted workspace pages",()=>{
 const pages=new Set(["vehicle","architecture","hardware","software","simulation","measurement","diagnostics","requirements","verification","project","assistant"]);
 assert.equal(perspectiveIds.length,20);
 for(const id of perspectiveIds){const p=perspectiveDescriptor(id);assert.ok(pages.has(p.page));assert.ok(p.tabs.every(t=>pages.has(t)));assert.ok(p.secondary===null||pages.has(p.secondary));}
});
test("reference recording round trip retains signal value and source",()=>{
 const project=new Project(template());const run=scenario(project,[{throttle:.5,brake:0,steering:0}]);assert.deepEqual(Recorder.import(run.record).export(),run.record);
 const report=inspectArchitecture(project.snapshot());assert.equal(report.ecus.length,project.snapshot().ecus.length);
});
test("local requirement draft and source workflows use retained business models",()=>{
 const draft=changeDraft(newDraft(),{type:"add",record:{id:"PRQ-TEST",kind:"system",statement:"System shall provide a view.",acceptance:"View opens.",parent:null,links:[]}});
 assert.equal(validateDraft(changeDraft(draft,{type:"submit"})).state,"IN_REVIEW");
 assert.equal(findSource("alpha alpha","alpha").length,2);
 assert.equal(formatSourceWhitespace("alpha  \n"),"alpha\n");
 assert.equal(parseCompilerDiagnostics("main.c:2:1: warning: example").length,1);
});

import {readLanguagePreference,writeLanguagePreference,LANGUAGE_PREFERENCE_KEY} from "../src/locale-preference.mjs";
import {localeCodes} from "../../studio/i18n-locales.mjs";
test("all admitted interface languages persist and unsupported storage values fall back safely",()=>{
 const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 for(const language of localeCodes){
  assert.equal(writeLanguagePreference(storage,language),true);
  assert.deepEqual(readLanguagePreference(storage),{language,persisted:true});
 }
 assert.throws(()=>writeLanguagePreference(storage,"../../private"),/Unsupported/);
 data.set(LANGUAGE_PREFERENCE_KEY,"../../private");
 assert.equal(readLanguagePreference(storage).language,"en");
 const denied={getItem:()=>{throw Error("Denied")},setItem:()=>{throw Error("Denied")}};
 assert.deepEqual(readLanguagePreference(denied),{language:"en",persisted:false});
 assert.equal(writeLanguagePreference(denied,"ar"),false);
});

import {candidateCatalogs,candidateLocaleKeys,candidateTranslation} from "../src/candidate-locales.mjs";
test("candidate scene and native controls provide the entire provisional key set across all admitted locales",()=>{
 assert.deepEqual(new Set(Object.keys(candidateCatalogs)),new Set(localeCodes));
 for(const locale of localeCodes){
  assert.deepEqual(Object.keys(candidateCatalogs[locale]),candidateLocaleKeys);
  for(const key of candidateLocaleKeys)assert.ok(candidateTranslation(locale,key).trim());
  if(locale!=="en")assert.notEqual(candidateTranslation(locale,"candidateSceneTransform"),candidateTranslation("en","candidateSceneTransform"));
 }
 assert.equal(candidateTranslation("unsupported","candidateSceneTransform"),candidateTranslation("en","candidateSceneTransform"));
});

import {perspectiveLocaleKey} from "../src/candidate-locales.mjs";
test("all twenty perspective names map to the retained thirteen catalog translations",async()=>{
 for(const locale of localeCodes){
  const {catalog}=await import("../../studio/i18n-"+locale+".mjs");
  for(const id of perspectiveIds)assert.ok(catalog[perspectiveLocaleKey(id)]?.trim(),locale+" "+id);
 }
});
