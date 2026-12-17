/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDatasetText,buildReviewModel,compareDatasets,renderReview} from '../diagnostics/view.mjs';
const fixture=()=>({schema:'zarc-studio.synthetic-diagnostics/1',origin:'SYNTHETIC',datasetId:'example',ecus:[{id:'body',label:'<b>Body</b>',state:'UNKNOWN'}],definitions:[],faults:[{id:'f',ecu:'body',code:'unlisted',state:'UNKNOWN',freezeFrame:null}],messages:[]});
test('bounded JSON import refuses malformed, oversized and non-synthetic input',()=>{
 assert.deepEqual(parseDatasetText(JSON.stringify(fixture())),fixture());
 for(const input of ['{',' '.repeat(1000001),'é'.repeat(500001),JSON.stringify({...fixture(),origin:'LIVE'})])assert.throws(()=>parseDatasetText(input));
});
test('review model carries the offline evidence boundaries and missing data',()=>{
 const model=buildReviewModel(fixture());assert.equal(model.acceptance,'NOT RUN');assert.equal(model.session.physicalHealth,'UNKNOWN');assert.equal(model.freezeFrames[0].samples,null);assert.equal(model.faults[0].description,null);assert.equal(model.audit.length,6);
});
test('dataset comparison uses identities, reports additions, removals and changed values',()=>{
 const a=fixture(),b=fixture();b.datasetId='other';b.ecus[0].state='UNAVAILABLE';b.faults=[];b.definitions=[{code:'local',label:'Test'}];
 const result=compareDatasets(a,b);assert.deepEqual(result.changes.map(x=>[x.section,x.kind]),[['ecus','CHANGED'],['definitions','ADDED'],['faults','REMOVED']]);assert.equal(result.acceptance,'NOT RUN');assert.deepEqual(compareDatasets(a,a).changes,[]);
});
test('renderer writes labels as text and does not invent freeze frames',()=>{
 const doc={createElement(tag){return {tag,textContent:'',children:[],append(...items){this.children.push(...items);}};}};
 const root={ownerDocument:doc,replaceChildren(...nodes){this.children=nodes;}};
 renderReview(root,buildReviewModel(fixture()));
 const all=n=>[n,...(n.children??[]).flatMap(all)];const nodes=all(root);assert.ok(nodes.some(n=>n.tag==='td'&&n.textContent==='<b>Body</b>'));assert.ok(!nodes.some(n=>n.tag==='b'));assert.ok(nodes.some(n=>n.textContent==='Unavailable'));
});
