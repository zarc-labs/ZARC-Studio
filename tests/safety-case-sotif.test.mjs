// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSafetyCase,validateSafetyCase,addSafetyCaseNode,evaluateSafetyCase,NODE_KINDS} from '../lab/safety-case.mjs';
import {createSafetySotifModel,validateSafetySotifModel,addSotifRecord,advanceSotifEvent,sotifReport,EVENT_STATUSES,EVENT_TRANSITIONS} from '../lab/safety-sotif.mjs';

const bind={caseId:'CASE-DEMO',projectId:'SAF-DEMO',projectRevision:3,projectSha256:'a'.repeat(64)};
const claim=(id,children=[])=>({id,kind:'claim',statement:'Claim '+id,children,evidencePin:null});
const argument=(id,children)=>({id,kind:'argument',statement:'Argument '+id,children,evidencePin:null});
const evidence=(id,revision)=>({id,kind:'evidence',statement:'Evidence '+id,children:[],evidencePin:{sha256:'b'.repeat(64),revision}});

// SAF-019 tests including stale-evidence refusal.
test('SAF-019 supported case evaluates from root claim through fresh evidence',()=>{
 let c=createSafetyCase(bind);
 c=addSafetyCaseNode(c,claim('TOP',['ARG-1']),0);
 c=addSafetyCaseNode(c,argument('ARG-1',['EV-1']),1);
 c=addSafetyCaseNode(c,evidence('EV-1',3),2);
 // TOP is the only node referenced by no other node: the top-level claim.
 const report=evaluateSafetyCase(c);
 assert.equal(report.verdict,'SUPPORTED');
 assert.deepEqual(report.rootClaims,['TOP']);
 assert.deepEqual(report.staleEvidence,[]);
 assert.match(report.limitations,/not certification/i);
});
test('SAF-019 stale evidence is refused, not silently supported',()=>{
 let c=createSafetyCase(bind);
 c=addSafetyCaseNode(c,claim('TOP',['EV-OLD']),0);
 c=addSafetyCaseNode(c,evidence('EV-OLD',2),1); // pinned at revision 2, case bound at 3
 const report=evaluateSafetyCase(c);
 assert.equal(report.verdict,'REFUSED_STALE_EVIDENCE');
 assert.deepEqual(report.staleEvidence,['EV-OLD']);
 assert.equal(report.acceptance,'NOT RUN');
 // Rebinding the case to the evidence revision restores support.
 let rebound=createSafetyCase({...bind,projectRevision:2});
 rebound=addSafetyCaseNode(rebound,claim('TOP',['EV-OLD']),0);
 rebound=addSafetyCaseNode(rebound,evidence('EV-OLD',2),1);
 assert.equal(evaluateSafetyCase(rebound).verdict,'SUPPORTED');
});
test('SAF-019 unsupported arguments and unresolved children are refused',()=>{
 let c=createSafetyCase(bind);
 c=addSafetyCaseNode(c,claim('TOP'),0);
 c=addSafetyCaseNode(c,argument('ARG-BARE',[]),1);
 c=addSafetyCaseNode(c,argument('ARG-MISSING',['EV-GHOST']),2);
 const report=evaluateSafetyCase(c);
 assert.equal(report.verdict,'REFUSED_UNSUPPORTED');
 assert.ok(report.reasons.includes('UNRESOLVED_CHILD:ARG-MISSING:EV-GHOST'));
 const bare=createSafetyCase(bind);
 assert.equal(evaluateSafetyCase(addSafetyCaseNode(bare,argument('ARG-1',[]),0)).verdict,'REFUSED_UNSUPPORTED');
 assert.throws(()=>validateSafetyCase({...bare,schema:'future'}),/unsupported schema/);
 assert.throws(()=>addSafetyCaseNode(bare,{...claim('X'),kind:'testimony'},0),/node kind/);
 assert.throws(()=>addSafetyCaseNode(bare,{...evidence('EV',3),children:['A']},0),/children/);
 assert.throws(()=>addSafetyCaseNode(bare,{...evidence('EV',3),evidencePin:{sha256:'nope',revision:3}},0),/SHA-256 pinned/);
 assert.throws(()=>addSafetyCaseNode(bare,claim('TOP'),1),/stale/);
 assert.throws(()=>createSafetyCase({...bind,projectSha256:'x'}),/invalid case binding/);
 assert.deepEqual(NODE_KINDS,['claim','argument','evidence']);
 // A support cycle is refused, not hung on.
 let cyc=createSafetyCase(bind);
 cyc=addSafetyCaseNode(cyc,claim('TOP',['ARG-1']),0);
 cyc=addSafetyCaseNode(cyc,argument('ARG-1',['ARG-2']),1);
 cyc=addSafetyCaseNode(cyc,argument('ARG-2',['ARG-1']),2);
 const cycReport=evaluateSafetyCase(cyc);
 assert.equal(cycReport.verdict,'REFUSED_UNSUPPORTED');
 assert.ok(cycReport.reasons.some(r=>r.startsWith('CYCLIC_SUPPORT:')));
});

// SAF-025 tests for the SOTIF workflow structures.
const insuff={id:'IN-1',description:'Camera range limit',performanceLimitation:'Detection range 30 m'};
const misuse={id:'MU-1',actor:'Driver',usage:'Manual override at speed',description:'Override beyond design intent'};
const scenario=over=>({id:'SC-1',description:'Motorway merge',category:'UNKNOWN_UNSAFE',insufficiencyIds:['IN-1'],misuseIds:['MU-1'],triggeringConditions:['Heavy rain'],eventIds:[],...over});
const event=over=>({id:'EV-1',description:'Late hazard detection',sourceScenarioId:'SC-1',status:'IDENTIFIED',...over});
const build=()=>{
 let m=createSafetySotifModel({modelId:'SOTIF-DEMO',simulationSurface:'Virtual motorway sim'});
 m=addSotifRecord(m,'insufficiencies',insuff,0);
 m=addSotifRecord(m,'misuses',misuse,1);
 return m;
};

test('SAF-025 scenario workflow reports unknown-unsafe gaps and event workflow advances',()=>{
 let m=build();
 m=addSotifRecord(m,'scenarios',scenario(),2);
 const before=sotifReport(m);
 assert.equal(before.scenarioCounts.UNKNOWN_UNSAFE,1);
 assert.deepEqual(before.unknownUnsafeScenariosWithoutEvents,['SC-1']);
 assert.deepEqual(before.eventStatusCounts,Object.fromEntries(EVENT_STATUSES.map(s=>[s,0])));
 m=addSotifRecord(m,'events',event(),3);
 m=advanceSotifEvent(m,'EV-1','ANALYZED',4);
 assert.equal(m.events[0].status,'ANALYZED');
 m=advanceSotifEvent(m,'EV-1','MITIGATION_PROPOSED',5);
 m=advanceSotifEvent(m,'EV-1','CLOSED_DOCUMENTED',6);
 const after=sotifReport(m);
 assert.deepEqual(after.unknownUnsafeScenariosWithoutEvents,[]);
 assert.equal(after.eventStatusCounts.CLOSED_DOCUMENTED,1);
 assert.deepEqual(EVENT_TRANSITIONS.CLOSED_DOCUMENTED,[]);
 assert.match(after.limitations,/not certification/i);
 assert.match(after.limitations,/physical qualification is out of scope/i);
});
test('SAF-025 SOTIF refuses invalid transitions, regressions and unresolved references',()=>{
 let m=addSotifRecord(build(),'scenarios',scenario(),2);
 m=addSotifRecord(m,'events',event(),3);
 assert.throws(()=>advanceSotifEvent(m,'EV-1','CLOSED_DOCUMENTED',4),/invalid transition/);
 assert.throws(()=>advanceSotifEvent(m,'EV-1','ANALYZED',5),/stale/);
 const g=advanceSotifEvent(m,'EV-1','ANALYZED',4);
 assert.throws(()=>advanceSotifEvent(g,'EV-1','MITIGATION_PROPOSED',4),/stale/);
 // Regression from ANALYZED back to IDENTIFIED is the only admitted way back.
 assert.equal(advanceSotifEvent(g,'EV-1','IDENTIFIED',5).events[0].status,'IDENTIFIED');
 assert.throws(()=>validateSafetySotifModel({...g,events:g.events.map(e=>({...e,status:'DONE'}))}),/invalid event status/);
 assert.throws(()=>addSotifRecord(m,'scenarios',scenario({id:'SC-2',category:'MAYBE'}),4),/category/);
 assert.throws(()=>addSotifRecord(m,'scenarios',scenario({id:'SC-3',insufficiencyIds:['IN-GHOST']}),4),/unresolved insufficiency/);
 assert.throws(()=>addSotifRecord(m,'events',event({id:'EV-2',sourceScenarioId:'SC-GHOST'}),4),/unresolved source scenario/);
 assert.throws(()=>addSotifRecord(m,'hazards',event({id:'EV-3'}),4),/unknown collection/);
 assert.throws(()=>addSotifRecord(m,'events',{...event(),id:'EV-1'},4),/duplicate/);
 assert.throws(()=>createSafetySotifModel({modelId:'bad',simulationSurface:'sim'}),/invalid/);
 assert.throws(()=>createSafetySotifModel({modelId:'SOTIF',simulationSurface:''}),/invalid/);
});