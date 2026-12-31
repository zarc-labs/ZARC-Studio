// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
// The existing domain remains authoritative. No UI logic is imported.
import { Project, template, validate, availability } from "../../lab/domain.mjs";
export type ECU={id:string;name:string;cpu:number;cost:number;enabled:boolean;xyz:number[]};
export type Service={id:string;name:string;signal:string;unit:string;cpu:number;ecu:string;version:string;requires:string[]};
export type Snapshot={version:number;name:string;kind:string;architecture:string;ecus:ECU[];services:Service[];links:{from:string;to:string;kind:string}[]};
export const architectures=["distributed","domain","zonal","centralized","hybrid"] as const;
export type Architecture=typeof architectures[number];
export const vehicleTypes=["EV","ICE","Hybrid","Commercial"] as const;
export type VehicleType=typeof vehicleTypes[number];
export class Workbench {
 private project=new Project(template());
 snapshot():Snapshot{return this.project.snapshot() as Snapshot}
 metrics(){return this.project.compare()}
 availability():Record<string,boolean>{return availability(this.project.snapshot())}
 load(kind:VehicleType,architecture:Architecture){this.project.load(template(kind,architecture))}
 assign(service:string,host:string){this.project.assign(service,host)}
 validate(){return validate(this.project.snapshot())}
 undo(){return this.project.undo()}
 redo(){return this.project.redo()}
 rename(name:string){this.project.edit((p: {name:string})=>{p.name=name})}
 compare(){const p=this.snapshot(); return architectures.map(architecture=>({architecture,...new Project(template(p.kind,architecture)).compare()}))}
}
