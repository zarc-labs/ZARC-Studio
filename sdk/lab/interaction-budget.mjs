// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STU-PERF-002: interaction latency admission for telemetry and simulation
   work. The qualified limit is declared by the host profile; this module only
   compares observed samples against it and refuses batches that would exceed
   it. It measures no host, claims no 60 FPS achievement and never converts a
   refused batch into an achieved pass. */
function createInteractionBudget(){
 const fail=m=>{throw new Error(m)};
 const LIMITS=['interactionLimitMs','telemetryBudgetMs','simulationBudgetMs'];
 const KINDS=['telemetry','simulation'];
 const MAX_LIMIT_MS=1000,MAX_SAMPLES=1024;

 function createBudget(spec={}){
  for(const key of LIMITS){
   if(!Number.isSafeInteger(spec[key])||spec[key]<1||spec[key]>MAX_LIMIT_MS)fail('Invalid qualified limit: '+key);
  }
  const budget={interactionLimitMs:spec.interactionLimitMs,telemetryBudgetMs:spec.telemetryBudgetMs,simulationBudgetMs:spec.simulationBudgetMs};
  if(budget.telemetryBudgetMs+budget.simulationBudgetMs>budget.interactionLimitMs)fail('Telemetry and simulation budgets exceed the qualified interaction limit');
  const samples=[];
  let admitted=0,refused=0;

  function percentile95(){
   if(!samples.length)return null;
   const sorted=[...samples].sort((a,b)=>a-b);
   return sorted[Math.min(sorted.length-1,Math.ceil(0.95*sorted.length)-1)];
  }

  function evaluate(){
   const p95=percentile95();
   if(p95===null)return {status:'NO_SAMPLES',p95:null,interactionLimitMs:budget.interactionLimitMs};
   return {status:p95<=budget.interactionLimitMs?'WITHIN':'EXCEEDED',p95,interactionLimitMs:budget.interactionLimitMs};
  }

  function recordSample(ms){
   if(!Number.isSafeInteger(ms)||ms<0||ms>MAX_LIMIT_MS)fail('Invalid interaction sample');
   samples.push(ms);
   if(samples.length>MAX_SAMPLES)samples.shift();
   return evaluate();
  }

  function admitBatch(kind,workloadMs){
   if(!KINDS.includes(kind))fail('Invalid workload kind');
   if(!Number.isSafeInteger(workloadMs)||workloadMs<0||workloadMs>MAX_LIMIT_MS)fail('Invalid workload duration');
   const budgetMs=kind==='telemetry'?budget.telemetryBudgetMs:budget.simulationBudgetMs;
   const evaluation=evaluate();
   if(evaluation.status==='EXCEEDED'){
    refused++;
    return {admitted:false,kind,reason:'observed interaction latency exceeded the qualified limit',workloadMs,budgetMs,evaluation};
   }
   if(workloadMs>budgetMs){
    refused++;
    return {admitted:false,kind,reason:'workload exceeds the declared per-kind budget',workloadMs,budgetMs,evaluation};
   }
   admitted++;
   return {admitted:true,kind,workloadMs,budgetMs,evaluation};
  }

  function summary(){
   return {version:1,interactionLimitMs:budget.interactionLimitMs,telemetryBudgetMs:budget.telemetryBudgetMs,simulationBudgetMs:budget.simulationBudgetMs,samples:samples.length,admitted,refused,evaluation:evaluate(),qualified:false};
  }

  return Object.freeze({recordSample,evaluate,admitBatch,summary});
 }

 return Object.freeze({createBudget});
}

/* STU-PERF (mission S46-03): per-task CPU accounting and admission governor.
   Pure accounting over caller-supplied, host-observed CPU durations (for
   example process.cpuUsage deltas collected by a tooling-layer harness). This
   module measures nothing itself: every figure is labelled as recorded
   observation, and admission refuses tasks that would exceed declared budgets
   instead of silently shedding them. */
function createCpuGovernorFactory(){
 const fail=m=>{throw new Error(m)};
 const MAX_TASKS=64,MAX_BUDGET_MS=60000,MAX_SAMPLE_MS=60000;
 const ident=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(x);

 function createGovernor({perTaskBudgetMs=1000,envelopeBudgetMs=10000}={}){
  for(const [name,value] of [['perTaskBudgetMs',perTaskBudgetMs],['envelopeBudgetMs',envelopeBudgetMs]]){
   if(!Number.isSafeInteger(value)||value<1||value>MAX_BUDGET_MS)fail('Invalid CPU budget: '+name);
  }
  if(envelopeBudgetMs<perTaskBudgetMs)fail('Envelope budget must cover at least one task budget');
  const tasks=new Map();let envelopeUsedMs=0,admitted=0,refused=0,seq=0;

  function beginTask(taskId){
   if(!ident(taskId))fail('Invalid task id');
   if(tasks.has(taskId))fail('Task already open: '+taskId);
   if(tasks.size>=MAX_TASKS)fail('Open task limit exceeded');
   tasks.set(taskId,{id:taskId,startedSeq:++seq,cpuMs:0,finished:false});
   return {taskId,open:true};
  }
  // recordCpu accepts a host-observed CPU duration for an open task; the
  // governor accumulates it and refuses nothing here (recording stays honest),
  // admission is where refusal happens.
  function recordCpu(taskId,cpuMs){
   const task=tasks.get(taskId);
   if(!task)fail('Unknown task: '+taskId);
   if(task.finished)fail('Task already finished: '+taskId);
   if(!Number.isSafeInteger(cpuMs)||cpuMs<0||cpuMs>MAX_SAMPLE_MS)fail('Invalid observed CPU duration');
   task.cpuMs+=cpuMs;
   envelopeUsedMs+=cpuMs;
   return {taskId,taskCpuMs:task.cpuMs,envelopeCpuMs:envelopeUsedMs};
  }
  // Admission: a task may start only while its projected CPU total and the
  // shared envelope both stay inside the declared budgets.
  function admitTask(taskId,projectedCpuMs){
   if(!ident(taskId))fail('Invalid task id');
   if(!Number.isSafeInteger(projectedCpuMs)||projectedCpuMs<0||projectedCpuMs>MAX_BUDGET_MS)fail('Invalid projected CPU duration');
   const existing=tasks.get(taskId);
   const projected=(existing&&!existing.finished?existing.cpuMs:0)+projectedCpuMs;
   const reasons=[];
   if(projected>perTaskBudgetMs)reasons.push('projected task CPU exceeds the per-task budget');
   if(envelopeUsedMs+projected>envelopeBudgetMs)reasons.push('projected CPU exceeds the envelope budget');
   if(reasons.length){
    refused++;
    return {admitted:false,taskId,reasons,projectedCpuMs,envelopeCpuMs:envelopeUsedMs};
   }
   admitted++;
   return {admitted:true,taskId,projectedCpuMs,envelopeCpuMs:envelopeUsedMs};
  }
  function finishTask(taskId){
   const task=tasks.get(taskId);
   if(!task)fail('Unknown task: '+taskId);
   if(task.finished)fail('Task already finished: '+taskId);
   task.finished=true;
   return {taskId,cpuMs:task.cpuMs};
  }
  function summary(){
   return {version:1,basis:'recorded-host-observation',measuredHere:false,
    perTaskBudgetMs,envelopeBudgetMs,
    tasks:[...tasks.values()].map(t=>({id:t.id,cpuMs:t.cpuMs,finished:t.finished})),
    envelopeCpuMs:envelopeUsedMs,admitted,refused,
    notice:'CPU figures are caller-supplied host observations; this module performs no measurement and makes no hardware claim.'};
  }
  return Object.freeze({beginTask,recordCpu,admitTask,finishTask,summary});
 }
 return Object.freeze({createGovernor});
}

export const {createBudget}=createInteractionBudget();
export const {createGovernor:createCpuGovernor}=createCpuGovernorFactory();