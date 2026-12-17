// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Presentation-only desktop layout model. No project data or native authority. */
// The native shell and presentation reducer admit the same named perspectives.
export const desktopWorkspacePages=Object.freeze(['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant']);
const pages=new Set(desktopWorkspacePages);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v);
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function requireValid(condition){if(!condition)throw Error('Invalid desktop layout');}
function bounds(v){requireValid(exact(v,['x','y','width','height'])&&int(v.x,-100000,100000)&&int(v.y,-100000,100000)&&int(v.width,1,32768)&&int(v.height,1,32768));return {...v};}
export function recoverWindowBounds(requested,displays){
 const r=bounds(requested);requireValid(Array.isArray(displays)&&displays.length>0&&displays.length<=32);
 const work=Array.from(displays,bounds);
 const overlap=d=>Math.max(0,Math.min(r.x+r.width,d.x+d.width)-Math.max(r.x,d.x))*Math.max(0,Math.min(r.y+r.height,d.y+d.height)-Math.max(r.y,d.y));
 // Caller supplies primary first. Prefer greatest visible area; use primary if disconnected.
 const d=work.reduce((best,next)=>overlap(next)>overlap(best)?next:best,work[0]);
 const width=Math.min(r.width,d.width),height=Math.min(r.height,d.height);
 return {x:Math.max(d.x,Math.min(r.x,d.x+d.width-width)),y:Math.max(d.y,Math.min(r.y,d.y+d.height-height)),width,height};
}
export function validateDesktopLayout(value){
 requireValid(exact(value,['version','revision','windows'])&&value.version===1&&int(value.revision,0,Number.MAX_SAFE_INTEGER)&&Array.isArray(value.windows)&&value.windows.length>=1&&value.windows.length<=10);
 const ids=new Set(),tabs=new Set();let nodes=0;
 function unique(v){requireValid(id(v)&&!ids.has(v));ids.add(v);return v;}
 function tree(v,depth){
  requireValid(depth<=10&&++nodes<=39&&v&&typeof v==='object');
  if(v.kind==='group'){
   requireValid(exact(v,['kind','id','tabs','active'])&&Array.isArray(v.tabs)&&v.tabs.length>=1&&v.tabs.length<=pages.size&&v.tabs.includes(v.active));
   const groupId=unique(v.id);for(const tab of v.tabs){requireValid(pages.has(tab)&&!tabs.has(tab));tabs.add(tab);}
   return {kind:'group',id:groupId,tabs:v.tabs.slice(),active:v.active};
  }
  requireValid(exact(v,['kind','id','direction','ratio','first','second'])&&v.kind==='split'&&['horizontal','vertical'].includes(v.direction)&&int(v.ratio,10,90));
  return {kind:'split',id:unique(v.id),direction:v.direction,ratio:v.ratio,first:tree(v.first,depth+1),second:tree(v.second,depth+1)};
 }
 return {version:1,revision:value.revision,windows:Array.from(value.windows,w=>{requireValid(exact(w,['id','bounds','root']));return {id:unique(w.id),bounds:bounds(w.bounds),root:tree(w.root,0)};})};
}
function replace(node,target,fn){if(node.id===target)return fn(node);if(node.kind==='group')return node;const first=replace(node.first,target,fn),second=replace(node.second,target,fn);return first&&second?{...node,first,second}:first??second;}
function locate(node,target){return node.id===target?node:node.kind==='split'?locate(node.first,target)??locate(node.second,target):null;}
function lookup(windows,target){for(const w of windows){const node=locate(w.root,target);if(node)return {w,node};}throw Error('Unknown layout node');}
// Optimistic revision check is layout-only; engineering writes remain in the native workspace store.
export function editDesktopLayout(current,expectedRevision,action){
 const v=validateDesktopLayout(current);if(v.revision!==expectedRevision||v.revision===Number.MAX_SAFE_INTEGER)throw Error('Stale desktop layout revision');
 requireValid(action&&typeof action==='object');
 const group=target=>{const found=lookup(v.windows,target);requireValid(found.node.kind==='group');return found;};
 function update(target,fn){const {w}=lookup(v.windows,target);w.root=replace(w.root,target,fn);}
 function remove(source,tab){const {node}=group(source);requireValid(node.tabs.includes(tab));update(source,n=>{const tabs=n.tabs.filter(x=>x!==tab);return tabs.length?{...n,tabs,active:n.active===tab?tabs[0]:n.active}:null;});v.windows=v.windows.filter(w=>w.root);}
 switch(action.kind){
  case 'activate':{requireValid(exact(action,['kind','group','tab']));const {node}=group(action.group);requireValid(node.tabs.includes(action.tab));node.active=action.tab;break;}
  case 'resize':{requireValid(exact(action,['kind','split','ratio'])&&int(action.ratio,10,90));const {node}=lookup(v.windows,action.split);requireValid(node.kind==='split');node.ratio=action.ratio;break;}
  case 'move':{
   requireValid(exact(action,['kind','source','target','tab','index'])&&int(action.index,0,pages.size));const {node}=group(action.source);requireValid(node.tabs.includes(action.tab));group(action.target);
   if(action.source===action.target){node.tabs=node.tabs.filter(x=>x!==action.tab);requireValid(action.index<=node.tabs.length);node.tabs.splice(action.index,0,action.tab);node.active=action.tab;break;}
   remove(action.source,action.tab);const dest=group(action.target).node;requireValid(action.index<=dest.tabs.length);dest.tabs.splice(action.index,0,action.tab);dest.active=action.tab;break;
  }
  case 'split':{
   requireValid(exact(action,['kind','source','target','tab','split','group','direction','side'])&&['first','second'].includes(action.side));const {node}=group(action.source);requireValid(node.tabs.includes(action.tab)&&(action.source!==action.target||node.tabs.length>1));group(action.target);
   remove(action.source,action.tab);const fresh={kind:'group',id:action.group,tabs:[action.tab],active:action.tab};update(action.target,n=>({kind:'split',id:action.split,direction:action.direction,ratio:50,first:action.side==='first'?fresh:n,second:action.side==='first'?n:fresh}));break;
  }
  case 'detach':{
   requireValid(exact(action,['kind','source','tab','window','group','bounds']));remove(action.source,action.tab);v.windows.push({id:action.window,bounds:bounds(action.bounds),root:{kind:'group',id:action.group,tabs:[action.tab],active:action.tab}});break;
  }
  case 'reattach-window':{
   // Preserve the detached window's entire split tree, including active tabs.
   requireValid(exact(action,['kind','window','target','split','direction','side','ratio'])&&id(action.split)&&['horizontal','vertical'].includes(action.direction)&&['first','second'].includes(action.side)&&int(action.ratio,10,90));
   const sourceWindow=v.windows.find(w=>w.id===action.window),destination=group(action.target);
   requireValid(sourceWindow&&sourceWindow!==destination.w&&action.split!==sourceWindow.id&&!v.windows.some(w=>w.id===action.split||locate(w.root,action.split)));
   const detachedRoot=sourceWindow.root;
   update(action.target,n=>({kind:'split',id:action.split,direction:action.direction,ratio:action.ratio,first:action.side==='first'?detachedRoot:n,second:action.side==='first'?n:detachedRoot}));
   v.windows=v.windows.filter(w=>w!==sourceWindow);break;
  }
  case 'recover-displays':{
   // Work areas are supplied by the trusted display host; no OS or project I/O here.
   requireValid(exact(action,['kind','displays']));
   for(const w of v.windows)w.bounds=recoverWindowBounds(w.bounds,action.displays);
   break;
  }
  case 'open':{
   requireValid(exact(action,['kind','group','tab'])&&pages.has(action.tab));const {node}=group(action.group);
   node.tabs.push(action.tab);node.active=action.tab;break;
  }
  case 'close':{
   requireValid(exact(action,['kind','group','tab']));remove(action.group,action.tab);break;
  }
  case 'bounds':{requireValid(exact(action,['kind','window','bounds']));const w=v.windows.find(w=>w.id===action.window);requireValid(w);w.bounds=bounds(action.bounds);break;}
  default:throw Error('Unknown desktop layout action');
 }
 v.revision++;return validateDesktopLayout(v);
}
