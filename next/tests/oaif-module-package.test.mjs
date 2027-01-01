// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { admitModuleSet } from "../../core/oaif-module-set.mjs";
import { admitEngineeringPackage } from "../../core/oaif-engineering-package.mjs";
import { artifactDocumentDigest } from "../../core/oaif-artifact-identity.mjs";
import { matchOaifDeclarationStructure } from "../../core/oaif-timing.mjs";

test("module and package identity and dependency cycles",()=>{
  const schemas=Object.fromEntries(["module-set","semantic-library","engineering-package"].map(name=>[name,{$id:"urn:test:"+name,type:"object"}]));
  const library={library:"sample",version:"1.0.0",units:[],quantities:[],frames:[],types:[]};
  const module={id:"module",version:"1.0.0",semanticLibrary:library};
  const integer=()=>true;
  assert.equal(admitModuleSet(module,schemas,integer),"ADMIT");
  const artifact={id:module.id,version:module.version,document:module,digest:artifactDocumentDigest(module,integer),dependsOn:[]};
  const pkg={id:"org.example.package",namespace:"org.example",artifacts:[artifact],passports:[],requirements:[],assessments:[],evidence:[],decisions:[]};
  assert.equal(admitEngineeringPackage(pkg,schemas,integer),"ADMIT");
  artifact.dependsOn.push({id:artifact.id,version:artifact.version,digest:artifact.digest});
  assert.equal(admitEngineeringPackage(pkg,schemas,integer),"EP_DEPENDENCY_CYCLE");
  artifact.digest="0".repeat(64);
  assert.equal(admitEngineeringPackage(pkg,schemas,integer),"EP_DIGEST");
});
test("schema pointers and selected profiles are enforced",()=>{
  const root={$id:"urn:test:root",properties:{entries:{type:"array",contains:{const:"core"}}}};
  const schema={$ref:"urn:test:root#/properties/entries"};
  assert.equal(matchOaifDeclarationStructure(["core"],schema,[root]),true);
  assert.equal(matchOaifDeclarationStructure(["other"],schema,[root]),false);
});
