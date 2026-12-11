import {createVehicleGeometry} from './vehicle-geometry.mjs';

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
  let parts=[],materials=[],markers=[],links=[],kind=null,mode='xray',project=null,selected=null;
  const markerMaterials={};
  for(const [name,color] of [['active',[.10,.75,.66]],['disabled',[.65,.18,.22]],['selected',[1,.74,.18]]]){
   const m=new B.StandardMaterial('ecu-'+name,scene);m.diffuseColor=new B.Color3(...color);m.emissiveColor=new B.Color3(...color).scale(.3);markerMaterials[name]=m;
  }
  const v=xyz=>new B.Vector3(...xyz);
  function clear(list){for(const item of list)item.dispose();list.length=0}
  function build(kindValue){
   // Generate the complete bounded geometry before disposing the previous one.
   const geometry=createVehicleGeometry(kindValue,{detail:'standard'});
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
   camera.setTarget(v(geometry.bounds.max.map((n,i)=>(n+geometry.bounds.min[i])/2)));camera.radius=Math.max(5,Math.max(...span)*1.6);
  }
  function applyMode(){
   for(const {mesh,part,alpha} of parts){
    mesh.setEnabled(mode!=='network');
    mesh.position.copyFrom(v(part.transform.translation.map((n,i)=>n+(mode==='exploded'?part.explodeOffset[i]:0))));
    mesh.material.alpha=mode==='xray'&&['paint','glass','interior'].includes(part.role)?Math.min(alpha,.18):alpha;
   }
   for(const m of markers)m.setEnabled(mode!=='solid');
   for(const l of links)l.setEnabled(mode!=='solid');
  }
  function sync(p,id){
   project=p;selected=id;
   if(p.kind!==kind)build(p.kind);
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
   if(info.type!==B.PointerEventTypes.POINTERPICK)return;
   const id=info.pickInfo?.pickedMesh?.metadata?.ecuId;
   if(id&&project?.ecus.some(e=>e.id===id)&&id!==selected)onSelect(id);
  });
  const resize=()=>engine.resize();globalThis.addEventListener('resize',resize);
  engine.runRenderLoop(()=>scene.render());
  return {sync,setMode(next){if(!['solid','xray','exploded','network'].includes(next))throw Error('Unknown view');mode=next;applyMode()},
   dispose(){globalThis.removeEventListener('resize',resize);engine.stopRenderLoop();scene.dispose();engine.dispose()}};
 }catch(error){scene?.dispose();engine.dispose();throw error}
}
