// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Direct composition with the modern shell; no legacy adapter or runtime authority.
import {reference,parse,model,diff,MAX_BYTES,fromDbc} from '../lab/digital-twin.mjs';
import {verifyArtifactSignature} from '../requirements/artifact-signature.mjs';
import {fromGltf,fromKicadNetlist,fromKicadBoard,sourceDigest} from '../lab/twin-imports.mjs';
import {createAssetRegistry,parseAssetRegistry,mergeAssetRegistries,MAX_REGISTRY_BYTES} from '../lab/twin-registry.mjs';
import {importedBoardParts,importedMeshParts,describeAssemblyPresentation} from '../lab/electronic-assembly.mjs';
import {parseAsset} from '../lab/gltf.mjs';
import {mountVirtualWindow} from './virtual-window.mjs';

export function mountTwin({root,inspector,pick,download,guard,projectIdentity,visualize,openVehicle,openTrace,graphRoot=null,referenceLifecycle=null,changeReferenceLifecycle=null,referenceObservation=null}){
 const el=(tag,value='')=>{const n=document.createElement(tag);n.textContent=value;return n;};
 const btn=(label,fn,key=label)=>{const n=el('button',label);n.type='button';n.dataset.twinFocus=key;n.onclick=()=>guard(fn);return n;};
 const label=(title,input)=>{const n=el('label',title);n.append(input);return n;};
 const query=el('input');query.type='search';query.maxLength=256;query.placeholder='ID, kind or name';
 const status=el('p'),results=el('div'),navigation=el('div'),details=el('div'),comparison=el('pre'),diffView=el('pre');comparison.tabIndex=0;comparison.setAttribute('role','region');comparison.setAttribute('aria-label','Comparison and dependency results');diffView.tabIndex=0;diffView.setAttribute('role','region');diffView.setAttribute('aria-label','Revision comparison');root.lang='en';inspector.lang='en';if(graphRoot)graphRoot.lang='en';navigation.setAttribute('role','group');navigation.setAttribute('aria-label','Hierarchy path and children');results.setAttribute('role','group');results.setAttribute('aria-label','Hierarchy search results');
 status.setAttribute('role','status');
 const file=el('input');file.type='file';file.accept='.json,application/json';
 const other=el('input');other.type='file';other.accept='.json,application/json';
 let ref=null,imported=null,active=null,id=null,offset=0,childOffset=0,relationOffset=0,selection=new Set(),dirty=false,serial=null,lastHost=null,assemblyOpen=false,exploded=false,isolated=false,graphOffset=0,importEpoch=0,signatureEvidence=null,childVirtual=false,childVirtualView=null,childVirtualId=null;
 let importedView=null,assemblyTextOpen=false,assemblyOffset=0;
 let inspectionBookmarks=[];
 const bookmarkBox=el('details'),bookmarkRows=el('div'),bookmarkStatus=el('p');bookmarkStatus.setAttribute('role','status');
 function bookmarkMatches(b){if(!active)return false;const scope=active.scope();return b.datasetId===scope.datasetId&&b.revision===scope.revision;}
 function renderBookmarks(){
  bookmarkRows.replaceChildren();
  for(const entry of inspectionBookmarks){
   const row=el('div'),matches=bookmarkMatches(entry);row.append(el('span',entry.name+' · '+entry.nodeId+' · '+entry.revision+(matches?'':' · other revision')));
   const open=btn('Open inspection',()=>{
    if(!bookmarkMatches(entry))throw Error('Select the bookmarked dataset and exact revision first.');
    active.node(entry.nodeId);choose(entry.nodeId);
   });open.disabled=!matches;
   row.append(open,btn('Remove bookmark',()=>{inspectionBookmarks=inspectionBookmarks.filter(b=>b!==entry);renderBookmarks();}));bookmarkRows.append(row);
  }
  bookmarkStatus.textContent=inspectionBookmarks.length+' / 32 local inspection bookmarks · exact dataset revision only.';
 }
 const rememberInspection=btn('Bookmark selected component',()=>{
  if(!active)throw Error('Select a component first.');
  const scope=active.scope(),node=active.node(id);
  if(inspectionBookmarks.some(b=>bookmarkMatches(b)&&b.nodeId===id))throw Error('Component already bookmarked for this revision.');
  if(inspectionBookmarks.length>=32)throw Error('Bookmark limit reached; remove one first.');
  inspectionBookmarks.push({...scope,nodeId:node.id,name:node.name});renderBookmarks();
 });
 bookmarkBox.append(el('summary','Project inspection bookmarks'),el('p','Retained only within this open project session. No cross-revision identity inferred.'),rememberInspection,bookmarkStatus,bookmarkRows);
 const assemblyText=el('section');assemblyText.setAttribute('aria-label','Electronic assembly text inspection');assemblyText.lang='en';
 let registry=createAssetRegistry(),registryDirty=false,registryEpoch=0;
 const registryStatus=el('p','No registry associations.');registryStatus.setAttribute('role','status');
 const registryQuery=el('input');registryQuery.type='search';registryQuery.maxLength=256;
 const registryRows=el('div'),registryReviewStatus=el('p');registryReviewStatus.setAttribute('role','status');
 let registryPage=0;
 function renderRegistryReview(){
  const q=registryQuery.value.trim().toLowerCase(),all=registry.document().bindings,rows=all.filter(b=>!q||Object.values(b).some(v=>String(v).toLowerCase().includes(q)));
  registryPage=Math.max(0,Math.min(registryPage,Math.ceil(rows.length/50)-1));const start=registryPage*50;
  registryRows.replaceChildren();
  for(const binding of rows.slice(start,start+50)){
   const row=el('section');row.append(el('strong',binding.nodeId+' · '+binding.kind),el('p',binding.datasetId+' · '+binding.revision+' · '+binding.assetId),el('p',binding.basis));
   const owner=registry;
   row.append(btn('Remove association',()=>{
    if(registry!==owner)throw Error('Registry changed; review again.');
    if(!confirm('Remove this local revision-scoped association? The component and other aliases will remain unchanged.'))return;
    const doc=registry.document();doc.bindings=doc.bindings.filter(b=>!(b.datasetId===binding.datasetId&&b.revision===binding.revision&&b.nodeId===binding.nodeId));
    registry=createAssetRegistry(doc);registryDirty=true;registryEpoch++;updateRegistry();render();
   }));
   registryRows.append(row);
  }
  registryReviewStatus.textContent=rows.length+' matching associations · '+(rows.length?(start+1)+'–'+Math.min(start+50,rows.length):'none')+' · operator declarations only.';
  registryPrevious.disabled=registryPage===0;registryNext.disabled=start+50>=rows.length;
 }
 const registryPrevious=btn('Previous associations',()=>{registryPage--;renderRegistryReview();}),registryNext=btn('Next associations',()=>{registryPage++;renderRegistryReview();});
 registryQuery.oninput=()=>{registryPage=0;renderRegistryReview();};
 const updateRegistry=()=>{registryStatus.textContent=registry.count()+' explicit revision-scoped associations · '+(registryDirty?'unexported changes':'portable registry')+' · operator assertions only';renderRegistryReview();};
 const signedFile=el('input');signedFile.type='file';signedFile.accept='.json,application/json';
 const publicKey=el('input');publicKey.type='file';publicKey.accept='.der,.spki';
 const signature=el('input');signature.type='file';signature.accept='.sig';
 const pin=el('input');pin.type='text';pin.maxLength=64;pin.placeholder='64 hex characters';
 const signedStatus=el('p','No signed dataset verified.');signedStatus.setAttribute('role','status');
 function choose(next,link=true){
  active.node(next);if(next!==id){graphOffset=0;childOffset=relationOffset=0;assemblyOffset=0;childVirtualView=null;childVirtualId=null;}id=next;
  if(link&&active===ref){const host=active.host(id);if(host!==null&&host!==lastHost){lastHost=host;pick(host);return;}}
  render();
 }
 function navButton(n){const b=btn(n.kind+' · '+n.name,()=>choose(n.id));b.dataset.twinFocus='node:'+n.id;b.setAttribute('aria-pressed',String(n.id===id));return b;}
 function renderGraph(){
  if(!graphRoot||!active)return;
  const focusKey=graphRoot.contains(document.activeElement)?document.activeElement.dataset.twinFocus:null;
  let view=active.neighborhood(id,graphOffset,30);const maxOffset=Math.max(0,Math.floor((view.total-1)/30)*30);if(graphOffset>maxOffset){graphOffset=maxOffset;view=active.neighborhood(id,graphOffset,30);}const lookup=new Map(view.nodes.map(n=>[n.id,n]));
  const heading=el('h2','Engineering relationship graph');
  const scope=el('p',(active===ref?'Reference / declared configuration':'User-supplied; assertions unverified')+' · '+view.total+' incident containment and relationship edges');scope.setAttribute('role','status');
  const center=el('div');center.append(el('strong','Selected component'),navButton(lookup.get(id)));
  const list=el('div');list.className='twin-relationship-graph';
  for(const edge of view.edges){const row=el('div');row.className='twin-relationship-row';row.append(navButton(lookup.get(edge.from)),el('span',edge.kind+' → · '+edge.classification),navButton(lookup.get(edge.to)));list.append(row);}
  const prev=btn('Previous relationships',()=>{graphOffset=Math.max(0,graphOffset-30);renderGraph();}),next=btn('Next relationships',()=>{graphOffset+=30;renderGraph();});prev.dataset.twinFocus='graph-previous';next.dataset.twinFocus='graph-next';prev.disabled=graphOffset===0;next.disabled=graphOffset+view.edges.length>=view.total;
  graphRoot.replaceChildren(heading,scope,center,list,prev,next);if(focusKey){const buttons=[...graphRoot.querySelectorAll('button[data-twin-focus]')].filter(b=>!b.disabled);(buttons.find(b=>b.dataset.twinFocus===focusKey)??buttons.find(b=>b.dataset.twinFocus==='node:'+id)??buttons[0])?.focus({preventScroll:true});}
 }
 function render(){
  if(!active)return;
  renderBookmarks();
  const focused=document.activeElement,scope=navigation.contains(focused)?navigation:results.contains(focused)?results:details.contains(focused)?details:graphRoot?.contains(focused)?graphRoot:null,focusKey=scope?focused.dataset.twinFocus??null:null,comparisonFocused=focused===comparison;
  const nextStatus=(active===ref?'Reference / declared configuration · no runtime evidence':'USER-SUPPLIED dataset · all source assertions unverified')+' · '+(active===ref?'active project':'imported document')+(active===imported&&signatureEvidence?' · signature verified against operator-pinned key; independent source trust not established':'');if(status.textContent!==nextStatus)status.textContent=nextStatus;
  const current=active.node(id),path=active.path(id);
  navigation.replaceChildren(el('strong','Hierarchy path'),...path.map(navButton));
  let children=active.childrenPage(id,childOffset,100);const clamped=Math.min(childOffset,Math.max(0,Math.floor((children.total-1)/100)*100));if(clamped!==childOffset){childOffset=clamped;children=active.childrenPage(id,childOffset,100);}navigation.append(el('strong','Children ('+children.total+')'));
  if(childVirtual&&children.total>100){
   const initial=childVirtualId===id?childVirtualView?.activeIndex??childOffset:childOffset;
   const captured=active,parent=id,view=mountVirtualWindow({count:children.total,read:(start,length)=>captured.childrenPage(parent,start,length).rows,renderRow:n=>{const row=el('div',n.kind+' · '+n.name);row.title=row.textContent;return row;},label:'Continuous hierarchy children',kind:'listbox',onChoose:n=>guard(()=>choose(n.id)),initialIndex:initial});
   childVirtualView=view;childVirtualId=id;view.viewport.dataset.twinFocus='child-virtual-window';navigation.append(btn('Return to paginated children',()=>{childOffset=Math.floor(view.activeIndex/100)*100;childVirtual=false;childVirtualView=null;render();navigation.querySelector('[data-twin-focus="children-preview"]')?.focus();},'children-return'),view.root);view.refresh();
  }else{childVirtualView=null;childVirtualId=null;navigation.append(...children.rows.map(navButton));}
  function browse(root,total,offset,update,key){if(total<=100)return;const range=el('p',(offset+1)+'–'+Math.min(offset+100,total)+' of '+total);range.setAttribute('role','status');const prev=btn('Previous '+key,()=>{update(Math.max(0,offset-100));render();},key+'-previous'),next=btn('Next '+key,()=>{update(offset+100);render();},key+'-next');prev.disabled=offset===0;next.disabled=offset+100>=total;root.append(range,prev,next);}
  if(!childVirtual||children.total<=100){browse(navigation,children.total,childOffset,n=>{childOffset=n;},'children');if(children.total>100)navigation.append(btn('Continuous children preview',()=>{childVirtual=true;render();childVirtualView?.viewport.focus({preventScroll:true});},'children-preview'));}
  const matches=query.value.trim()?active.search(query.value,offset,50):{rows:[],total:0};
  results.replaceChildren(el('p',query.value.trim()?matches.total+' matches · '+(matches.rows.length?offset+1:0)+'–'+(offset+matches.rows.length):'Enter a query to search all components.'),...matches.rows.map(navButton));
  const previous=btn('Previous results',()=>{offset=Math.max(0,offset-50);render();}),next=btn('Next results',()=>{offset+=50;render();});
  previous.dataset.twinFocus='previous';next.dataset.twinFocus='next';previous.disabled=offset===0;next.disabled=offset+matches.rows.length>=matches.total;results.append(previous,next);
  const related=active.relationships(id);
  const heading=el('h3',current.name+' · '+current.kind);heading.tabIndex=-1;heading.dataset.twinFocus='heading';
  const add=el('input');add.type='checkbox';add.dataset.twinFocus='compare-checkbox';add.checked=selection.has(id);add.onchange=()=>{if(add.checked){if(selection.size>=20){add.checked=false;status.textContent='Comparison limit reached: remove a selection before adding another.';return;}selection.add(id);}else selection.delete(id);render();};
  const rawRecord={id:current.id,classification:active===ref?current.classification:'user-supplied (asserted '+current.classification+')',source:current.source,properties:current.properties,links:current.links,linkState:'References only; not resolved or accepted'};
  // PRD-276: this <pre> was the whole primary content for a selected component, so the inspector
  // led with internal keys (projectEcuId, declaredCpu, linkState) and hyphenated state tokens.
  // Labelled fields lead now; the byte-identical record stays behind an explicit disclosure.
  // Field names are English on purpose: this panel declares root.lang='en'/inspector.lang='en'.
  const declared=rawRecord.properties??{};
  const fields=el('dl');fields.dataset.twinFocus='component-properties';
  const field=(name,value)=>{fields.append(el('dt',name),el('dd',String(value)));};
  field('Identifier',rawRecord.id);
  field('Configuration state',String(rawRecord.classification).replaceAll('-',' '));
  field('Source',rawRecord.source);
  field('Enabled',Object.hasOwn(declared,'enabled')?(declared.enabled?'Declared enabled':'Declared disabled'):'Undeclared');
  field('Declared CPU budget',Object.hasOwn(declared,'declaredCpu')?declared.declaredCpu:'Undeclared');
  field('Source component id',Object.hasOwn(declared,'projectEcuId')?declared.projectEcuId:'Undeclared');
  field('Referenced links',rawRecord.links.length);
  field('Link status',rawRecord.linkState);
  const item=el('pre',JSON.stringify(rawRecord,null,2));item.tabIndex=0;item.setAttribute('role','region');item.setAttribute('aria-label','Selected component properties raw record');item.dataset.twinFocus='raw-component-properties';
  const rawToggle=el('details');rawToggle.append(el('summary','Show raw record'),item);
  details.replaceChildren(heading,fields,rawToggle,label('Include in comparison (max 20)',add),el('h4','Relationships ('+related.length+')'));
  const associated=registry.lookup(active,id);
  details.append(el('h4','Durable asset identity'),el('p',associated?'Operator-associated asset '+associated.assetId+' · '+associated.basis:'No explicit registry association for this revision and component.'));
  if(associated){details.append(btn('Inspect asset aliases',()=>{comparison.textContent=JSON.stringify(registry.aliases(associated.assetId),null,2);comparison.focus();}));}
  else{details.append(btn('Register new asset identity',()=>{const basis=prompt('Describe the basis for this identity association (not verification evidence)');if(!basis)return;registry=registry.bind(active,id,{assetId:crypto.randomUUID(),basis:basis.trim()});registryDirty=true;updateRegistry();render();}),btn('Associate existing asset identity',()=>{const assetId=prompt('Existing asset UUID from this registry');if(!assetId)return;if(!registry.aliases(assetId.trim()).length)throw Error('Asset UUID not found in registry');const basis=prompt('Describe the explicit association basis across datasets or revisions');if(!basis)return;registry=registry.bind(active,id,{assetId:assetId.trim(),basis:basis.trim()});registryDirty=true;updateRegistry();render();}));}
  for(const link of current.links)details.append(btn('Find '+link.kind+' '+link.id,()=>openTrace(link)));
  relationOffset=Math.min(relationOffset,Math.max(0,Math.floor((related.length-1)/100)*100));for(const r of related.slice(relationOffset,relationOffset+100)){const target=r.from===id?r.to:r.from;details.append(btn(r.kind+' · '+target,()=>choose(target),'relationship:'+r.kind+':'+target));}
  browse(details,related.length,relationOffset,n=>{relationOffset=n;},'relationships');
  details.append(btn('Dependency impact',()=>{const affected=active.impact(selection.size?[...selection]:[id]);comparison.textContent=affected.length+' potentially affected entities (containment, reverse allocations and dependencies; not a safety verdict)\n'+affected.join('\n');comparison.focus();},'dependency-impact'));
  details.append(btn('Compare selected',()=>{comparison.textContent=JSON.stringify(active.compare([...selection]),null,2);comparison.focus();}),btn('Clear selection',()=>{selection.clear();comparison.textContent='';render();}));
  const host=active===ref?(active.host(id)??lastHost):null;
  if(host&&referenceLifecycle){
   details.append(el('h4','Virtual component configuration lifecycle'));
   try{
    const scope=active.scope(),state=referenceLifecycle(scope,host);
    details.append(el('p',state.name+' · '+(state.enabled?'Declared enabled':'Declared disabled')+' · '+state.services.filter(s=>s.available).length+' / '+state.services.length+' declared services available. No physical or runtime state inferred.'));
    if(referenceObservation){
     const componentId=id,referenceModel=active;
     const readObservation=()=>{if(active!==referenceModel||id!==componentId)throw Error('Twin selection changed; inspect again.');return referenceObservation(scope,host,componentId);};
     details.append(el('h4','Historical measurement binding'),el('p','Select a matching reference signal and exact cursor A timestamp in Measurement Studio. Inspection creates a retained observation snapshot only; it does not change model state or establish live telemetry.'),btn('Inspect selected retained observation',()=>{comparison.textContent=JSON.stringify(readObservation(),null,2);comparison.focus();},'reference-observation-inspect'),btn('Export selected retained observation',()=>download('zarc-twin-retained-observation.json',JSON.stringify(readObservation(),null,2),'application/json'),'reference-observation-export'));
    }
    if(changeReferenceLifecycle)details.append(btn(state.enabled?'Disable virtual host configuration':'Enable virtual host configuration',()=>changeReferenceLifecycle(scope,state),'virtual-host-lifecycle'));
   }catch(error){details.append(el('p','Virtual configuration unavailable: '+error.message));}
  }else if(active!==ref)details.append(el('p','Imported component lifecycle is documentary only; no project configuration action is available.'));
  const boardAvailable=active===imported&&active.node(active.root).properties.assetFormat==='KiCad PCB inspection profile';
  const importedAvailable=active===imported&&(boardAvailable||importedView?.model===active);
  const canView=!!host||importedAvailable;
  function viewSpec(){
   if(host)return {host,id,exploded,isolated};
   if(!importedView||importedView.model!==active){const b=importedBoardParts(active);importedView={model:active,...b,kind:'board'};}
   return {host:'imported:'+active.scope().datasetId,id,exploded:importedView.kind==='board'&&exploded,isolated,parts:importedView.parts,imported:true};
  }
  if(canView){
   const textToggle=btn(assemblyTextOpen?'Close assembly text inspection':'Inspect assembly without 3D',()=>{assemblyTextOpen=!assemblyTextOpen;assemblyOffset=0;render();},'assembly-text-toggle');textToggle.setAttribute('aria-pressed',String(assemblyTextOpen));details.append(textToggle);
   details.append(btn(assemblyOpen?'Return to vehicle':host?'Inspect reference assembly in 3D':'Inspect imported geometry in 3D',()=>{if(assemblyOpen){assemblyOpen=false;visualize(null);}else{visualize(viewSpec());assemblyOpen=true;openVehicle();}render();},'assembly-visual-toggle'));
   if(assemblyOpen||assemblyTextOpen){
    const board=host||boardAvailable;
    if(board){const explode=btn(exploded?'Collapse assembly':'Explode assembly',()=>{exploded=!exploded;render();},'assembly-explode');explode.setAttribute('aria-pressed',String(exploded));details.append(explode);}
    const isolate=btn(isolated?'Show all parts':'Isolate selected geometry',()=>{isolated=!isolated;assemblyOffset=0;render();},'assembly-isolate');isolate.setAttribute('aria-pressed',String(isolated));details.append(isolate);
    if(assemblyTextOpen){
     assemblyText.replaceChildren(el('h4','Assembly display inventory'),el('p',host?'Schematic reference only; dimensions are display units, not measured CAD.':'Normalized user-supplied display; not verified physical CAD.'));
     try{
      const description=describeAssemblyPresentation(viewSpec()),rows=description.parts.filter(p=>p.visible);
      assemblyOffset=Math.min(assemblyOffset,Math.max(0,Math.floor((rows.length-1)/100)*100));
      const summary=el('p',description.visible+' of '+description.total+' primitives visible · '+(description.exploded?'exploded':'collapsed')+' · '+(description.isolationApplied?'selected part isolated':description.isolated?'no exact geometric match; all parts remain visible':'all parts shown'));
      const geometryScope=active.scope(),geometryRoot=active.node(active.root),hierarchyIds=new Set(active.document().nodes.map(n=>n.id));
      const geometryReview={schema:'zarc.studio.assembly-geometry-review/1',dataset:geometryScope,selectedComponent:id,classification:description.classification,declaredSource:geometryRoot.source,sourceProperties:geometryRoot.properties,inventory:{total:description.total,visible:description.visible,linkedPrimitives:description.parts.filter(p=>hierarchyIds.has(p.id)).length,unlinkedPrimitives:description.parts.filter(p=>!hierarchyIds.has(p.id)).length,meshPrimitives:description.parts.filter(p=>p.shape==='mesh').length,visibleTriangles:rows.reduce((n,p)=>n+(p.triangles??0),0)},displayOnly:true,physicalDimensionsVerified:false,acceptance:'NOT RUN'};
      assemblyText.append(summary,el('p',geometryReview.inventory.linkedPrimitives+' primitives with exact hierarchy identifiers · '+geometryReview.inventory.unlinkedPrimitives+' unlinked · '+geometryReview.inventory.visibleTriangles+' visible mesh triangles. No physical allocation inferred.'),btn('Export geometry and assembly review',()=>download('zarc-assembly-geometry-review.json',JSON.stringify({...geometryReview,display:description},null,2),'application/json'),'geometry-review-export'));
      const region=el('div');region.className='table-wrap';region.tabIndex=0;region.dataset.twinFocus='assembly-table';region.setAttribute('role','region');region.setAttribute('aria-label','Assembly display primitives');
      const table=el('table'),caption=el('caption','Visible primitives; positions and dimensions in display units');table.append(caption);const head=table.createTHead().insertRow();
      for(const name of ['Part','Material','Shape','Position','Size / triangles','Selected']){const th=el('th',name);th.scope='col';head.append(th);}
      const body=table.createTBody();for(const p of rows.slice(assemblyOffset,assemblyOffset+100)){const row=body.insertRow();const part=btn(p.name+' · '+p.id,()=>choose(p.id),'assembly-part:'+p.index);part.setAttribute('aria-pressed',String(p.selected));try{active.node(p.id);row.insertCell().append(part);}catch{row.insertCell().textContent=p.name+' · '+p.id+' (no hierarchy selection)';}for(const v of [p.material,p.shape,JSON.stringify(p.position),p.size?JSON.stringify(p.size):String(p.triangles)+' triangles',p.selected?'Yes':'No'])row.insertCell().textContent=v;}
      region.append(table);assemblyText.append(region);
      const prev=btn('Previous assembly parts',()=>{assemblyOffset=Math.max(0,assemblyOffset-100);render();},'assembly-previous'),next=btn('Next assembly parts',()=>{assemblyOffset+=100;render();},'assembly-next');prev.disabled=assemblyOffset===0;next.disabled=assemblyOffset+100>=rows.length;assemblyText.append(el('p','Showing '+(rows.length?assemblyOffset+1:0)+'–'+Math.min(assemblyOffset+100,rows.length)+' of '+rows.length),prev,next,btn('Export assembly display description',()=>download('zarc-assembly-display.json',JSON.stringify(description,null,2)),'assembly-export'));
     }catch(error){const message=el('p','Assembly display inventory unavailable: '+error.message+'; engineering hierarchy remains available.');message.setAttribute('role','status');assemblyText.append(message);}
     details.append(assemblyText);
    }
    if(assemblyOpen){details.append(el('p',host?'3D assembly: schematic reference only · not actual PCB CAD.':importedView.description));visualize(viewSpec());}
   }
  }else{assemblyTextOpen=false;if(assemblyOpen){assemblyOpen=false;visualize(null);}}
  if(details.parentNode!==inspector||comparison.parentNode!==inspector)inspector.replaceChildren(details,comparison);renderGraph();if(comparisonFocused)comparison.focus({preventScroll:true});if(focusKey){const candidates=[...scope.querySelectorAll('[data-twin-focus]')].filter(n=>!n.disabled);(candidates.find(n=>n.dataset.twinFocus===focusKey)??candidates.find(n=>n.dataset.twinFocus==='node:'+id)??candidates[0]??heading).focus({preventScroll:true});}
 }
 function install(next){clearRevisionReview();assemblyTextOpen=false;assemblyOffset=0;exploded=false;isolated=false;if(assemblyOpen){assemblyOpen=false;visualize(null);}active=next;id=next.root;offset=0;graphOffset=0;childOffset=relationOffset=0;childVirtual=false;childVirtualView=null;childVirtualId=null;selection.clear();query.value='';comparison.textContent='';diffView.textContent='';render();}
 async function read(input){const f=input.files[0];input.value='';if(!f)return null;if(f.size>MAX_BYTES)throw Error('Twin file exceeds size limit');return parse(await f.text());}
 file.onchange=()=>guard(async()=>{const epoch=++importEpoch,project=projectIdentity(),next=await read(file);if(!next||project!==projectIdentity()||epoch!==importEpoch)return;if(dirty&&!confirm('Replace unexported imported twin?'))return;signatureEvidence=null;signedStatus.textContent='No signed dataset verified.';importedView=null;imported=next;dirty=true;install(next);});
 async function bytes(input,max){const f=input.files[0];if(!f||f.size<1||f.size>max)throw Error('Missing or oversized signed import file');return new Uint8Array(await f.arrayBuffer());}
 async function importSigned(){const expected=pin.value.trim().toLowerCase();if(!/^[a-f0-9]{64}$/.test(expected))throw Error('Enter independently obtained SHA-256 public-key fingerprint');const epoch=++importEpoch,project=projectIdentity();const [data,key,sig]=await Promise.all([bytes(signedFile,5000000),bytes(publicKey,8192),bytes(signature,8192)]);const result=await verifyArtifactSignature(data,key,sig);if(!result.valid||result.keySha256!==expected)throw Error('Signature or pinned key mismatch; dataset refused');const next=parse(new TextDecoder('utf-8',{fatal:true}).decode(data));if(project!==projectIdentity()||epoch!==importEpoch)return;if(dirty&&!confirm('Replace unexported imported twin?'))return;signatureEvidence={...result,operatorPin:expected,sourceTrust:'OPERATOR PIN ONLY; independent identity not established'};signedStatus.textContent='Signature valid · artifact '+result.artifactSha256+' · key '+result.keySha256+' · independent source trust not established';importedView=null;imported=next;dirty=true;install(next);}
 let revisionReview=null,revisionEpoch=0;
 const revisionStatus=el('p','No revision comparison retained.');revisionStatus.setAttribute('role','status');
 const revisionExport=btn('Export revision comparison',()=>{
  if(!revisionReview||revisionReview.base!==active||revisionReview.project!==projectIdentity())throw Error('Revision comparison is stale; reopen comparison file.');
  download('zarc-twin-revision-comparison.json',JSON.stringify(revisionReview.report,null,2),'application/json');
 });revisionExport.disabled=true;
 function clearRevisionReview(){revisionEpoch++;revisionReview=null;diffView.textContent='';revisionStatus.textContent='No revision comparison retained.';revisionExport.disabled=true;}
 other.onchange=()=>guard(async()=>{
  clearRevisionReview();const epoch=revisionEpoch,project=projectIdentity(),base=active;
  if(!base)throw Error('Select a base twin first.');
  const next=await read(other);if(!next||epoch!==revisionEpoch||project!==projectIdentity()||active!==base)return;
  const changes=diff(base,next),before=base.scope(),after=next.scope();
  const report={schema:'zarc.studio.twin-revision-review/1',scope:'DECLARED_DATASET_COMPARISON',base:before,candidate:after,changes,summary:{nodes:Object.fromEntries(Object.entries(changes.nodes).map(([k,v])=>[k,v.length])),edges:Object.fromEntries(Object.entries(changes.edges).map(([k,v])=>[k,v.length]))},sourceAuthentication:'NOT VERIFIED',acceptance:'NOT RUN'};
  revisionReview={base,project,report};diffView.textContent=JSON.stringify(report,null,2);revisionStatus.textContent=before.revision+' → '+after.revision+' · declared comparison only; neither dataset modified.';revisionExport.disabled=false;
 });
 const revisionClear=btn('Clear revision comparison',clearRevisionReview);
 query.oninput=()=>{offset=0;render();};
 const dbcFile=el('input');dbcFile.type='file';dbcFile.accept='.dbc,.txt';const datasetId=el('input');datasetId.type='text';datasetId.maxLength=128;const datasetRevision=el('input');datasetRevision.type='text';datasetRevision.maxLength=128;
 const dbc=el('details');dbc.append(el('summary','Import restricted CAN DBC'),el('p','Imports declared participants, messages and signals only. No physical ECU mapping or runtime values are inferred.'),label('Stable dataset identity',datasetId),label('Dataset revision',datasetRevision),label('DBC source',dbcFile),btn('Import DBC hierarchy',async()=>{const epoch=++importEpoch,project=projectIdentity(),f=dbcFile.files[0];if(!f||f.size>262144)throw Error('Missing or oversized DBC source');const scope={datasetId:datasetId.value.trim(),revision:datasetRevision.value.trim(),source:'User-provided DBC '+f.name.slice(0,256)};const next=fromDbc(await f.text(),scope);if(project!==projectIdentity()||epoch!==importEpoch)return;if(dirty&&!confirm('Replace unexported imported twin?'))return;signatureEvidence=null;signedStatus.textContent='No signed dataset verified.';importedView=null;imported=next;dirty=true;install(next);}));
 const geometryFile=el('input');geometryFile.type='file';geometryFile.accept='.glb,.gltf';
 const netlistFile=el('input');netlistFile.type='file';netlistFile.accept='.net,.txt';
 const boardFile=el('input');boardFile.type='file';boardFile.accept='.kicad_pcb';
 const sourceId=el('input');sourceId.type='text';sourceId.maxLength=128;
 const sourceRevision=el('input');sourceRevision.type='text';sourceRevision.maxLength=128;
 async function importEngineeringSource(input,kind){
  const epoch=++importEpoch,project=projectIdentity(),f=input.files[0],max=kind==='gltf'?MAX_BYTES:1048576;
  if(!f||f.size<1||f.size>max)throw Error('Missing or oversized engineering source');
  const scope={datasetId:sourceId.value.trim(),revision:sourceRevision.value.trim(),source:'User-provided '+f.name.slice(0,256)};
  const data=new Uint8Array(await f.arrayBuffer());if(data.length!==f.size)throw Error('Source length changed');
  scope.sha256=await sourceDigest(data);
  const next=kind==='gltf'?fromGltf(data,scope):(kind==='board'?fromKicadBoard:fromKicadNetlist)(new TextDecoder('utf-8',{fatal:true}).decode(data),scope);
  const view=kind==='gltf'?{model:next,parts:importedMeshParts(parseAsset(data)),kind:'gltf',description:'User-supplied admitted mesh triangles; uniformly normalized display; declared base PBR factors, no texture maps or physical allocation.'}:null;
  if(project!==projectIdentity()||epoch!==importEpoch)return;
  if(dirty&&!confirm('Replace unexported imported twin?'))return;
  signatureEvidence=null;signedStatus.textContent='No signed dataset verified.';importedView=view;imported=next;dirty=true;install(next);
 }
 const engineeringSource=el('details');
 engineeringSource.append(el('summary','Import CAD geometry or EDA netlist'),el('p','Restricted self-contained glTF/GLB geometry inventory or KiCad exported S-expression netlist D/E or bounded PCB layout/stackup inventory. PCB inspection is partial; one exterior outline with supported disjoint cutouts, bounded round/oval through-drills, both-side basic pad contours and stored simple copper polygons; no DRC or general hole reconstruction. Select the imported dataset to inspect supported board geometry or admitted glTF mesh triangles in the vehicle viewport. No physical allocation, stackup, wiring voltage or actual runtime is inferred.'),label('Stable source dataset identity',sourceId),label('Source revision',sourceRevision),label('glTF / GLB source',geometryFile),btn('Import geometry inventory',()=>importEngineeringSource(geometryFile,'gltf')),label('KiCad netlist source',netlistFile),btn('Import netlist hierarchy',()=>importEngineeringSource(netlistFile,'kicad')),label('KiCad PCB board source',boardFile),btn('Import PCB inventory',()=>importEngineeringSource(boardFile,'board')));
 const registryFile=el('input');registryFile.type='file';registryFile.accept='.json,application/json';
 const registryBox=el('details');registryBox.append(el('summary','Portable asset identity registry'),el('p','Associate selected components explicitly using durable UUIDs. Save the registry file and reopen it in a later session; association does not establish physical identity or supplier trust.'),registryStatus,label('Filter registry associations',registryQuery),registryReviewStatus,registryPrevious,registryNext,registryRows,label('Open saved registry',registryFile),btn('Import asset registry',async()=>{const epoch=++registryEpoch,f=registryFile.files[0];if(!f||f.size>MAX_REGISTRY_BYTES)throw Error('Missing or oversized registry');const next=parseAssetRegistry(await f.text());if(epoch!==registryEpoch)return;if(registryDirty&&!confirm('Replace unexported asset registry associations?'))return;registry=next;registryDirty=false;updateRegistry();render();}),btn('Merge saved registry',async()=>{const epoch=++registryEpoch,f=registryFile.files[0];if(!f||f.size>MAX_REGISTRY_BYTES)throw Error('Missing or oversized registry');const next=parseAssetRegistry(await f.text());if(epoch!==registryEpoch)return;const review=mergeAssetRegistries(registry.document(),next.document());if(!confirm('Merge '+review.added+' new associations and retain '+review.repeated+' identical associations?'))return;registry=review.registry;registryDirty=registryDirty||review.added>0;updateRegistry();render();}),btn('Export asset registry',()=>{download('zarc-twin-asset-registry.json',registry.exportText());registryDirty=false;updateRegistry();}));
 updateRegistry();
 const signed=el('details');signed.append(el('summary','Verify detached dataset signature'),el('p','Use an independently obtained trusted public-key fingerprint. RSA-PSS/SHA-256; exact source bytes; 5 MB limit. Signature validity alone does not establish source authority.'),label('Signed dataset JSON',signedFile),label('DER SPKI public key',publicKey),label('Detached binary signature',signature),label('Expected public-key SHA-256',pin),btn('Verify and import',importSigned),signedStatus,btn('Export signature verification report',()=>{if(!signatureEvidence)throw Error('No verified signature report');download('zarc-twin-signature-review.json',JSON.stringify(signatureEvidence,null,2));}));
 root.replaceChildren(status,btn('Active reference',()=>{if(ref)install(ref);}),btn('Imported twin',()=>{if(!imported)throw Error('No imported dataset in this project');install(imported);}),label('Import portable twin',file),dbc,engineeringSource,registryBox,signed,btn('Export active twin',()=>{download('zarc-digital-twin.json',JSON.stringify(active.document()));if(active===imported)dirty=false;}),label('Compare with revision JSON',other),revisionStatus,revisionExport,revisionClear,diffView,bookmarkBox,navigation,label('Search entire hierarchy',query),results);
 return {
  refresh(p,projectId,revision,host){
   const signature=JSON.stringify([projectId,revision,p]);
   if(signature!==serial){if(active===ref)clearRevisionReview();const wasReference=!active||active===ref;ref=reference(p,projectId,String(revision));serial=signature;if(wasReference){active=ref;try{active.node(id);}catch{id=ref.root;}selection=new Set([...selection].filter(x=>{try{active.node(x);return true;}catch{return false;}}));offset=0;}}
   if(active===ref&&host!==lastHost){lastHost=host;graphOffset=0;childOffset=relationOffset=0;const candidate='ecu:'+encodeURIComponent(host??'');try{ref.node(candidate);id=candidate;}catch{id=ref.root;}}
   render();
  },
  focusHost(){if(assemblyOpen){assemblyOpen=false;visualize(null);}if(ref&&active!==ref){install(ref);}lastHost=null;},
  pickGeometry(componentId){if(assemblyOpen&&(active===ref||active===imported))choose(componentId);},
  assemblyActive:()=>assemblyOpen,
  snapshot(){return {imported:imported?.document()??null,dirty,inspectionBookmarks:structuredClone(inspectionBookmarks)};},
  restore(a){inspectionBookmarks=Array.isArray(a?.inspectionBookmarks)?structuredClone(a.inspectionBookmarks.slice(0,32)):[];renderBookmarks();clearRevisionReview();assemblyTextOpen=false;assemblyOffset=0;importedView=null;importEpoch++;graphOffset=0;childVirtual=false;childVirtualView=null;childVirtualId=null;signatureEvidence=null;signedStatus.textContent='No current-session signature verification; reopen original signed bytes to verify again.';if(assemblyOpen){assemblyOpen=false;visualize(null);}exploded=false;isolated=false;imported=a?.imported?model(a.imported):null;dirty=a?.dirty===true;ref=null;active=null;serial=null;id=null;lastHost=null;selection.clear();comparison.textContent='';diffView.textContent='';query.value='';offset=0;childOffset=relationOffset=0;},
  dirty:()=>dirty||registryDirty
 };
}
