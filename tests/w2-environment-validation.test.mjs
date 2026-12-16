import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateEnvironment} from '../lab/environment-generator.mjs';
import {createConditionsScheduler} from '../lab/environment-conditions.mjs';
import {runConditionCampaign,campaignDigest,MAX_CAMPAIGN_TICKS,VALIDATION_SCHEMA} from '../lab/environment-validation.mjs';

const root=resolve(fileURLToPath(new URL('../',import.meta.url)));

const scheduler=()=>createConditionsScheduler({seed:20261216,season:'autumn',latDeg:52.52,dayOfYear:320,script:[
 {tH:0,weather:'clear',temperatureC:12,windMps:2},
 {tH:5,weather:'fog',temperatureC:8,windMps:1,visibilityM:400},
 {tH:9,weather:'rain',temperatureC:9,windMps:5,precipitationMmPerH:20},
 {tH:14,weather:'rain',temperatureC:4,windMps:8,precipitationMmPerH:35},
 {tH:18,weather:'snow',temperatureC:-3,windMps:4,precipitationMmPerH:10},
 {tH:22,weather:'clear',temperatureC:-6,windMps:2}
]});

test('the validation campaign is deterministic and consumes the condition contracts',()=>{
 const first=runConditionCampaign({scheduler:scheduler(),startHour:5,tickCount:240,conditionTimeScaleS:360});
 const second=runConditionCampaign({scheduler:scheduler(),startHour:5,tickCount:240,conditionTimeScaleS:360});
 assert.equal(first.schema,VALIDATION_SCHEMA);
 assert.equal(JSON.stringify(first),JSON.stringify(second));
 assert.equal(campaignDigest(first),campaignDigest(second));
 assert.equal(first.ticks.length,240);
 assert.ok(first.interpretation.includes('never a measurement'));
 const fogTick=first.ticks.find(t=>t.weather==='fog');
 assert.ok(fogTick&&fogTick.visibilityM<=400,'fog tick carries reduced visibility');
 const rainTick=first.ticks.find(t=>t.weather==='rain'&&t.effectiveMu<0.7);
 assert.ok(rainTick,'rain tick shows friction-aware mu');
 const snowTick=first.ticks.find(t=>t.weather==='snow');
 assert.ok(snowTick&&snowTick.effectiveMu<0.3,'snow tick friction is low');
 const night=first.ticks.filter(t=>t.dayPhase==='night');
 assert.ok(night.length>0,'campaign spans night');
 assert.ok(first.ticks.some(t=>t.headlightsOn),'headlights engage at low lighting');
 for(const tick of first.ticks){
  assert.ok(tick.effectiveMu>0&&tick.effectiveMu<=1);
  assert.ok(tick.visibilityM>=20);
  assert.ok(tick.sightDistanceMarginM===tick.visibilityM-tick.stoppingDistanceM||Math.abs(tick.sightDistanceMarginM-(tick.visibilityM-tick.stoppingDistanceM))<1e-9);
 }
 // Lower friction must lower the advisory speed at equal visibility.
 const low=runConditionCampaign({scheduler:createConditionsScheduler({seed:5,script:[{tH:0,weather:'snow',temperatureC:-5,precipitationMmPerH:20}]}),tickCount:4});
 const high=runConditionCampaign({scheduler:createConditionsScheduler({seed:6,script:[{tH:0,weather:'clear',temperatureC:15}]}),tickCount:4});
 assert.ok(low.ticks[0].advisorySpeedMps<high.ticks[0].advisorySpeedMps);
});

test('campaign bounds are enforced',()=>{
 const sched=scheduler();
 assert.throws(()=>runConditionCampaign({scheduler:sched,tickCount:0}),/Tick count/);
 assert.throws(()=>runConditionCampaign({scheduler:sched,tickCount:MAX_CAMPAIGN_TICKS+1}),/Tick count/);
 assert.throws(()=>runConditionCampaign({scheduler:sched,startHour:25}),/Start hour/);
 assert.throws(()=>runConditionCampaign({scheduler:sched,dtMs:0}),/Tick duration/);
 assert.throws(()=>runConditionCampaign({scheduler:sched,conditionTimeScaleS:0}),/Condition time scale/);
 assert.throws(()=>runConditionCampaign({scheduler:null}),/scheduler/);
 assert.throws(()=>runConditionCampaign({scheduler:sched,ego:{targetSpeedMps:90}}),/Target speed/);
});

test('the committed campaign artifact is present, well-formed and re-verifiable',()=>{
 const artifactPath=join(root,'evidence','environment-campaign-20261216.json');
 const artifact=JSON.parse(readFileSync(artifactPath,'utf8'));
 assert.equal(artifact.schema,'zarc-studio.environment-campaign-artifact/1');
 assert.ok(artifact.interpretation.includes('never a measurement'));
 assert.match(artifact.scene.sha256,/^[a-f0-9]{64}$/);
 assert.equal(artifact.scene.verification.valid,true);
 assert.equal(artifact.environment.kind,'urban');
 assert.equal(artifact.campaign.ticks.length,240);
 assert.ok(artifact.campaign.summary.minEffectiveMu>0&&artifact.campaign.summary.minEffectiveMu<0.3);
 assert.ok(artifact.campaign.summary.minVisibilityM<=400);
});

test('the campaign CLI runs headless and writes a verifiable artifact',()=>{
 const dir=mkdtempSync(join(tmpdir(),'w2-env-'));
 try{
  const out=join(dir,'campaign.json');
  const result=spawnSync(process.execPath,[join(root,'tools','environment-campaign.mjs'),'--out',out],{cwd:root,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const printed=JSON.parse(result.stdout);
  const artifact=JSON.parse(readFileSync(out,'utf8'));
  assert.equal(artifact.scene.sha256,printed.sceneSha256);
  assert.equal(printed.ticks,240);
  assert.equal(artifact.scene.verification.valid,true);
  assert.equal(artifact.campaign.ticks.length,240);
  // A second run reproduces the identical artifact bytes.
  const out2=join(dir,'campaign2.json');
  const rerun=spawnSync(process.execPath,[join(root,'tools','environment-campaign.mjs'),'--out',out2],{cwd:root,encoding:'utf8'});
  assert.equal(rerun.status,0,rerun.stderr);
  assert.equal(readFileSync(out,'utf8'),readFileSync(out2,'utf8'));
 }finally{rmSync(dir,{recursive:true,force:true})}
});