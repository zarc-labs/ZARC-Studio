// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {createRuntimeClient,runtimeControls} from "../../ui/runtime-client.mjs";
import {IPC} from "../../core/contracts.mjs";
import {createRuntimeReportView,runtimeResourceEvidence} from "../../studio/runtime-observation.mjs";
import {runtimeMeasurementViews} from "../../lab/measurement.mjs";

type Client=ReturnType<typeof createRuntimeClient>;
export type RuntimeProfile={id:string;mode:"native-host"|"emulated"|"recorded";origin:string};
type Profile=RuntimeProfile;
type Session={version:number;scope:{workspaceId:string;projectId:string;sessionGeneration:number};profiles:readonly Profile[];projectSwitch?:boolean};
type Descriptor=Parameters<typeof runtimeControls>[0];
type Observation=Awaited<ReturnType<Client["observe"]>>;
export type RuntimeRecovery={operationId:string;profileId:string;status:string;cleanupPending:boolean;reportAvailable:boolean};
type Recoveries=RuntimeRecovery[];
type Active={id:string;profileId:string;subscription:string|null};
type State={session:Session|null;profile:Profile|null;descriptor:Descriptor|null;active:Active|null;observation:Observation|null;recoveries:Recoveries;reviewRequired:boolean;busy:boolean;interrupted:boolean;status:string;error:string;report:Observation["report"]|null;view:ReturnType<typeof createRuntimeReportView>|null;measurements:ReturnType<typeof runtimeMeasurementViews>;resources:string};
const initial=():State=>({session:null,profile:null,descriptor:null,active:null,observation:null,recoveries:[],reviewRequired:true,busy:false,interrupted:false,status:"Disconnected",error:"",report:null,view:null,measurements:[],resources:""});
const pending=(o:{status:string;cleanupPending:boolean})=>o.cleanupPending||["queued","running"].includes(o.status);
export function createNativeExecution(client:Client=createRuntimeClient()){
 let state=initial(),epoch=0,closed=false;
 const listeners=new Set<()=>void>();
 const publish=(patch:Partial<State>)=>{if(closed)return;state={...state,...patch};for(const listener of listeners)listener()};
 const clearReport={report:null,view:null,measurements:[],resources:""};
 function current(attempt:number){if(closed||attempt!==epoch)throw Error("Native session changed")}
 function operationScope(operation:{workspaceId:string;projectId:string;sessionGeneration:number;id:string},id?:string){
  const scope=state.session?.scope;
  if(!scope||operation.workspaceId!==scope.workspaceId||operation.projectId!==scope.projectId||operation.sessionGeneration!==scope.sessionGeneration||(id&&id!==operation.id))throw Error("Foreign native operation");
 }
 const controls=()=>{const result=runtimeControls(state.descriptor,state.profile,state.observation,Boolean(state.active),state.busy);if(state.reviewRequired||state.recoveries.some(pending))result.run={enabled:false,reason:"Review or reattach retained operations before starting"};return result};
 async function task(action:(attempt:number)=>Promise<void>){
  if(closed||state.busy)return;
  const attempt=epoch;publish({busy:true,error:""});
  try{await action(attempt)}catch(e){if(!closed&&attempt===epoch)publish({error:String(e)})}finally{if(!closed&&attempt===epoch)publish({busy:false})}
 }
 async function select(id:string,attempt:number){
  const profile=state.session?.profiles.find(p=>p.id===id);if(!profile)throw Error("Provider not advertised by host");
  publish({profile,descriptor:null,observation:null,interrupted:false,...clearReport});
  const result=await client.invoke(IPC.PROVIDER_CAPABILITIES,{providerId:id});
  current(attempt);if(result.provider.id!==profile.id)throw Error("Provider identity mismatch");
  publish({descriptor:result.provider,status:"Provider capabilities observed"});
 }
 async function review(attempt:number){
  const list=await client.recoverable();current(attempt);
  publish({recoveries:list,reviewRequired:false,status:list.length+" retained operation(s) in current host session"});
 }
 function display(observed:Observation){
  if(!observed.report||!state.profile||!state.descriptor)return;
  const operation=observed.operation,profile=state.profile,descriptor=state.descriptor,report=observed.report;
  const identity={version:1,workspaceId:operation.workspaceId,projectId:operation.projectId,sessionGeneration:operation.sessionGeneration,sessionId:operation.id,providerId:profile.id,mode:profile.mode};
  let view:State["view"]=null,measurements:State["measurements"]=[],resources="",limitations:string[]=[];
  try{view=createRuntimeReportView(identity,report,descriptor.version)}catch(e){limitations.push("Structured observation unavailable: "+String(e))}
  try{measurements=runtimeMeasurementViews(identity,report,descriptor.version)}catch(e){limitations.push("Canonical measurement unavailable: "+String(e))}
  try{resources=runtimeResourceEvidence(profile,report)}catch(e){limitations.push("Resource evidence unavailable: "+String(e))}
  publish({report,view,measurements,resources,error:limitations.join(" · ")});
 }
 return {
  getState:()=>state,subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)}},controls,
  connect(secret:string){return task(async attempt=>{
   if(state.session||state.active)throw Error("Disconnect before connecting again");
   try{const session=await client.connect(secret);current(attempt);publish({session,reviewRequired:true,status:"Host session connected"});await select(session.profiles[0].id,attempt);await review(attempt)}
   catch(e){if(attempt===epoch&&!closed){client.disconnect();publish({...initial(),busy:true})}throw e}
  })},
  selectProvider(id:string){return task(async attempt=>{if(state.active||!state.session)throw Error("Disconnect or settle the active operation first");await select(id,attempt)})},
  reviewRecoveries(){return task(async attempt=>{if(state.active||!state.session)throw Error("No current host session or an operation is active");publish({reviewRequired:true});await review(attempt)})},
  start(stimulus:number){if(!controls().run.enabled)return Promise.resolve();return task(async attempt=>{
   const profile=state.profile!,descriptor=state.descriptor!;
   const input:Record<string,unknown>={providerId:profile.id};
   if(descriptor.capabilities.includes("batch-stimulus")){if(!Number.isFinite(stimulus)||stimulus<0||stimulus>100)throw Error("Batch stimulus must be 0–100");input.value=stimulus}
   publish({reviewRequired:true,observation:null,interrupted:false,...clearReport,status:"Requesting authorized fixed batch"});
   try{const {operation}=await client.invoke(IPC.START_OPERATION,{kind:"runtime.run",input});current(attempt);operationScope(operation);
    publish({active:{id:operation.id,profileId:profile.id,subscription:null},status:"Host admitted operation "+operation.id,reviewRequired:false,observation:{operation,cleanupPending:true,cancelRequested:false,report:null}});
   }catch(e){if(attempt===epoch&&!closed)publish({status:"Start outcome uncertain or refused; inspect retained operations before retrying",reviewRequired:true});throw e}
  })},
  reattach(id:string){return task(async attempt=>{
   if(state.active||!state.recoveries.some(r=>r.operationId===id))throw Error("Choose a reviewed retained operation");
   publish({reviewRequired:true});
   const result=await client.recoverOperation(id);current(attempt);await select(result.profileId,attempt);
   if(!state.descriptor)throw Error("Recovered provider capabilities unavailable");
   publish({active:{id:result.operationId,profileId:result.profileId,subscription:result.subscription},reviewRequired:false,status:"Attached to retained operation"});
  })},
  observe(){return task(async attempt=>{
   let active=state.active;if(!active)throw Error("No operation attached");
   try{if(!active.subscription){const {subscription}=await client.invoke(IPC.SUBSCRIBE_OPERATION,{operationId:active.id});current(attempt);active={...active,subscription};publish({active})}
    const value=await client.observe(active.subscription!,active.id,active.profileId);current(attempt);operationScope(value.operation,active.id);
    publish({observation:value,interrupted:false,status:value.operation.status+" · "+(value.cleanupPending?"cleanup/execution pending":"settled")});
    // Only completed retained reports populate export and canonical measurement.
    if(value.report)display(value);
    if(!pending({status:value.operation.status,cleanupPending:value.cleanupPending})){
     try{await client.invoke(IPC.UNSUBSCRIBE_OPERATION,{subscription:active.subscription});current(attempt);publish({active:null,observation:value,reviewRequired:false,recoveries:state.recoveries.filter(r=>r.operationId!==active!.id)})}
     catch(e){current(attempt);publish({active:null,reviewRequired:true,interrupted:true,error:"Terminal result retained; subscription cleanup unconfirmed: "+String(e)})}
    }
   }catch(e){if(attempt===epoch&&!closed)publish({interrupted:true,status:"Observation interrupted; retry explicitly",observation:state.observation?{...state.observation,live:undefined,progress:undefined}:null});throw e}
  })},
  cancel(){if(!controls().stop.enabled)return Promise.resolve();return task(async attempt=>{
   const active=state.active!;
   const {operation,outcome}=await client.invoke(IPC.CANCEL_OPERATION,{operationId:active.id});current(attempt);operationScope(operation,active.id);
   if(!state.observation)throw Error("No admitted observation to update");
   publish({observation:{...state.observation,operation,cancelRequested:outcome.reason==="cancellation-requested"||state.observation.cancelRequested,live:undefined,progress:undefined},status:outcome.reason,interrupted:false});
  })},
  disconnect(){epoch++;client.disconnect();publish({...initial(),status:"Disconnected; no host cancellation requested"})},
  close(){closed=true;epoch++;client.disconnect();listeners.clear();state=initial()}
 }
}
