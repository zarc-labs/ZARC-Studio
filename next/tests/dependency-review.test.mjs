// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {inspectCandidateDependencies} from "../tools/dependency-review.mjs";
const manifest={name:"candidate",version:"0.1.0",dependencies:{a:"1.2.3"}};
const lock={name:manifest.name,version:manifest.version,lockfileVersion:3,packages:{"":{...manifest},"node_modules/a":{version:"1.2.3",resolved:"https://registry.npmjs.org/a/-/a-1.2.3.tgz",integrity:"sha512-"+Buffer.alloc(64).toString("base64"),license:"MIT"}}};
const inspect=(l=lock,m=manifest)=>inspectCandidateDependencies(JSON.stringify(m),JSON.stringify(l));
test("complete mechanical declarations never constitute approval",()=>{
 const r=inspect();assert.equal(r.mechanicalIntegrity,"DECLARATIONS_PRESENT");assert.equal(r.ownerDecision,"NOT_SUPPLIED");assert.equal(r.acceptance,"NOT RUN");assert.match(r.lockSha256,/^[a-f0-9]{64}$/);
});
test("rejects missing integrity, non-registry URL, range or drift and links",()=>{
 const l=structuredClone(lock);l.packages["node_modules/a"].resolved="https://registry.npmjs.org.evil.invalid/a.tgz";delete l.packages["node_modules/a"].integrity;
 l.packages["node_modules/b"]={version:"1.0.0",link:true};
 const m={...manifest,dependencies:{a:"^1.2.3"}};
 const r=inspect(l,m);assert.equal(r.mechanicalIntegrity,"INCOMPLETE");assert.deepEqual(new Set(r.findings.map(x=>x.code)),new Set(["DECLARATION_MISMATCH","DIRECT_VERSION_NOT_EXACT","MISSING_OR_UNADMITTED_TARBALL","MISSING_OR_INVALID_SHA512","UNADMITTED_PACKAGE_SHAPE"]));assert.equal(r.ownerDecision,"NOT_SUPPLIED");
});
