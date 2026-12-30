import test from 'node:test';
import assert from 'node:assert/strict';
import {createIncidentAssistant} from '../core/incident-assistance.mjs';
function fixture(){
 const lab={faults:new Set(),log:[]};let seq=0;
 const mission={lab,command(type,{bus,enabled}){
  assert.equal(type,'bus');if(enabled)lab.faults.add(bus);else lab.faults.delete(bus);
  lab.log.push({seq:++seq,timeMs:seq*100,kind:'fault',bus,enabled});
 }};
 mission.command('bus',{bus:'CAN',enabled:true});
 lab.log.push({seq:++seq,timeMs:seq*100,kind:'frame',bus:'CAN',action:'DROP'});
 return mission;
}
test('advice cites retained observations and identifies synthetic scope',async()=>{
 const a=createIncidentAssistant(),m=fixture(),r=await a.inspect(m);
 assert.equal(r.origin,'SYNTHETIC_BEHAVIOURAL');assert.equal(r.classification,'UNVERIFIED_ASSISTANCE');
 assert.deepEqual(r.findings[0].observations,['event:1','event:2']);
 assert.ok(r.assistant.citations.every(({id})=>r.evidence.some(e=>e.id===id)));
 assert.ok(m.lab.faults.has('CAN'));
});
test('approval is explicit, bound to mission and one-use',()=>{
 const a=createIncidentAssistant(),m=fixture(),p=a.propose(m,'CAN');
 assert.throws(()=>a.approve(m,p,false));assert.throws(()=>a.approve(fixture(),p,true));
 a.approve(m,p,true);assert.ok(!m.lab.faults.has('CAN'));assert.throws(()=>a.approve(m,p,true));
});
test('changed or reset fault evidence invalidates proposals',()=>{
 const a=createIncidentAssistant(),m=fixture(),p=a.propose(m,'CAN');
 m.command('bus',{bus:'CAN',enabled:false});m.command('bus',{bus:'CAN',enabled:true});
 assert.throws(()=>a.approve(m,p,true));
 const q=a.propose(m,'CAN');m.lab.log=m.lab.log.map(r=>({...r}));
 assert.throws(()=>a.approve(m,q,true));
});
test('cancelled analysis and unsupported actions fail closed',async()=>{
 const a=createIncidentAssistant(),m=fixture(),c=new AbortController();c.abort();
 await assert.rejects(a.inspect(m,c.signal));assert.throws(()=>a.propose(m,'UNKNOWN'));
});
