// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectTopology} from '../studio/live-topology.mjs';
const vehicle={timeMs:1000,mode:'RUNNING',dropped:4,ecus:[
  {id:'gateway',state:'ACTIVE',vendor:'reference',power:4},
  {id:'body',state:'ACTIVE',vendor:'alternate',power:5}
]};
const event={kind:'frame',action:'RECEIVE',source:'gateway',destination:'body',bus:'CAN',signal:'door',value:1,timeMs:900,seq:4};
test('only observed receives create modeled paths and latest values win',()=>{
  const p=projectTopology({vehicle,events:[event,{...event,seq:5,value:0},{...event,action:'DROP',signal:'bad'},
    {...event,destination:'missing'}]});
  assert.equal(p.edges.length,1);assert.equal(p.edges[0].value,0);
  assert.equal(p.edges[0].origin,'SIMULATION');assert.equal(p.nodes[1].supplier,'alternate');
});
test('replay and stale paths remain explicitly labeled',()=>{
  const p=projectTopology({vehicle,events:[event],replay:true,maxAgeMs:50,
    network:{sessionId:'session',rows:[{source:'body',event:'signal',sequence:1,receivedMs:5000}]},
    networkFresh:true,now:5000});
  assert.equal(p.edges[0].origin,'MODEL_REPLAY');assert.equal(p.edges[0].fresh,false);
  assert.equal(p.observations[0].fresh,false);
});
test('observed logs stay separate from simulated nodes and cannot create paths',()=>{
  const p=projectTopology({vehicle,events:[],now:5000,networkFresh:true,mixedFresh:true,
    network:{sessionId:'n',rows:[{source:'body',event:'signal',sequence:3,receivedMs:4999}]},
    mixed:{sessionId:'m',rows:[{source:'ZEPHYR',message:'{"event":"body-state"}',sequence:4,receivedMs:1000}]}});
  assert.equal(p.edges.length,0);assert.equal(p.nodes[1].origin,'SIMULATION');
  assert.equal(p.observations[0].origin,'VIRTUAL_HOST_PROCESS');assert.equal(p.observations[0].fresh,true);
  assert.equal(p.observations[1].origin,'COLLECTED_LOG');assert.equal(p.observations[1].fresh,false);
});
test('missing, future and disconnected observations never appear fresh',()=>{
  const p=projectTopology({vehicle,now:5000,networkFresh:false,mixedFresh:true,
    network:{rows:[{source:'body',event:'signal',receivedMs:4999}]},
    mixed:{rows:[{source:'ZEPHYR',message:'invalid',receivedMs:9000}]}});
  assert.ok(p.observations.every(o=>!o.fresh));assert.equal(p.observations[1].event,'log');
});
test('rejects invalid input and bounds path history',()=>{
  assert.throws(()=>projectTopology());assert.throws(()=>projectTopology({vehicle,maxAgeMs:-1}));
  const p=projectTopology({vehicle,events:[event,...Array.from({length:1000},()=>({kind:'energy'}))]});
  assert.equal(p.edges.length,0);
});
