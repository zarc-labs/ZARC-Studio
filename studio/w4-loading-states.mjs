// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* D-20 Studio loading and empty-state surfaces.
   Provenance: DELEGATED_AGENT_DECISIONS_2026-12-21. No reviewer, approver, signer,
   review date or owner handle is recorded here; none was supplied, and none is claimed.

   Two halves live in this file on purpose. The first is a DOM-free, clock-free model
   (classifyEmptyState, emptyStateContract, createBusyMonitor) that the test corpus drives
   directly. The second is the browser binding (createBusyIndicator, buildEmptyState,
   renderEmptyState, clearEmptyState), which only touches a document when it is called, so
   importing this module under node never reaches for a DOM.

   WHAT IS HONEST HERE, and what is not:

   - An empty state must name its own cause. "No records at all" and "your filter matched
     nothing" are different facts, and the shell used to render the same bare prose for both
     or nothing at all. classifyEmptyState therefore returns "filtered" only when the CALLER
     supplies a pre-filter total strictly greater than the visible count. A caller that cannot
     say how many records existed before filtering gets "no-data", never an invented claim
     that a filter excluded something.
   - A populated region is never an empty state, whatever phase the host reports. A failed or
     still-running refresh keeps showing the records already on screen instead of blanking a
     list that has content.
   - createBusyMonitor takes its clock as an injected function and refuses to run without one.
     This module never reads a wall clock, storage or the network, matching the convention the
     cockpit and render kernels follow.
   - The busy indicator is thresholded on purpose. DEFAULT_ANNOUNCE_AFTER_MS exists so that the
     many trivial handlers routed through the application guard do not flash a status line on
     every click. A threshold of zero announces immediately.
   - Nothing here measures progress. There is no percentage, no estimated remaining time and
     no completion claim anywhere in this module: the monitor counts outstanding operations and
     reports elapsed milliseconds, which is all it actually knows.
   - Every thrown value carries a machine-readable tag rather than a sentence. These are
     programmer errors, not operator-facing prose, so no translation is invented for them.

   Stated limits: this module renders into a caller-supplied document and measures nothing. It
   does not qualify a product, and a passing test over it is not a review. Product acceptance:
   NOT RUN. */

export const EMPTY_PHASES=Object.freeze(['ready','loading','failed']);
export const EMPTY_KINDS=Object.freeze(['ready','loading','failed','filtered','no-data']);

// Below this an operation counts as instantaneous and is never announced.
export const DEFAULT_ANNOUNCE_AFTER_MS=150;

/* Classify what a region should say.
   visible  rows the region is about to render; required non-negative integer.
   total    records that existed before any filter, or null when the caller cannot say.
            A "filtered" verdict requires this value and requires it to exceed visible.
   phase    what the host is doing: 'ready', 'loading' or 'failed'. */
export function classifyEmptyState({visible=0,total=null,phase='ready'}={}){
 if(!EMPTY_PHASES.includes(phase))throw new RangeError('EMPTY_PHASE:'+String(phase));
 if(!Number.isInteger(visible)||visible<0)throw new RangeError('VISIBLE_NOT_INTEGER');
 if(total!==null){
  if(!Number.isInteger(total)||total<0)throw new RangeError('TOTAL_NOT_INTEGER');
  if(total<visible)throw new RangeError('TOTAL_BELOW_VISIBLE');
 }
 // Content on screen outranks every phase: never blank a populated region.
 if(visible>0)return 'ready';
 if(phase==='loading')return 'loading';
 if(phase==='failed')return 'failed';
 // Only a supplied pre-filter total can justify blaming a filter.
 if(total!==null&&total>visible)return 'filtered';
 return 'no-data';
}

/* Accessibility contract for one kind. A load failure is the only kind that is an error;
   the rest are polite status, because an empty result set is not a fault. */
export function emptyStateContract(kind){
 if(!EMPTY_KINDS.includes(kind))throw new RangeError('EMPTY_KIND:'+String(kind));
 return Object.freeze({kind,
  isError:kind==='failed',
  role:kind==='failed'?'alert':'status',
  announce:kind!=='ready',
  retryable:kind==='failed'});
}

/* Count outstanding operations and report when the oldest has run long enough to be worth
   telling the operator about. `now` must be injected. */
export function createBusyMonitor({announceAfterMs=DEFAULT_ANNOUNCE_AFTER_MS,now}={}){
 if(typeof now!=='function')throw new TypeError('CLOCK_INJECTION_REQUIRED');
 if(!Number.isFinite(announceAfterMs)||announceAfterMs<0)throw new RangeError('ANNOUNCE_AFTER_MS_INVALID');
 const outstanding=[];
 const listeners=new Set();
 const snapshot=()=>{
  const depth=outstanding.length;
  // The earliest outstanding start is the longest-running operation. Announcing on it is the
  // conservative reading, and elapsed-since-that-start is the only figure this model supports.
  const started=depth?Math.min.apply(null,outstanding.map(entry=>entry.at)):null;
  const elapsedMs=started===null?0:Math.max(0,now()-started);
  return Object.freeze({depth,elapsedMs,announced:depth>0&&elapsedMs>=announceAfterMs,
   labels:Object.freeze(outstanding.map(entry=>entry.label).filter(label=>label!==null))});
 };
 const emit=()=>{const state=snapshot();for(const listener of listeners)listener(state);};
 const begin=label=>{
  const entry={label:typeof label==='string'&&label.length?label:null,at:now()};
  outstanding.push(entry);
  emit();
  let ended=false;
  return ()=>{
   if(ended)return;
   ended=true;
   const index=outstanding.indexOf(entry);
   if(index>=0)outstanding.splice(index,1);
   emit();
  };
 };
 return Object.freeze({begin,snapshot,
  // A binding may attach after construction: the application guard owns the monitor from the
  // moment it is created, long before any live region exists.
  subscribe(listener){
   if(typeof listener!=='function')throw new TypeError('LISTENER_REQUIRED');
   listeners.add(listener);
   return ()=>listeners.delete(listener);
  },
  get depth(){return outstanding.length;},
  async run(label,task){const end=begin(label);try{return await task();}finally{end();}}});
}

/* ---- browser binding ---------------------------------------------------------- */

/* Build one empty-state block. `copy` carries the host's already-translated strings keyed by
   kind; this module holds no prose of its own. */
export function buildEmptyState({doc,kind,copy,action=null}){
 if(!doc||typeof doc.createElement!=='function')throw new TypeError('DOCUMENT_REQUIRED');
 const contract=emptyStateContract(kind);
 if(kind==='ready')throw new RangeError('EMPTY_STATE_READY:'+kind);
 const block=doc.createElement('div');
 block.className='empty-state';
 block.dataset.emptyState=kind;
 block.setAttribute('role',contract.role);
 if(contract.announce)block.setAttribute('aria-live','polite');
 const message=doc.createElement('p');
 message.className='empty-state-message';
 message.textContent=String(copy[kind]??'');
 block.append(message);
 if(contract.retryable&&action&&typeof action.label==='string'&&action.label.length&&typeof action.run==='function'){
  const control=doc.createElement('button');
  control.type='button';
  control.className='empty-state-action';
  control.textContent=action.label;
  control.onclick=()=>action.run();
  block.append(control);
 }
 return Object.freeze({block,contract});
}

/* Render one empty-state block into a region, replacing whatever the region held. */
export function renderEmptyState({doc,root,kind,copy,action=null}){
 if(!root||typeof root.replaceChildren!=='function')throw new TypeError('REGION_REQUIRED');
 const built=buildEmptyState({doc,kind,copy,action});
 root.replaceChildren(built.block);
 return built;
}

export function clearEmptyState({root}){
 if(!root||typeof root.replaceChildren!=='function')throw new TypeError('REGION_REQUIRED');
 root.replaceChildren();
}

/* One polite live region for the whole shell. It is created empty and only filled once the
   monitor reports an announcement, so a fast operation never paints anything. The re-check
   timer exists because a threshold can be crossed between two begin/end pairs; it runs only
   while something is outstanding and is cleared the moment the count returns to zero. */
export function createBusyIndicator({doc,monitor,label,recheckMs=250}){
 if(!doc||typeof doc.createElement!=='function')throw new TypeError('DOCUMENT_REQUIRED');
 if(!label)throw new TypeError('LABEL_REQUIRED');
 const node=doc.createElement('span');
 node.className='busy-indicator';
 node.setAttribute('role','status');
 node.setAttribute('aria-live','polite');
 node.hidden=true;
 let timer=null,painted=null;
 const paint=()=>{
  const state=monitor.snapshot();
  const key=String(state.announced)+'|'+String(state.depth);
  // Repaint only on a real change: the guard fires on every interaction and a DOM write per
  // click would be its own defect.
  if(key!==painted){painted=key;node.hidden=!state.announced;node.textContent=state.announced?label:'';}
  if(state.depth>0&&timer===null)timer=setTimeout(()=>{timer=null;paint();},recheckMs);
  else if(state.depth===0&&timer!==null){clearTimeout(timer);timer=null;}
  return state;
 };
 const stop=()=>{if(timer!==null){clearTimeout(timer);timer=null;}};
 const unsubscribe=monitor.subscribe(paint);
 paint();
 return Object.freeze({node,paint,stop,dispose(){stop();unsubscribe();}});
}
