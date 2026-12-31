// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {setEntityTransform} from "../../lab/scene-model.mjs";
import type {Workbench} from "./domain";

export type Transform={position:number[];rotation:number[];scaling:number[]};
export type Scene=ReturnType<Workbench["scene"]>;
export type SceneEntity=Scene["entities"][number];
export type StagedTransform={id:string;basis:string;transform:Transform};
export function transformOf(entity:SceneEntity):Transform{
 return {position:[...entity.position],rotation:[...entity.rotation],scaling:[...entity.scaling]};
}
export function admitViewportTransform(scene:Scene,id:string,transform:Transform):Scene{
 const entity=scene.entities.find((e:SceneEntity)=>e.id===id);
 if(!entity)throw Error("Selected scene object no longer exists");
 // Numeric fields are always the canonical parent-local transform. Gizmos
 // remain root-only because world-space manipulation under nonuniform scales
 // can introduce shear that the canonical scene contract cannot represent.
 const admitted=(e:SceneEntity)=>!e.locked&&e.visible&&scene.layers.find((l:{id:string;visible:boolean})=>l.id===e.layerId)?.visible===true;
 if(!admitted(entity))throw Error("Selected object is locked or hidden");
 let ancestor=entity.parent;
 while(ancestor!==null){const parent=scene.entities.find((e:SceneEntity)=>e.id===ancestor);if(!parent||!admitted(parent))throw Error("Selected object has a locked or hidden ancestor");ancestor=parent.parent}
 // Moving a parent moves all descendants. Respect descendant locks as well.
 for(const child of scene.entities){
  if(!child.locked)continue;
  let parent=child.parent;
  while(parent!==null){
   if(parent===id)throw Error("Selected group contains a locked descendant");
   parent=scene.entities.find((candidate:SceneEntity)=>candidate.id===parent)?.parent??null;
  }
 }
 return setEntityTransform(scene,id,transform);
}
export function commitViewportTransform(model:Workbench,draft:StagedTransform){
 if(model.export()!==draft.basis)throw Error("Project changed; reselect the scene object");
 model.editScene(scene=>admitViewportTransform(scene,draft.id,draft.transform));
}
