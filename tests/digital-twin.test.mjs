import test from 'node:test';
import assert from 'node:assert/strict';
import {reference,model,parse,diff,MAX_BYTES} from '../lab/digital-twin.mjs';
import {referenceAssemblyParts} from '../lab/electronic-assembly.mjs';
import {mountTwin} from '../studio/digital-twin.mjs';

const fixture=()=>({name:'Test vehicle',kind:'EV',architecture:'zonal',ecus:[{id:'a',name:'Alpha',enabled:true,cpu:20},{id:'b',name:'Beta',enabled:true,cpu:20}],services:[{id:'motion',name:'Motion',ecu:'a',version:'1',cpu:2,requires:[],signal:'speed',unit:'m/s'},{id:'drive',name:'Drive',ecu:'b',version:'1',cpu:3,requires:['motion'],signal:'torque',unit:'Nm'}],links:[{from:'a',to:'b',kind:'network'},{from:'a',to:'b',kind:'power'}]});
test('reference path reaches task and signal; source classifications never assert runtime',()=>{
 const t=reference(fixture(),'fixture','1'),task=t.search('reference software task').rows[0];
 assert.deepEqual(t.path(task.id).map(n=>n.kind),['vehicle','domain','subsystem','zone','ecu','assembly','pcb','processor','os','process','thread','task']);
 assert.equal(t.host(task.id),'a');assert.equal(task.classification,'synthetic-reference');assert.equal(task.properties.runtimeState,null);
 const signal=t.search('reference signal').rows[0];assert.equal(signal.properties.value,null);
 assert.equal(t.node('service:motion').classification,'declared-configuration');
 assert.equal(t.node('service:motion/interface').classification,'synthetic-reference');
 assert.equal(t.node('service:motion/signal').properties.unit,'m/s');
 assert.equal(t.relationships('ecu:a').some(e=>e.kind==='power'),true);
 assert.equal(t.relationships('ecu:a').some(e=>e.kind==='network'),true);
 assert.ok(t.impact(['ecu:a']).includes('service:drive'));
});
test('reject malformed hierarchy, duplicate identities and dangling or duplicate edges',()=>{
 const t=reference(fixture());for(const mutate of [
  d=>d.nodes.push(d.nodes[0]),d=>{d.nodes[1].parent='missing';},d=>{d.nodes[1].parent=d.nodes[1].id;},
  d=>{d.nodes[0].parent='ecu:a';},d=>{d.nodes[1].classification='authenticated-actual';},
  d=>{d.edges[0].to='missing';},d=>d.edges.push(d.edges[0]),d=>{d.nodes[0].properties.invalid=Infinity;},
  d=>{d.schema='studio.digital-twin/2';},d=>{d.nodes[0].links=[{kind:'evidence',id:'X'}];}
 ]){const d=t.document();mutate(d);assert.throws(()=>model(d));}
 assert.throws(()=>parse('x'.repeat(MAX_BYTES+1)));
});
test('portable import never conveys authentication; exported copies are independent',()=>{
 const t=reference(fixture(),'fixture','1'),d=t.document(),imported=parse(JSON.stringify(d));
 assert.deepEqual(imported.document(),{...d,origin:'user-supplied'});
 d.nodes[0].name='Changed';assert.equal(t.node('vehicle').name,'Test vehicle');
 const n=imported.node('vehicle');n.name='Changed again';assert.equal(imported.node('vehicle').name,'Test vehicle');
});
test('revision comparison keeps service identity after host reassignment',()=>{
 const a=reference(fixture(),'fixture','1'),p=fixture();p.services[0].ecu='b';
 const b=reference(p,'fixture','2'),result=diff(a,b);
 assert.ok(result.nodes.changed.includes('service:motion'));assert.deepEqual(result.nodes.added,[]);assert.deepEqual(result.nodes.removed,[]);
 assert.equal(b.host('service:motion'),'b');assert.throws(()=>diff(a,reference(p,'other','2')));
});
test('large admitted dataset, paginated search, and impact traversal',()=>{
 const d=reference(fixture()).document();for(let i=0;i<15000;i++)d.nodes.push({id:'extra:'+i,parent:'ecu:a',kind:'component',name:'Large sample',classification:'user-supplied',source:'test fixture',properties:{},links:[]});
 const t=model(d),page=t.search('large sample',14999,1);assert.equal(page.total,15000);assert.equal(page.rows[0].id,'extra:14999');
 assert.ok(t.impact(['ecu:a']).includes('extra:14999'));assert.throws(()=>t.search('',-1,10));
});
test('schematic assembly geometry maps every mesh to a valid stable node',()=>{
 const t=reference(fixture()),parts=referenceAssemblyParts('a');assert.ok(parts.length>30);
 assert.deepEqual(parts,referenceAssemblyParts('a'));
 for(const p of parts){assert.ok(p.size.every(n=>Number.isFinite(n)&&n>0));assert.ok(p.position.every(Number.isFinite));assert.equal(t.node(p.id).classification,'synthetic-reference');}
 assert.throws(()=>referenceAssemblyParts(''));
});
test('explorer-to-host and geometry-to-inspector selection with a minimal DOM fixture',()=>{
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.attrs={};}append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}setAttribute(k,v){this.attrs[k]=v;}}
 const saved=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const root=new Element('div'),inspector=new Element('div'),visuals=[],picked=[];let project='p1',twin;
  const walk=(e)=>[e,...e.children.flatMap(walk)],find=(e,label)=>walk(e).find(n=>n.tagName==='button'&&n.textContent===label);
  twin=mountTwin({root,inspector,pick:id=>{picked.push(id);twin.refresh(fixture(),project,1,id);},download:()=>{},guard:f=>f(),projectIdentity:()=>project,visualize:s=>visuals.push(s),openVehicle:()=>{},openTrace:()=>{}});
  twin.refresh(fixture(),project,1,'a');
  find(inspector,'Inspect reference assembly in 3D').onclick();assert.equal(visuals.at(-1).host,'a');
  twin.pickGeometry('ecu:a/assembly/pcb/processor');assert.ok(walk(inspector).some(e=>e.textContent==='Generic processor / SoC · processor'));
  find(inspector,'Explode assembly').onclick();assert.equal(visuals.at(-1).exploded,true);
  find(inspector,'Return to vehicle').onclick();assert.equal(visuals.at(-1),null);
  const search=walk(root).find(e=>e.type==='search');search.value='Beta';search.oninput();find(root,'ecu · Beta').onclick();assert.deepEqual(picked,['b']);
  twin.focusHost();twin.refresh(fixture(),project,1,'a');assert.ok(walk(inspector).some(e=>e.textContent==='Alpha · ecu'));
  twin.restore(null);project='p2';twin.refresh(fixture(),project,2,'b');assert.equal(twin.dirty(),false);
 }finally{if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});


test('large immutable hierarchy search and sibling windows preserve order and isolation',()=>{
 const d=reference(fixture()).document();
 for(let i=0;i<15000;i++)d.nodes.push({id:'extra:'+i,parent:'ecu:a',kind:'component',name:i%2?'Sample power':'Sample motion',classification:'user-supplied',source:'fixture',properties:{},links:[]});
 const t=model(d),ids=t.children('ecu:a');
 for(const offset of [0,100,1000,14999,20000]){
  const page=t.childrenPage('ecu:a',offset,100);
  assert.equal(page.total,ids.length);
  assert.deepEqual(page.rows,ids.slice(offset,offset+100).map(id=>t.node(id)));
 }
 const q='sample power',matches=d.nodes.filter(n=>[n.id,n.name,n.kind,n.classification].join(' ').toLowerCase().includes('sample')&&[n.id,n.name,n.kind,n.classification].join(' ').toLowerCase().includes('power'));
 for(const offset of [0,50,500,7000,20000])assert.deepEqual(t.search(q,offset,50),{total:matches.length,rows:matches.slice(offset,offset+50)});
 const first=t.search(q,0,1);first.rows[0].name='changed';assert.equal(t.search(' SAMPLE   POWER ',0,1).rows[0].name,'Sample power');
 assert.equal(t.search('not found').total,0);assert.equal(t.search(q).total,matches.length);
 assert.throws(()=>t.childrenPage('ecu:a',-1));assert.throws(()=>t.childrenPage('ecu:a',0,501));assert.throws(()=>t.childrenPage('missing'));
});
