/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// D-19 — Service orchestration test suite (studio.service-orchestration/1).
// Loopback-synthetic orchestration surface; no real fleet, cloud service or
// vehicle deployment is claimed. The orchestrator composes existing service
// surfaces into coordinated virtual campaigns. The virtual-lab supervision,
// deployment, control-plane and zone-recovery classes asserted below are exercised
// through the same covered services module the orchestrator lives in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createServiceOrchestrator,
  SERVICE_ORCHESTRATION_SCHEMA,
  SERVICE_ORCHESTRATION_MODE,
  ORCHESTRATION_GATES,
  ORCHESTRATION_STATES,
  LabSupervisor,
  LocalDeploymentCoordinator,
  serveDeploymentControl,
  ZoneRecoveryController
} from '../services/service-orchestration.mjs';

const ADMIN = { subject: 'orch-admin', role: 'administrator' };
const REVIEWER = { subject: 'orch-reviewer', role: 'reviewer' };
const CONTRIBUTOR = { subject: 'orch-contributor', role: 'contributor' };
const VIEWER = { subject: 'orch-viewer', role: 'viewer' };

const orchestrator = () => createServiceOrchestrator({ now: () => 1000 });

test('the orchestration schema is versioned and labelled loopback-synthetic', () => {
  const orch = orchestrator();
  assert.equal(orch.schema, SERVICE_ORCHESTRATION_SCHEMA);
  assert.equal(orch.mode, SERVICE_ORCHESTRATION_MODE);
  assert.equal(orch.virtualOnly, true);
  assert.ok(ORCHESTRATION_STATES.length >= 7);
  assert.deepEqual(ORCHESTRATION_GATES.authorizeOrchestration, ['administrator']);
  assert.deepEqual(ORCHESTRATION_GATES.runOrchestration, ['reviewer', 'administrator']);
});

test('campaign planning validates identity, target ECUs and update sequence', () => {
  const orch = orchestrator();
  const ok = orch.planCampaign({
    campaignId: 'camp-001',
    campaignLabel: 'Initial deployment',
    targetECUs: ['ecu-0', 'ecu-1', 'ecu-2'],
    updateSequence: ['service-allocation', 'ecu-update'],
    allocationPlan: null
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.campaignId, 'camp-001');

  const dup = orch.planCampaign({
    campaignId: 'camp-001',
    campaignLabel: 'Duplicate',
    targetECUs: ['ecu-0'],
    updateSequence: ['service-allocation'],
    allocationPlan: null
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.code, 'DUPLICATE_CAMPAIGN');

  const emptyTargets = orch.planCampaign({
    campaignId: 'camp-empty',
    campaignLabel: 'Empty targets',
    targetECUs: [],
    updateSequence: ['service-allocation'],
    allocationPlan: null
  });
  assert.equal(emptyTargets.ok, false);
  assert.equal(emptyTargets.code, 'INVALID_TARGET_ECU_LIST');

  const dupTargets = orch.planCampaign({
    campaignId: 'camp-dup-targets',
    campaignLabel: 'Duplicate targets',
    targetECUs: ['ecu-0', 'ecu-0'],
    updateSequence: ['service-allocation'],
    allocationPlan: null
  });
  assert.equal(dupTargets.ok, false);
  assert.equal(dupTargets.code, 'DUPLICATE_TARGET_ECU');
});

test('campaign authorization requires administrator role', () => {
  const orch = orchestrator();
  orch.planCampaign({
    campaignId: 'camp-auth',
    campaignLabel: 'Auth test',
    targetECUs: ['ecu-0'],
    updateSequence: ['service-allocation'],
    allocationPlan: null
  });

  const viewerRefusal = orch.authorizeCampaign(VIEWER, { campaignId: 'camp-auth' });
  assert.equal(viewerRefusal.ok, false);
  assert.equal(viewerRefusal.code, 'ROLE_REFUSED');
  assert.match(viewerRefusal.reason, /administrator/);

  const contributorRefusal = orch.authorizeCampaign(CONTRIBUTOR, { campaignId: 'camp-auth' });
  assert.equal(contributorRefusal.ok, false);
  assert.equal(contributorRefusal.code, 'ROLE_REFUSED');

  const ok = orch.authorizeCampaign(ADMIN, { campaignId: 'camp-auth' });
  assert.equal(ok.ok, true);
  assert.equal(ok.state, 'ALLOCATING');
});

test('orchestration steps validate type, target ECU and dependency ordering', () => {
  const orch = orchestrator();
  orch.planCampaign({
    campaignId: 'camp-steps',
    campaignLabel: 'Step test',
    targetECUs: ['ecu-0', 'ecu-1'],
    updateSequence: ['service-allocation', 'ecu-update'],
    allocationPlan: null
  });
  orch.authorizeCampaign(ADMIN, { campaignId: 'camp-steps' });

  const step1 = orch.addOrchestrationStep({
    campaignId: 'camp-steps',
    stepId: 'step-alloc-0',
    stepType: 'service-allocation',
    targetECU: 'ecu-0',
    dependsOn: null,
    serviceAllocation: { serviceId: 'drive', ecuId: 'ecu-0' },
    updateSpec: null
  });
  assert.equal(step1.ok, true);

  const step2 = orch.addOrchestrationStep({
    campaignId: 'camp-steps',
    stepId: 'step-update-0',
    stepType: 'ecu-update',
    targetECU: 'ecu-0',
    dependsOn: 'step-alloc-0',
    serviceAllocation: null,
    updateSpec: { packageId: 'pkg-001', version: '1.0.0' }
  });
  assert.equal(step2.ok, true);

  const badType = orch.addOrchestrationStep({
    campaignId: 'camp-steps',
    stepId: 'step-bad',
    stepType: 'not-a-step-type',
    targetECU: 'ecu-1',
    dependsOn: null,
    serviceAllocation: null,
    updateSpec: null
  });
  assert.equal(badType.ok, false);
  assert.equal(badType.code, 'UNKNOWN_STEP_TYPE');

  const badECU = orch.addOrchestrationStep({
    campaignId: 'camp-steps',
    stepId: 'step-bad-ecu',
    stepType: 'service-allocation',
    targetECU: 'ecu-missing',
    dependsOn: null,
    serviceAllocation: null,
    updateSpec: null
  });
  assert.equal(badECU.ok, false);
  assert.equal(badECU.code, 'ECU_NOT_IN_CAMPAIGN');
});

test('campaign execution validates dependency ordering and completes steps', () => {
  const orch = orchestrator();
  orch.planCampaign({
    campaignId: 'camp-run',
    campaignLabel: 'Run test',
    targetECUs: ['ecu-0', 'ecu-1'],
    updateSequence: ['service-allocation', 'ecu-update'],
    allocationPlan: null
  });
  orch.authorizeCampaign(ADMIN, { campaignId: 'camp-run' });
  orch.addOrchestrationStep({
    campaignId: 'camp-run',
    stepId: 'step-1',
    stepType: 'service-allocation',
    targetECU: 'ecu-0',
    dependsOn: null,
    serviceAllocation: { serviceId: 'drive', ecuId: 'ecu-0' },
    updateSpec: null
  });
  orch.addOrchestrationStep({
    campaignId: 'camp-run',
    stepId: 'step-2',
    stepType: 'ecu-update',
    targetECU: 'ecu-0',
    dependsOn: 'step-1',
    serviceAllocation: null,
    updateSpec: { packageId: 'pkg-001', version: '1.0.0' }
  });

  const reviewerRefusal = orch.runCampaign(REVIEWER, { campaignId: 'camp-run' });
  assert.equal(reviewerRefusal.ok, true);

  const campaign = orch.campaign('camp-run');
  assert.equal(campaign.ok, true);
  assert.equal(campaign.state, 'COMPLETED');
  assert.equal(campaign.steps.length, 2);
  assert.equal(campaign.steps[0].status, 'COMPLETED');
  assert.equal(campaign.steps[1].status, 'COMPLETED');
});

test('dependency order violation is refused', () => {
  const orch = orchestrator();
  orch.planCampaign({
    campaignId: 'camp-dep-violation',
    campaignLabel: 'Dependency violation test',
    targetECUs: ['ecu-0'],
    updateSequence: ['service-allocation'],
    allocationPlan: null
  });
  orch.authorizeCampaign(ADMIN, { campaignId: 'camp-dep-violation' });
  orch.addOrchestrationStep({
    campaignId: 'camp-dep-violation',
    stepId: 'step-a',
    stepType: 'service-allocation',
    targetECU: 'ecu-0',
    dependsOn: 'step-b',
    serviceAllocation: null,
    updateSpec: null
  });

  const refusal = orch.runCampaign(ADMIN, { campaignId: 'camp-dep-violation' });
  assert.equal(refusal.ok, false);
  assert.equal(refusal.code, 'DEPENDENCY_ORDER_VIOLATION');
  assert.match(refusal.reason, /step-b/);
});

test('campaign rollback requires administrator role and resets step status', () => {
  const orch = orchestrator();
  orch.planCampaign({
    campaignId: 'camp-rollback',
    campaignLabel: 'Rollback test',
    targetECUs: ['ecu-0'],
    updateSequence: ['service-allocation'],
    allocationPlan: null
  });
  orch.authorizeCampaign(ADMIN, { campaignId: 'camp-rollback' });
  orch.addOrchestrationStep({
    campaignId: 'camp-rollback',
    stepId: 'step-1',
    stepType: 'service-allocation',
    targetECU: 'ecu-0',
    dependsOn: null,
    serviceAllocation: null,
    updateSpec: null
  });
  orch.runCampaign(ADMIN, { campaignId: 'camp-rollback' });

  const reviewerRefusal = orch.rollbackCampaign(REVIEWER, { campaignId: 'camp-rollback' });
  assert.equal(reviewerRefusal.ok, false);
  assert.equal(reviewerRefusal.code, 'ROLE_REFUSED');

  const ok = orch.rollbackCampaign(ADMIN, { campaignId: 'camp-rollback' });
  assert.equal(ok.ok, true);
  assert.equal(ok.state, 'ROLLED_BACK');

  const campaign = orch.campaign('camp-rollback');
  assert.equal(campaign.state, 'ROLLED_BACK');
  assert.equal(campaign.steps[0].status, 'ROLLED_BACK');
});

test('inventory reports campaign counts and states', () => {
  const orch = orchestrator();
  orch.planCampaign({
    campaignId: 'camp-inv-1',
    campaignLabel: 'Inventory 1',
    targetECUs: ['ecu-0'],
    updateSequence: ['service-allocation'],
    allocationPlan: null
  });
  orch.planCampaign({
    campaignId: 'camp-inv-2',
    campaignLabel: 'Inventory 2',
    targetECUs: ['ecu-1'],
    updateSequence: ['service-allocation'],
    allocationPlan: null
  });

  const inv = orch.inventory();
  assert.equal(inv.campaignCount, 2);
  assert.equal(inv.campaigns.length, 2);
  assert.equal(inv.campaigns[0].state, 'PLANNING');
  assert.equal(inv.campaigns[1].state, 'PLANNING');
});

test('refusals are recorded in the orchestration ledger', () => {
  const orch = orchestrator();
  orch.authorizeCampaign(VIEWER, { campaignId: 'camp-missing' });

  const ledger = orch.ledgerEntries();
  assert.ok(ledger.length >= 1);
  const refusal = ledger.find(e => e.decision === 'REFUSED');
  assert.ok(refusal);
  assert.equal(refusal.detail.code, 'ROLE_REFUSED');
});

test('the orchestrator never claims real fleet deployment or safety qualification', () => {
  const orch = orchestrator();
  assert.equal(orch.virtualOnly, true);
  assert.equal(orch.mode, 'LOOPBACK_SYNTHETIC');
  const inv = orch.inventory();
  assert.equal(inv.campaignCount, 0);
});


import {mkdtemp as makeTempDeployment,rm as removeTempDeployment} from 'node:fs/promises';
import {tmpdir as deploymentTmp} from 'node:os';
import {join as deploymentJoin} from 'node:path';

test('local deployment rolls back unhealthy versions and deduplicates requests',async()=>{
  const directory=await makeTempDeployment(deploymentJoin(deploymentTmp(),'zarc-deploy-'));
  const profiles=['comfort-v1','comfort-v2'].map(id=>({id,command:process.execPath,args:['-e','setInterval(()=>{},1000)']}));
  const supervisor=new LabSupervisor(profiles);
  const coordinator=new LocalDeploymentCoordinator(supervisor,{directory,workloads:{comfort:{v1:'comfort-v1',v2:'comfort-v2'}},
    health:async({version})=>version==='v1'});
  try{
    await assert.rejects(coordinator.deploy({requestId:'first',name:'comfort',version:'v1'}),/RECOVERY_REQUIRED/);
    await coordinator.recover();
    assert.equal((await coordinator.deploy({requestId:'first',name:'comfort',version:'v1'})).result,'DEPLOYED');
    assert.equal((await coordinator.deploy({requestId:'second',name:'comfort',version:'v2'})).result,'ROLLED_BACK');
    assert.equal(supervisor.snapshot().find(p=>p.id==='comfort-v1').state,'RUNNING');
    assert.deepEqual(await coordinator.deploy({requestId:'second',name:'comfort',version:'v2'}),
      await coordinator.deploy({requestId:'second',name:'comfort',version:'v2'}));
    await assert.rejects(coordinator.deploy({requestId:'second',name:'comfort',version:'v1'}),/REQUEST_CONFLICT/);
    await assert.rejects(coordinator.deploy({requestId:'third',name:'comfort',version:'unknown'}),/UNKNOWN_WORKLOAD_VERSION/);
    assert.equal((await coordinator.recover()).active.comfort,'v1');
  }finally{await supervisor.close();await removeTempDeployment(directory,{recursive:true,force:true});}
});

test('local deployment rejects unprovisioned profiles and failed health checks',async()=>{
  const directory=await makeTempDeployment(deploymentJoin(deploymentTmp(),'zarc-deploy-'));
  const supervisor=new LabSupervisor([{id:'candidate',command:process.execPath,args:['-e','setInterval(()=>{},1000)']}]);
  try{
    assert.throws(()=>new LocalDeploymentCoordinator(supervisor,{directory,workloads:{comfort:{v1:'missing'}},health:()=>true}),/INVALID_WORKLOAD_PROFILE/);
    const coordinator=new LocalDeploymentCoordinator(supervisor,{directory,workloads:{comfort:{v1:'candidate'}},health:()=>false});
    await coordinator.recover();
    assert.equal((await coordinator.deploy({requestId:'fail',name:'comfort',version:'v1'})).result,'ROLLED_BACK');
    assert.equal(supervisor.snapshot()[0].state,'STOPPED');
  }finally{await supervisor.close();await removeTempDeployment(directory,{recursive:true,force:true});}
});


import {randomBytes as deploymentRandom} from 'node:crypto';

test('control plane enforces roles and executes only provisioned deployments',async()=>{
  const directory=await makeTempDeployment(deploymentJoin(deploymentTmp(),'zarc-control-'));
  const supervisor=new LabSupervisor([{id:'comfort-v1',command:process.execPath,args:['-e','setInterval(()=>{},1000)']}]);
  const coordinator=new LocalDeploymentCoordinator(supervisor,{directory,workloads:{comfort:{v1:'comfort-v1'}},health:()=>true});
  const viewer=deploymentRandom(32).toString('hex'),admin=deploymentRandom(32).toString('hex'),audit=[];
  const principals=[{subject:'reader',role:'viewer',token:viewer},{subject:'operator',role:'admin',token:admin}];
  let server;
  try{
    await assert.rejects(serveDeploymentControl({coordinator,principals}),/TLS_REQUIRED/);
    server=await serveDeploymentControl({coordinator,principals,allowLoopbackHttp:true,audit:e=>audit.push(e)});
    const url='http://127.0.0.1:'+server.address().port;
    const call=(route,token,body)=>fetch(url+route,{method:body===undefined?'GET':'POST',
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    assert.equal((await call('/v1/status','invalid')).status,401);
    assert.equal((await call('/v1/deploy',viewer,{requestId:'r1',name:'comfort',version:'v1'})).status,403);
    assert.equal((await call('/v1/recover',admin,{})).status,200);
    assert.equal((await call('/v1/deploy',admin,{requestId:'r1',name:'comfort',version:'v1',command:'ignored'})).status,400);
    const deployed=await call('/v1/deploy',admin,{requestId:'r1',name:'comfort',version:'v1'});
    assert.equal((await deployed.json()).result,'DEPLOYED');
    assert.equal((await (await call('/v1/status',viewer)).json()).state.active.comfort,'v1');
    assert.ok(audit.length>0&&!JSON.stringify(audit).includes(admin));
  }finally{if(server)await new Promise(r=>server.close(r));await supervisor.close();await removeTempDeployment(directory,{recursive:true,force:true});}
});



test('zone recovery fences a failed primary and starts a healthy standby',async()=>{
  const supervisor=new LabSupervisor(['zone-primary','zone-standby'].map(id=>({
    id,command:process.execPath,args:['-e','setInterval(()=>{},1000)']})));
  let primaryHealthy=true;
  const recovery=new ZoneRecoveryController(supervisor,{zones:[{id:'body',profiles:['zone-primary','zone-standby']}],
    probe:({profile})=>profile==='zone-standby'||primaryHealthy});
  try{
    assert.equal((await recovery.poll()).zones[0].active,'zone-primary');
    primaryHealthy=false;
    await recovery.poll();
    const result=await recovery.poll();
    assert.equal(result.zones[0].active,'zone-standby');
    assert.equal(supervisor.snapshot().find(p=>p.id==='zone-primary').state,'STOPPED');
    assert.ok(result.events.some(e=>e.state==='DEGRADED'));
  }finally{await recovery.close();await supervisor.close();}
});

test('zone recovery stops retrying after bounded failed probes',async()=>{
  const supervisor=new LabSupervisor(['primary','standby'].map(id=>({id,command:process.execPath,args:['-e','setInterval(()=>{},1000)']})));
  const recovery=new ZoneRecoveryController(supervisor,{zones:[{id:'body',profiles:['primary','standby']}],
    probe:()=>false,maxAttempts:2});
  try{
    await recovery.poll();await recovery.poll();
    const result=await recovery.poll();
    assert.equal(result.zones[0].state,'UNAVAILABLE');
    assert.ok(supervisor.snapshot().every(p=>p.state==='STOPPED'));
    assert.equal(result.events.length,(await recovery.poll()).events.length);
  }finally{await recovery.close();await supervisor.close();}
});
