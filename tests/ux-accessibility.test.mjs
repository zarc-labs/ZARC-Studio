// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateLabel,createFocusOrder,TEXT_SCALE_STEPS,resolveTextScale,MOTION_FEATURES,resolveReducedMotion,assertMotion,STATUS_ENCODINGS,encodeStatus} from '../lab/accessibility-model.mjs';

test('accessible labels are meaningful: trimmed, non-empty, bounded and identity-bound',()=>{
 assert.equal(validateLabel('tab-vehicle','  Vehicle workbench  '),'Vehicle workbench');
 for(const bad of ['', '   ', null, 42, 'x'.repeat(121), {}, []])assert.throws(()=>validateLabel('tab-vehicle',bad));
 assert.throws(()=>validateLabel('',''));
});

test('focus order traverses forward and backward with wrap and rejects unknown or duplicate entries',()=>{
 const order=createFocusOrder(['nav','canvas','inspector']);
 assert.deepEqual(order.order,['nav','canvas','inspector']);
 assert.equal(order.next('nav'),'canvas');
 assert.equal(order.next('inspector'),'nav');
 assert.equal(order.next('nav',true),'inspector');
 assert.equal(order.next('canvas',true),'nav');
 order.add('monitor');
 assert.equal(order.next('inspector'),'monitor');
 order.remove('canvas');
 assert.equal(order.next('nav'),'inspector');
 assert.equal(order.next('inspector'),'monitor');
 assert.throws(()=>order.next('canvas'));
 assert.throws(()=>order.add('nav'));
 assert.throws(()=>order.remove('canvas'));
 assert.throws(()=>createFocusOrder(['a','a']));
 assert.throws(()=>createFocusOrder('not-an-array'));
 assert.equal(createFocusOrder([]).next('anything'),null);
});

test('focus restoration returns the pushed entry and falls back to the first entry',()=>{
 const order=createFocusOrder(['first','second']);
 order.push('second');
 order.push('first');
 assert.equal(order.restore(),'first');
 assert.equal(order.restore(),'second');
 assert.equal(order.restore(),'first');
 assert.throws(()=>order.push('missing'));
});

test('text scale accepts only the declared steps and resolves the root font size',()=>{
 assert.deepEqual([...TEXT_SCALE_STEPS],[100,115,130,150,200]);
 assert.deepEqual(resolveTextScale(100),{percent:100,rootFontSizePercent:87.5});
 assert.deepEqual(resolveTextScale('200'),{percent:200,rootFontSizePercent:175});
 assert.deepEqual(resolveTextScale(130),{percent:130,rootFontSizePercent:113.75});
 for(const bad of [90,101,250,0,'medium',null,NaN])assert.throws(()=>resolveTextScale(bad));
});

test('reduced motion resolution combines system and user preferences deterministically',()=>{
 assert.deepEqual(resolveReducedMotion(),{reduced:false,source:'none',orbitEnabled:true,animationEnabled:true});
 assert.deepEqual(resolveReducedMotion({systemReduced:true}),{reduced:true,source:'system',orbitEnabled:false,animationEnabled:false});
 assert.deepEqual(resolveReducedMotion({userReduced:true}),{reduced:true,source:'user',orbitEnabled:false,animationEnabled:false});
 assert.deepEqual(resolveReducedMotion({systemReduced:true,userReduced:true}),{reduced:true,source:'both',orbitEnabled:false,animationEnabled:false});
 assert.throws(()=>resolveReducedMotion({systemReduced:'yes'}));
 assert.throws(()=>resolveReducedMotion({userReduced:1}));
});

test('motion policy refuses decorative orbit, pulse, spin and flow under reduced motion',()=>{
 const reduced=resolveReducedMotion({systemReduced:true});
 const full=resolveReducedMotion();
 for(const feature of MOTION_FEATURES){
  assert.throws(()=>assertMotion(reduced,feature),new RegExp('reduced motion'));
  assert.equal(assertMotion(full,feature),feature);
 }
 assert.throws(()=>assertMotion(full,'teleport'));
 assert.throws(()=>assertMotion(null,'orbit'));
});

test('every admitted status quality carries a non-color encoding with unique glyph, label and pattern',()=>{
 const qualities=Object.keys(STATUS_ENCODINGS);
 assert.deepEqual(qualities.sort(),['invalid','stale','unavailable','valid']);
 const symbols=new Set(),labels=new Set(),patterns=new Set();
 for(const q of qualities){
  const e=encodeStatus(q);
  assert.equal(e.quality,q);
  assert.match(e.label,/^[A-Z][a-z]+$/);
  assert.ok(e.symbol.length>0&&e.symbol!==' ');
  assert.ok(['solid','dashed','cross','none'].includes(e.pattern));
  symbols.add(e.symbol);labels.add(e.label);patterns.add(e.pattern);
 }
 assert.equal(symbols.size,4);
 assert.equal(labels.size,4);
 assert.ok(patterns.size>=3);
});

test('status encoding ignores incidental color and rejects color-only or unknown statuses',()=>{
 assert.deepEqual(encodeStatus('valid',{color:'#2f9e44'}),{quality:'valid',label:'Valid',symbol:'●',pattern:'solid',color:'#2f9e44'});
 assert.equal(encodeStatus('valid',{color:42}).color,null);
 assert.throws(()=>encodeStatus('valid',{colorOnly:true}),/not admitted/i);
 for(const bad of ['warning','ok','',null,42])assert.throws(()=>encodeStatus(bad));
 assert.throws(()=>encodeStatus('valid','string'));
});

// The compact navigation delegates to the existing workspace controllers.
import { PRIMARY_WORKSPACES, OTHER_WORKSPACES, mountCockpit } from '../studio/cockpit.mjs';
import { readFileSync } from 'node:fs';

test('cockpit workspaces are unique and resolve to admitted application pages',()=>{
 const ids=[...PRIMARY_WORKSPACES,...OTHER_WORKSPACES];
 assert.equal(new Set(ids).size,ids.length);
 const app=readFileSync(new URL('../studio/app.mjs',import.meta.url),'utf8');
 const declaration=app.match(/const pages=\[([^\]]+)\]/);
 assert.ok(declaration,'Application workspace inventory must be present');
 const admitted=[...declaration[1].matchAll(/'([^']+)'/g)].map(m=>m[1]);
 assert.deepEqual([...ids].sort(),admitted.sort());
});

test('cockpit enhancement leaves incomplete documents unchanged',()=>{
 assert.doesNotThrow(()=>mountCockpit({getElementById:()=>null,querySelector:()=>null})());
});

test('cockpit assets are locally loaded under the existing content policy',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/href="studio\/cockpit\.css"/);
 assert.match(html,/type="module" src="studio\/cockpit\.mjs"/);
 assert.ok(readFileSync(new URL('../studio/cockpit.css',import.meta.url),'utf8').includes('prefers-reduced-motion'));
});
