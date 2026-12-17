/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFaultTree,evaluateFaultTree,faultTreeLayout} from '../diagnostics/fault-tree.mjs';

const spec=()=>({treeId:'t1',label:'Test tree',nodes:[
 {id:'root',kind:'root-cause',label:'Root cause',children:['branch-a','branch-b'],evidence:{}},
 {id:'branch-a',kind:'branch',label:'Branch A',children:['symptom-1'],evidence:{}},
 {id:'branch-b',kind:'branch',label:'Branch B',children:['symptom-2','symptom-3'],evidence:{}},
 {id:'symptom-1',kind:'symptom',label:'Symptom 1',children:[],evidence:{dtcCodes:['P01A0']}},
 {id:'symptom-2',kind:'symptom',label:'Symptom 2',children:[],evidence:{}},
 {id:'symptom-3',kind:'symptom',label:'Symptom 3',children:[],evidence:{}}
]});

test('a genuine tree validates and rejects malformed structures',()=>{
 const tree=createFaultTree(spec());
 assert.equal(tree.nodes.length,6);
 assert.equal(tree.rootId,'root');
 assert.throws(()=>createFaultTree({...spec(),nodes:spec().nodes.map(n=>n.id==='root'?{...n,children:['ghost']}:n)}),/Dangling/i);
 assert.throws(()=>createFaultTree({...spec(),nodes:[...spec().nodes,{id:'orphan',kind:'symptom',label:'Orphan',children:[],evidence:{}}]}),/exactly one root/i);
 assert.throws(()=>createFaultTree({...spec(),nodes:spec().nodes.map(n=>n.id==='branch-a'?{...n,children:['branch-b','symptom-1']}:n.id==='branch-b'?{...n,children:['branch-a','symptom-2','symptom-3']}:n)}),/cycle/i);
 assert.throws(()=>createFaultTree({...spec(),nodes:spec().nodes.map(n=>n.id==='symptom-1'?{...n,children:['symptom-2']}:n)}),/symptom cannot have children/i);
});

test('evaluation propagates observed symptoms deterministically',()=>{
 const tree=createFaultTree(spec());
 const evaluation=evaluateFaultTree(tree,{dtcCodes:['P01A0'],observedSymptoms:[],confirmedCauses:[],ruledOutCauses:[]});
 assert.equal(evaluation.states['symptom-1'],'observed');
 assert.equal(evaluation.states['symptom-2'],'unexamined');
 assert.equal(evaluation.states['branch-a'],'suspected');
 assert.equal(evaluation.states['branch-b'],'unexamined');
 // An observed descendant marks the root cause suspected, not confirmed.
 assert.equal(evaluation.states['root'],'suspected');
 const confirmed=evaluateFaultTree(tree,{dtcCodes:[],observedSymptoms:[],confirmedCauses:['root'],ruledOutCauses:[]});
 assert.equal(confirmed.states['root'],'confirmed');
 assert.equal(confirmed.states['branch-a'],'confirmed');
 const ruled=evaluateFaultTree(tree,{dtcCodes:[],observedSymptoms:[],confirmedCauses:[],ruledOutCauses:['root']});
 assert.equal(ruled.states['root'],'ruled-out');
 assert.throws(()=>evaluateFaultTree(tree,{dtcCodes:[],observedSymptoms:['root'],confirmedCauses:[],ruledOutCauses:[]}),/symptom/i);
});

test('layout exposes levels, edges and states for a view',()=>{
 const tree=createFaultTree(spec());
 const evaluation=evaluateFaultTree(tree,{dtcCodes:[],observedSymptoms:['symptom-2'],confirmedCauses:[],ruledOutCauses:[]});
 const layout=faultTreeLayout(tree,evaluation);
 assert.deepEqual(layout.levels[0],['root']);
 assert.deepEqual(layout.levels[1].sort(),['branch-a','branch-b']);
 assert.equal(layout.levels[2].length,3);
 assert.equal(layout.edges.length,5);
 const symptom=layout.nodes.find(n=>n.id==='symptom-2');
 assert.equal(symptom.state,'observed');
 assert.throws(()=>faultTreeLayout(tree,{...evaluation,treeId:'other'}),/match/i);
});