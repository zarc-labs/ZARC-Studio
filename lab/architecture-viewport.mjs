// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {createVehicleGeometry} from './vehicle-geometry.mjs';
import {createRenderLoopController} from './renderer.mjs';

// A separate read-only view over authored geometry. Engineering state remains in Project.
export function makeArchitectureViewport(canvas,onSelect){
 const B=globalThis.BABYLON;
 if(!B)throw Error('Local Babylon.js not installed');
 const engine=new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true});
 let scene;
 try{
  scene=new B.Scene(engine);scene.useRightHandedSystem=true;scene.clearColor=new B.Color4(.04,.07,.11,1);
  const camera=new B.ArcRotateCamera('architecture-camera',-Math.PI/3,1.08,7,new B.Vector3(0,.7,0),scene);
  camera.lowerRadiusLimit=1;camera.upperRadiusLimit=75;camera.attachControl(canvas,true);
  new B.HemisphericLight('hemisphere',new B.Vector3(0,1,0),scene).intensity=.9;
  const light=new B.DirectionalLight('key',new B.Vector3(-1,-2,1),scene);light.intensity=2;
  const meshRoot=new B.TransformNode('authored-geometry',scene);
  let parts=[],materials=[],markers=[],links=[],kind=null,mode='xray',detail='standard',project=null,selected=null,home=null;
  // Pointer hover feedback: a static outline on the hovered ECU marker. Selection stays
  // a material swap, so the two feedback states never overwrite each other. The feedback
  // contains no animation, so it is motion-free by construction.
  let hoverMesh=null;
  const hoverColor=new B.Color3(.36,.85,1);
  const markerMaterials={};
  for(const [name,color] of [['active',[.10,.75,.66]],['disabled',[.65,.18,.22]],['selected',[1,.74,.18]]]){
   const m=new B.StandardMaterial('ecu-'+name,scene);m.diffuseColor=new B.Color3(...color);m.emissiveColor=new B.Color3(...color).scale(.3);markerMaterials[name]=m;
  }
  const v=xyz=>new B.Vector3(...xyz);
  function clear(list){for(const item of list)item.dispose();list.length=0}
  function build(kindValue){
   // Generate the complete bounded geometry before disposing the previous one.
   const geometry=createVehicleGeometry(kindValue,{detail});
   clear(parts.map(p=>p.mesh));parts=[];clear(materials);
   const roles=new Map();
   for(const [role,spec] of Object.entries(geometry.materials)){
    const material=new B.PBRMaterial('geometry-'+role,scene);
    material.albedoColor=new B.Color3(...spec.baseColor.slice(0,3));material.alpha=spec.baseColor[3];
    material.metallic=spec.metallic;material.roughness=spec.roughness;material.backFaceCulling=!spec.doubleSided;
    materials.push(material);roles.set(role,{material,alpha:spec.baseColor[3]});
   }
   for(const part of geometry.components){
    const mesh=new B.Mesh(part.id,scene),data=new B.VertexData();
    data.positions=part.positions;data.normals=part.normals;data.indices=part.indices;data.uvs=part.uvs;data.applyToMesh(mesh);
    mesh.parent=meshRoot;mesh.material=roles.get(part.role).material;mesh.position.copyFrom(v(part.transform.translation));mesh.isPickable=false;
    parts.push({mesh,part,alpha:roles.get(part.role).alpha});
   }
   kind=kindValue;
   const span=geometry.bounds.max.map((n,i)=>n-geometry.bounds.min[i]);
   home={target:geometry.bounds.max.map((n,i)=>(n+geometry.bounds.min[i])/2),radius:Math.max(5,Math.max(...span)*1.6)};
   camera.setTarget(v(home.target));camera.radius=home.radius;
  }
  function applyMode(){
   for(const {mesh,part,alpha} of parts){
    mesh.setEnabled(mode!=='network'&&mode!=='isolated');
    mesh.position.copyFrom(v(part.transform.translation.map((n,i)=>n+(mode==='exploded'?part.explodeOffset[i]:0))));
    mesh.material.alpha=mode==='xray'&&['paint','glass','interior'].includes(part.role)?Math.min(alpha,.18):alpha;
   }
   for(const m of markers)m.setEnabled(mode!=='solid'&&(mode!=='isolated'||m.metadata.ecuId===selected));
   for(const l of links)l.setEnabled(mode!=='solid'&&mode!=='isolated');
  }
  function sync(p,id){
   project=p;selected=id;
   if(p.kind!==kind)build(p.kind);
   if(hoverMesh){hoverMesh.renderOutline=false;hoverMesh=null;}
   clear(markers);clear(links);
   const positions=new Map();
   for(const e of p.ecus){
    const mesh=B.MeshBuilder.CreateBox('ecu:'+e.id,{width:.22,height:.14,depth:.18},scene);
    mesh.position.copyFrom(v(e.xyz));mesh.metadata={ecuId:e.id};
    mesh.material=markerMaterials[e.id===id?'selected':e.enabled?'active':'disabled'];
    positions.set(e.id,e.xyz);markers.push(mesh);
   }
   for(const l of p.links){
    const mesh=B.MeshBuilder.CreateLines('declared-link',{points:[v(positions.get(l.from)),v(positions.get(l.to))]},scene);
    mesh.color=l.kind==='power'?new B.Color3(1,.70,.2):new B.Color3(.15,.80,.85);mesh.isPickable=false;links.push(mesh);
   }
   applyMode();
  }
  scene.onPointerObservable.add(info=>{
   if(info.type===B.PointerEventTypes.POINTERMOVE){
    // Babylon picks the mesh under the pointer for POINTERMOVE itself; consume that pick.
    const mesh=info.pickInfo?.pickedMesh??null;
    const id=mesh?.metadata?.ecuId;
    const known=id&&project?.ecus.some(e=>e.id===id)?mesh:null;
    if(hoverMesh&&hoverMesh!==known)hoverMesh.renderOutline=false;
    hoverMesh=known;
    if(hoverMesh){hoverMesh.renderOutline=true;hoverMesh.outlineColor=hoverColor;hoverMesh.outlineWidth=.006;}
    return;
   }
   if(info.type!==B.PointerEventTypes.POINTERPICK)return;
   const id=info.pickInfo?.pickedMesh?.metadata?.ecuId;
   if(id&&project?.ecus.some(e=>e.id===id)&&id!==selected)onSelect(id);
  });
  const resize=()=>engine.resize();globalThis.addEventListener('resize',resize);
  /* S1-019: the loop is owned by the guarded controller rather than started on the engine
     directly. resume() refuses a second start and dispose() stops exactly this frame callback,
     so a viewport cannot accumulate render loops the way a bare runRenderLoop call does. */
  const renderLoop=createRenderLoopController(engine,()=>scene.render());
  renderLoop.resume();
  return {sync,setMode(next){if(!['solid','xray','exploded','network','isolated'].includes(next))throw Error('Unknown view');mode=next;applyMode()},
   setDetail(next){if(!['low','standard'].includes(next))throw Error('Unknown geometry detail');if(next===detail)return;detail=next;if(project){build(project.kind);applyMode()}},
   setCamera(next){if(!home)return;camera.setTarget(v(home.target));
    if(next==='engineering'){camera.alpha=-Math.PI/3;camera.beta=1.08;camera.radius=home.radius}
    else if(next==='chase'){camera.alpha=Math.PI;camera.beta=1.2;camera.radius=home.radius*.8}
    else if(next==='cockpit'){camera.alpha=.08;camera.beta=1.45;camera.radius=1.2}
    else throw Error('Unknown camera preset')},
   dispose(){globalThis.removeEventListener('resize',resize);renderLoop.dispose();hoverMesh=null;scene.dispose();engine.dispose()},
   /* The controller surface the guard exists for: a second resume is refused while a
      suspended loop can be resumed again until the viewport is disposed. */
   get rendering(){return renderLoop.running},
   pause(){return renderLoop.suspend()},
   play(){return renderLoop.resume()}};
 }catch(error){scene?.dispose();engine.dispose();throw error}
}
