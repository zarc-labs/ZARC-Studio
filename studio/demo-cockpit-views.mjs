// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS4 Demo E (mission §55): cockpit/perspective wiring surface authored for the demo shell.
// It composes the admitted W3-UX stacks — the 20 mission workspace perspectives
// (lab/w3-ux-perspectives.mjs) and the bounded DOM-free cockpit models
// (lab/w3-ux-cockpit.mjs) — into a presentation surface the demo shell could mount; it does not.
// REACHABILITY (measured at 04b27c34): NOT reachable from the shipped product graph. No HTML page
// or production module imports this file; `grep -rn "demo-cockpit-views" --include=*.mjs --include=*.html`
// finds exactly one importer, tests/demo-cockpit-views.test.mjs, plus this file, desktop/main.mjs's served
// path and tests/desktop-static-allowlist.test.mjs's browser-graph entry list. studio/demo-shell.mjs does
// not import it, so the demo-shell consumption above is an unimplemented claim, not shipped behaviour.
// Retained as an admitted static surface with a recorded reuse decision: architecture/reuse-catalog.json
// (id demo-cockpit-views, decision reuse) and RETAIN-CATALOG-RECORDED in
// docs/governance/module-graph-dead-code-disposition-2026-12-18.md. Do not delete without owner parity.
// Like studio/w4-render-surfaces.mjs this is a declarative surface with no production importer,
// admitted through the desktop static-asset allowlist; it is deliberately
// NOT injected into studio/app.mjs's DOM lifecycle (no cosmetic controls, no
// weakening of the existing browser tests).
//
// HONESTY: every view descriptor maps onto already-admitted tooling and keeps
// the perspective's own coverage note, including its declared PARTIAL gaps.
// A perspective only reconfigures which admitted views are shown over the shared
// project data; it never copies, forks or mutates engineering data. Timestamps
// are always host-injected (logical clock); this module reads no wall clock,
// storage or network.
import {perspectiveIds,perspectiveDescriptor,perspectiveLayout} from '../lab/w3-ux-perspectives.mjs';
import {createConsoleLog,createNotificationCenter,createTestExplorer,createTerminal,parseTerminalLine} from '../lab/w3-ux-cockpit.mjs';

export {perspectiveIds,perspectiveDescriptor,perspectiveLayout};
export {createConsoleLog,createNotificationCenter,createTestExplorer,createTerminal,parseTerminalLine};

export const DEMO_COCKPIT_VIEWS_SCHEMA='zarc-studio.demo-cockpit-views/1';

// The demo-shell view set: the admitted perspectives that carry the Demo E
// cockpit surface, each bound to the admitted data source that feeds it.
const DEMO_VIEW_BINDINGS=Object.freeze({
 'modeling-3d':Object.freeze({sources:Object.freeze(['lab/renderer.mjs','lab/vehicle-geometry.mjs','lab/viewport-cameras.mjs']),note:'central 3D viewport over procedural reference geometry; claim capped below any photorealistic tier'}),
 'sensor-engineering':Object.freeze({sources:Object.freeze(['lab/sensor-views.mjs','lab/demo-render-coverage.mjs','lab/sensor-models.mjs']),note:'declared sensor allocation plus the WS4 coverage overlay derived from validated configurations'}),
 'simulation':Object.freeze({sources:Object.freeze(['lab/simulation-engine.mjs','lab/si-motion.mjs']),note:'reference simulation runs; synthetic unless a native source is admitted'}),
 'measurement':Object.freeze({sources:Object.freeze(['lab/measurement.mjs','studio/analysis.mjs']),note:'recorded capture, bounded plots and synchronized windows'}),
 'diagnostics':Object.freeze({sources:Object.freeze(['diagnostics/view.mjs','lab/architecture-viewport.mjs']),note:'diagnostic dataset review and exploded-assembly inspection'}),
 'digital-twin-operation':Object.freeze({sources:Object.freeze(['lab/w3-ux-perspectives.mjs','lab/environment-conditions.mjs','lab/demo-render-daynight.mjs']),note:'twin overlay modes plus the WS4 day/night lighting bridge'}),
 'runtime-monitoring':Object.freeze({sources:Object.freeze(['services/runtime-session-manager.mjs']),note:'read-only projection of already admitted runtime reports; acceptance NOT RUN'}),
 'reporting':Object.freeze({sources:Object.freeze(['tools/demo-e-live.mjs','lab/measurement.mjs']),note:'report assembly from admitted local artifacts; summary only'})
});

export const DEMO_COCKPIT_VIEW_IDS=Object.freeze(Object.keys(DEMO_VIEW_BINDINGS));

/* Declarative view descriptors for the demo shell: admitted perspective, layout
   shape (matching the reviewed restore path), honest coverage note and bound
   data sources. Pure logic; no engine, no DOM. */
export function describeDemoCockpitViews(){
 return Object.freeze(DEMO_COCKPIT_VIEW_IDS.map(id=>{
  const descriptor=perspectiveDescriptor(id);
  const binding=DEMO_VIEW_BINDINGS[id];
  return Object.freeze({
   id,
   page:descriptor.page,
   tabs:descriptor.tabs.slice(),
   panels:descriptor.panels,
   coverage:descriptor.coverage,
   sources:binding.sources,
   viewNote:binding.note,
   layout:perspectiveLayout(id)
  });
 }));
}

/* Deterministic wiring plan: view id -> admitted perspective -> layout factory
   name. The plan claims nothing is applied until applyDemoCockpitView runs it. */
export function buildDemoCockpitViewPlan(){
 return Object.freeze({
  schema:DEMO_COCKPIT_VIEWS_SCHEMA,
  views:Object.freeze(DEMO_COCKPIT_VIEW_IDS.map(id=>Object.freeze({
   id,
   perspective:id,
   layoutFactory:'perspectiveLayout',
   restorePath:'studio layout validator shape (version 1)',
   sources:DEMO_VIEW_BINDINGS[id].sources
  })))
 });
}

/* DOM-free cockpit session for the demo shell: console log, notification center,
   test explorer and a terminal, all timestamped by host-injected logical time.
   applyPerspective reuses the admitted perspective layout path; unknown or
   non-demo views are refused, never silently substituted. */
export function createDemoCockpitSession({commands=[]}={}){
 const consoleLog=createConsoleLog({capacity:500});
 const notifications=createNotificationCenter({capacity:100});
 const testExplorer=createTestExplorer({capacity:200});
 const terminal=createTerminal({commands});
 const views=new Map(describeDemoCockpitViews().map(v=>[v.id,v]));
 let activeView=null;
 return Object.freeze({
  schema:DEMO_COCKPIT_VIEWS_SCHEMA,
  viewIds:DEMO_COCKPIT_VIEW_IDS,
  get activeView(){return activeView;},
  console:consoleLog,
  notifications,
  testExplorer,
  terminal,
  parseCommand:parseTerminalLine,
  applyPerspective(id,{timestampMs=0,source='demo-cockpit'}={}){
   const view=views.get(id);
   if(!view)throw new RangeError('Unknown demo cockpit view: '+String(id));
   activeView=view;
   consoleLog.append({timestampMs,level:'info',source,message:'perspective applied: '+id+' ('+view.page+')'});
   notifications.push({timestampMs,level:'info',message:'demo cockpit view '+id+' active'});
   return view;
  },
  recordViewRun({timestampMs,source,scenario,status,details=[]}={}){
   return testExplorer.recordRun({timestampMs,source,scenario,status,details});
  }
 });
}