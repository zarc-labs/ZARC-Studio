/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* STUDIO-REV-000009: the native 3D twin must take its structure from the loaded
   project architecture. These tests drive the real composition-root handlers from
   studio/runtime.mjs with a fixture renderer, so they prove the DATA and TOPOLOGY
   derivation. They make no claim about rendered pixels. */
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {inspectArchitecture} from '../lab/architecture-model.mjs';
import {template,validate} from '../lab/domain.mjs';

/* The slice is the whole native twin composition root: renderer lifecycle, frame
   overlay and the open/close handlers. Same boundary the retained test uses. */
async function twinSlice(){
 const source=await readFile(new URL('../studio/runtime.mjs',import.meta.url),'utf8');
 const start=source.indexOf('let twinRenderer=null'),end=source.indexOf('function clearMeasurements(',start);
 assert.ok(start>=0&&end>start,'native twin composition root slice must exist');
 return {source,twin:source.slice(start,end)};
}

// Admitted P01 frame shape enforced by showTwin: monotone sequence, 1000 ms logical
// steps, 16-bit ADC words, binary grants and hpc_bits = front_output | rear_output << 1.
const grantFrames=n=>Array.from({length:n},(_,i)=>{
 const front_output=i%2,rear_output=i>=2?1:0,body_demand=i%3===0?1:0,power_demand=i%2===0?1:0;
 return {sequence:i+1,logical_ms:(i+1)*1000,front_adc:1000+i,rear_adc:2000+i,front_output,rear_output,body_demand,power_demand,hpc_bits:front_output|(rear_output<<1)};
});

const node=()=>({value:'1',checked:false,hidden:true,textContent:'',disabled:true,children:[],append(...kids){this.children.push(...kids)},replaceChildren(...kids){this.children=kids;this.textContent=''},after(){},contains(target){return this.children.includes(target)},querySelectorAll(){return[]},setAttribute(){},focus(){}});
const rendered=n=>[n.textContent,...n.children.map(rendered)].join(' ');

async function presentation(architecture){
 const {twin}=await twinSlice();
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 const documentStub={createElement:node,activeElement:null};
 const models=[],indications=[],notices=[];let rendererCreations=0,disposed=0;
 const makeRenderer=async()=>{rendererCreations++;return {backend:'fixture',setFlows(){},sync(p){models.push(structuredClone(p))},motion(){},setView(){},stats(){return {backend:'fixture'}},indicateNativeGrant(v){indications.push(v)},dispose(){disposed++}}};
 const api=new Function('$','document','notify','measurements','makeRenderer','inspectArchitecture','nativeArchitecture',
  twin+'\nreturn {showTwin,renderTwin,clearTwin,structure:()=>twinStructure};')(
  $,documentStub,()=>{},[],makeRenderer,inspectArchitecture,()=>architecture.current===null?null:structuredClone(architecture.current));
 return {$,api,models,indications,architecture,opened:()=>rendererCreations,disposed:()=>disposed};
}

const ecuSet=model=>model.ecus.map(e=>[e.id,e.xyz.join(','),String(e.enabled)].join('|'));
const linkSet=model=>model.links.map(l=>[l.kind,l.from,l.to].join('|'));

test('two differing loaded project architectures render two distinct twin topologies',async()=>{
 const distributed=template('EV','distributed'),centralized=template('Hybrid','centralized');
 validate(distributed);validate(centralized);
 const first=await presentation({current:distributed}),second=await presentation({current:centralized});
 for(const h of [first,second]){h.api.showTwin(grantFrames(2));assert.equal(h.$('nativeTwinOpen').disabled,false,'a loaded architecture admits the 3D view');await h.$('nativeTwinOpen').onclick();}
 const a=first.models[0],b=second.models[0];
 assert.ok(a&&b,'both architectures reached the renderer');
 // ECU identity differs per project, so a constant could not have produced both.
 assert.deepEqual(ecuSet(a).slice(0,1),['ecu-0|-1.6,0.6,-0.6|true']);
 assert.deepEqual(ecuSet(b),['ecu-0|0,0.6,-0.6|true']);
 assert.notDeepEqual(a.ecus.map(e=>e.id),b.ecus.map(e=>e.id));
 assert.notDeepEqual(linkSet(a),linkSet(b));
 assert.equal(a.links.length,5);assert.equal(b.links.length,0);
 assert.notEqual(a.kind,b.kind);assert.equal(a.kind,'EV');assert.equal(b.kind,'Hybrid');
 // Services come from the project instead of the former empty array.
 assert.ok(a.services.length>0&&b.services.length>0);
 assert.deepEqual([...new Set(a.services.map(s=>s.ecu))].sort(),a.ecus.map(e=>e.id).sort());
 assert.equal(b.services.length,6);assert.ok(b.services.every(s=>s.ecu==='ecu-0'));
 assert.match(rendered(first.$('nativeTwinValues')),/3D structure from loaded project EV virtual reference · distributed · 6 ECUs, 5 declared links/);
 assert.match(rendered(second.$('nativeTwinValues')),/3D structure from loaded project Hybrid virtual reference · centralized · 1 ECUs, 0 declared links/);
});

test('twin structure re-derives when the loaded project changes under an open renderer',async()=>{
 const architecture={current:template('EV','zonal')};
 const h=await presentation(architecture);
 h.api.showTwin(grantFrames(1));await h.$('nativeTwinOpen').onclick();
 const before=h.models.at(-1);
 assert.deepEqual(before.ecus.map(e=>e.id),['ecu-0','ecu-1','ecu-2']);
 architecture.current=template('EV','distributed');
 h.$('nativeTwinFrame').value='1';h.api.renderTwin();
 const after=h.models.at(-1);
 assert.notEqual(JSON.stringify(ecuSet(before)),JSON.stringify(ecuSet(after)),'stale demo-like structure must not survive a project change');
 assert.deepEqual(after.ecus.map(e=>e.id),['ecu-0','ecu-1','ecu-2','ecu-3','ecu-4','ecu-5']);
 assert.deepEqual(linkSet(after),['network|ecu-0|ecu-1','network|ecu-0|ecu-2','network|ecu-0|ecu-3','network|ecu-0|ecu-4','network|ecu-0|ecu-5']);
 assert.equal(h.opened(),1,'the existing renderer is reused, not rebuilt with a constant');
});

test('no fixed ECU, coordinate or link literal remains in the twin composition root',async()=>{
 const {twin}=await twinSlice();
 assert.doesNotMatch(twin,/id:\s*'(?:front|rear|body|power|hpc)'/,'no hardcoded ECU identity');
 assert.doesNotMatch(twin,/xyz:/,'no hardcoded ECU coordinate');
 assert.doesNotMatch(twin,/\{\s*from:\s*'/,'no hardcoded declared link');
 assert.doesNotMatch(twin,/services:\s*\[\s*\]/,'services are never an empty demo array');
 assert.doesNotMatch(twin,/kind:\s*'EV'/,'vehicle kind is not pinned to the demo value');
 assert.doesNotMatch(twin,/1\.35|-1\.35|1\.05|\.72/,'the five demo anchor coordinates are gone');
 assert.match(twin,/inspectArchitecture\(snapshot\)/,'structure comes from the loaded project inspection');
 // An id set no literal could contain still reaches the renderer unchanged.
 const exotic={version:1,name:'Exotic rig',kind:'ICE',architecture:'hybrid',parameters:{mass:1450,drag:.34,traction:3.2},
  ecus:[{id:'node-q7',name:'Node Q7',xyz:[3.5,-1.25,0.75],cpu:8,cost:10,enabled:false,capabilities:['simulation']},
   {id:'relay_b',name:'Relay B',xyz:[-4.25,2.1,-3.4],cpu:8,cost:10,enabled:true,capabilities:['simulation']}],
  services:[{id:'telemetry',name:'Telemetry',signal:'link',unit:'1',cpu:2,ecu:'relay_b',version:'1.0.0',requires:[]}],
  links:[{from:'node-q7',to:'relay_b',kind:'power'}],packages:[]};
 validate(exotic);
 const h=await presentation({current:exotic});
 h.api.showTwin(grantFrames(1));await h.$('nativeTwinOpen').onclick();
 assert.deepEqual(ecuSet(h.models[0]),['node-q7|3.5,-1.25,0.75|false','relay_b|-4.25,2.1,-3.4|true']);
 assert.deepEqual(linkSet(h.models[0]),['power|node-q7|relay_b']);
 assert.equal(h.models[0].kind,'ICE');
 assert.deepEqual(h.models[0].services.map(s=>[s.id,s.ecu]),[['telemetry','relay_b']]);
});

test('a twin with no loaded project architecture stays closed and states the absence',async()=>{
 const h=await presentation({current:null});
 h.api.showTwin(grantFrames(2));
 assert.equal(h.$('nativeTwinPanel').hidden,false,'admitted frame values still display');
 assert.match(rendered(h.$('nativeTwinValues')),/Grant 2 \/ 2/);
 assert.equal(h.$('nativeTwinOpen').disabled,true,'no architecture means no 3D view');
 await h.$('nativeTwinOpen').onclick();
 assert.deepEqual(h.models,[],'no topology is synced without a loaded project');
 assert.equal(h.opened(),0,'no renderer is created without a loaded project');
 assert.match(rendered(h.$('nativeTwinValues')),/3D structure UNAVAILABLE — no project architecture is loaded/);
 assert.doesNotMatch(h.api.structure(),/3D structure from loaded project/);
 // A retained renderer is closed rather than left showing the previous structure.
 const open=await presentation({current:template('EV','zonal')});
 open.api.showTwin(grantFrames(1));await open.$('nativeTwinOpen').onclick();
 assert.equal(open.opened(),1);
 open.architecture.current=null;open.api.renderTwin();
 assert.equal(open.disposed(),1,'the stale renderer is released');
 assert.equal(open.$('nativeTwinCanvas').hidden,true);
 assert.equal(open.$('nativeTwinOpen').disabled,true);
});

test('an inadmissible project architecture is refused explicitly, never replaced by demo data',async()=>{
 const broken={version:1,name:'Broken',kind:'hovercraft',architecture:'zonal',parameters:{mass:1850,drag:.29,traction:4.1},
  ecus:[],services:[],links:[],packages:[]};
 assert.throws(()=>validate(broken));
 const h=await presentation({current:broken});
 h.api.showTwin(grantFrames(1));
 assert.equal(h.$('nativeTwinOpen').disabled,true);
 await h.$('nativeTwinOpen').onclick();
 assert.deepEqual(h.models,[]);assert.equal(h.opened(),0);
 assert.match(rendered(h.$('nativeTwinValues')),/3D structure UNAVAILABLE — the loaded project architecture is not admissible/);
});

test('grant indication follows project ECU identity instead of coinciding with the demo ids',async()=>{
 // The admitted renderer maps five binary grants onto five markers, so the overlay
 // is only attempted when the loaded architecture declares exactly the P01 roles.
 const roles={version:1,name:'Role shaped rig',kind:'EV',architecture:'domain',parameters:{mass:1850,drag:.29,traction:4.1},
  ecus:['front','rear','body','power','hpc'].map((id,i)=>({id,name:id+' role',xyz:[i-2,.5+i*.25,-i],cpu:10,cost:5,enabled:true,capabilities:['simulation']})),
  services:[{id:'motion',name:'Motion',signal:'speed',unit:'m/s',cpu:1,ecu:'front',version:'1.0.0',requires:[]}],
  links:[{from:'front',to:'hpc',kind:'network'}],packages:[]};
 validate(roles);
 const matched=await presentation({current:roles});
 matched.api.showTwin(grantFrames(1));await matched.$('nativeTwinOpen').onclick();
 assert.deepEqual(ecuSet(matched.models[0]),['body|0,1,-2|true','front|-2,0.5,0|true','hpc|2,1.5,-4|true','power|1,1.25,-3|true','rear|-1,0.75,-1|true']);
 assert.equal(matched.indications.length,1,'the role-shaped project admits the indication');
 assert.deepEqual(matched.indications[0],{front:0,rear:0,body:1,power:1,hpc:0});
 assert.doesNotMatch(rendered(matched.$('nativeTwinValues')),/Application-grant indication UNAVAILABLE/);

 // Same frame values, different architecture: the indication is reported unavailable
 // instead of being forced onto unrelated markers or resurrecting the demo model.
 const other=await presentation({current:template('EV','distributed')});
 other.api.showTwin(grantFrames(1));await other.$('nativeTwinOpen').onclick();
 assert.equal(other.models.length>=1,true);
 assert.deepEqual(other.indications,[],'a non-role architecture is never handed role grants');
 assert.match(rendered(other.$('nativeTwinValues')),/Application-grant indication UNAVAILABLE/);
 assert.match(rendered(other.$('nativeTwinValues')),/Front ADC \/ output/,'retained frame values stay displayed');
 assert.deepEqual(other.models[0].ecus.map(e=>e.id),['ecu-0','ecu-1','ecu-2','ecu-3','ecu-4','ecu-5']);
});
