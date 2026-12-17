/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Scenario batch execution, parameter sweeps, run statistics and campaign
// comparison over the deterministic scenario runner. Sequential and bounded;
// every run is an isolated engine instance, so results are reproducible per
// seed. Educational fixture statistics — not physical or acceptance data.
import {runScenario} from './scenario-simulation.mjs';
import {validateScenarioDocument, SCENARIO_LIMITS} from './scenario-document.mjs';

export const BATCH_SCHEMA='zarc-studio.scenario-batch/1';
export const SWEEP_SCHEMA='zarc-studio.scenario-sweep/1';
export const COMPARISON_SCHEMA='zarc-studio.scenario-comparison/1';
export const BATCH_LIMITS=Object.freeze({documents:8,sweepValues:32,totalSteps:10000});
const require=(condition,message)=>{if(!condition)throw new Error(message);};
const LIMITATIONS=Object.freeze(['Deterministic kinematic scenario fixture; batch and sweep results are simulated, not measured.','Runs are sequential and isolated; no parallel execution or remote interface is claimed.']);

/** Execute a bounded set of scenario documents. Per-document failures are
 * recorded, not thrown, so one bad document cannot hide the others (S18-23). */
export function runScenarioBatch({documents,seeds}={}){
  require(Array.isArray(documents)&&documents.length>0&&documents.length<=BATCH_LIMITS.documents,'Batch requires 1–8 scenario documents');
  require(seeds===undefined||(Array.isArray(seeds)&&seeds.length===documents.length&&seeds.every(seed=>Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff)),'Seeds must match the document count and be uint32');
  const results=[];let totalSteps=0;
  documents.forEach((document,index)=>{
    const seed=seeds?seeds[index]:undefined;
    try{
      const report=runScenario(document,{seed});
      totalSteps+=report.engineSteps;
      require(totalSteps<=BATCH_LIMITS.totalSteps,'Batch total step limit exceeded');
      results.push({index,status:'completed',report});
    }catch(error){
      results.push({index,status:'error',message:String(error?.message??error),code:error?.code??null});
    }
  });
  return {schema:BATCH_SCHEMA,sourceKind:'simulated',classification:'SEQUENTIAL_LOCAL_SCENARIO_BATCH',
    runs:results,completed:results.filter(r=>r.status==='completed').length,
    failed:results.filter(r=>r.status==='error').length,totalSteps,limitations:LIMITATIONS};
}

/** Parameter sweep over one declared scenario parameter. Values must lie in
 * the parameter's [min, max] range and be unique. */
export function runScenarioParameterSweep({document,parameter,values}){
  const doc=validateScenarioDocument(document);
  require(typeof parameter==='string'&&Object.hasOwn(doc.parameters,parameter),'Unknown scenario parameter: '+parameter);
  require(Array.isArray(values)&&values.length>0&&values.length<=BATCH_LIMITS.sweepValues,'Sweep requires 1–32 values');
  const spec=doc.parameters[parameter];
  require(values.every(value=>typeof value==='number'&&Number.isFinite(value)&&value>=spec.min&&value<=spec.max),'Sweep value outside the parameter range');
  require(new Set(values).size===values.length,'Duplicate sweep value');
  const runs=[];let totalSteps=0;
  for(const value of values){
    const variant=structuredClone(doc);
    variant.parameters[parameter]={...spec,default:value};
    try{
      const report=runScenario(variant);
      totalSteps+=report.engineSteps;
      require(totalSteps<=BATCH_LIMITS.totalSteps,'Sweep total step limit exceeded');
      runs.push({value,status:'completed',verdict:report.verdict.status,timeMs:report.actualTimeMs,steps:report.engineSteps,
        metrics:Object.fromEntries(Object.entries(report.metrics.actors).map(([id,m])=>[id,{maxSpeed:m.maxSpeed,finalSpeed:m.finalSpeed,distanceTravelled:m.distanceTravelled}])),
        violations:report.violations.length});
    }catch(error){
      runs.push({value,status:'error',message:String(error?.message??error)});
    }
  }
  return {schema:SWEEP_SCHEMA,sourceKind:'simulated',classification:'SEQUENTIAL_PARAMETER_SWEEP',
    scenarioId:doc.id,parameter,unit:null,values:[...values],runs,
    completed:runs.filter(r=>r.status==='completed').length,failed:runs.filter(r=>r.status==='error').length,
    totalSteps,limitations:LIMITATIONS};
}

/** Simulation statistics over a completed run's recorded time series (S18-22).
 * Unweighted descriptive statistics of the fixture's own samples. */
export function computeRunStatistics(report){
  require(report&&report.schema==='zarc-studio.scenario-run/1'&&Array.isArray(report.series),'Statistics require a completed scenario run report');
  const actors={};
  for(const actorId of Object.keys(report.metrics.actors)){
    const speeds=report.series.flatMap(sample=>sample.actors.filter(a=>a.id===actorId).map(a=>a.speed));
    const meanSpeed=speeds.length?speeds.reduce((sum,v)=>sum+v,0)/speeds.length:null;
    actors[actorId]={samples:speeds.length,meanSpeed,maxSpeed:speeds.length?Math.max(...speeds):null,
      distanceTravelled:report.metrics.actors[actorId].distanceTravelled,
      arrivalTimeMs:report.metrics.actors[actorId].arrivalTimeMs};
  }
  const violationKinds={};
  for(const violation of report.violations)violationKinds[violation.kind]=(violationKinds[violation.kind]??0)+1;
  return {schema:'zarc-studio.scenario-statistics/1',sourceKind:'simulated',scenarioId:report.scenarioId,
    steps:report.steps,logicalTimeMs:report.actualTimeMs,terminated:report.terminated,
    terminationReason:report.terminationReason,verdictStatus:report.verdict?.status??null,
    actors,violationKinds,
    method:'Unweighted descriptive statistics of the recorded fixture time series; not physical measurement',
    limitations:LIMITATIONS};
}

const METRIC_FIELDS=['maxSpeed','finalSpeed','finalX','finalY','distanceTravelled','arrivalTimeMs'];
/** Regression comparison of two batch or campaign results (S14-21/S14-22).
 * Exact scenario identity is required per row; verdict and metric deltas are
 * reported, never silently reconciled. */
export function compareScenarioResults(baseline,current){
  require(baseline&&Array.isArray(baseline.runs)&&current&&Array.isArray(current.runs),'Comparison requires two batch results');
  const index=runs=>new Map(runs.filter(r=>r.status==='completed').map(r=>[r.report.scenarioId,r]));
  const left=index(baseline.runs),right=index(current.runs);
  const ids=[...new Set([...left.keys(),...right.keys()])].sort();
  const rows=ids.map(id=>{
    const a=left.get(id),b=right.get(id);
    if(!a||!b)return {scenarioId:id,status:a&&b?'DIFFERENT':'NOT COMPARED',note:!a?'missing in baseline':'missing in current'};
    const verdictMatch=a.report.verdict.status===b.report.verdict.status;
    const deltas={};
    for(const [actorId,metrics] of Object.entries(a.report.metrics.actors)){
      const other=b.report.metrics.actors[actorId];
      if(!other){deltas[actorId]='missing';continue;}
      deltas[actorId]=Object.fromEntries(METRIC_FIELDS.map(field=>[field,other[field]===null||metrics[field]===null?null:other[field]-metrics[field]]));
    }
    const eventsMatch=JSON.stringify(a.report.events)===JSON.stringify(b.report.events);
    const violationsMatch=JSON.stringify(a.report.violations)===JSON.stringify(b.report.violations);
    const status=verdictMatch&&eventsMatch&&violationsMatch?'MATCH':'DIFFERENT';
    return {scenarioId:id,status,verdict:{baseline:a.report.verdict.status,current:b.report.verdict.status},
      timeMs:{baseline:a.report.actualTimeMs,current:b.report.actualTimeMs},
      metricDeltas:deltas,eventsMatch,violationsMatch};
  });
  const status=rows.some(r=>r.status==='DIFFERENT')?'DIFFERENT':rows.some(r=>r.status==='NOT COMPARED')?'NOT COMPARED':'MATCH';
  return {schema:COMPARISON_SCHEMA,sourceKind:'simulated',classification:'LOCAL_SIMULATED_CAMPAIGN_COMPARISON_NOT_QUALIFICATION',
    status,rows,limitations:[...LIMITATIONS,'Comparison covers completed runs only; error runs are reported as not compared.']};
}