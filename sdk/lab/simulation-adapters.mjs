/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Simulation fidelity adapter declarations (STU-TEST-003). SIL, MIL and HIL
   interfaces are admitted as validated metadata descriptors, never as
   executable drivers or connected hardware. HIL entries describe read-only
   observation through the existing synthetic fixture and emulated native
   observation gates, and never claim physical qualification or actuation. */
import {MODEL_KIND} from './virtual-hardware.mjs';
function createSimulationAdapters(){
 const fail=m=>{throw new Error(m)};
 const ident=x=>typeof x==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,95}$/.test(x);
 const label=x=>typeof x==="string"&&x.length>0&&x.length<=200;
 const FIDELITIES=Object.freeze(["SIL","MIL","HIL"]);
 // Closed per-fidelity capability vocabulary. No actuation or qualification
 // capability exists at any fidelity, so an unauthorized claim cannot be typed.
 const CAPABILITIES=Object.freeze({
  SIL:Object.freeze(["signal-injection","stimulus-recording"]),
  MIL:Object.freeze(["signal-injection","stimulus-recording","model-execution"]),
  HIL:Object.freeze(["read-only-observation"])
 });
 // Runtimes admitted per fidelity. HIL runtimes are the read-only synthetic
 // fixture and the emulated native observation providers already gated by
 // lab/virtual-hardware.mjs and lab/native-twin-observations.mjs; a real
 // physical harness runtime stays unauthorized and would need separate admission.
 const RUNTIMES=Object.freeze({
  SIL:Object.freeze(["reference-provider"]),
  MIL:Object.freeze(["reference-provider",MODEL_KIND]),
  HIL:Object.freeze(["synthetic-fixture","p01-native-emulated","renode-native-emulated"])
 });
 const CLASSIFICATION=Object.freeze({
  SIL:"software-in-the-loop declaration; simulated provider only",
  MIL:"model-in-the-loop declaration; synthetic behavioural model only",
  HIL:"hardware-in-the-loop declaration; read-only emulated observation only; no physical qualification"
 });
 function admitSimulationAdapter(declaration){
  if(!declaration||typeof declaration!=="object"||Array.isArray(declaration))fail("Invalid adapter declaration");
  if(Object.keys(declaration).some(k=>!["id","fidelity","runtime","capabilities","access","limitations"].includes(k)))fail("Unsupported adapter field; executable or physical claims not admitted");
  if(!ident(declaration.id)||!FIDELITIES.includes(declaration.fidelity))fail("Invalid adapter identity or fidelity");
  const {fidelity}=declaration;
  if(!ident(declaration.runtime)||!RUNTIMES[fidelity].includes(declaration.runtime))fail("Runtime not admitted for fidelity");
  if(!Array.isArray(declaration.capabilities)||!declaration.capabilities.length||new Set(declaration.capabilities).size!==declaration.capabilities.length||declaration.capabilities.some(c=>!CAPABILITIES[fidelity].includes(c)))fail("Capabilities outside admitted "+fidelity+" vocabulary");
  if(fidelity==="HIL"){
   if(Object.hasOwn(declaration,"access")&&declaration.access!=="read-only")fail("HIL adapters are read-only; write access not admitted");
  }else if(Object.hasOwn(declaration,"access"))fail("Physical access declarations apply only to HIL adapters");
  if(Object.hasOwn(declaration,"limitations")&&!label(declaration.limitations))fail("Invalid limitations");
  return Object.freeze({id:declaration.id,fidelity,runtime:declaration.runtime,capabilities:Object.freeze([...declaration.capabilities]),access:fidelity==="HIL"?"read-only":"simulate",classification:CLASSIFICATION[fidelity],limitations:Object.hasOwn(declaration,"limitations")?declaration.limitations:null});
 }
 function admitAdapterCatalog(list){
  if(!Array.isArray(list)||!list.length||list.length>64)fail("Invalid adapter catalog");
  const admitted=list.map(admitSimulationAdapter);
  if(new Set(admitted.map(a=>a.id)).size!==admitted.length)fail("Duplicate adapter identity");
  const fidelities=new Set(admitted.map(a=>a.fidelity));
  // The requirement is the admitted SIL, MIL and HIL interface set as a whole.
  for(const f of FIDELITIES)if(!fidelities.has(f))fail("Catalog must admit SIL, MIL and HIL");
  return Object.freeze(Object.fromEntries(admitted.map(a=>[a.id,a])));
 }
 /* Mission S47-08: graceful missing-dependency recovery. When a declared
    adapter cannot be admitted (unadmitted runtime, fidelity mismatch, missing
    backing provider), the declaration is not silently dropped and the loud
    refusal is not swallowed either: a degraded-mode result is returned that
    carries the refusal reason and, only if the caller declares it, an admitted
    fallback declaration (SIL reference-provider by default). The admission
    boundary is preserved — the fallback itself must pass admitSimulationAdapter,
    so no unadmitted runtime can ever enter through the recovery path. */
 const FALLBACK_DEFAULTS=Object.freeze({id:"degraded-reference-fallback",fidelity:"SIL",
  runtime:"reference-provider",capabilities:["signal-injection"],
  limitations:"Degraded-mode fallback declared by the recovery flow; not the declared runtime."});
 function resolveAdapterWithFallback(declaration,options={}){
  if(!declaration||typeof declaration!=="object"||Array.isArray(declaration))fail("Invalid adapter declaration");
  if(options===null||typeof options!=="object"||Array.isArray(options))fail("Invalid recovery options");
  const allowed=new Set(["fallback"]);
  for(const key of Object.keys(options))if(!allowed.has(key))fail("Unsupported recovery option: "+key);
  let fallbackDeclaration=null;
  if(options.fallback!==undefined){
   if(options.fallback!==true&&options.fallback!==false)fail("Invalid fallback declaration");
   fallbackDeclaration=options.fallback?{...FALLBACK_DEFAULTS,...(typeof declaration.id==="string"?{id:declaration.id+"-fallback"}:{})}:null;
  }
  try{
   return Object.freeze({admitted:true,degraded:false,reason:null,
    adapter:admitSimulationAdapter(declaration),fallback:null});
  }catch(error){
   const reason=error instanceof Error?error.message:String(error);
   if(!fallbackDeclaration)return Object.freeze({admitted:false,degraded:false,reason,adapter:null,fallback:null});
   const fallback=admitSimulationAdapter(fallbackDeclaration); // itself must be admitted
   return Object.freeze({admitted:false,degraded:true,reason,adapter:null,
    fallback:Object.freeze({adapter:fallback,notice:"Degraded mode uses the admitted fallback provider only; the declared runtime stays refused."})});
  }
 }
 /* Mission S47-13: bounded failure/retry handling for external-simulator
    provider calls. Retry policies are validated metadata; the executor applies
    them to a caller-supplied provider operation with deterministic exponential
    backoff. Every attempt and refusal stays visible; HIL read-only rules are
    untouched — no actuation, no physical claims, no process authority. */
 const RETRY_LIMITS=Object.freeze({maxAttempts:5,backoffBaseMs:10000});
 function admitRetryPolicy(declaration){
  if(!declaration||typeof declaration!=="object"||Array.isArray(declaration))fail("Invalid retry policy");
  if(Object.keys(declaration).some(k=>!["maxAttempts","backoffBaseMs"].includes(k)))fail("Unsupported retry policy field");
  const {maxAttempts,backoffBaseMs}=declaration;
  if(!Number.isSafeInteger(maxAttempts)||maxAttempts<1||maxAttempts>RETRY_LIMITS.maxAttempts)fail("Retry attempts outside the admitted bound");
  if(!Number.isSafeInteger(backoffBaseMs)||backoffBaseMs<1||backoffBaseMs>RETRY_LIMITS.backoffBaseMs)fail("Retry backoff base outside the admitted bound");
  return Object.freeze({maxAttempts,backoffBaseMs});
 }
 function planRetrySequence(policy){
  const admitted=admitRetryPolicy(policy);
  const delays=[];
  for(let attempt=1;attempt<admitted.maxAttempts;attempt++)delays.push(admitted.backoffBaseMs*2**(attempt-1));
  return Object.freeze(delays);
 }
 function executeWithRetry(policy,operation){
  const admitted=admitRetryPolicy(policy);
  if(typeof operation!=="function")fail("Invalid provider operation");
  const delays=planRetrySequence(admitted);
  const attempts=[];
  for(let attempt=0;attempt<admitted.maxAttempts;attempt++){
   try{
    const value=operation(attempt);
    attempts.push({attempt,status:"succeeded"});
    return Object.freeze({succeeded:true,attempts:attempts.length,failure:null,
     delaysPlannedMs:Object.freeze(delays.slice(0,attempts.length-1)),value:value===undefined?null:value});
   }catch(error){
    attempts.push({attempt,status:"failed",reason:String(error instanceof Error?error.message:error).slice(0,200)});
   }
  }
  return Object.freeze({succeeded:false,attempts:attempts.length,failure:attempts.at(-1).reason,
   delaysPlannedMs:Object.freeze(delays),value:null});
 }
 return {FIDELITIES,CAPABILITIES,RUNTIMES,admitSimulationAdapter,admitAdapterCatalog,
  resolveAdapterWithFallback,admitRetryPolicy,planRetrySequence,executeWithRetry};
}
export const {FIDELITIES,CAPABILITIES,RUNTIMES,admitSimulationAdapter,admitAdapterCatalog,
 resolveAdapterWithFallback,admitRetryPolicy,planRetrySequence,executeWithRetry}=createSimulationAdapters();