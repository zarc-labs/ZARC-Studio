// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {newDraft,changeDraft,exportDraftCSV,importDraftCSV} from "../../requirements/draft-model.mjs";
import {buildDraftAnalysis} from "../src/draft-analysis.mjs";
const root={id:"PRQ-ROOT",kind:"system",statement:"System behavior",acceptance:"Tested condition",parent:null,links:[{kind:"test",target:"test-one"}]};
const child={id:"PRQ-CHILD",kind:"software",statement:"Software behavior",acceptance:"Validated separately",parent:"PRQ-ROOT",links:[{kind:"depends",target:"PRQ-ROOT"},{kind:"allocation",target:"controller"}]};
test("project draft matrix filters gaps and exposes impact without promoting evidence",()=>{
 let draft=changeDraft(newDraft(),{type:"add",record:root});draft=changeDraft(draft,{type:"add",record:child});
 const analysis=buildDraftAnalysis(draft,null,{gap:"NO_TEST"},"PRQ-ROOT",1);
 assert.equal(analysis.acceptance,"NOT RUN");
 assert.deepEqual(analysis.trace.rows.map(r=>r.id),["PRQ-CHILD"]);
 assert.deepEqual(analysis.impact.affected,["PRQ-CHILD"]);
 assert.deepEqual(analysis.comparison.added,["PRQ-CHILD"]);
 assert.equal(analysis.report.withoutEvidence.length,2);
});
test("canonical CSV exchange roundtrips declarations, not documentary history",()=>{
 let draft=changeDraft(newDraft(),{type:"add",record:root});draft=changeDraft(draft,{type:"add",record:child});
 const imported=importDraftCSV(exportDraftCSV(draft));
 assert.deepEqual(imported.records,draft.records);assert.equal(imported.revision,0);assert.deepEqual(imported.history,[]);
});
