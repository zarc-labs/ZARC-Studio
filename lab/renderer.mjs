// Renderer candidate: only locally installed Babylon.js; never reads physical inputs.
export async function makeRenderer(canvas,onPick){
 const B=globalThis.BABYLON;if(!B)throw Error('Local Babylon.js not installed');
 let engine,backend='WebGL';
 if(await B.WebGPUEngine.IsSupportedAsync){try{engine=new B.WebGPUEngine(canvas);await engine.initAsync();backend='WebGPU'}catch(e){engine?.dispose();engine=null}}
 if(!engine)engine=new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true});
 const scene=new B.Scene(engine);scene.clearColor=new B.Color4(.04,.07,.11,1);
 const camera=new B.ArcRotateCamera('engineering',-Math.PI/2.5,Math.PI/3,7,new B.Vector3(0,.5,0),scene);camera.attachControl(canvas,true);camera.lowerRadiusLimit=1;camera.upperRadiusLimit=22;
 const light=new B.HemisphericLight('ambient',new B.Vector3(0,1,0),scene);light.intensity=.85;
 const directional=new B.DirectionalLight('key',new B.Vector3(-1,-2,1),scene);directional.intensity=1.3;
 function mat(name,color,alpha=1){const m=new B.StandardMaterial(name,scene);m.diffuseColor=B.Color3.FromHexString(color);m.alpha=alpha;return m}
 const bodyMat=mat('body','#4f9abe',.25),frameMat=mat('frame','#42667b'),wheelMat=mat('rubber','#20252f'),glass=mat('glass','#8ed8eb',.25),active=mat('online','#159d82'),off=mat('removed','#7c4c56'),highlight=mat('selected','#ffcc80');
 const ground=B.MeshBuilder.CreateGround('ground',{width:22,height:22},scene);ground.material=mat('ground','#182838');ground.position.y=-.12;ground.isPickable=false;
 const grid=[];for(let i=-10;i<=10;i++){for(const pair of [[[i,-.1,-10],[i,-.1,10]],[[-10,-.1,i],[10,-.1,i]]]){const m=B.MeshBuilder.CreateLines('grid',{points:pair.map(v=>new B.Vector3(...v))},scene);m.color=new B.Color3(.16,.27,.36);m.isPickable=false;grid.push(m)}}
 const root=new B.TransformNode('vehicle',scene),parts=[],wheels=[];
 function box(name,size,pos,material){const m=B.MeshBuilder.CreateBox(name,{width:size[0],height:size[1],depth:size[2]},scene);m.position.set(...pos);m.material=material;m.parent=root;m.isPickable=false;parts.push(m);return m}
 box('chassis',[4,.22,1.85],[0,.32,0],frameMat);const body=box('body',[4,.72,1.9],[0,.78,0],bodyMat);const cabin=box('cabin',[1.9,.65,1.48],[.2,1.36,0],glass);
 for(const x of [-1.4,1.4])for(const z of [-1.05,1.05]){const w=B.MeshBuilder.CreateCylinder('wheel',{diameter:.67,height:.32,tessellation:32},scene);w.position.set(x,.35,z);w.rotation.x=Math.PI/2;w.parent=root;w.material=wheelMat;w.isPickable=false;wheels.push(w)}
 let nodes=new Map(),edges=[],selected=null,view='xray',snapshot=null;
 function apply(){if(!snapshot)return;bodyMat.alpha=view==='solid'?1:.22;glass.alpha=view==='solid'?.8:.2;const isolated=view==='isolated';for(const part of parts)part.setEnabled(!isolated&&view!=='network');for(const w of wheels)w.setEnabled(!isolated&&view!=='network');body.position.y=view==='exploded'?1.9:.78;cabin.position.y=view==='exploded'?2.9:1.36;for(const e of snapshot.ecus){const m=nodes.get(e.id);m.position.set(e.xyz[0],e.xyz[1]+(view==='exploded'?1:0),e.xyz[2]);m.material=e.id===selected?highlight:e.enabled?active:off;m.setEnabled(!isolated||e.id===selected)}for(const m of edges)m.setEnabled(view==='network'||view==='xray')}
 function sync(p,id){snapshot=p;selected=id;for(const m of nodes.values())m.dispose();nodes=new Map();for(const m of edges)m.dispose();edges=[];for(const e of p.ecus){const m=B.MeshBuilder.CreateBox('ECU '+e.id,{width:.46,height:.2,depth:.37},scene);m.parent=root;m.metadata={ecu:e.id};nodes.set(e.id,m)}for(const l of p.links){const a=p.ecus.find(e=>e.id===l.from),b=p.ecus.find(e=>e.id===l.to);const m=B.MeshBuilder.CreateLines('link',{points:[new B.Vector3(...a.xyz),new B.Vector3(...b.xyz)]},scene);m.parent=root;m.color=a.enabled&&b.enabled?new B.Color3(.2,.9,.7):new B.Color3(.7,.3,.3);m.isPickable=false;edges.push(m)}apply()}
 scene.onPointerObservable.add(info=>{if(info.type===B.PointerEventTypes.POINTERPICK){const id=info.pickInfo?.pickedMesh?.metadata?.ecu;if(id)onPick(id)}});
 engine.runRenderLoop(()=>scene.render());const resize=()=>engine.resize();globalThis.addEventListener('resize',resize);
 return {backend,sync,setView(v){view=v;apply()},setCamera(v){if(v==='engineering'){camera.alpha=-Math.PI/2.5;camera.beta=Math.PI/3;camera.radius=7;camera.setTarget(new B.Vector3(0,.5,0))}else if(v==='chase'){camera.alpha=Math.PI;camera.beta=1.15;camera.radius=6;camera.setTarget(new B.Vector3(0,.6,0))}else{camera.alpha=0;camera.beta=1.45;camera.radius=1.4;camera.setTarget(new B.Vector3(-.6,1.25,0))}},quality(v){engine.setHardwareScalingLevel(v==='low'?2:1)},motion(s){for(const w of wheels)w.rotation.y=s.position/.33;root.rotation.y=s.heading},dispose(){globalThis.removeEventListener('resize',resize);engine.dispose()}}
}
