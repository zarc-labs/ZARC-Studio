// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useEffect,useRef,useState} from "react";
import {Engine,WebGPUEngine,Scene,ArcRotateCamera,HemisphericLight,Vector3,MeshBuilder,Mesh,TransformNode,VertexData,PBRMaterial,StandardMaterial,Color3,Color4} from "babylonjs";
import {encodeReferenceGlb} from "../../lab/vehicle-geometry.mjs";
import {parseAsset,parseAssetAndDigest,assetLimits} from "../../lab/gltf.mjs";
import {terrainMeshData,ENVIRONMENT_KINDS} from "../../lab/environment-generator.mjs";
import type {Snapshot,Workbench} from "./domain";
type Asset=ReturnType<typeof parseAsset>;
export function Viewport({snapshot,model,transaction}:{snapshot:Snapshot;model:Workbench;transaction:(action:()=>unknown,message:string)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),file=useRef<HTMLInputElement>(null),request=useRef(0);
 const [mode,setMode]=useState("Initializing renderer"),[asset,setAsset]=useState<Asset|null>(null),[error,setError]=useState(""),[digest,setDigest]=useState(""),[environment,setEnvironment]=useState("test-track"),[seed,setSeed]=useState(1);
 useEffect(()=>()=>{request.current++},[]);
 async function importAsset(f:File){const current=++request.current;try{if(f.size>assetLimits.bytes)throw Error("Asset exceeds the existing admission limit");const data=await parseAssetAndDigest(new Uint8Array(await f.arrayBuffer()));if(current!==request.current)return;setAsset(data.value as Asset);setDigest(data.sha256);setError("")}catch(e){if(current===request.current)setError(e instanceof Error?e.message:String(e))}}
 useEffect(()=>{
  let disposed=false;let engine:Engine|WebGPUEngine|undefined;let scene:Scene|undefined;
  const resize=()=>engine?.resize();
  async function initialize(){
   const target=canvas.current;if(!target)return;
   try{const gpu=new WebGPUEngine(target);try{await gpu.initAsync();engine=gpu}catch{gpu.dispose();throw Error("WebGPU unavailable")}}catch{try{engine=new Engine(target,true)}catch{if(!disposed)setMode("No supported graphics renderer");return}}
   if(disposed){engine.dispose();return}
   setMode(engine instanceof WebGPUEngine?"WebGPU":"WebGL fallback");
   try{
    scene=new Scene(engine);scene.useRightHandedSystem=true;scene.clearColor=new Color4(.055,.078,.115,1);
    const camera=new ArcRotateCamera("orbit",-Math.PI/2,Math.PI/3,8,Vector3.Zero(),scene);camera.attachControl(target,true);
    new HemisphericLight("light",new Vector3(0,1,0),scene);
    const floor=MeshBuilder.CreateGround("floor",{width:10,height:10},scene);
    const mat=new StandardMaterial("floor",scene);mat.diffuseColor=new Color3(.13,.19,.25);floor.material=mat;
    const source=asset??parseAsset(encodeReferenceGlb(snapshot.kind,"low"));
    for(const [i,part] of source.meshes.entries()){
      const mesh=new Mesh(part.name||"part-"+i,scene),vertices=new VertexData();
      vertices.positions=Array.from(part.positions);vertices.indices=Array.from(part.indices);vertices.normals=Array.from(part.normals);if(part.uvs)vertices.uvs=Array.from(part.uvs);vertices.applyToMesh(mesh);
      const material=new PBRMaterial("part-"+i,scene);const color=part.material.baseColor;material.albedoColor=new Color3(color[0],color[1],color[2]);material.alpha=color[3];material.metallic=part.material.metallic;material.roughness=part.material.roughness;material.backFaceCulling=!part.material.doubleSided;mesh.material=material;
    }
    for(const e of snapshot.ecus){const mesh=MeshBuilder.CreateBox(e.id,{width:.35,height:.18,depth:.3},scene);mesh.position=new Vector3(e.xyz[0],Math.max(.15,e.xyz[1]),e.xyz[2]);const material=new StandardMaterial(e.id,scene);material.diffuseColor=e.enabled?new Color3(.15,.75,.9):new Color3(.45,.45,.45);mesh.material=material;}
    const sceneNodes=new Map<string,TransformNode>();for(const entity of snapshot.scene?.entities??[]){const node=new TransformNode(entity.id,scene);node.position=new Vector3(...entity.position as [number,number,number]);node.rotation=new Vector3(...entity.rotation as [number,number,number]);node.scaling=new Vector3(...entity.scaling as [number,number,number]);node.setEnabled(entity.visible&&snapshot.scene?.layers.find((l:{id:string})=>l.id===entity.layerId)?.visible===true);sceneNodes.set(entity.id,node);const d=entity.dimensions;const part=entity.kind==="box"?MeshBuilder.CreateBox(entity.id+"-mesh",{width:d.width,height:d.height,depth:d.depth},scene):entity.kind==="sphere"?MeshBuilder.CreateSphere(entity.id+"-mesh",{diameter:d.diameter},scene):entity.kind==="cylinder"?MeshBuilder.CreateCylinder(entity.id+"-mesh",{diameter:d.diameter,height:d.height},scene):entity.kind==="torus"?MeshBuilder.CreateTorus(entity.id+"-mesh",{diameter:d.diameter,thickness:d.thickness},scene):null;if(part){part.parent=node;part.position=new Vector3(...entity.meshOffset as [number,number,number]);const m=new StandardMaterial(entity.id+"-material",scene);m.diffuseColor=new Color3(.7,.45,.2);part.material=m;}}for(const entity of snapshot.scene?.entities??[]){if(entity.parent){const node=sceneNodes.get(entity.id),parent=sceneNodes.get(entity.parent);if(node&&parent)node.parent=parent;}}
    if(snapshot.environment){floor.setEnabled(false);const terrain=terrainMeshData(snapshot.environment.terrain);const mesh=new Mesh("terrain",scene),vertices=new VertexData();vertices.positions=Array.from(terrain.positions);vertices.indices=Array.from(terrain.indices);vertices.normals=Array.from(terrain.normals);vertices.applyToMesh(mesh);mesh.material=mat}
    engine.runRenderLoop(()=>scene?.render());window.addEventListener("resize",resize);
   }catch(e){if(!disposed)setMode("Renderer error: "+String(e));scene?.dispose();engine.dispose();engine=undefined}
  }
  void initialize();return()=>{disposed=true;window.removeEventListener("resize",resize);scene?.dispose();engine?.dispose()};
 },[snapshot,asset]);
 return <div><div className="panel-actions"><input ref={file} type="file" accept=".glb,.gltf" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void importAsset(f)}}/><button onClick={()=>file.current?.click()}>Import local GLB/glTF</button><button onClick={()=>{request.current++;setAsset(null);setDigest("");setError("")}}>Restore authored geometry</button></div>{error&&<p role="alert">{error}</p>}<div className="note" role="status">{mode} · {asset?"Imported geometry; texture rendering is not migrated":"Authored fictional vehicle"}</div>{digest&&<p className="wrap-pre">Asset SHA-256: {digest}</p>}<canvas ref={canvas} className="viewport" aria-label="Three-dimensional vehicle and virtual controller positions"/><h2>Virtual environment</h2><label>Environment<select value={environment} onChange={e=>setEnvironment(e.target.value)}>{ENVIRONMENT_KINDS.filter(k=>k!=="custom").map(k=><option key={k}>{k}</option>)}</select></label><label>Seed<input type="number" min={0} max={4294967295} value={seed} onChange={e=>setSeed(Number(e.target.value))}/></label><button onClick={()=>transaction(()=>model.setEnvironment(environment,seed),"Validated virtual environment created")}>Generate environment</button><button onClick={()=>transaction(()=>model.clearEnvironment(),"Environment cleared")}>Clear</button>{snapshot.environment&&<p>{snapshot.environment.name} · {snapshot.environment.roads.length} roads · {snapshot.environment.buildings.length} buildings declared. Terrain rendering only.</p>}</div>;
}
