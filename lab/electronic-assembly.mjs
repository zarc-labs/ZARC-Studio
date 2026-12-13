// Repository-authored schematic geometry. Dimensions are display units, not PCB/CAD measurements.
export function referenceAssemblyParts(ecuId){
 if(typeof ecuId!=='string'||!ecuId.length||ecuId.length>96)throw Error('Invalid ECU identity');
 const a='ecu:'+encodeURIComponent(ecuId)+'/assembly',b=a+'/pcb',p=b+'/processor';
 const parts=[];
 const add=(id,name,size,position,material,explode)=>parts.push({id,name,size,position,material,explode});
 add(a,'Enclosure base',[1.50,.07,1.02],[0,.06,0],'housing',0);
 for(const side of [-1,1]){
  add(a,'Enclosure side',[.055,.16,1.02],[side*.72,.14,0],'housing',0);
  add(a,'Enclosure end',[1.38,.16,.055],[0,.14,side*.48],'housing',0);
 }
 add(b,'PCB substrate',[1.30,.045,.84],[0,.18,0],'board',.20);
 add(b+'/bottom','Illustrative bottom copper',[1.25,.012,.79],[0,.151,0],'copper',.10);
 add(b+'/top','Illustrative top copper',[1.25,.012,.79],[0,.209,0],'copper',.32);
 for(let i=0;i<8;i++){const x=-.52+i*.14;add(b+'/top','Schematic trace',[.021,.009,.28],[x,.219,.24],'copper',.32);}
 add(p,'Processor package',[.44,.095,.37],[-.18,.27,-.11],'chip',.48);
 for(let i=0;i<8;i++)for(const side of [-1,1])add(p,'Package lead',[.022,.025,.085],[-.36+i*.05,.24,-.11+side*.205],'metal',.48);
 add(p+'/core','Illustrative CPU core',[.15,.025,.15],[-.26,.33,-.15],'core',.63);
 add(p+'/memory','Illustrative memory region',[.14,.025,.15],[-.09,.33,-.15],'memory',.63);
 add(p+'/peripheral','Illustrative peripheral',[.30,.075,.16],[.37,.26,-.17],'chip',.48);
 add(b+'/passive','Generic passive component',[.12,.06,.085],[.30,.25,.17],'passive',.48);
 add(b+'/passive','Passive contact',[.025,.06,.09],[.24,.25,.17],'metal',.48);
 add(b+'/passive','Passive contact',[.025,.06,.09],[.36,.25,.17],'metal',.48);
 return parts;
}
export function mountAssemblyGeometry({B,scene,pbr,selectedMaterial,wake}){
 const root=new B.TransformNode('reference-electronic-assembly',scene);
 const palette={housing:'#526171',board:'#176850',copper:'#b88749',chip:'#202631',core:'#5976a0',memory:'#6f599a',passive:'#c4b8a0',metal:'#b9bdc6'};
 const materials=new Map();let meshes=[],host=null,current=null;
 function clear(){for(const x of meshes)x.mesh.dispose();meshes=[];host=null;current=null;root.setEnabled(false);}
 function set(spec){
  if(!spec){clear();wake();return;}
  if(typeof spec.id!=='string'||typeof spec.exploded!=='boolean'||typeof spec.isolated!=='boolean')throw Error('Invalid assembly view');
  const parts=referenceAssemblyParts(spec.host);
  if(host!==spec.host){clear();host=spec.host;for(const part of parts){let mat=materials.get(part.material);if(!mat){mat=pbr('reference electronics '+part.material,palette[part.material],{metallic:['copper','metal','housing'].includes(part.material)?.75:.08,roughness:.5});materials.set(part.material,mat);}const mesh=B.MeshBuilder.CreateBox(part.name,{width:part.size[0],height:part.size[1],depth:part.size[2]},scene);mesh.parent=root;mesh.metadata={engineeringId:part.id};mesh.isPickable=true;meshes.push({part,mesh,mat});}}
  current={...spec};const exact=meshes.some(x=>x.part.id===spec.id);
  for(const {part,mesh,mat} of meshes){const selected=part.id===spec.id;mesh.material=selected?selectedMaterial:mat;mesh.position.set(part.position[0],part.position[1]+(spec.exploded?part.explode:0),part.position[2]);mesh.setEnabled(!spec.isolated||!exact||selected);}
  root.setEnabled(true);wake();
 }
 return {set,active:()=>current!==null,dispose(){clear();root.dispose();for(const m of materials.values())m.dispose();materials.clear();}};
}
