// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Project} from '../lab/domain.mjs';
import {SIMotionProvider,SI_MODEL,G,WHEELBASE,MAX_STEERING} from '../lab/si-motion.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {replayScenario} from '../lab/simulation-engine.mjs';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const input={throttle:1,brake:0,steering:0,friction:1};

test('SI constant force integration, stop and mechanical work',()=>{
 const p=new Project().snapshot();p.parameters={mass:1000,drag:0,traction:2};
 const model=new SIMotionProvider();
 const a=2-.012*G;
 for(let i=0;i<10;i++)model.step(p,input);
 close(model.state.speed,a);close(model.state.position,a/2);close(model.state.x,a/2);
 close(model.state.energy,1000*2*model.state.position/3600000);
 const start=model.state.speed,position=model.state.position;
 for(let i=0;i<10;i++)model.step(p,{...input,brake:1});
 close(model.state.speed,0);close(model.state.position,position+start*start/(2*(7+.012*G)));
 close(model.state.y,0);
});
test('curvature, combined grip and speed bound',()=>{
 const p=new Project().snapshot();const m=new SIMotionProvider();
 for(let i=0;i<100;i++)m.step(p,{...input,steering:.5,friction:.2});
 const s=m.state;assert.ok(s.speed<=15&&s.position>0&&s.heading>=0&&s.y>=0);
 assert.ok(Math.abs(s.steering)<=.5+1e-10);
 const straight=new SIMotionProvider();straight.state.speed=2;
 const r=straight.step(p,{throttle:0,brake:0,steering:.5,friction:1});
 const radius=WHEELBASE/Math.tan(.5*MAX_STEERING);
 close(r.heading,r.position/radius);close(r.x,radius*Math.sin(r.heading));close(r.y,radius*(1-Math.cos(r.heading)));
});
test('selected model uses existing hardware drive gating and deterministic checkpoints',()=>{
 const e=createReferenceSimulation(new Project(),{vehicleModel:SI_MODEL});
 const inputs=Array(40).fill({...input,steering:.2});
 const a=replayScenario(e,inputs),b=replayScenario(e,inputs);
 assert.deepEqual(a,b);assert.equal(a.final.model.metadata.vehicleModel,SI_MODEL);
 assert.equal(a.final.model.vehicle.timeMs,4000);assert.ok(a.final.model.vehicle.x>0);
 const checkpoint=e.checkpoint();
 const legacy=createReferenceSimulation();
 assert.throws(()=>legacy.restore(checkpoint));
 const same=createReferenceSimulation(new Project(),{vehicleModel:SI_MODEL});
 const restored=same.restore(checkpoint);
 assert.deepEqual(restored.model,a.final.model);
 e.reset();e.start();
 const blocked=e.step({...input,powerEnabled:0});
 assert.equal(blocked.model.vehicle.speed,0);
 assert.throws(()=>createReferenceSimulation(new Project(),{vehicleModel:'unknown'}));
 assert.throws(()=>createReferenceSimulation(new Project(),{vehicleModel:SI_MODEL,hardware:{initial:{speed:16}}}));
});
