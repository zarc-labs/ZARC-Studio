// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* W3-UX workspace perspectives: dedicated presentation views over the SAME shared
   project data. A perspective never copies, forks or mutates engineering data; it only
   selects which existing workspace pages, tabs, split layout and panel sizes are shown.
   Every perspective maps onto already-admitted Studio tooling; where a domain has only
   partial tooling the descriptor says so honestly via its "coverage" note. */

const PERSPECTIVE_PAGES=Object.freeze(['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant']);

const definitions=Object.freeze({
 'vehicle-design':{page:'vehicle',tabs:['vehicle','architecture'],secondary:'architecture',panels:{explorer:true,inspector:true,monitor:true},coverage:'Vehicle geometry, declared architecture and the reference simulation are all admitted tooling.'},
 'modeling-3d':{page:'vehicle',tabs:['vehicle'],secondary:null,panels:{explorer:true,inspector:true,monitor:false},coverage:'Central 3D viewport, authored geometry inventory and media review; illustrative geometry, not certified CAD.'},
 'electrical-architecture':{page:'architecture',tabs:['architecture','hardware'],secondary:'hardware',panels:{explorer:true,inspector:true,monitor:true},coverage:'Declared power links, ECU allocation and connection editing; declared budgets are not measured power.'},
 'network-architecture':{page:'architecture',tabs:['architecture'],secondary:null,panels:{explorer:true,inspector:true,monitor:false},coverage:'Declared network links, service placement and dependency views; no measured traffic is implied.'},
 'software-architecture':{page:'architecture',tabs:['architecture','software'],secondary:null,panels:{explorer:true,inspector:false,monitor:false},coverage:'Software dependency graph plus the source workbench for declared component software.'},
 'source-development':{page:'software',tabs:['software'],secondary:null,panels:{explorer:false,inspector:false,monitor:false},coverage:'Project-local source editing, compiler diagnostic admission and symbol navigation on fixed fixtures only.'},
 simulation:{page:'simulation',tabs:['simulation','vehicle'],secondary:'vehicle',panels:{explorer:true,inspector:false,monitor:true},coverage:'Reference simulation transport, scenario runs and the authorized native runtime; synthetic unless a native source is admitted.'},
 'scenario-development':{page:'verification',tabs:['verification','simulation'],secondary:null,panels:{explorer:true,inspector:false,monitor:true},coverage:'Scenario expansion, synthetic assertions and regression packaging; results stay candidate evidence.'},
 'adas-development':{page:'verification',tabs:['verification','simulation'],secondary:null,panels:{explorer:true,inspector:false,monitor:true},coverage:'ADAS tooling ships as simulation-only sample workflows over the virtual sensor framework: obstacle detection and localization perception, path planning and trajectory tracking, plus ACC/AEB/FCW/LKA/BSM/TSR/Parking/SurroundView/driver-monitoring controllers, with synthetic scenario and assertion tooling. Illustrative educational implementations with declared validity ranges; never CARLA-class qualification or production ADAS.'},
 'sensor-engineering':{page:'hardware',tabs:['hardware','simulation'],secondary:null,panels:{explorer:true,inspector:false,monitor:true},coverage:'Declared allocation and observed reference signals plus the shipped sensor-fusion controller (multi-sensor measurement fusion over the virtual sensor framework) and offline calibration-map tooling (bounded interpolation policies, characteristic curves and calibration tables). Educational fixtures; never calibrated hardware sensor models or physical qualification.'},
 measurement:{page:'measurement',tabs:['measurement'],secondary:null,panels:{explorer:true,inspector:false,monitor:true},coverage:'Recorded capture import, analysis, comparison and replay of retained samples.'},
 calibration:{page:'measurement',tabs:['measurement'],secondary:null,panels:{explorer:true,inspector:false,monitor:true},coverage:'Offline calibration validation and editing over admitted measurement data; never physical qualification.'},
 diagnostics:{page:'diagnostics',tabs:['diagnostics'],secondary:null,panels:{explorer:true,inspector:false,monitor:false},coverage:'Diagnostic dataset review, trace inspection and virtual diagnostics on parsed local data.'},
 testing:{page:'verification',tabs:['verification','measurement'],secondary:null,panels:{explorer:true,inspector:false,monitor:true},coverage:'Synthetic assertions, evidence package verification and controlled trace review; acceptance is never claimed.'},
 'requirements-engineering':{page:'requirements',tabs:['requirements'],secondary:null,panels:{explorer:true,inspector:false,monitor:false},coverage:'Local requirement drafting, review history and controlled exchange drafts.'},
 traceability:{page:'requirements',tabs:['requirements','verification'],secondary:'verification',panels:{explorer:true,inspector:false,monitor:false},coverage:'Controlled trace assembly from the local register with filtering and CSV export; governed evidence only.'},
 'runtime-monitoring':{page:'simulation',tabs:['simulation','project'],secondary:null,panels:{explorer:true,inspector:false,monitor:true},coverage:'Read-only projection and replay of already admitted native runtime reports.'},
 deployment:{page:'project',tabs:['project','verification'],secondary:null,panels:{explorer:true,inspector:false,monitor:false},coverage:'PARTIAL: exact stored-project build and artifact inventory exist; no deployment pipeline or physical rollout is admitted.'},
 'digital-twin-operation':{page:'vehicle',tabs:['vehicle','project'],secondary:'project',panels:{explorer:true,inspector:true,monitor:true},coverage:'Digital-twin overlay modes and portable twin import over the shared configuration; illustrative visualization.'},
 reporting:{page:'project',tabs:['project','verification'],secondary:null,panels:{explorer:true,inspector:false,monitor:false},coverage:'Integrated engineering review export and report assembly from admitted local artifacts; summary only.'}
});

export const perspectiveIds=Object.freeze(Object.keys(definitions));

export function perspectiveDescriptor(id){
 if(!Object.hasOwn(definitions,id))throw new RangeError('Unknown workspace perspective');
 const d=definitions[id];
 return Object.freeze({id,page:d.page,tabs:d.tabs.slice(),secondary:d.secondary,panels:{...d.panels},coverage:d.coverage});
}

// Layout shape matches the admitted Studio layout validator (see studio/analysis.mjs
// validateLayout) so applying a perspective reuses the exact reviewed restore path.
export function perspectiveLayout(id){
 const d=perspectiveDescriptor(id);
 if(!PERSPECTIVE_PAGES.includes(d.page))throw new RangeError('Perspective page is not an admitted workspace page');
 if(!d.tabs.every(p=>PERSPECTIVE_PAGES.includes(p)))throw new RangeError('Perspective tab is not an admitted workspace page');
 return Object.freeze({version:1,page:d.page,secondary:d.secondary,tabs:d.tabs.slice(),splitDirection:'horizontal',splitRatio:50,explorer:210,inspector:248,monitorHeight:150,arrangement:'standard',panels:{...d.panels}});
}