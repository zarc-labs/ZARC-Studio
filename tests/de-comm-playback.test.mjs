/* SPDX-License-Identifier: MIT */
/* W5 closure (mission §28, S28-15): trace playback / timeline engine re-feeding
   parsed ASC and SocketCAN PCAP traces to a simulation consumer at scheduled
   rates. Deterministic logical-time replay; no physical bus-timing claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlaybackEngine,PLAYBACK_LIMITS} from '../lab/comm-playback.mjs';
import {writePcap,PCAP_LINK_TYPES} from '../lab/comm-pcap.mjs';
import {SimulationEngine,replayScenario} from '../lab/simulation-engine.mjs';

const ASC_CONTENT=[
  'date Mon Jan  1 00:00:00.000 pm',
  'base  0.000000',
  '  0.002  456   4   01 02 03 04',
  '  0.001  123   8   11 22 33 44 55 66 77',
  '  0.001  789   2   ab cd',
].join('\n')+'\n';

const LIN_CONTENT='  0.001 lin 42 8 01 02 03 04 05 06 07 08\n  0.003 lin 43 2 0a 0b\n';

function socketcanPcapBytes(){
  const frame=(id,ts,data)=>{
    const payload=new Uint8Array(16);
    const view=new DataView(payload.buffer);
    view.setUint32(0,id,true);
    view.setUint8(4,data.length);
    data.forEach((b,i)=>{payload[8+i]=b;});
    return {timestamp:ts,data:Array.from(payload)};
  };
  return new Uint8Array(writePcap({packets:[frame(0x123,0.002,[1,2]),frame(0x100,0.001,[9])],linkType:PCAP_LINK_TYPES.CAN}).bytes);
}

test('ASC playback schedules frames in time order and replays deterministically',()=>{
  const engine=createPlaybackEngine({kind:'asc',protocol:'can',content:ASC_CONTENT});
  assert.equal(engine.sourceKind,'asc');
  assert.equal(engine.frameCount,3);
  const schedule=engine.schedule({tickUs:1000});
  assert.equal(schedule.durationUs,2000);
  // The 0.001 s frames share one tick; parse order (index) breaks the tie.
  const first=schedule.ticks[0];
  assert.equal(first.tick,1);
  assert.equal(first.atUs,1000);
  const received=[];
  const run=engine.play({tickUs:1000,sink:({frame,atUs})=>received.push({id:frame.id,atUs,index:frame.index})});
  assert.equal(run.delivered,3);
  assert.deepEqual(received.map(r=>r.id),[0x123,0x789,0x456]);
  assert.deepEqual(received.map(r=>r.atUs),[1000,1000,2000]);
  const again=[];
  engine.play({tickUs:1000,sink:({frame})=>again.push(frame.index)});
  assert.equal(run.orderDigest,again.join(','));
  assert.equal(run.basis,'simulated');
});

test('LIN traces and SocketCAN PCAP sources play through the same engine',()=>{
  const lin=createPlaybackEngine({kind:'asc',protocol:'lin',content:LIN_CONTENT});
  assert.equal(lin.frameCount,2);
  let count=0;
  const run=lin.play({tickUs:1000,sink:()=>{count++;}});
  assert.equal(run.delivered,2);
  assert.equal(count,2);
  const pcap=createPlaybackEngine({kind:'pcap',bytes:socketcanPcapBytes()});
  assert.equal(pcap.frameCount,2);
  const ids=[];
  pcap.play({tickUs:1000,sink:({frame})=>ids.push(frame.id)});
  assert.deepEqual(ids,[256,291]); // 0x100 then 0x123 by time order
});

test('engine inputs feed the simulation engine through replayScenario',()=>{
  const engine=createPlaybackEngine({kind:'asc',protocol:'can',content:ASC_CONTENT});
  const inputs=engine.engineInputs();
  assert.equal(inputs.length,3);
  const seen=[];
  const provider={
    initialize(){},reset(){seen.length=0;},
    step(_dtMs,input){seen.push(input.playback.id);},
    snapshot(){return {ok:true};},close(){},
  };
  const sim=new SimulationEngine(provider,{}, {seed:1,stepMs:100});
  const result=replayScenario(sim,inputs,{captureLimit:0});
  assert.deepEqual(seen,[0x123,0x789,0x456]);
  assert.equal(result.dropped,3);
});

test('invalid playback sources and ticks are refused',()=>{
  assert.throws(()=>createPlaybackEngine({kind:'mdf'}),/Unknown playback source kind/);
  assert.throws(()=>createPlaybackEngine({kind:'frames',frames:[]}),/frame count out of bounds/);
  const engine=createPlaybackEngine({kind:'asc',protocol:'can',content:ASC_CONTENT});
  assert.throws(()=>engine.schedule({tickUs:0}),/Invalid tick interval/);
  assert.throws(()=>engine.play({tickUs:1000,sink:null}),/Playback sink required/);
  assert.ok(PLAYBACK_LIMITS.FRAMES>0);
});