// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOtaDeploymentService,OTA_SCHEMA,OTA_MODE,OTA_GATES} from '../services/ota-deployment-surface.mjs';

const ADMIN={subject:'ops-admin',role:'administrator'};
const REVIEWER={subject:'ops-reviewer',role:'reviewer'};
const VIEWER={subject:'ops-viewer',role:'viewer'};
const CONTRIB={subject:'ops-contrib',role:'contributor'};
const DIGEST='a'.repeat(64);
const PRIOR='b'.repeat(64);

const manifest=overrides=>({campaignId:'campaign-1',targetClass:'synthetic',artifactSha256:DIGEST,stages:[{stage:1,sharePercent:10},{stage:2,sharePercent:100}],rollbackFrom:null,...overrides});
const admitted=service=>{
 service.registerArtifact(ADMIN,{campaignId:'campaign-1',sha256:DIGEST});
 assert.equal(service.createCampaign(CONTRIB,manifest()).ok,true);
 assert.equal(service.admitCampaign(ADMIN,'campaign-1').ok,true);
};

test('the surface is labelled loopback-synthetic and virtual-only',()=>{
 const service=createOtaDeploymentService();
 assert.equal(service.schema,OTA_SCHEMA);
 assert.equal(service.mode,OTA_MODE);
 assert.equal(service.virtualOnly,true);
});

test('a digest-pinned campaign runs the full staged rollout state machine',()=>{
 const service=createOtaDeploymentService({now:()=>1000});
 admitted(service);
 const first=service.advanceStage(REVIEWER,'campaign-1');
 assert.equal(first.ok,true);
 assert.equal(first.sharePercent,10);
 assert.equal(first.state,'ROLLOUT');
 const last=service.advanceStage(REVIEWER,'campaign-1');
 assert.equal(last.ok,true);
 assert.equal(last.state,'COMPLETED');
 const campaign=service.getCampaign('campaign-1');
 assert.deepEqual(campaign.deployedShares,[10,100]);
 assert.equal(campaign.state,'COMPLETED');
 // A completed campaign has no further stage.
 assert.equal(service.advanceStage(REVIEWER,'campaign-1').ok,false);
});

test('only the administrator role may admit; every refusal states a reason and is recorded',()=>{
 const service=createOtaDeploymentService({now:()=>1000});
 service.registerArtifact(CONTRIB,{campaignId:'campaign-1',sha256:DIGEST});
 assert.equal(service.createCampaign(CONTRIB,manifest()).ok,true);
 const refusal=service.admitCampaign(VIEWER,'campaign-1');
 assert.equal(refusal.ok,false);
 assert.equal(refusal.code,'ADMISSION_REFUSED');
 assert.match(refusal.reason,/'viewer' may not perform admitCampaign/);
 assert.equal(refusal.mode,OTA_MODE);
 const logged=service.ledgerEntries().filter(entry=>entry.decision==='REFUSED');
 assert.equal(logged.length,1);
 assert.equal(logged[0].code,'ADMISSION_REFUSED');
 assert.equal(service.admitCampaign(ADMIN,'campaign-1').ok,true);
});

test('non-synthetic target classes and unpinned artefacts are refused',()=>{
 const service=createOtaDeploymentService();
 const fleet=service.createCampaign(CONTRIB,manifest({targetClass:'real-fleet'}));
 assert.equal(fleet.ok,false);
 assert.match(fleet.reason,/real fleet, cloud or vehicle targets are not admitted/);
 const unpinned=manifest();
 assert.equal(service.createCampaign(CONTRIB,unpinned).ok,true);
 const admission=service.admitCampaign(ADMIN,'campaign-1');
 assert.equal(admission.ok,false);
 assert.match(admission.reason,/digest is not registered/);
 const badDigest=service.createCampaign(CONTRIB,manifest({campaignId:'campaign-2',artifactSha256:'nope'}));
 assert.equal(badDigest.ok,false);
 assert.match(badDigest.reason,/64-hexadecimal/);
});

test('stage shares must rise strictly and end at 100 percent',()=>{
 const service=createOtaDeploymentService();
 const flat=service.createCampaign(CONTRIB,manifest({stages:[{stage:1,sharePercent:50},{stage:2,sharePercent:50}]}));
 assert.equal(flat.ok,false);
 assert.match(flat.reason,/increase strictly/);
 const short=service.createCampaign(CONTRIB,manifest({stages:[{stage:1,sharePercent:50}]}));
 assert.equal(short.ok,false);
 assert.match(short.reason,/must reach 100 percent/);
});

test('rollback requires linkage and an administrator; the refusal is recorded',()=>{
 const service=createOtaDeploymentService({now:()=>1000});
 service.registerArtifact(CONTRIB,{campaignId:'campaign-1',sha256:DIGEST});
 assert.equal(service.createCampaign(CONTRIB,manifest()).ok,true);
 assert.equal(service.admitCampaign(ADMIN,'campaign-1').ok,true);
 assert.equal(service.advanceStage(REVIEWER,'campaign-1').ok,true);
 // Without a rollbackFrom link the campaign refuses.
 const unlinked=service.rollbackCampaign(ADMIN,'campaign-1',{reason:'bad build'});
 assert.equal(unlinked.ok,false);
 assert.match(unlinked.reason,/rollback linkage is required/);
 assert.equal(service.rollbackCampaign(VIEWER,'campaign-1',{reason:'bad build'}).code,'ROLLBACK_REFUSED');
 // With linkage the administrator rolls back and the record names the target.
 assert.equal(service.createCampaign(CONTRIB,manifest({campaignId:'campaign-2',rollbackFrom:{campaignId:'campaign-1',artifactSha256:PRIOR}})).ok,true);
 service.registerArtifact(CONTRIB,{campaignId:'campaign-2',sha256:DIGEST});
 assert.equal(service.admitCampaign(ADMIN,'campaign-2').ok,true);
 assert.equal(service.advanceStage(REVIEWER,'campaign-2').ok,true);
 const rolled=service.rollbackCampaign(ADMIN,'campaign-2',{reason:'stage regression detected'});
 assert.equal(rolled.ok,true);
 assert.equal(rolled.state,'ROLLED_BACK');
 assert.deepEqual(rolled.rollbackTo,{campaignId:'campaign-1',artifactSha256:PRIOR});
 const record=service.ledgerEntries().find(entry=>entry.decision==='CAMPAIGN_ROLLED_BACK');
 assert.match(record.reason,/campaign-1/);
});

test('refusing a campaign is role-open but needs a stated reason',()=>{
 const service=createOtaDeploymentService();
 assert.equal(service.createCampaign(CONTRIB,manifest()).ok,true);
 const blank=service.refuseCampaign(REVIEWER,'campaign-1','   ');
 assert.equal(blank.ok,false);
 assert.match(blank.reason,/stated reason/);
 const refused=service.refuseCampaign(VIEWER,'campaign-1','target population not authorized');
 assert.equal(refused.ok,true);
 assert.equal(refused.state,'REFUSED');
 assert.equal(service.refuseCampaign(VIEWER,'campaign-1','again').ok,false);
});

test('unknown campaigns and duplicate ids are refused, and gates are published',()=>{
 const service=createOtaDeploymentService();
 assert.equal(service.admitCampaign(ADMIN,'ghost').code,'ADMISSION_REFUSED');
 assert.equal(service.getCampaign('ghost').ok,false);
 assert.equal(service.createCampaign(CONTRIB,manifest()).ok,true);
 assert.equal(service.createCampaign(CONTRIB,manifest()).code,'CAMPAIGN_REFUSED');
 assert.deepEqual(OTA_GATES.admitCampaign,['administrator']);
});