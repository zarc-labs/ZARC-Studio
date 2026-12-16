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

export const {createBudget}=createInteractionBudget();