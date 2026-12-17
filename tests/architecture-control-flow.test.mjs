/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* AST-013 tests: control-flow diagrams are deterministic projections of declared
   virtual architecture analysis data. Topology reports yield service nodes and
   dependency edges with fork/join branches and (by admission) no loops;
   software-architecture state machines yield state nodes with real branches and
   loops. Every projection is repeatable and refuses unsupported sources. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../lab/project.mjs';
import {inspectArchitecture} from '../lab/architecture-model.mjs';
import {createSoftwareArchitecture} from '../lab/w3-swa-model.mjs';
import {template} from '../lab/domain.mjs';
import {controlFlowDiagram,renderControlFlowText,renderControlFlowMermaid,renderControlFlowSvg} from '../lab/architecture-control-flow.mjs';

const topology=()=>inspectArchitecture(createProject({name:'CFG fixture',kind:'EV',architecture:'zonal'}));
const swa=()=>createSoftwareArchitecture({
 name:'fixture sw architecture',
 dataTypes:[{id:'t.speed',kind:'primitive',type:'float32'}],
 interfaces:[],
 components:[{id:'c.driver',role:'component',provided:[],required:[],dependsOn:[]}],
 applications:[{id:'a.app',components:['c.driver'],requires:[]}],
 executionContexts:[{id:'ctx.main',policy:'fixed-period'}],
 scheduling:[{id:'task.a',contextId:'ctx.main',periodMs:10,budgetMs:2}],
 deployment:[{contextId:'ctx.main',hostId:'ecu-0'}],
 stateMachines:[{id:'sm1',componentId:'c.driver',initial:'idle',states:['idle','run','halt'],events:['go','stop'],
  transitions:[{from:'idle',event:'go',to:'run'},{from:'run',event:'go',to:'run'},{from:'run',event:'stop',to:'halt'},{from:'halt',event:'go',to:'run'}]}],
 lifecycle:{states:['init','run','stop'],initial:'init',transitions:[{from:'init',to:'run',trigger:'start'},{from:'run',to:'stop',trigger:'halt'},{from:'stop',to:'run',trigger:'resume'}]}
},template('EV','zonal'));

test('a topology report projects service nodes, dependency edges and fork/join branches',()=>{
 const report=topology();
 const diagram=controlFlowDiagram(report);
 assert.equal(diagram.schema,'zarc-studio.control-flow-diagram/1');
 assert.equal(diagram.source,'topology');
 assert.equal(diagram.scope,'declared-virtual-topology');
 assert.equal(diagram.nodes.length,report.services.length);
 assert.equal(diagram.edges.length,report.dependencies.length);
 assert.ok(diagram.edges.every(e=>e.kind==='dependency'&&e.label==='requires'));
 const forks=diagram.branches.filter(b=>b.kind==='fork'),joins=diagram.branches.filter(b=>b.kind==='join');
 assert.ok(forks.length+joins.length>0);
 assert.deepEqual(diagram.loops,[]);
 assert.ok(diagram.limitations.some(l=>l.includes('acyclic')));
 assert.deepEqual(controlFlowDiagram(report),diagram);
});

test('a software architecture projects state nodes with real branches and loops',()=>{
 const architecture=swa();
 const diagram=controlFlowDiagram(architecture);
 assert.equal(diagram.source,'state-machines');
 assert.equal(diagram.scope,'declared-virtual-analysis');
 assert.equal(diagram.nodes.length,6);
 assert.ok(diagram.nodes.some(n=>n.id==='sm1/idle'&&n.initial));
 assert.ok(diagram.nodes.some(n=>n.id==='lifecycle/init'&&n.initial));
 assert.equal(diagram.edges.length,7);
 assert.ok(diagram.edges.some(e=>e.role==='loop'&&e.from==='sm1/run'&&e.to==='sm1/run'));
 assert.ok(diagram.branches.some(b=>b.node==='sm1/run'&&b.degree===2));
 assert.ok(diagram.loops.length>=2);
 assert.ok(diagram.loops.some(l=>l.kind==='self'));
 assert.deepEqual(controlFlowDiagram(architecture),diagram);
});

test('all three projections are deterministic and well formed',()=>{
 const diagram=controlFlowDiagram(swa());
 const text=renderControlFlowText(diagram),mermaid=renderControlFlowMermaid(diagram),svg=renderControlFlowSvg(diagram);
 assert.equal(text,renderControlFlowText(controlFlowDiagram(swa())));
 assert.equal(mermaid,renderControlFlowMermaid(controlFlowDiagram(swa())));
 assert.equal(svg,renderControlFlowSvg(controlFlowDiagram(swa())));
 assert.ok(text.startsWith('control-flow diagram (source: state-machines'));
 assert.ok(mermaid.startsWith('flowchart TD'));
 assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
 assert.ok(svg.endsWith('</svg>'));
 assert.ok(!/[<>]/.test(renderControlFlowText(diagram).replaceAll('->','')));
});

test('unsupported sources, malformed shapes and non-diagrams are refused',()=>{
 for(const value of [null,'x',[],{}, {schema:2}, {schema:'zarc-studio.sw-architecture/1'}]){
  assert.throws(()=>controlFlowDiagram(value),/Unsupported control-flow source/);
 }
 assert.throws(()=>controlFlowDiagram({schema:'zarc-studio.sw-architecture/1',stateMachines:'no'}),/Unsupported control-flow source/);
 assert.throws(()=>controlFlowDiagram({schema:1,scope:'declared-virtual-topology',ecus:[],services:[],links:[],dependencies:'no'}),/Unsupported control-flow source/);
 for(const render of [renderControlFlowText,renderControlFlowMermaid,renderControlFlowSvg]){
  assert.throws(()=>render(null),/Not a control-flow diagram/);
  assert.throws(()=>render({schema:'x'}),/Not a control-flow diagram/);
 }
});