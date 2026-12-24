// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// PRD-359 (S2-026). A rendered-DOM count of the running shell measured 2 <svg> elements in 3,859 nodes,
// 0 <img> and 0 icon glyphs: eleven workspaces in a 126px rail, the view modes and the tab controls were
// text-only, so the rail carried no scannable shape and text alone had to carry the layout.
// Provenance and licence: every glyph below is authored in this file from primitive shapes (rect, circle,
// line, path) drawn on a 24-unit grid. Nothing is fetched, imported from a third-party icon pack or icon
// font, or embedded as a binary asset, so there is no upstream licence condition to satisfy; the file
// carries the repository Apache-2.0 notice like any other module. No glyph is an empty placeholder: each
// kind maps to at least one visible stroke, and an unknown kind returns null so the caller leaves the
// text-only button exactly as it was rather than rendering a blank shape.
// Stated limits: this proves the shapes are authored here and are marked decorative; it does not prove
// visual appropriateness, recognisability, or that a user prefers an icon to a text label. Only the 11
// workspace rail buttons, six shell toolbar actions and the file buttons are decorated.
export const SVG_NS='http://www.w3.org/2000/svg';
// [shape, ...geometry]: rect=x,y,w,h · circle=cx,cy,r · line=x1,y1,x2,y2 · path=d
export const GLYPHS={
 vehicle:[['rect',3,11,18,5],['rect',6,7,10,4],['circle',8,18,1.7],['circle',16,18,1.7]],
 architecture:[['rect',3,3,7,7],['rect',14,14,7,7],['line',6.5,10,6.5,17.5],['line',6.5,17.5,14,17.5]],
 hardware:[['rect',6,6,12,12],['line',10,6,10,2],['line',14,6,14,2],['line',10,22,10,18],['line',14,22,14,18]],
 software:[['path','M9 6 4 12l5 6'],['path','M15 6l5 6-5 6']],
 simulation:[['circle',12,12,8],['path','M10 8.5v7l6-3.5z']],
 measurement:[['rect',3,9,18,6],['line',7,9,7,12],['line',11,9,11,12],['line',15,9,15,12],['line',19,9,19,12]],
 diagnostics:[['path','M3 12h4l2-5 3 10 2-5h7']],
 requirements:[['line',4,7,16,7],['line',4,12,16,12],['line',4,17,11,17],['circle',19,17,2]],
 verification:[['path','M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z'],['path','M9 12l2.5 2.5L16 10']],
 project:[['path','M3 7h6l2 2h10v10H3z']],
 assistant:[['rect',5,8,14,9],['circle',9.5,12.5,1.2],['circle',14.5,12.5,1.2],['line',12,8,12,4],['circle',12,3,1.2]],
 create:[['line',12,5,12,19],['line',5,12,19,12]],
 save:[['path','M5 5h11l3 3v11H5z'],['rect',9,9,6,5]],
 export:[['line',12,4,12,16],['path','M8 8l4-4 4 4'],['line',4,20,20,20]],
 import:[['line',12,4,12,16],['path','M8 12l4 4 4-4'],['line',4,20,20,20]],
 search:[['circle',10.5,10.5,6],['line',15,15,20,20]],
 settings:[['circle',12,12,3.2],['line',12,3,12,7],['line',12,17,12,21],['line',3,12,7,12],['line',17,12,21,12]],
 panel:[['rect',3,5,18,14],['line',14,5,14,19]]
};
export function icon(kind){
 const parts=GLYPHS[kind];
 if(!parts||!parts.length)return null;
 const svg=document.createElementNS(SVG_NS,'svg');
 svg.setAttribute('viewBox','0 0 24 24');
 svg.setAttribute('class','ui-icon');
 svg.setAttribute('aria-hidden','true');
 svg.setAttribute('focusable','false');
 for(const part of parts){
  const shape=part[0];
  const geometry=part.slice(1);
  if(!['rect','circle','line','path'].includes(shape))continue;
  const node=document.createElementNS(SVG_NS,shape);
  if(shape==='rect')['x','y','width','height'].forEach((attr,i)=>node.setAttribute(attr,String(geometry[i])));
  else if(shape==='circle')['cx','cy','r'].forEach((attr,i)=>node.setAttribute(attr,String(geometry[i])));
  else if(shape==='line')['x1','y1','x2','y2'].forEach((attr,i)=>node.setAttribute(attr,String(geometry[i])));
  else node.setAttribute('d',String(geometry[0]));
  svg.append(node);
 }
 return svg;
}
// Every decorated control keeps its text label as the accessible name: the glyph is prepended, never
// substituted, so no label, data-i18n binding or role changes.
export const NAV_KINDS=['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant'];
export const ACTION_ICONS=[['newProject','create'],['saveProject','save'],['exportProject','export'],['commands','search'],['displaySettings','settings'],['toggleExplorer','panel'],['toggleInspector','panel']];
export function decorateIcons(root=globalThis.document){
 if(!root||typeof root.createElementNS!=='function')return 0;
 let added=0;
 for(const control of root.querySelectorAll('#nav button[data-page-id]')){
  if(control.querySelector('.ui-icon')||!NAV_KINDS.includes(control.dataset.pageId))continue;
  const glyph=icon(control.dataset.pageId);
  if(glyph){control.prepend(glyph);added+=1;}
 }
 for(const [id,kind] of ACTION_ICONS){
  const control=root.getElementById(id);
  if(!control||control.querySelector('.ui-icon'))continue;
  const glyph=icon(kind);
  if(glyph){control.prepend(glyph);added+=1;}
 }
 for(const control of root.querySelectorAll('.file-button')){
  if(control.querySelector('.ui-icon'))continue;
  const glyph=icon('import');
  if(glyph){control.prepend(glyph);added+=1;}
 }
 return added;
}
