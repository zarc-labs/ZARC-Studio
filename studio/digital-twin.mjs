// Direct composition with the modern shell; no legacy adapter or runtime authority.
import {reference,parse,model,diff,MAX_BYTES} from '../lab/digital-twin.mjs';

export function mountTwin({root,inspector,pick,download,guard,projectIdentity,visualize,openVehicle,openTrace}){
 const el=(tag,value='')=>{const n=document.createElement(tag);n.textContent=value;return n;};
 const btn=(label,fn,key=label)=>{const n=el('button',label);n.type='button';n.dataset.twinFocus=key;n.onclick=()=>guard(fn);return n;};
 const label=(title,input)=>{const n=el('label',title);n.append(input);return n;};
 const query=el('input');query.type='search';query.maxLength=256;query.placeholder='ID, kind or name';
 const status=el('p'),results=el('div'),navigation=el('div'),details=el('div'),comparison=el('pre'),diffView=el('pre');comparison.tabIndex=0;comparison.setAttribute('role','region');comparison.setAttribute('aria-label','Comparison and dependency results');diffView.tabIndex=0;diffView.setAttribute('role','region');diffView.setAttribute('aria-label','Revision comparison');root.lang='en';inspector.lang='en';navigation.setAttribute('role','group');navigation.setAttribute('aria-label','Hierarchy path and children');results.setAttribute('role','group');results.setAttribute('aria-label','Hierarchy search results');
 status.setAttribute('role','status');
 const file=el('input');file.type='file';file.accept='.json,application/json';
 const other=el('input');other.type='file';other.accept='.json,application/json';
 let ref=null,imported=null,active=null,id=null,offset=0,childOffset=0,relationOffset=0,selection=new Set(),dirty=false,serial=null,lastHost=null,assemblyOpen=false,exploded=false,isolated=false;
 function choose(next,link=true){
  active.node(next);if(id!==next){childOffset=0;relationOffset=0;}id=next;
  if(link&&active===ref){const host=active.host(id);if(host!==null&&host!==lastHost){lastHost=host;pick(host);return;}}
  render();
 }
 function navButton(n){const b=btn(n.kind+' · '+n.name,()=>choose(n.id));b.dataset.twinFocus='node:'+n.id;b.setAttribute('aria-pressed',String(n.id===id));return b;}
 function render(){
  if(!active)return;
  const focused=document.activeElement,scope=navigation.contains(focused)?navigation:results.contains(focused)?results:details.contains(focused)?details:null,focusKey=scope?focused.dataset.twinFocus??null:null;
  const nextStatus=(active===ref?'Reference / declared configuration · no runtime evidence':'USER-SUPPLIED dataset · all source assertions unverified')+' · '+(active===ref?'active project':'imported document');if(status.textContent!==nextStatus)status.textContent=nextStatus;
  const current=active.node(id),path=active.path(id);
  navigation.replaceChildren(el('strong','Hierarchy path'),...path.map(navButton));
  const childIds=active.children(id);childOffset=Math.min(childOffset,Math.max(0,Math.floor((childIds.length-1)/100)*100));navigation.append(el('strong','Children ('+childIds.length+')'),...childIds.slice(childOffset,childOffset+100).map(cid=>navButton(active.node(cid))));
  function browse(root,total,offset,update,key){if(total<=100)return;const range=el('p',(offset+1)+'–'+Math.min(offset+100,total)+' of '+total);range.setAttribute('role','status');const prev=btn('Previous '+key,()=>{update(Math.max(0,offset-100));render();},key+'-previous'),next=btn('Next '+key,()=>{update(offset+100);render();},key+'-next');prev.disabled=offset===0;next.disabled=offset+100>=total;root.append(range,prev,next);}
  browse(navigation,childIds.length,childOffset,n=>{childOffset=n;},'children');
  const matches=query.value.trim()?active.search(query.value,offset,50):{rows:[],total:0};
  results.replaceChildren(el('p',query.value.trim()?matches.total+' matches · '+(matches.rows.length?offset+1:0)+'–'+(offset+matches.rows.length):'Enter a query to search all components.'),...matches.rows.map(navButton));
  const previous=btn('Previous results',()=>{offset=Math.max(0,offset-50);render();}),next=btn('Next results',()=>{offset+=50;render();});
  previous.dataset.twinFocus='previous';next.dataset.twinFocus='next';previous.disabled=offset===0;next.disabled=offset+matches.rows.length>=matches.total;results.append(previous,next);
  const related=active.relationships(id);
  const heading=el('h3',current.name+' · '+current.kind);heading.tabIndex=-1;heading.dataset.twinFocus='heading';
  const add=el('input');add.type='checkbox';add.dataset.twinFocus='compare-checkbox';add.checked=selection.has(id);add.onchange=()=>{if(add.checked){if(selection.size>=20){add.checked=false;status.textContent='Comparison limit reached: remove a selection before adding another.';return;}selection.add(id);}else selection.delete(id);render();};
  const item=el('pre',JSON.stringify({id:current.id,classification:active===ref?current.classification:'user-supplied (asserted '+current.classification+')',source:current.source,properties:current.properties,links:current.links,linkState:'References only; not resolved or accepted'},null,2));
  details.replaceChildren(heading,item,label('Include in comparison (max 20)',add),el('h4','Relationships ('+related.length+')'));
  for(const link of current.links)details.append(btn('Find '+link.kind+' '+link.id,()=>openTrace(link)));
  relationOffset=Math.min(relationOffset,Math.max(0,Math.floor((related.length-1)/100)*100));for(const r of related.slice(relationOffset,relationOffset+100)){const target=r.from===id?r.to:r.from;details.append(btn(r.kind+' · '+target,()=>choose(target),'relationship:'+r.kind+':'+target));}
  browse(details,related.length,relationOffset,n=>{relationOffset=n;},'relationships');
  details.append(btn('Dependency impact',()=>{const affected=active.impact(selection.size?[...selection]:[id]);comparison.textContent=affected.length+' potentially affected entities (containment, reverse allocations and dependencies; not a safety verdict)\n'+affected.slice(0,500).join('\n')+(affected.length>500?'\nRemaining entities omitted from preview.':'');}));
  details.append(btn('Compare selected',()=>{comparison.textContent=JSON.stringify(active.compare([...selection]),null,2);comparison.focus();}),btn('Clear selection',()=>{selection.clear();comparison.textContent='';render();}));
  const host=active===ref?active.host(id):null;
  if(host){details.append(btn(assemblyOpen?'Return to vehicle':'Inspect reference assembly in 3D',()=>{if(assemblyOpen){assemblyOpen=false;visualize(null);}else{visualize({host,id,exploded,isolated});assemblyOpen=true;openVehicle();}render();}));if(assemblyOpen){details.append(el('p','3D assembly: schematic reference only · not actual PCB CAD.'),btn(exploded?'Collapse assembly':'Explode assembly',()=>{exploded=!exploded;render();}),btn(isolated?'Show all parts':'Isolate selected geometry',()=>{isolated=!isolated;render();}));visualize({host,id,exploded,isolated});}}
  else if(assemblyOpen){assemblyOpen=false;visualize(null);}
  inspector.replaceChildren(details,comparison);if(focusKey){const candidates=[...scope.querySelectorAll('[data-twin-focus]')].filter(n=>!n.disabled);(candidates.find(n=>n.dataset.twinFocus===focusKey)??candidates.find(n=>n.dataset.twinFocus==='node:'+id)??candidates[0]??heading).focus({preventScroll:true});}
 }
 function install(next){if(assemblyOpen){assemblyOpen=false;visualize(null);}active=next;id=next.root;offset=0;childOffset=relationOffset=0;selection.clear();query.value='';comparison.textContent='';diffView.textContent='';render();}
 async function read(input){const f=input.files[0];input.value='';if(!f)return null;if(f.size>MAX_BYTES)throw Error('Twin file exceeds size limit');return parse(await f.text());}
 file.onchange=()=>guard(async()=>{const project=projectIdentity(),next=await read(file);if(!next||project!==projectIdentity())return;if(dirty&&!confirm('Replace unexported imported twin?'))return;imported=next;dirty=true;install(next);});
 other.onchange=()=>guard(async()=>{const project=projectIdentity(),base=active,next=await read(other);if(!next||project!==projectIdentity()||active!==base)return;diffView.textContent=JSON.stringify(diff(base,next),null,2);});
 query.oninput=()=>{offset=0;render();};
 root.replaceChildren(status,btn('Active reference',()=>{if(ref)install(ref);}),btn('Imported twin',()=>{if(!imported)throw Error('No imported dataset in this project');install(imported);}),label('Import portable twin',file),btn('Export active twin',()=>{download('zarc-digital-twin.json',JSON.stringify(active.document()));if(active===imported)dirty=false;}),label('Compare with revision JSON',other),diffView,navigation,label('Search entire hierarchy',query),results);
 return {
  refresh(p,projectId,revision,host){
   const signature=JSON.stringify([projectId,revision,p]);
   if(signature!==serial){const wasReference=!active||active===ref;ref=reference(p,projectId,String(revision));serial=signature;if(wasReference){active=ref;try{active.node(id);}catch{id=ref.root;}selection=new Set([...selection].filter(x=>{try{active.node(x);return true;}catch{return false;}}));offset=0;}}
   if(active===ref&&host!==lastHost){lastHost=host;childOffset=relationOffset=0;const candidate='ecu:'+encodeURIComponent(host??'');try{ref.node(candidate);id=candidate;}catch{id=ref.root;}}
   render();
  },
  focusHost(){if(assemblyOpen){assemblyOpen=false;visualize(null);}if(ref&&active!==ref){install(ref);}lastHost=null;},
  pickGeometry(componentId){if(active===ref&&assemblyOpen)choose(componentId);},
  assemblyActive:()=>assemblyOpen,
  snapshot(){return {imported:imported?.document()??null,dirty};},
  restore(a){if(assemblyOpen){assemblyOpen=false;visualize(null);}exploded=false;isolated=false;imported=a?.imported?model(a.imported):null;dirty=a?.dirty===true;ref=null;active=null;serial=null;id=null;lastHost=null;selection.clear();comparison.textContent='';diffView.textContent='';query.value='';offset=0;childOffset=relationOffset=0;},
  dirty:()=>dirty
 };
}
