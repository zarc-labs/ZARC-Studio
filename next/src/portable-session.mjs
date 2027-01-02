// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {Workbench} from "./domain.ts";
import {validateLayout} from "./workspace-layout.ts";

const SCHEMA="zarc.studio.next.portable-session/1";
export const MAX_SESSION_BYTES=10_000_000;
const fields=["schema","workspace","assets","layout","selectedController"];
function bound(text){if(typeof text!=="string"||new TextEncoder().encode(text).length>MAX_SESSION_BYTES)throw Error("Portable session exceeds the 10 MB limit")}
function selectedController(model,id){
 if(typeof id!=="string"||id.length>256||id!==""&&!model.snapshot().ecus.some(ecu=>ecu.id===id))throw Error("Selected controller is not part of the active configuration");
 return id;
}
export function exportPortableSession(model,layout,picked){
 const data=model.exportWorkspaceWithAssets();
 const text=JSON.stringify({schema:SCHEMA,...data,layout:validateLayout(layout),selectedController:selectedController(model,picked)});
 bound(text);return text;
}
// Stage in an entirely separate workbench, then commit the validated package
// through the same authoritative workspace and manifest validation path.
export function stagePortableSession(text){
 bound(text);
 const data=JSON.parse(text);
 if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).length!==fields.length||!fields.every(key=>Object.hasOwn(data,key))||data.schema!==SCHEMA)throw Error("Unsupported portable session document");
 const model=new Workbench();
 model.importWorkspaceWithAssets(data.workspace,data.assets);
 return {data:model.exportWorkspaceWithAssets(),layout:validateLayout(data.layout),selectedController:selectedController(model,data.selectedController),projects:model.projectList(),active:model.selectedProject()};
}
export function applyPortableSession(model,staged){
 // Re-validate, including layout and controller selection, even if a caller modified the stage.
 const validated=stagePortableSession(JSON.stringify({schema:SCHEMA,...staged.data,layout:staged.layout,selectedController:staged.selectedController}));
 model.importWorkspaceWithAssets(validated.data.workspace,validated.data.assets);
 return {layout:validated.layout,selectedController:validated.selectedController};
}
