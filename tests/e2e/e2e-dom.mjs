/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Shared end-to-end harness for the virtual simulation lab UI suites under
// tests/e2e/. Two independent concerns live here, both deterministic:
//
//  1. A stand-in DOM rich enough to mount the shipped Studio panels
//     (studio/virtual-simulation.mjs, studio/scenario-editor.mjs,
//     studio/virtual-window.mjs, studio/w4-loading-states.mjs) without a
//     browser. The stand-in mirrors the real DOM where the mounted modules
//     touch it: textContent assignment clears children, append/replaceChildren
//     expand document fragments, dataset and attributes stay in sync, and
//     classList is backed by the className string.
//
//  2. A seeded pseudo-random generator (mulberry32). The suites consume a
//     "random set" of E/E architectures and scenario documents drawn from this
//     generator with FIXED base seeds, so every run exercises different
//     structures than the committed fixtures while the suite itself stays
//     byte-stable and re-runnable. Randomness is a test-data source here, not
//     a source of flakiness.
//
// HONESTY: everything mounted here is a DOM stand-in. Passing these suites is
// a synthetic end-to-end check of composition and behaviour in Node; it is not
// browser verification, physical qualification or acceptance. Browser-level
// verification remains tools/browser-smoke.mjs, which is a separate gate.

// --- seeded randomness ------------------------------------------------------

/** mulberry32: small, fast, fully deterministic for a given 32-bit seed. */
export function mulberry32(seed){
 let a=seed>>>0;
 return function(){
  a=(a+0x6d2b79f5)|0;
  let t=a;
  t=Math.imul(t^(t>>>15),t|1);
  t^=t+Math.imul(t^(t>>>7),t|61);
  return ((t^(t>>>14))>>>0)/4294967296;
 };
}

/** Random helpers bound to one seed. Every method is deterministic. */
export function createRandom(seed){
 const next=mulberry32(seed);
 const api={
  seed:seed>>>0,
  /** Uniform integer in [lo, hi], both inclusive. */
  int(lo,hi){return lo+Math.floor(next()*(hi-lo+1));},
  /** Uniform float in [lo, hi). */
  float(lo,hi){return lo+next()*(hi-lo);},
  /** True with probability p. */
  chance(p){return next()<p;},
  /** Uniform element of a non-empty array. */
  pick(items){return items[api.int(0,items.length-1)];},
  /** Fisher-Yates copy shuffled with this generator. */
  shuffle(items){const out=[...items];for(let i=out.length-1;i>0;i--){const j=api.int(0,i);[out[i],out[j]]=[out[j],out[i]];}return out;},
  /** A deterministic identifier-safe slug of the given parts. */
  id(prefix){return prefix+'-'+api.int(0,0xffffff).toString(36);},
 };
 return api;
}

// --- stand-in DOM ------------------------------------------------------------

class TextNode{
 constructor(text){this.nodeType=3;this._text=String(text);this.parentElement=null;}
 get textContent(){return this._text;}
 set textContent(value){this._text=String(value);}
}

class Element{
 constructor(tag){
  this.tagName=String(tag).toUpperCase();
  this.nodeType=1;
  this.attributes=Object.create(null);
  this.children=[];
  this.parentElement=null;
  this._text='';
  this.value='';
  this.checked=false;
  this.tabIndex=-1;
  this.lang='';
  this.dir='';
  this.id='';
  this.className='';
  this.dataset=Object.create(null);
  this.style=Object.create(null);
  this.listeners=Object.create(null);
  this.scrollTop=0;
  this.clientHeight=320;
  this.focused=false;
  this.disabled=false;
  this._closed=false;
 }
 // -- attributes / dataset ----------------------------------------------------
 setAttribute(name,value){
  const key=String(name),val=String(value);
  this.attributes[key]=val;
  if(key.startsWith('data-')){
   const camel=key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
   this.dataset[camel]=val;
  }
  if(key==='lang')this.lang=val;
  if(key==='dir')this.dir=val;
  if(key==='id')this.id=val;
  if(key==='class')this.className=val;
  if(key==='tabindex')this.tabIndex=Number.parseInt(val,10);
 }
 getAttribute(name){return Object.hasOwn(this.attributes,String(name))?this.attributes[String(name)]:null;}
 hasAttribute(name){return Object.hasOwn(this.attributes,String(name));}
 removeAttribute(name){delete this.attributes[String(name)];}
 // -- text content -------------------------------------------------------------
 get textContent(){
  if(this.children.length)return this.children.map(child=>child.textContent).join('');
  return this._text;
 }
 set textContent(value){
  // Real DOM semantics: assigning text content removes every child node.
  const previous=this.children;
  this.children=[];
  for(const child of previous)child.parentElement=null;
  this._text=value===undefined||value===null?'':String(value);
 }
 // -- tree ---------------------------------------------------------------------
 appendChild(child){
  if(child instanceof Fragment){for(const node of [...child.children])this.appendChild(node);child.children=[];return child;}
  child.parentElement=this;
  this.children.push(child);
  this._text='';
  return child;
 }
 append(...nodes){
  for(const node of nodes){
   if(node instanceof Element||node instanceof TextNode||node instanceof Fragment)this.appendChild(node);
   else throw new TypeError('append only accepts DOM-like nodes in the stand-in');
  }
  return undefined;
 }
 appendNode(node){return this.appendChild(node);}
 replaceChildren(...nodes){
  for(const child of this.children)child.parentElement=null;
  this.children=[];this._text='';
  for(const node of nodes)this.appendChild(node);
 }
 remove(){
  if(this.parentElement){
   const index=this.parentElement.children.indexOf(this);
   if(index>=0)this.parentElement.children.splice(index,1);
   this.parentElement=null;
  }
 }
 // -- events --------------------------------------------------------------------
 addEventListener(type,handler){(this.listeners[type]??=[]).push(handler);}
 removeEventListener(type,handler){this.listeners[type]=(this.listeners[type]??[]).filter(fn=>fn!==handler);}
 dispatch(type,event={}){
  const evt={type,target:this,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...event};
  for(const handler of [...(this.listeners[type]??[])])handler(evt);
  return evt;
 }
 click(){return this.dispatch('click');}
 focus(){this.focused=true;return undefined;}
 // -- dialog semantics used by cockpit-style shells ------------------------------
 close(){this._closed=true;this.dispatch('close');}
 get open(){return !this._closed;}
 // -- minimal querying -------------------------------------------------------------
 matches(selector){return matchesSelector(this,selector);}
 querySelector(selector){return this.queryAll(selector)[0]??null;}
 querySelectorAll(selector){return this.queryAll(selector);}
 queryAll(selector){
  const out=[];
  const visit=node=>{for(const child of node.children){if(matchesSelector(child,selector))out.push(child);visit(child);}};
  visit(this);
  return out;
 }
 closest(selector){
  let node=this;
  while(node){if(node instanceof Element&&node.matches(selector))return node;node=node.parentElement;}
  return null;
 }
 // -- classList ---------------------------------------------------------------------
 get classList(){
  const self=this;
  const list=()=>self.className.split(/\s+/).filter(Boolean);
  const write=items=>{self.className=[...new Set(items)].join(' ');self.setAttribute('class',self.className);};
  return {
   add(...names){write([...list(),...names]);},
   remove(...names){write(list().filter(name=>!names.includes(name)));},
   contains(name){return list().includes(name);},
   toggle(name,force){const has=list().includes(name);const want=force===undefined?!has:!!force;if(want)write([...list(),name]);else write(list().filter(item=>item!==name));return want;},
  };
 }
}

class Fragment{
 constructor(){this.nodeType=11;this.children=[];}
 appendChild(child){this.children.push(child);return child;}
 append(...nodes){for(const node of nodes)this.appendChild(node);}
}

/** Supported selector subset: 'tag', '.class', '[attr]', '[attr=value]',
 * 'tag[attr]', 'tag[attr="value"]'. Enough for the stand-in mounts and the
 * harness's own tree assertions; the suites deliberately assert through
 * data-* attributes like the shipped tests. Parsed by hand rather than by one
 * fragile regex: a character class like [^]]* silently mis-parses in JS and
 * made every '[attr=value]' selector match nothing. */
function matchesSelector(node,selector){
 if(!(node instanceof Element))return false;
 const text=String(selector).trim();
 if(!text)return false;
 if(text.startsWith('.')){const cls=text.slice(1);return cls.length>0&&node.classList.contains(cls);}
 const open=text.indexOf('[');
 if(open<0||!text.endsWith(']'))return /^[a-zA-Z][a-zA-Z0-9-]*$/.test(text)&&node.tagName===text.toUpperCase();
 const tag=text.slice(0,open);
 if(tag&&!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(tag))return false;
 if(tag&&node.tagName!==tag.toUpperCase())return false;
 const rest=text.slice(open+1,-1);
 const eq=rest.indexOf('=');
 const name=eq<0?rest:rest.slice(0,eq);
 if(!/^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(name))return false;
 if(!node.hasAttribute(name))return false;
 if(eq<0)return true;
 let value=rest.slice(eq+1);
 if(value.length>1&&value.startsWith('"')&&value.endsWith('"'))value=value.slice(1,-1);
 return node.getAttribute(name)===value;
}

/** A document stand-in with the factory surface the mounted modules use. */
export function createStandInDocument(){
 const documentElement=new Element('html');
 const doc={
  documentElement,
  body:new Element('body'),
  createElement(tag){return new Element(tag);},
  createElementNS(_ns,tag){return new Element(tag);},
  createTextNode(text){return new TextNode(text);},
  createDocumentFragment(){return new Fragment();},
  // Mounted panels guard on a DOM-like owner with createElement AND appendChild;
  // the document itself is never a mount target, so appending here is a no-op.
  appendChild(){},
 };
 documentElement.appendChild(doc.body);
 return doc;
}

/** Install the stand-in document and computed style as globals; returns the
 * previous values plus a restore function. Suites MUST restore in a finally
 * block so no global leaks across tests in the same process. */
export function installStandInDom(){
 const saved={
  document:globalThis.document,
  getComputedStyle:globalThis.getComputedStyle,
 };
 const doc=createStandInDocument();
 globalThis.document=doc;
 globalThis.getComputedStyle=element=>({
  fontSize:(element&&element.style&&element.style.fontSize)||'14px',
  visibility:'visible',
  display:'block',
  getPropertyValue:()=>'' ,
 });
 return {
  doc,
  restore(){
   if(saved.document===undefined)delete globalThis.document;else globalThis.document=saved.document;
   if(saved.getComputedStyle===undefined)delete globalThis.getComputedStyle;else globalThis.getComputedStyle=saved.getComputedStyle;
  },
 };
}

/** In-memory Storage stand-in for the i18n/asset/unit preference surfaces. */
export function createMemoryStorage(initial={}){
 const map=new Map(Object.entries(initial));
 return {
  get length(){return map.size;},
  key(index){return [...map.keys()][index]??null;},
  getItem(key){return map.has(String(key))?map.get(String(key)):null;},
  setItem(key,value){map.set(String(key),String(value));},
  removeItem(key){map.delete(String(key));},
  clear(){map.clear();},
 };
}

// --- tree assertions ------------------------------------------------------------

export function walk(root){
 const out=[];
 const visit=node=>{out.push(node);for(const child of node.children??[])visit(child);};
 visit(root);
 return out;
}

export function byAttribute(root,name,value){
 if(typeof value!=='string')throw new Error('byAttribute needs an explicit string value to match');
 return walk(root).filter(node=>node.attributes?.[name]===value);
}

export function byText(root,text){
 return walk(root).filter(node=>node.children.length===0&&node._text===text);
}

export function byTag(root,tag){
 return walk(root).filter(node=>node.tagName===String(tag).toUpperCase());
}

/** Deterministic structural serialization of a mounted tree: tag, sorted
 * attributes, own text and value. Two mounts of the same module must produce
 * byte-identical output — the stability pin used by the UX suite. */
export function serializeTree(node){
 const visit=current=>{
  if(!(current instanceof Element))return {text:current.textContent};
  const attributes=Object.keys(current.attributes).sort().map(name=>[name,current.attributes[name]]);
  const entry={tag:current.tagName,attributes};
  if(current.children.length){entry.children=current.children.map(visit);}
  else{entry.text=current._text;if(current.value!=='')entry.value=current.value;}
  return entry;
 };
 return JSON.stringify(visit(node));
}
