// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Bounded continuous-scroll windows. The normal paginated native table/tree
 * remains available as a complete, wrapping and screen-reader-friendly alternative. */
export function virtualRange(count,scrollTop,viewportHeight,rowHeight,overscan=5){
 if(!Number.isSafeInteger(count)||count<0||![scrollTop,viewportHeight,rowHeight].every(Number.isFinite)||viewportHeight<0||rowHeight<=0||!Number.isSafeInteger(overscan)||overscan<0||overscan>100)throw Error('Invalid virtual window');
 const top=Math.max(0,Math.min(scrollTop,Math.max(0,count*rowHeight-viewportHeight)));
 const first=Math.min(count,Math.floor(top/rowHeight)),last=Math.min(count,Math.ceil((top+viewportHeight)/rowHeight));
 const start=Math.max(0,first-overscan),end=Math.min(count,last+overscan);
 return {start,end,first,last,totalHeight:count*rowHeight,offset:start*rowHeight};
}
export function mountVirtualWindow({count,read,renderRow,label,kind='table',columns=[],onChoose=null,initialIndex=0,translate=null}){
 if(!Number.isSafeInteger(count)||count<1||typeof read!=='function'||typeof renderRow!=='function'||!['table','listbox'].includes(kind))throw Error('Invalid virtual window source');
 const tr=(key,fallback,params={})=>translate?translate(key,params):fallback;
 const lang=document.documentElement.lang||'en';
 const el=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;};
 const root=el('div','wp09-virtual-root'),status=el('p','hint'),viewport=el('div','wp09-virtual-scroll'),space=el('div','wp09-virtual-space'),window=el('div','wp09-virtual-window');
 const prefix='wp09-window-'+(++windowSerial),rowHeight=Math.max(44,Math.ceil((parseFloat(getComputedStyle(document.documentElement).fontSize)||14)*3.2));
 viewport.tabIndex=0;viewport.setAttribute('aria-label',label);viewport.setAttribute('role',kind==='listbox'?'listbox':'region');
 space.style.height=count*rowHeight+'px';if(kind==='table')window.setAttribute('role','list');space.append(window);viewport.append(space);
 if(kind==='table'){
  const header=el('div','wp09-virtual-header');header.style.gridTemplateColumns='repeat('+columns.length+',minmax(0,1fr))';header.setAttribute('aria-hidden','true');
  for(const name of columns){const cell=el('span');cell.textContent=name;header.append(cell);}root.append(header);
 }
 const help=el('p','hint');help.id=prefix+'-help';help.textContent=kind==='listbox'?tr('virtualWindowBrowseHelp','Use arrow keys, Home or End to browse; Enter or Space opens the focused component. Use the paginated view for full wrapping text.'):tr('virtualWindowPreviewHelp','Continuous visual preview. Scroll to browse; use the paginated native table for full headers and wrapping text.');help.lang=status.lang=lang;viewport.setAttribute('aria-describedby',help.id);root.append(help,viewport,status);
 let selected=Math.max(0,Math.min(count-1,initialIndex)),chosen=null,previous=null;
 function paint(){
  const range=virtualRange(count,viewport.scrollTop,viewport.clientHeight||320,rowHeight);
  if(kind==='listbox'&&(selected<range.start||selected>=range.end))selected=range.first;
  const key=range.start+':'+range.end+':'+range.first+':'+range.last+':'+(kind==='listbox'?selected+':'+chosen:'');
  if(key===previous)return;previous=key;window.style.transform='translateY('+range.offset+'px)';
  const rows=read(range.start,range.end-range.start);if(!Array.isArray(rows)||rows.length!==range.end-range.start)throw Error('Virtual source returned invalid window');
  const fragment=document.createDocumentFragment();
  for(let i=0;i<rows.length;i++){
   const index=range.start+i,row=renderRow(rows[i],index);row.classList.add('wp09-virtual-row');row.style.height=rowHeight+'px';
   if(kind==='listbox'){row.id=prefix+'-'+index;row.setAttribute('role','option');row.setAttribute('aria-posinset',String(index+1));row.setAttribute('aria-setsize',String(count));row.setAttribute('aria-selected',String(index===chosen));row.dataset.virtualActive=String(index===selected);row.addEventListener('click',()=>{selected=index;chosen=index;paint();onChoose?.(rows[i],index);});}
   else {row.setAttribute('role','listitem');row.setAttribute('aria-label',columns.map((name,j)=>name+': '+String(rows[i][j]??'Unavailable')).join('; '));}
   fragment.append(row);
  }
  window.replaceChildren(fragment);if(kind==='listbox')viewport.setAttribute('aria-activedescendant',prefix+'-'+selected);
  status.lang=lang;status.textContent=tr('virtualWindowStatus','Visible '+(range.first+1)+'–'+range.last+' of '+count+' · use paginated view for full wrapping text.',{first:range.first+1,last:range.last,count});
 }
 viewport.addEventListener('scroll',paint,{passive:true});
 viewport.addEventListener('keydown',e=>{
  if(kind!=='listbox')return;
  const step=Math.max(1,Math.floor(viewport.clientHeight/rowHeight));
  const next={ArrowDown:selected+1,ArrowUp:selected-1,PageDown:selected+step,PageUp:selected-step,Home:0,End:count-1}[e.key];
  if(next!==undefined){e.preventDefault();selected=Math.max(0,Math.min(count-1,next));if(selected*rowHeight<viewport.scrollTop)viewport.scrollTop=selected*rowHeight;else if((selected+1)*rowHeight>viewport.scrollTop+viewport.clientHeight)viewport.scrollTop=(selected+1)*rowHeight-viewport.clientHeight;paint();}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();chosen=selected;paint();onChoose?.(read(selected,1)[0],selected);}
 });
 return {root,viewport,get activeIndex(){return selected;},get firstIndex(){return virtualRange(count,viewport.scrollTop,viewport.clientHeight||320,rowHeight).first;},refresh(scrollTop=selected*rowHeight){viewport.scrollTop=scrollTop;paint();}};
}
let windowSerial=0;
