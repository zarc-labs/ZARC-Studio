// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {createRuntimeClient} from "../../ui/runtime-client.mjs";
import {projectContextIdentity,sameProjectContext} from "../../core/project-context.mjs";
type Client=Pick<ReturnType<typeof createRuntimeClient>,"connect"|"disconnect"|"projectContext"|"projectBuild"|"projectBuildHistory">;
type Context=Awaited<ReturnType<Client["projectContext"]>>;
type Job=Awaited<ReturnType<Client["projectBuild"]>>;
type History=Awaited<ReturnType<Client["projectBuildHistory"]>>;
type State={connected:boolean;busy:boolean;reviewed:boolean;context:Context|null;job:Job;history:History;error:string};
const initial=():State=>({connected:false,busy:false,reviewed:false,context:null,job:null,history:[],error:""});
const active=(job:Job)=>job!==null&&["PREPARING","RUNNING"].includes(job.state);
const allowed=(context:Context|null)=>context?.projectBuild===true&&["HOST_COMPOSITION","PER_ECU_RENODE"].includes(context.projectBuildMode);
/** Exact host-stored configuration only. No local save or automatic retry. */
export function createNativeBuild(client:Client=createRuntimeClient()){
 let state=initial(),generation=0,closed=false;
 const listeners=new Set<()=>void>();
 const publish=(patch:Partial<State>)=>{if(closed)return;state={...state,...patch};listeners.forEach(f=>f())};
 const current=(epoch:number)=>{if(closed||epoch!==generation)throw Error("Stale native build request")};
 const canStart=()=>state.connected&&state.reviewed&&!state.busy&&allowed(state.context)&&!active(state.job);
 const canCancel=()=>state.connected&&state.reviewed&&!state.busy&&active(state.job);
 async function task(action:(epoch:number)=>Promise<void>){
  if(closed||state.busy)return;
  const epoch=generation;publish({busy:true,error:""});
  try{await action(epoch)}catch(e){if(!closed&&epoch===generation)publish({reviewed:false,error:String(e)})}finally{if(!closed&&epoch===generation)publish({busy:false})}
 }
 async function refresh(epoch:number){
  publish({reviewed:false});
  const context=await client.projectContext();current(epoch);projectContextIdentity(context);
  const job=await client.projectBuild("status");current(epoch);
  publish({context,job,reviewed:true});
 }
 return {
  getState:()=>state,subscribe(f:()=>void){listeners.add(f);return()=>{listeners.delete(f)}},canStart,canCancel,
  connect(token:string){return task(async epoch=>{if(state.connected)throw Error("Disconnect before reconnecting");try{await client.connect(token);current(epoch);publish({connected:true});await refresh(epoch)}catch(e){if(!closed&&epoch===generation){client.disconnect();publish({...initial(),busy:true})}throw e}})},
  refresh(){return task(async epoch=>{if(!state.connected)throw Error("Connect to the local host");await refresh(epoch)})},
  history(){return task(async epoch=>{if(!state.connected)throw Error("Connect to the local host");publish({history:[]});const history=await client.projectBuildHistory();current(epoch);publish({history})})},
  start(){if(!canStart())return Promise.resolve();return task(async epoch=>{
   const reviewed=state.context!;
   publish({reviewed:false});
   const context=await client.projectContext();current(epoch);
   if(!sameProjectContext(reviewed,context)||!allowed(context)||context.projectBuildMode!==reviewed.projectBuildMode)throw Error("Stored configuration or build mode changed; inspect it again");
   const job=await client.projectBuild("status");current(epoch);
   if(active(job))throw Error("Build already active; refresh status");
   const identity=projectContextIdentity(context);
   const started=await client.projectBuild("start",{workspaceSha256:identity.workspaceSha256,projectSha256:identity.projectSha256,projectIndex:identity.projectIndex});current(epoch);
   if(!started||!sameProjectContext(started.context,identity))throw Error("Build outcome unconfirmed; refresh before retrying");
   publish({job:started,context,reviewed:true});
  })},
  cancel(){if(!canCancel())return Promise.resolve();return task(async epoch=>{
   const expected=state.job!;
   publish({reviewed:false});
   const job=await client.projectBuild("status");current(epoch);
   if(!job||job.id!==expected.id||!active(job)||!sameProjectContext(job.context,expected.context))throw Error("Build changed; refresh before cancelling");
   const cancelled=await client.projectBuild("cancel",{id:job.id});current(epoch);
   if(!cancelled||cancelled.id!==job.id||!sameProjectContext(cancelled.context,job.context))throw Error("Cancellation outcome unconfirmed; refresh before retrying");
   publish({job:cancelled,reviewed:true});
  })},
  disconnect(){generation++;client.disconnect();publish(initial())},
  close(){closed=true;generation++;client.disconnect();listeners.clear();state=initial()}
 }
}
