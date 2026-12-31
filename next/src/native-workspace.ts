// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {createNativeWorkspaceClient} from "../../ui/native-workspace-client.mjs";
import {createProjectWorkspace,MAX_WORKSPACE_BYTES} from "../../lab/project.mjs";

type Client=ReturnType<typeof createNativeWorkspaceClient>;
type Response=Awaited<ReturnType<Client["workspace"]>>;
export type NativeReview={state:"VALID"|"MISSING"|"CORRUPT";sha256:string|null;text:string|null;projects:ReturnType<ReturnType<typeof createProjectWorkspace>["list"]>;active:number|null};
function canonicalWorkspace(text:string){
 if(new TextEncoder().encode(text).length>MAX_WORKSPACE_BYTES)throw Error("Workspace exceeds admitted byte limit");
 const workspace=createProjectWorkspace();
 if(!workspace.restore(text))throw Error("Workspace contains no active configuration");
 return {text:workspace.exportText(),projects:workspace.list(),active:workspace.selected()};
}
function reviewResponse(response:Response):NativeReview{
 if(response.state!=="VALID")return {state:response.state,sha256:response.sha256,text:null,projects:[],active:null};
 return {state:"VALID",sha256:response.sha256,...canonicalWorkspace(JSON.stringify(response.workspace))};
}
// Native main exclusively authorizes the bridge. No fallback HTTP endpoint,
// filesystem path, provider token, or silent browser storage is introduced.
export function createNativeWorkspaceReview(bridge:Parameters<typeof createNativeWorkspaceClient>[0]){
 const client=createNativeWorkspaceClient(bridge);let known:NativeReview|null=null,epoch=0,busy=false,connected=true;
 const execute=async<T>(operation:()=>Promise<T>):Promise<T>=>{
  if(!connected)throw Error("Native workspace disconnected");
  if(busy)throw Error("Native workspace operation already running");
  const attempt=epoch;busy=true;
  try{const result=await operation();if(attempt!==epoch||!connected)throw Error("Stale native workspace response");return result}
  catch(error){known=null;throw error}finally{busy=false}
 };
 return {
  close(){connected=false;epoch++;known=null;client.disconnect()},
  read:()=>execute(async()=>{known=reviewResponse(await client.workspace("read"));return structuredClone(known)}),
  check:(expected:NativeReview)=>execute(async()=>{
   if(!known||known.sha256!==expected.sha256||known.state!==expected.state||known.text!==expected.text)throw Error("Native review no longer current");
   const revision=await client.workspaceRevision();
   if(revision.state!==known.state||revision.sha256!==known.sha256)throw Error("Native storage revision changed; read again");
   return structuredClone(known);
  }),
  save:(expected:NativeReview,configuration:string)=>execute(async()=>{
   if(!known||known.state==="CORRUPT"||known.sha256!==expected.sha256||known.state!==expected.state||known.text!==expected.text)throw Error("Read a valid or missing native storage revision first");
   const submitted=canonicalWorkspace(configuration);
   // CAS is enforced by the host. Read-back separately verifies the returned
   // revision and exact admitted configuration; an ambiguous success is not
   // retried and is never represented as a confirmed save.
   const saved=await client.workspace("save",known.sha256,JSON.parse(submitted.text));
   const observed=reviewResponse(await client.workspace("read"));
   if(saved.state!=="VALID"||observed.state!=="VALID"||saved.sha256!==observed.sha256||observed.text!==submitted.text)throw Error("Native save not confirmed by exact read-back; read again before retrying");
   known=observed;return {review:structuredClone(observed),durability:saved.durability};
  })
 };
}
