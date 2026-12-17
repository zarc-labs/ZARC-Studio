// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {overlayRows,declaredResources} from '../studio/analysis.mjs';

const reference=(project,available)=>declaredResources(project).map(row=>{
 const services=project.services.filter(s=>s.ecu===row.id);
 return {...row,services:services.length,available:services.filter(s=>available[s.id]===true).length,unavailable:services.filter(s=>available[s.id]!==true).length,powerLinks:project.links.filter(l=>l.kind==='power'&&(l.from===row.id||l.to===row.id)).length};
});
test('overlay preserves strict availability, self links, duplicate links and empty ECUs',()=>{
 const ecus=['a','b','c','a'].map(id=>({id,cpu:id==='c'?0:10,enabled:true}));
 const services=[{id:'one',ecu:'a',cpu:2},{id:'two',ecu:'a',cpu:1},{id:'three',ecu:'b',cpu:2},{id:'orphan',ecu:'other',cpu:1}];
 const links=[{kind:'power',from:'a',to:'a'},{kind:'power',from:'a',to:'b'},{kind:'power',from:'a',to:'b'},{kind:'network',from:'b',to:'c'},{kind:'power',from:'b',to:'other'}];
 const available={one:true,two:1,three:false};
 const project={ecus,services,links};
 assert.deepEqual(overlayRows(project,available),reference(project,available));
 assert.deepEqual(overlayRows({...project,ecus:[]},available),[]);
 assert.throws(()=>overlayRows({...project,services:[{cpu:-1}]},available),/Invalid declared service budget/);
});
test('large synthetic overlay is identical to reference scan',()=>{
 const ecus=Array.from({length:1000},(_,i)=>({id:'ecu-'+i,name:'ECU '+i,enabled:true,cpu:100}));
 const services=Array.from({length:10000},(_,i)=>({id:'s-'+i,ecu:ecus[i%ecus.length].id,cpu:2}));
 const links=Array.from({length:5000},(_,i)=>({kind:i%2?'power':'network',from:ecus[i%ecus.length].id,to:ecus[(i*3)%ecus.length].id}));
 const available=Object.fromEntries(services.map((s,i)=>[s.id,i%3===0]));
 const project={ecus,services,links};
 assert.deepEqual(overlayRows(project,available),reference(project,available));
});
