// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS4 demo-shell cockpit surface: every view maps onto an admitted W3-UX
// perspective with its honest coverage note preserved, the wiring plan is
// deterministic, the DOM-free session runs on host-injected logical time only,
// and unknown views are refused instead of silently substituted.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {describeDemoCockpitViews,buildDemoCockpitViewPlan,createDemoCockpitSession,DEMO_COCKPIT_VIEW_IDS,DEMO_COCKPIT_VIEWS_SCHEMA,perspectiveIds,perspectiveDescriptor,perspectiveLayout} from '../studio/demo-cockpit-views.mjs';

test('every demo view is an admitted perspective with a reviewed layout shape',()=>{
 const views=describeDemoCockpitViews();
 assert.equal(views.length,DEMO_COCKPIT_VIEW_IDS.length);
 for(const view of views){
  assert.ok(perspectiveIds.includes(view.id),view.id+' must be an admitted perspective');
  const descriptor=perspectiveDescriptor(view.id);
  assert.equal(view.page,descriptor.page);
  assert.deepEqual(view.tabs,descriptor.tabs);
  assert.equal(view.coverage,descriptor.coverage);
  assert.equal(view.layout.version,1);
  assert.equal(view.layout.page,descriptor.page);
  assert.ok(view.sources.length>0,view.id+' must declare bound data sources');
  assert.ok(view.viewNote.length>0);
 }
 // The honest PARTIAL coverage notes of the admitted perspectives are preserved,
 // never whitewashed by the demo shell: the full perspective registry must keep
 // at least one declared PARTIAL gap.
 assert.ok(perspectiveIds.some(id=>perspectiveDescriptor(id).coverage.includes('PARTIAL')),'at least one declared PARTIAL gap must survive');
});

test('the wiring plan is deterministic and claims nothing until applied',()=>{
 const first=buildDemoCockpitViewPlan(),second=buildDemoCockpitViewPlan();
 assert.equal(JSON.stringify(first),JSON.stringify(second));
 assert.equal(first.schema,DEMO_COCKPIT_VIEWS_SCHEMA);
 assert.equal(first.views.length,DEMO_COCKPIT_VIEW_IDS.length);
 for(const entry of first.views){
  assert.equal(entry.perspective,entry.id);
  assert.equal(entry.layoutFactory,'perspectiveLayout');
  assert.ok(entry.sources.length>0);
 }
});

test('the DOM-free session runs on host-injected logical time and refuses unknown views',()=>{
 const session=createDemoCockpitSession({commands:[{name:'status',help:'report the active view',run:()=>session.activeView?.id??'none'}]});
 assert.equal(session.schema,DEMO_COCKPIT_VIEWS_SCHEMA);
 assert.equal(session.activeView,null);
 const view=session.applyPerspective('simulation',{timestampMs:1000});
 assert.equal(view.id,'simulation');
 assert.equal(session.activeView.id,'simulation');
 assert.equal(session.console.length,1);
 assert.equal(session.console.list()[0].timestampMs,1000);
 assert.equal(session.console.list()[0].source,'demo-cockpit');
 assert.equal(session.notifications.unreadCount(),1);
 const run=session.recordViewRun({timestampMs:1000,source:'demo-e',scenario:'cockpit smoke',status:'pass',details:[{testId:'t1',status:'pass'}]});
 assert.equal(run.passed,1);
 assert.equal(session.terminal.execute('status').output,'simulation');
 assert.throws(()=>session.applyPerspective('not-a-view'),/Unknown demo cockpit view/);
 assert.throws(()=>session.applyPerspective('adas-development'),/Unknown demo cockpit view/);
});

test('the module reads no wall clock, storage or network',()=>{
 const source=readFileSync(new URL('../studio/demo-cockpit-views.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(source,/Date\.now/);
 assert.doesNotMatch(source,/localStorage|sessionStorage/);
 assert.doesNotMatch(source,/fetch\(|XMLHttpRequest/);
 assert.doesNotMatch(source,/document\./);
});