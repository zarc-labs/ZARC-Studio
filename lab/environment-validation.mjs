/* SPDX-License-Identifier: Apache-2.0 */
/* W2-ENVIRONMENT: headless validation harness. Runs a deterministic tick
   sequence that consumes the simulation-condition contract exported by
   conditions.mjs — the same contract the physics and sensor workstreams are
   to consume — and records honest per-tick artifacts.

   The ego consumer is a deliberately minimal, bounded longitudinal fixture:
   constant-throttle approach toward a target speed, friction-limited braking
   at mu*g, and a see-half sight-distance advisory. It demonstrates that
   condition data actually drives simulation inputs; it is NOT a vehicle
   dynamics model and simulates nothing measured. */
import {simulationConditionContract} from './environment-conditions.mjs';
import {hashSeedText} from './environment-random.mjs';

export const VALIDATION_SCHEMA='zarc-studio.environment-validation/1';
export const MAX_CAMPAIGN_TICKS=2000;
const G=9.80665;
const REACTION_S=1.5; // fixed heuristic reaction horizon for the advisory only
const fail=message=>{throw new Error(message)};
const round=(value,places=3)=>{const f=10**places;return Math.round(value*f)/f};

export function runConditionCampaign({scheduler,startHour=0,tickCount=240,conditionTimeScaleS=60,dtMs=100,ego={targetSpeedMps:22,initialSpeedMps:0,accelMps2:1.5,brakeMps2:3}}={}){
 if(!scheduler||typeof scheduler.conditionsAt!=='function')fail('A conditions scheduler is required');
 if(!Number.isSafeInteger(tickCount)||tickCount<1||tickCount>MAX_CAMPAIGN_TICKS)fail(`Tick count must be an integer in [1, ${MAX_CAMPAIGN_TICKS}]`);
 if(typeof startHour!=='number'||!Number.isFinite(startHour)||startHour<0||startHour>24)fail('Start hour must be in [0, 24]');
 if(!(conditionTimeScaleS>0&&conditionTimeScaleS<=3600))fail('Condition time scale must be in (0, 3600]');
 if(!(dtMs>=1&&dtMs<=250))fail('Tick duration must be in [1, 250] ms');
 const targetSpeedMps=ego.targetSpeedMps??22,initialSpeedMps=ego.initialSpeedMps??0;
 const accelMps2=ego.accelMps2??1.5,brakeMps2=ego.brakeMps2??3;
 if(!(targetSpeedMps>0&&targetSpeedMps<=40))fail('Target speed must be in (0, 40]');
 if(!(initialSpeedMps>=0&&initialSpeedMps<=targetSpeedMps))fail('Initial speed must be in [0, target]');
 const dtS=dtMs/1000;
 let speed=initialSpeedMps,conditionTime=startHour;
 const ticks=[];
 for(let tick=0;tick<tickCount;tick++){
  const conditions=scheduler.conditionsAt(round(conditionTime,4)%24);
  const contract=simulationConditionContract(conditions);
  const mu=contract.friction.effectiveMu;
  const muG=mu*G;
  // Friction-limited stopping distance from the current speed.
  const stoppingDistanceM=speed>0?round(speed*speed/(2*muG),3):0;
  // See-half advisory: speed whose stopping distance fits half the visibility.
  const advisorySpeedMps=round(Math.sqrt(muG*Math.max(contract.visibilityM,20)/2),3);
  // Minimal longitudinal consumer: throttle toward target, brake when the
  // sight distance no longer contains the stopping distance.
  if(stoppingDistanceM>contract.visibilityM/2&&speed>0)speed=Math.max(0,speed-brakeMps2*dtS);
  else speed=Math.min(targetSpeedMps,speed+accelMps2*dtS);
  ticks.push(Object.freeze({
   tick,
   timeH:round(conditionTime,4),
   weather:contract.weather,
   dayPhase:contract.dayPhase,
   lightingIntensity:contract.lightingIntensity,
   headlightsOn:contract.headlightsOn,
   surfaceState:contract.surfaceState,
   precipitationMmPerH:contract.precipitationMmPerH,
   visibilityM:contract.visibilityM,
   effectiveMu:contract.friction.effectiveMu,
   maximumBrakingDecelerationMps2:contract.maximumBrakingDecelerationMps2,
   cameraRangeM:contract.sensors.cameraRangeM,
   egoSpeedMps:round(speed,4),
   advisorySpeedMps,
   stoppingDistanceM,
   sightDistanceMarginM:round(contract.visibilityM-stoppingDistanceM,3)
  }));
  conditionTime+=conditionTimeScaleS/3600;
  if(conditionTime>=24)conditionTime-=24;
 }
 const minMu=Math.min(...ticks.map(t=>t.effectiveMu));
 const minVisibility=Math.min(...ticks.map(t=>t.visibilityM));
 const nightTicks=ticks.filter(t=>t.dayPhase==='night'||t.dayPhase.includes('twilight')).length;
 const headlightTicks=ticks.filter(t=>t.headlightsOn).length;
 return Object.freeze({
  schema:VALIDATION_SCHEMA,
  interpretation:'Simulated validation campaign; every recorded value is a derived fixture input, never a measurement, and confers no physical or photorealistic qualification',
  campaign:Object.freeze({tickCount,dtMs,conditionTimeScaleS,startHour,targetSpeedMps}),
  summary:Object.freeze({minEffectiveMu:minMu,minVisibilityM:minVisibility,nightTicks,headlightTicks,ticks}),
  ticks:Object.freeze(ticks)
 });
}

export function campaignDigest(campaign){
 return hashSeedText(JSON.stringify({campaign:campaign.campaign,summary:campaign.summary,ticks:campaign.ticks})).toString(16).padStart(8,'0');
}