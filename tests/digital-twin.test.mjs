// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {reference,model,parse,diff,MAX_BYTES,fromDbc} from '../lab/digital-twin.mjs';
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
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.attrs={};this.dataset={};}append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}setAttribute(k,v){this.attrs[k]=v;}contains(n){return n===this||this.children.some(c=>c.contains?.(n));}querySelectorAll(){return this.children.flatMap(c=>[c,...(c.querySelectorAll?.()??[])]);}focus(){}}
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
  const searchLabel=walk(root).find(e=>e.tagName==='label'&&e.textContent==='Search entire hierarchy');
  const search=searchLabel?.children.find(e=>e.type==='search');
  assert.ok(search,'The hierarchy search must be available');
  search.value='Beta';search.oninput();
  const beta=find(root,'ecu · Beta');
  assert.ok(beta,'Hierarchy search must expose the Beta ECU');
  beta.onclick();assert.deepEqual(picked,['b']);
  twin.focusHost();twin.refresh(fixture(),project,1,'a');assert.ok(walk(inspector).some(e=>e.textContent==='Alpha · ecu'));
  twin.restore(null);project='p2';twin.refresh(fixture(),project,2,'b');assert.equal(twin.dirty(),false);
 }finally{if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});

test('semantic revision comparison ignores object and trace-reference ordering',()=>{
 const a=reference(fixture(),'stable','1'),d=a.document(),n=d.nodes[0];
 n.properties=Object.fromEntries(Object.entries(n.properties).reverse());
 n.links=[{kind:'requirement',id:'STU-3D-001',revision:'r1'},{kind:'verification',id:'V-STU-3D-001',revision:'r1'}];
 const b=model(d);d.nodes[0].links.reverse();d.nodes.reverse();d.edges.reverse();d.revision='2';
 assert.deepEqual(diff(b,model(d)),{nodes:{added:[],removed:[],changed:[]},edges:{added:[],removed:[],changed:[]}});
 assert.equal(b.search('STU-3D-001').rows[0].id,'vehicle');
});
test('relationship graph is paginated, directed and includes containment and allocation',()=>{
 const t=reference(fixture()),v=t.neighborhood('ecu:a',0,2);
 assert.equal(v.edges.length,2);assert.ok(v.total>2);assert.equal(v.center,'ecu:a');
 assert.ok(v.edges.every(e=>v.nodes.some(n=>n.id===e.from)&&v.nodes.some(n=>n.id===e.to)));
 const rest=t.neighborhood('ecu:a',2,100);
 assert.equal(v.edges.length+rest.edges.length,v.total);
 assert.ok(rest.edges.some(e=>e.kind==='allocated-to'));assert.throws(()=>t.neighborhood('ecu:a',0,101));
 assert.throws(()=>t.neighborhood('missing'));
});
test('DBC import preserves declared fields and never assigns physical hardware or measurements',()=>{
 const text='VERSION "r1"\nNS_ :\nBS_:\nBU_: A B\nBO_ 42 Drive: 8 A\n SG_ Speed : 0|16@1+ (0.01,0) [0|655] "km/h" B\n';
 const t=fromDbc(text,{datasetId:'vehicle-can',revision:'r1'}),signal=t.node('dbc:message/42/signal/Speed');
 assert.equal(t.node('dbc:participant/A').properties.physicalEcu,null);
 assert.equal(signal.properties.factor,0.01);assert.equal(signal.properties.value,null);assert.equal(signal.properties.unit,'km/h');
 assert.equal(t.node('dbc:message/42').properties.canIdentifier,42);
 assert.equal(t.relationships(signal.id)[0].to,'dbc:participant/B');
 assert.equal(t.search('processor').total,0);assert.equal(t.document().origin,'user-supplied');
 assert.deepEqual(parse(JSON.stringify(t.document())).document(),t.document());
 assert.throws(()=>fromDbc(text,{datasetId:'',revision:'r1'}));
 assert.throws(()=>fromDbc(text.replace('@1+','@0+'),{datasetId:'vehicle-can',revision:'r1'}));
});
test('strict portable byte cap applies to generated datasets as well as input',()=>{
 const d=reference(fixture()).document();
 for(let i=0;i<9000;i++)d.nodes.push({id:'oversize:'+i,parent:'ecu:a',kind:'component',name:'oversize',classification:'user-supplied',source:'fixture',properties:{x:'x'.repeat(1024)},links:[]});
 assert.throws(()=>model(d));
 const raw=reference(fixture()).document();
 raw.nodes[0].properties.note='😀';
 assert.equal(parse(JSON.stringify(raw)).node('vehicle').properties.note,'😀');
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

// PRD-276 (fix lane zarcstudio.ui-p2, 2026-12-24): the inspector led with a raw JSON dump.
// For the default ECU selection the only content was {"id":"ecu:ecu-0","classification":
// "declared-configuration",...,"properties":{"projectEcuId":...,"declaredCpu":20},"linkState":
// "References only; not resolved or accepted"} — internal keys and hyphenated state tokens with no
// field names. Labelled fields lead now and the byte-identical record sits behind a collapsed
// <details>. Executed headlessly against the module with the same minimal DOM stub the existing
// mount test uses: this proves the constructed node tree, not its rendered appearance (no browser).
test('the selected-component inspector shows labelled fields with the raw record collapsed',()=>{
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.attrs={};this.dataset={};}append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}setAttribute(k,v){this.attrs[k]=v;}contains(n){return n===this||this.children.some(c=>c.contains?.(n));}querySelectorAll(){return this.children.flatMap(c=>[c,...(c.querySelectorAll?.()??[])]);}focus(){}}
 const saved=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const root=new Element('div'),inspector=new Element('div');
  const twin=mountTwin({root,inspector,pick:()=>{},download:()=>{},guard:f=>f(),projectIdentity:()=>'p1',visualize:()=>{},openVehicle:()=>{},openTrace:()=>{}});
  twin.refresh(fixture(),'p1',1,'a');
  const walk=e=>[e,...e.children.flatMap(walk)];
  const nodes=walk(inspector);
  const list=nodes.find(e=>e.tagName==='dl');
  assert.ok(list,'the inspector must lead with a labelled field list');
  const labels=list.children.filter(e=>e.tagName==='dt').map(e=>e.textContent);
  const values=list.children.filter(e=>e.tagName==='dd').map(e=>e.textContent);
  for(const required of ['Identifier','Configuration state','Declared CPU budget','Source component id','Link status'])
   assert.ok(labels.includes(required),'missing field name '+required+'; got '+labels.join(', '));
  const field=name=>values[labels.indexOf(name)];
  assert.equal(field('Identifier'),'ecu:a');
  assert.equal(field('Configuration state'),'declared configuration','state tokens must read as words, not hyphenated keys');
  assert.equal(field('Declared CPU budget'),'20');
  assert.equal(field('Link status'),'References only; not resolved or accepted');
  // no raw internal key may survive as a visible field name
  for(const raw of ['projectEcuId','declaredCpu','linkState','classification'])
   assert.ok(!labels.includes(raw),'internal key '+raw+' must not be a field label');
  const pre=nodes.find(e=>e.tagName==='pre'&&String(e.textContent).includes('"linkState"'));
  assert.ok(pre,'the complete record must stay available');
  const record=JSON.parse(pre.textContent);
  assert.deepEqual(Object.keys(record),['id','classification','source','properties','links','linkState'],
   'the raw record must keep every audited field so nothing is hidden by the labelling');
  assert.equal(record.properties.declaredCpu,20);
  const details=nodes.find(e=>e.tagName==='details'&&e.children.includes(pre));
  assert.ok(details,'the raw record must sit inside an explicit disclosure');
  assert.ok(details.children.includes(pre),'the disclosure must contain the raw <pre>');
  assert.equal(details.children[0].tagName,'summary');
  assert.equal(details.children[0].textContent,'Show raw record');
  assert.notEqual(details.open,true,'the raw record must be collapsed by default');
  assert.ok(!('open'in details.attrs),'the disclosure must not set an open attribute');
  assert.ok(nodes.indexOf(list)<nodes.indexOf(details),'labelled fields must precede the raw disclosure');
 }finally{if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});
