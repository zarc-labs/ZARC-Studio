/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Tests for the virtual FlexRay cluster simulator (lab/comm-flexray.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFlexRayCluster,FLEXRAY_LIMITS,FLEXRAY_NODE_STATES,FLEXRAY_VIOLATION_MODEL} from '../lab/comm-flexray.mjs';
import {BASIS,ISOLATION} from '../lab/comm-bus.mjs';

const baseConfig=()=>({channel:'flexray-0',cycleTimeUs:5000,minislotUs:50,staticSlots:4,staticSlotPayloadBytes:8,
 dynamicSlotsPerNode:2,nodes:['n1','n2'],staticAssignments:[{nodeId:'n1',slot:0},{nodeId:'n2',slot:2}]});

test('flexray: cluster declaration is bounded and deterministic',()=>{
 const cluster=createFlexRayCluster(baseConfig());
 assert.equal(cluster.minislotCount,100);
 assert.equal(cluster.currentCycle(),0);
 const cycle=cluster.runCycle({dynamicTransmissions:[{nodeId:'n1',minislot:10,bytes:[1,2]},{nodeId:'n2',minislot:11,bytes:[3]}]});
 assert.equal(cycle.cycle,0);
 assert.equal(cycle.frames.length,4); // two assigned static slots + two dynamic
 assert.equal(cycle.refused.length,0);
 assert.equal(cycle.startNs,0);
 assert.equal(cycle.endNs,5_000_000);
 const staticFrame=cycle.frames.find(f=>f.segment==='static'&&f.nodeId==='n1');
 assert.equal(staticFrame.minislot,0);
 assert.equal(staticFrame.startNs,0);
 assert.equal(staticFrame.payload.length,8);
 assert.equal(staticFrame.measurementBasis,BASIS);
 assert.equal(staticFrame.isolation,ISOLATION);
 assert.equal(cluster.currentCycle(),1);
 // Reproduction: identical inputs produce identical logs.
 const again=createFlexRayCluster(baseConfig());
 assert.deepEqual(again.runCycle({dynamicTransmissions:[{nodeId:'n1',minislot:10,bytes:[1,2]},{nodeId:'n2',minislot:11,bytes:[3]}]}).frames,
  createFlexRayCluster(baseConfig()).runCycle({dynamicTransmissions:[{nodeId:'n1',minislot:10,bytes:[1,2]},{nodeId:'n2',minislot:11,bytes:[3]}]}).frames);
});

test('flexray: unassigned static slot is refused and recorded as a violation',()=>{
 const cluster=createFlexRayCluster(baseConfig());
 assert.throws(()=>cluster.transmitStatic({nodeId:'n1',slot:1,bytes:new Array(8).fill(0)}),/not assigned to slot 1/);
 assert.equal(cluster.frames().length,0);
 assert.equal(cluster.violations().length,1);
 assert.equal(cluster.violations()[0].kind,'static-assignment-mismatch');
});

test('flexray: repeated violations passivate the node and recovery is declared',()=>{
 const cluster=createFlexRayCluster(baseConfig());
 for(let i=0;i<FLEXRAY_VIOLATION_MODEL.passiveThreshold;i+=1){
  assert.throws(()=>cluster.transmitStatic({nodeId:'n1',slot:3,bytes:new Array(8).fill(0)}),/not assigned/);
 }
 assert.equal(cluster.nodeState('n1').state,'passive');
 assert.throws(()=>cluster.transmitStatic({nodeId:'n1',slot:0,bytes:new Array(8).fill(0)}),/passive/);
 assert.throws(()=>cluster.recoverNode({nodeId:'n1',atCycle:-1}),/precedes passivation/);
 const recovery=cluster.recoverNode({nodeId:'n1',atCycle:cluster.currentCycle()});
 assert.equal(recovery.nodeId,'n1');
 assert.equal(cluster.nodeState('n1').state,'active');
 assert.equal(cluster.nodeState('n1').violationCount,0);
 assert.throws(()=>cluster.recoverNode({nodeId:'n2',atCycle:0}),/not passive/);
 // Recovery of an already-active node is refused with a stated reason.
 assert.throws(()=>cluster.recoverNode({nodeId:'n1',atCycle:0}),/not passive/);
});

test('flexray: dynamic segment limits are enforced fail-closed',()=>{
 const cluster=createFlexRayCluster({...baseConfig(),dynamicSlotsPerNode:1});
 const cycle=cluster.runCycle({dynamicTransmissions:[
  {nodeId:'n1',minislot:10,bytes:[1]},{nodeId:'n1',minislot:12,bytes:[2]}]});
 assert.equal(cycle.frames.filter(f=>f.segment==='dynamic').length,1);
 assert.equal(cycle.refused.length,1);
 assert.equal(cycle.refused[0].reason,'dynamic-limit');
 assert.equal(cluster.violations()[0].kind,'dynamic-limit');
 // Minislot inside the static segment and duplicate declarations refuse the cycle.
 const fresh=createFlexRayCluster(baseConfig());
 assert.throws(()=>fresh.runCycle({dynamicTransmissions:[{nodeId:'n1',minislot:1,bytes:[1]}]}),/dynamic segment/);
 assert.throws(()=>fresh.runCycle({dynamicTransmissions:[{nodeId:'n1',minislot:10,bytes:[1]},{nodeId:'n1',minislot:10,bytes:[2]}]}),/Duplicate/);
 assert.throws(()=>fresh.runCycle({dynamicTransmissions:[{nodeId:'n9',minislot:10,bytes:[1]}]}),/unknown node/);
 assert.throws(()=>fresh.runCycle({dynamicTransmissions:[{nodeId:'n1',minislot:10,bytes:[]}]}),/payload length/);
 assert.equal(fresh.currentCycle(),0); // refused cycles never advance
});

test('flexray: configuration refusals state their reasons',()=>{
 assert.throws(()=>createFlexRayCluster({...baseConfig(),cycleTimeUs:7}),/Cycle time/);
 assert.throws(()=>createFlexRayCluster({...baseConfig(),minislotUs:7}),/Minislot/);
 assert.throws(()=>createFlexRayCluster({...baseConfig(),staticSlots:100}),/static slot count/);
 assert.throws(()=>createFlexRayCluster({...baseConfig(),staticSlotPayloadBytes:0}),/static payload/);
 assert.throws(()=>createFlexRayCluster({...baseConfig(),nodes:['only']}),/node population/);
 assert.throws(()=>createFlexRayCluster({...baseConfig(),staticAssignments:[{nodeId:'n1',slot:0},{nodeId:'n1',slot:1}]}),/already holds/);
 assert.throws(()=>createFlexRayCluster({...baseConfig(),staticAssignments:[{nodeId:'n1',slot:0},{nodeId:'n2',slot:0}]}),/already assigned/);
 assert.throws(()=>createFlexRayCluster({...baseConfig(),staticAssignments:[{nodeId:'n1',slot:9}]}),/outside the static segment/);
 assert.ok(FLEXRAY_NODE_STATES.includes('active'));
 assert.ok(FLEXRAY_LIMITS.maxNodes>=2);
});