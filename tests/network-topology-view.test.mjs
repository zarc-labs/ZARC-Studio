/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Network topology view over declared synthetic topologies: deterministic
// identifier ordering, gateway and isolated-node projection, and strict
// re-validation. Structural view only; no routing or physical inference.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSyntheticTopologyView,validateSyntheticTopology} from '../lab/network-observations.mjs';

const topology=()=>({schema:'zarc-studio.synthetic-topology/1',nodes:['b','a','gw','lonely'],links:[{id:'l2',members:['gw','b']},{id:'l1',members:['a','gw']}],gateways:[{node:'gw',links:['l1','l2']}]});

test('topology view projects declared structure deterministically regardless of input order',()=>{
 const first=buildSyntheticTopologyView(topology());
 const shuffled=topology();
 shuffled.nodes.reverse();
 shuffled.links.reverse();
 shuffled.links[0].members.reverse();
 assert.deepEqual(buildSyntheticTopologyView(shuffled),first);
 assert.equal(first.schema,'zarc-studio.synthetic-topology-view/1');
 assert.equal(first.nodeCount,4);
 assert.equal(first.linkCount,2);
 assert.deepEqual(first.nodes,['a','b','gw','lonely']);
 assert.deepEqual(first.links.map(l=>l.id),['l1','l2']);
 assert.deepEqual(first.adjacency.map(a=>[a.node,a.links]),[['a',['l1']],['b',['l2']],['gw',['l1','l2']],['lonely',[]]]);
 assert.deepEqual(first.gatewayNodes,['gw']);
 assert.deepEqual(first.gatewayLinks,[{node:'gw',links:['l1','l2']}]);
 assert.deepEqual(first.isolatedNodes,['lonely']);
});

test('topology view refuses undeclared structures and returns detached copies',()=>{
 const source=topology();
 const view=buildSyntheticTopologyView(source);
 view.nodes.push('injected');
 view.links[0].members.push('injected');
 assert.equal(source.nodes.length,4);
 assert.equal(source.links[0].members.length,2);
 assert.deepEqual(buildSyntheticTopologyView(source).nodes,view.nodes.slice(0,4));
 for(const bad of [
  {...source,schema:'other'},
  {...source,nodes:['a','a']},
  {...source,nodes:[]},
  {...source,links:[{id:'l1',members:['a','missing']}]},
  {...source,links:[{id:'l1',members:['a']}]},
  {...source,gateways:[{node:'lonely',links:['l1','l2']}]},
  {...source,gateways:[{node:'gw',links:['l1']}]},
  {...source,routes:[['a','b']]}
 ])assert.throws(()=>buildSyntheticTopologyView(bad));
 assert.deepEqual(validateSyntheticTopology(source),source);
});