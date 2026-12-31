// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useEffect,useRef,useState} from "react";
import {Engine,WebGPUEngine,Scene,ArcRotateCamera,HemisphericLight,Vector3,MeshBuilder,StandardMaterial,Color3,Color4} from "babylonjs";
import type {Snapshot} from "./domain";
export function Viewport({snapshot}:{snapshot:Snapshot}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [mode,setMode]=useState("Initializing renderer");
 useEffect(()=>{
  let disposed=false;let engine:Engine|WebGPUEngine|undefined;let scene:Scene|undefined;
  const resize=()=>engine?.resize();
  async function initialize(){
   const target=canvas.current;if(!target)return;
   try{const gpu=new WebGPUEngine(target);try{await gpu.initAsync();engine=gpu}catch{gpu.dispose();throw Error("WebGPU unavailable")}}catch{try{engine=new Engine(target,true)}catch{if(!disposed)setMode("No supported graphics renderer");return}}
   if(disposed){engine.dispose();return}
   setMode(engine instanceof WebGPUEngine?"WebGPU":"WebGL fallback");
   scene=new Scene(engine);scene.clearColor=new Color4(.055,.078,.115,1);
   const camera=new ArcRotateCamera("orbit",-Math.PI/2,Math.PI/3,8,Vector3.Zero(),scene);camera.attachControl(target,true);
   new HemisphericLight("light",new Vector3(0,1,0),scene);
   const floor=MeshBuilder.CreateGround("floor",{width:10,height:10},scene);
   const mat=new StandardMaterial("floor",scene);mat.diffuseColor=new Color3(.13,.19,.25);floor.material=mat;
   for(const e of snapshot.ecus){const mesh=MeshBuilder.CreateBox(e.id,{width:.65,height:.25,depth:.45},scene);mesh.position=new Vector3(e.xyz[0],Math.max(.15,e.xyz[1]),e.xyz[2]);const material=new StandardMaterial(e.id,scene);material.diffuseColor=e.enabled?new Color3(.15,.75,.9):new Color3(.45,.45,.45);mesh.material=material;}
   engine.runRenderLoop(()=>scene?.render());window.addEventListener("resize",resize);
  }
  void initialize();return()=>{disposed=true;window.removeEventListener("resize",resize);scene?.dispose();engine?.dispose()};
 },[snapshot]);
 return <div><div className="note" role="status">{mode}</div><canvas ref={canvas} className="viewport" aria-label="Three-dimensional controller positions"/></div>;
}
