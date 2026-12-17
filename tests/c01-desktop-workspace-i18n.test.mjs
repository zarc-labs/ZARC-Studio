// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalogs} from '../studio/i18n-catalogs.mjs';
import {catalogIssues,createI18n,languages} from '../studio/i18n.mjs';

/* C01 track: nested docking and the bounded virtual window route their remaining
   presentation strings through the shared catalog instead of hardcoded English.
   These checks keep the new keys complete, placeholder-consistent, bound to the
   modules that render them, and identical between each module's no-translate
   fallback and the authoritative English catalog entry. */

const NEW_KEYS=['nestedDockStatus','nestedDockLayoutUpdated','nestedDockTabClosed','nestedDockSplitResized','nestedDockChangeFailed','a11yDockHere','a11yDockZones','a11yResizeNestedSplit','a11yFirstPanePercent','virtualWindowBrowseHelp','virtualWindowPreviewHelp','virtualWindowStatus'];
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const placeholders=s=>[...s.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map(m=>m[1]).sort().join(',');

test('every admitted language carries the new desktop-workspace keys with matching placeholders',()=>{
 assert.deepEqual(catalogIssues(),[]);
 for(const lang of Object.keys(languages)){
  for(const key of NEW_KEYS){
   const value=catalogs[lang]?.[key];
   assert.equal(typeof value,'string',lang+': missing '+key);
   assert.ok(value.trim().length,lang+': empty '+key);
   assert.equal(placeholders(value),placeholders(catalogs.en[key]),lang+': placeholders '+key);
   if(lang!=='en')assert.notEqual(value,catalogs.en[key],lang+': untranslated '+key);
  }
 }
});

test('technical names survive translation of dock announcements',()=>{
 for(const lang of Object.keys(languages)){
  const i=createI18n({preferredLanguages:[lang]});
  const closed=i.t('nestedDockTabClosed',{tab:'REQ-001',name:'measurement'});
  assert.ok(closed.includes('REQ-001'),lang+': tab name lost');
  assert.ok(closed.includes('measurement'),lang+': active name lost');
  assert.ok(i.t('nestedDockSplitResized',{ratio:65}).includes('65'),lang+': ratio lost');
  assert.ok(i.t('a11yResizeNestedSplit',{direction:'horizontal'}).includes('horizontal'),lang+': direction lost');
  const status=i.t('virtualWindowStatus',{first:1,last:20,count:20000});
  assert.ok(status.includes('20000'),lang+': count lost');
 }
});

test('docking and virtual-window modules bind the new keys and keep fallback parity',()=>{
 const dock=read('studio/nested-docking.mjs'),virtual=read('studio/virtual-window.mjs');
 for(const key of NEW_KEYS.filter(k=>!k.startsWith('virtualWindow'))){
  assert.match(dock,new RegExp("\\btr\\('"+key+"'"),key+' not bound in nested-docking.mjs');
 }
 for(const key of NEW_KEYS.filter(k=>k.startsWith('virtualWindow'))){
  assert.match(virtual,new RegExp("\\btr\\('"+key+"'"),key+' not bound in virtual-window.mjs');
 }
 // The no-translate fallback must render exactly the authoritative English text.
 assert.ok(dock.includes(catalogs.en.nestedDockStatus),'nested docking status fallback drifted');
 assert.ok(dock.includes(catalogs.en.a11yDockZones),'dock zone fallback drifted');
 assert.ok(virtual.includes(catalogs.en.virtualWindowBrowseHelp),'virtual browse help fallback drifted');
 assert.ok(virtual.includes(catalogs.en.virtualWindowPreviewHelp),'virtual preview help fallback drifted');
 // The served app supplies the shared translator to the bounded virtual window.
 assert.match(read('studio/app.mjs'),/mountVirtualWindow\([\s\S]*?translate:t\}/);
});

test('no hardcoded English lang attributes remain in the migrated modules',()=>{
 const dock=read('studio/nested-docking.mjs'),virtual=read('studio/virtual-window.mjs');
 assert.doesNotMatch(dock,/lang='en'/);
 assert.doesNotMatch(virtual,/lang='en'/);
});