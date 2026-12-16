/* SPDX-License-Identifier: MIT */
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
 return {FIDELITIES,CAPABILITIES,RUNTIMES,admitSimulationAdapter,admitAdapterCatalog};
}
export const {FIDELITIES,CAPABILITIES,RUNTIMES,admitSimulationAdapter,admitAdapterCatalog}=createSimulationAdapters();