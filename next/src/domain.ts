// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
// The existing domain remains authoritative. No UI logic is imported.
import {createProjectFromTemplate,duplicateProject,createProjectManifest} from "../../lab/w3-project-lifecycle.mjs";
import { Project, template, validate, availability, scenario } from "../../lab/domain.mjs";
import { parseProject, serializeProject, createProject, createProjectWorkspace } from "../../lab/project.mjs";
import { generateEnvironment, validateEnvironmentDocument } from "../../lab/environment-generator.mjs";
import {createReferenceSimulation} from "../../lab/simulation-reference.mjs";
import {editConnection} from "../../lab/architecture-model.mjs";
import {addEntity} from "../../lab/scene-model.mjs";
import {importVendorCapture} from "../../lab/vendor.mjs";
type ECU={id:string;name:string;cpu:number;cost:number;enabled:boolean;xyz:number[]};
type Service={id:string;name:string;signal:string;unit:string;cpu:number;ecu:string;version:string;requires:string[]};
export type Snapshot={version:number;name:string;kind:string;architecture:string;ecus:ECU[];services:Service[];scene?:ReturnType<InstanceType<typeof Project>["sceneState"]>;environment?:ReturnType<typeof generateEnvironment>|null;links:{from:string;to:string;kind:string}[]};
export const architectures=["distributed","domain","zonal","centralized","hybrid"] as const;
type AssetReference={id:string;kind:string;label:string;expectedSha256:string|null;required:boolean};
const canonicalProjectName=(name:string)=>name.trim().normalize("NFC").toLowerCase();
export type Architecture=typeof architectures[number];
export const vehicleTypes=["EV","ICE","Hybrid","Commercial"] as const;
export type VehicleType=typeof vehicleTypes[number];
export class Workbench {
 private project=new Project(template());
 private workspace=createProjectWorkspace();
 private assetsByProject:AssetReference[][]=[[]];
 constructor(){this.workspace.add(this.export())}
 projectList(){const {name,kind,architecture}=this.snapshot();return this.workspace.list().map(project=>project.index===this.workspace.selected()?{...project,name,kind,architecture}:project)}
 selectedProject(){return this.workspace.selected()}
 newProject(name:string,kind:VehicleType,architecture:Architecture){this.workspace.replace(this.export());const next=this.workspace.add(serializeProject(createProject({name,kind,architecture})));this.project=new Project(next);this.assetsByProject.push([])}
 createFromTemplate(templateId:string,name:string){this.workspace.replace(this.export());const next=this.workspace.add(serializeProject(createProjectFromTemplate(templateId,{name})));this.project=new Project(next);this.assetsByProject.push([])}
 duplicateActive(name:string){const assets=this.assetReferences();this.workspace.replace(this.export());const next=this.workspace.add(serializeProject(duplicateProject(this.project.snapshot(),name)));this.project=new Project(next);this.assetsByProject.push(assets)}
 addPortable(text:string,assets:readonly AssetReference[]=[]){const manifest=createProjectManifest(parseProject(text),[...assets]);this.workspace.replace(this.export());const next=this.workspace.add(serializeProject(manifest.project));this.project=new Project(next);this.assetsByProject.push(structuredClone(manifest.assets) as AssetReference[])}
 switchProject(index:number){this.workspace.replace(this.export());this.project=new Project(this.workspace.select(index))}
 closeProject(){if(this.workspace.list().length<=1)throw Error("Keep at least one project open");this.workspace.replace(this.export());const index=this.workspace.selected();const next=this.workspace.close();if(!next||index===null)throw Error("No active project");this.project=new Project(next);this.assetsByProject.splice(index,1)}
 exportWorkspace(){this.workspace.replace(this.export());return this.workspace.exportText()}
 importWorkspace(text:string){const next=createProjectWorkspace();const active=next.restore(text);if(!active)throw Error("Workspace contains no active configuration");this.workspace=next;this.project=new Project(active);this.assetsByProject=next.list().map(()=>[])}
 // Candidate portable session extension: retain declared asset identities with each configuration.
 // Validate every project/manifest before changing any live state or active selection.
 exportWorkspaceWithAssets(){return {workspace:this.exportWorkspace(),assets:structuredClone(this.assetsByProject)}}
 importWorkspaceWithAssets(text:string,assets:unknown){
  const next=createProjectWorkspace();const active=next.restore(text);
  if(!active||!Array.isArray(assets)||assets.length!==next.list().length)throw Error("Session assets do not match workspace projects");
  const selected=next.selected()!;
  const validated=next.list().map(({index})=>{if(!Array.isArray(assets[index]))throw Error("Invalid per-project asset declarations");return structuredClone(createProjectManifest(next.select(index),assets[index]).assets) as AssetReference[]});
  next.select(selected);
  const project=new Project(active);
  this.workspace=next;this.project=project;this.assetsByProject=validated;
 }

 assetReferences(){return structuredClone(this.assetsByProject[this.workspace.selected()??0]??[])}
 setAssetReferences(assets:readonly AssetReference[]){const manifest=createProjectManifest(this.snapshot(),[...assets]);this.assetsByProject[this.workspace.selected()??0]=structuredClone(manifest.assets) as AssetReference[]}
 replacePortable(text:string,assets:readonly AssetReference[]=[]){const manifest=createProjectManifest(parseProject(text),[...assets]);this.open(serializeProject(manifest.project));this.assetsByProject[this.workspace.selected()??0]=structuredClone(manifest.assets) as AssetReference[]}
 snapshot():Snapshot{return this.project.snapshot() as Snapshot}
 metrics(){return this.project.compare()}
 availability():Record<string,boolean>{return availability(this.project.snapshot())}
 load(kind:VehicleType,architecture:Architecture){const next=template(kind,architecture);next.name=this.snapshot().name;this.project.load(next)}
 createSession(){return createReferenceSimulation(this.project)}
 editLink(action:"add"|"remove",from:string,to:string,kind:"network"|"power"){return editConnection(this.project,{action,from,to,kind})}
 scene(){return this.project.sceneState()}
 editScene(action:(scene:ReturnType<InstanceType<typeof Project>["sceneState"]>)=>ReturnType<InstanceType<typeof Project>["sceneState"]>){this.project.editScene(action)}
 addSceneEntity(kind:string,name:string){this.project.editScene((scene:ReturnType<InstanceType<typeof Project>["sceneState"]>)=>addEntity(scene,{kind,name}).scene)}

 importVendor(text:string){return importVendorCapture(this.project.snapshot().packages,JSON.parse(text)).export()}
 setEnvironment(kind:string,seed:number){const environment=validateEnvironmentDocument(generateEnvironment({kind,seed} as Parameters<typeof generateEnvironment>[0] & {kind:string}));this.project.edit((p:{environment:unknown})=>{p.environment=environment})}
 setEnvironmentDocument(value:Parameters<typeof validateEnvironmentDocument>[0]){const environment=validateEnvironmentDocument(value);this.project.edit((p:{environment:unknown})=>{p.environment=environment})}
 clearEnvironment(){this.project.edit((p:{environment:unknown})=>{p.environment=null})}
 disable(id:string){return this.project.remove(id)}
 enable(id:string){return this.project.restore(id)}

 packages():{id:string;version:string}[]{return this.project.snapshot().packages}
 packageManifests(){return structuredClone(this.project.snapshot().packages)}
 applyPackagePlan(expected:string,manifests:ReturnType<Workbench["packageManifests"]>){if(this.export()!==expected)throw Error("Project changed; re-stage the package lifecycle plan");this.project.edit((p:{packages:ReturnType<Workbench["packageManifests"]>})=>{p.packages=structuredClone(manifests)})}
 assign(service:string,host:string){this.project.assign(service,host)}
 validate(){return validate(this.project.snapshot())}
 open(text:string){const next=parseProject(text) as Snapshot;if(this.workspace.list().some(p=>p.index!==this.workspace.selected()&&canonicalProjectName(p.name)===canonicalProjectName(next.name)))throw Error("Duplicate project name");this.project.load(next)}
 export(){return serializeProject(this.project.snapshot())}
 runReference(throttle:number,brake:number,steering:number,steps:number){return scenario(this.project,Array.from({length:steps},()=>({throttle,brake,steering,friction:1}))) as {record:{version:number;frames:Array<Array<{id:string;source:string;unit:string;value:number|null;timestampMs:number;quality:string;clockDomain:string;sourceKind:string}>>;dropped:number};final:{speed:number;position:number;timeMs:number};provider:string}}
 undo(){return this.project.undo()}
 redo(){return this.project.redo()}
 rename(name:string){if(this.workspace.list().some(p=>p.index!==this.workspace.selected()&&canonicalProjectName(p.name)===canonicalProjectName(name)))throw Error("Duplicate project name");this.project.edit((p: {name:string})=>{p.name=name})}
 compare(){const p=this.snapshot(); return architectures.map(architecture=>({architecture,...new Project(template(p.kind,architecture)).compare()}))}
}
