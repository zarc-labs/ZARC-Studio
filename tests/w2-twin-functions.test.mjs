// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN §11 — interactive functions (studio.twin-functions/1).
// Every function declares its owning model or is visibly UNCONNECTED;
// actuation of an UNCONNECTED function is refused, never faked.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FUNCTION_SCHEMA,MAX_FUNCTION_BYTES,CONNECTION_KINDS,functionCatalog,functionDefinition,createFunctionRuntime,parseFunctionSnapshot} from '../lab/twin-functions.mjs';
import {instantiateComponents} from '../lab/twin-components.mjs';
import {classBaseline} from '../lab/twin-vehicle-classes.mjs';

const ev=()=>{const parameters=classBaseline('electric-vehicle');const components=instantiateComponents(parameters);return {parameters,components,runtime:createFunctionRuntime(parameters,components)};};

test('the catalog covers exactly the 22 mission functions with unique S11 references',()=>{
 assert.equal(FUNCTION_SCHEMA,'studio.twin-functions/1');
 const catalog=functionCatalog();
 assert.equal(catalog.length,22);
 const refs=catalog.map(f=>f.missionRef);
 assert.equal(new Set(refs).size,22);
 for(let i=1;i<=22;i++)assert.ok(refs.includes('S11-'+String(i).padStart(2,'0')));
 assert.equal(functionDefinition('steering').id,'steering');
 assert.throws(()=>functionDefinition('no-such-function'));
});
test('connection honesty: every function declares an owning model or contract',()=>{
 for(const kind of CONNECTION_KINDS)assert.ok(typeof kind==='string');
 const unconnected=functionCatalog().filter(f=>f.connection==='UNCONNECTED');
 // S11-10/S11-18 closed: suspension and climate now declare owning models.
 assert.deepEqual(unconnected.map(f=>f.id).sort(),[]);
 for(const f of functionCatalog())assert.ok(typeof f.owningModel==='string'&&f.owningModel.length>0,f.id+' must declare an owning model');
});
test('suspension and climate actuate against their owning models with published-limit validation',()=>{
 const {runtime,components}=ev();
 runtime.actuate('suspension','set-mode',{mode:'sport'});
 assert.equal(runtime.function('suspension').state,'sport');
 runtime.actuate('suspension','set-ride-height',{offsetM:0.02});
 assert.equal(runtime.function('suspension').values.rideHeightOffsetM,0.02);
 assert.throws(()=>runtime.actuate('suspension','set-mode',{mode:'racing'}));
 assert.throws(()=>runtime.actuate('suspension','set-ride-height',{offsetM:1}));
 const suspension=components.document().components.find(c=>c.kind==='suspension');
 assert.equal(components.component(suspension.id).liveState.values.dampingMode,'sport');
 runtime.actuate('climate','enable');
 runtime.actuate('climate','set-setpoint',{setpointC:22.5});
 runtime.actuate('climate','set-blower',{blowerPct:60});
 assert.equal(runtime.function('climate').state,'auto');
 assert.equal(runtime.function('climate').values.setpointC,22.5);
 runtime.actuate('climate','disable');
 assert.throws(()=>runtime.actuate('climate','set-setpoint',{setpointC:22}));
 assert.throws(()=>runtime.actuate('climate','set-blower',{blowerPct:140}));
 const thermal=components.document().components.find(c=>c.kind==='thermal-management');
 assert.equal(components.component(thermal.id).liveState.values.powered,false);
});
test('doors, gear selection and steering honour interlocks',()=>{
 const {runtime,components}=ev();
 // locked doors refuse to open; the lock is part of the declared state machine
 runtime.actuate('doors','lock');
 assert.throws(()=>runtime.actuate('doors','open'),/locked/);
 runtime.actuate('doors','unlock');
 runtime.actuate('doors','open');
 assert.equal(runtime.function('doors').state,'open');
 const door=components.document().components.find(c=>c.kind==='door');
 assert.equal(components.component(door.id).liveState.values.open,true);
 // reverse gear is refused while the vehicle moves
 assert.throws(()=>runtime.actuate('gear-selection','select',{gear:'R'},{speedMps:5}),/stationary/);
 runtime.actuate('gear-selection','select',{gear:'R'});
 assert.equal(runtime.function('gear-selection').state,'R');
 // steering respects the declared maximum angle envelope
 assert.throws(()=>runtime.actuate('steering','set-angle',{angleDeg:9999}),/steering envelope/);
 const maxAngle=classBaseline('electric-vehicle').parameter('parameters/steering/maxAngleDeg').value;
 runtime.actuate('steering','set-angle',{angleDeg:maxAngle});
 assert.equal(runtime.function('steering').values.angleDeg,maxAngle);
 runtime.actuate('steering','center');
 assert.equal(runtime.function('steering').values.angleDeg,0);
});
test('wheel rotation advances from distance through the derived wheel radius',()=>{
 const {runtime,parameters,components}=ev();
 const radius=parameters.derived().wheelRadiusM.value;
 runtime.actuate('wheel-rotation','advance',{distanceM:10});
 const rotation=runtime.function('wheel-rotation').values.rotationDeg;
 const expected=(10/radius*180/Math.PI)%360;
 assert.ok(Math.abs(rotation-expected)<1e-6);
 const wheel=components.byKind('wheel')[0];
 assert.equal(components.component(wheel.id).liveState.values.rotationDeg,rotation);
});
test('charging walks its state machine and drives the charging-port live state',()=>{
 const {runtime,components}=ev();
 const port=components.byKind('charging-port')[0];
 assert.equal(runtime.function('charging').state,runtime.function('charging').initial);
 runtime.actuate('charging','plug-in');
 assert.equal(components.component(port.id).liveState.values.connected,true);
 runtime.actuate('charging','start-charging');
 assert.equal(runtime.function('charging').state,'charging');
 assert.equal(components.component(port.id).liveState.values.charging,true);
 runtime.actuate('charging','charging-complete');
 assert.notEqual(runtime.function('charging').state,'charging');
 assert.throws(()=>runtime.actuate('charging','start-charging'));
});
test('battery state, drive modes, cluster and infotainment accept validated payloads only',()=>{
 const {runtime}=ev();
 runtime.actuate('battery-state','set-soc',{socPct:62.5});
 assert.equal(runtime.function('battery-state').values.socPct,62.5);
 assert.throws(()=>runtime.actuate('battery-state','set-soc',{socPct:150}));
 runtime.actuate('drive-modes','select',{mode:'sport'});
 assert.equal(runtime.function('drive-modes').state,'sport');
 assert.throws(()=>runtime.actuate('drive-modes','select',{mode:'warp'}));
 runtime.actuate('instrument-cluster','on');
 runtime.actuate('instrument-cluster','refresh',{snapshot:{speedKph:42,socPct:62.5}});
 assert.deepEqual(runtime.function('instrument-cluster').values.displayed,{speedKph:42,socPct:62.5});
 assert.throws(()=>runtime.actuate('instrument-cluster','refresh',{snapshot:{speedKph:{}}}));
 assert.throws(()=>runtime.actuate('instrument-cluster','refresh',{}));
 runtime.actuate('infotainment','set-volume',{volumePct:35});
 assert.equal(runtime.function('infotainment').values.volumePct,35);
 assert.throws(()=>runtime.actuate('infotainment','set-volume',{volumePct:-5}));
});
test('availability is per vehicle: motorcycles have no doors, ICE trucks have no charging',()=>{
 const motorcycle=createFunctionRuntime(classBaseline('motorcycle'),instantiateComponents(classBaseline('motorcycle')));
 let message=null;
 try{motorcycle.actuate('doors','open',{door:'door/front-left'});}catch(error){message=error.message;}
 assert.notEqual(message,null);
 assert.ok(message.includes('not applicable'));
 const truck=createFunctionRuntime(classBaseline('truck'),instantiateComponents(classBaseline('truck')));
 assert.throws(()=>truck.actuate('charging','plug-in'));
 assert.throws(()=>truck.actuate('battery-state','set-soc',{socPct:50}));
 // suspension and climate are connected on every class; unknown events are refused
 assert.throws(()=>motorcycle.actuate('suspension','set-stiffness',{stiffness:2}),/suspension events/);
});
test('snapshots round-trip, restore state and re-verify by exact re-serialization',()=>{
 const parameters=classBaseline('electric-vehicle');
 const components=instantiateComponents(parameters);
 const runtime=createFunctionRuntime(parameters,components);
 runtime.actuate('doors','open',{door:components.document().components.find(c=>c.kind==='door').id});
 runtime.actuate('battery-state','set-soc',{socPct:48});
 runtime.actuate('steering','set-angle',{angleDeg:12});
 const text=JSON.stringify(runtime.snapshot());
 assert.ok(new TextEncoder().encode(text).length<=MAX_FUNCTION_BYTES);
 const restored=parseFunctionSnapshot(text,parameters,components);
 assert.equal(JSON.stringify(restored.snapshot),text);
 assert.equal(restored.runtime.function('battery-state').values.socPct,48);
 assert.throws(()=>parseFunctionSnapshot(text.replace('"battery-state"','"no-such-function"'),parameters,components));
 assert.throws(()=>parseFunctionSnapshot('{"schema":"studio.other/1"}',parameters,components));
});