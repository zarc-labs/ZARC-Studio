/* SPDX-License-Identifier: Apache-2.0 */
/* W2-ENVIRONMENT headless validation campaign (mission §12/§13).
   Generates a reference environment, packs it with a deterministic
   day/night + dynamic-weather scheduler into a versioned scene document,
   runs a bounded deterministic tick sequence that consumes the
   simulation-condition contracts, and records an honest JSON artifact.

   Usage: node tools/environment-campaign.mjs [--out <path>]
   Every recorded value is a simulated fixture input; nothing here is a
   measurement, and no photorealism or acceptance claim is made. */
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateEnvironment} from '../lab/environment-generator.mjs';
import {createConditionsScheduler} from '../lab/environment-conditions.mjs';
import {serializeEnvironmentScene,verifyEnvironmentScene} from '../lab/environment-serialization.mjs';
import {runConditionCampaign,campaignDigest} from '../lab/environment-validation.mjs';

const REFERENCE_SCRIPT=Object.freeze([
 {tH:0,weather:'clear',temperatureC:12,windMps:2},
 {tH:5,weather:'fog',temperatureC:8,windMps:1,visibilityM:400},
 {tH:9,weather:'rain',temperatureC:9,windMps:5,precipitationMmPerH:20},
 {tH:14,weather:'rain',temperatureC:4,windMps:8,precipitationMmPerH:35},
 {tH:18,weather:'snow',temperatureC:-3,windMps:4,precipitationMmPerH:10},
 {tH:22,weather:'clear',temperatureC:-6,windMps:2}
]);

function main(argv){
 let out=null;
 for(let i=0;i<argv.length;i++){
  if(argv[i]==='--out'){out=argv[++i];if(!out)throw new Error('--out requires a path');}
  else throw new Error('Unknown argument: '+argv[i]);
 }
 const environment=generateEnvironment({kind:'urban',seed:20261216,name:'W2 reference urban environment'});
 const scheduler=createConditionsScheduler({seed:20261216,season:'autumn',latDeg:52.52,dayOfYear:320,script:REFERENCE_SCRIPT});
 const sceneText=serializeEnvironmentScene({environment,conditions:scheduler.conditionsAt(5),scheduler});
 const verification=verifyEnvironmentScene(sceneText);
 if(!verification.valid)throw new Error('Reference scene failed re-verification');
 const campaign=runConditionCampaign({scheduler,startHour:5,tickCount:240,conditionTimeScaleS:360,dtMs:100,ego:{targetSpeedMps:22,initialSpeedMps:0}});
 const sceneSha256=createHash('sha256').update(sceneText,'utf8').digest('hex');
 const artifact={
  schema:'zarc-studio.environment-campaign-artifact/1',
  generatedBy:'tools/environment-campaign.mjs (W2-ENVIRONMENT)',
  interpretation:'Simulated validation artifact; every value is a derived fixture input, never a measurement. No photorealism, acceptance or certification claim.',
  environment:{kind:environment.kind,seed:environment.seed,roads:environment.roads.length,signals:environment.signals.length,buildings:environment.buildings.length},
  scene:{schema:'zarc-studio.environment-scene/1',sha256:sceneSha256,byteLength:Buffer.byteLength(sceneText,'utf8'),verification},
  scheduler:{seed:scheduler.seed,season:scheduler.season,keyframes:scheduler.keyframes.length},
  campaign:{...campaign,campaignDigest:campaignDigest(campaign)}
 };
 const target=resolve(out??`evidence/environment-campaign-${new Date().toISOString().slice(0,10)}.json`);
 writeFileSync(target,JSON.stringify(artifact,null,1)+'\n','utf8');
 process.stdout.write(JSON.stringify({
  artifact:target,
  sceneSha256,
  ticks:campaign.ticks.length,
  minEffectiveMu:campaign.summary.minEffectiveMu,
  minVisibilityM:campaign.summary.minVisibilityM,
  nightTicks:campaign.summary.nightTicks,
  headlightTicks:campaign.summary.headlightTicks,
  campaignDigest:campaignDigest(campaign)
 },null,2)+'\n');
}

try{
 main(process.argv.slice(2));
}catch(error){
 process.stderr.write(String(error?.message??error)+'\n');
 process.exitCode=1;
}