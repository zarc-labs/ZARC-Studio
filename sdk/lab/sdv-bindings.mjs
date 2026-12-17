// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Virtual sensors, actuators and cockpit widgets bound to admitted signal
   definitions. Bindings and widgets are declarative descriptors only: no
   runtime IO, no executable widget code, no physical or qualification claim.
   Educational synthetic reference behaviour. */
import {createSignalCatalog,signalKey} from './measurement.mjs';

function createSdvBindings(){
 const fail=m=>{throw Error(m)};
 const copy=v=>JSON.parse(JSON.stringify(v));
 const plain=v=>v!==null&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
 const ident=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v);
 const label=v=>typeof v==='string'&&v.length>0&&v.length<=100;
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 const BINDING_KINDS=Object.freeze(['virtual-sensor','actuator','cockpit-widget']);
 const WIDGET_TYPES=Object.freeze(['gauge','readout','switch','indicator']);
 const LIMITS=Object.freeze({bindings:128});
 const IDENTITY=['namespace','schemaVersion','localId','sourceId','clockDomain'];
 function signalRef(x,catalog){
  if(!plain(x)||!IDENTITY.every(k=>Object.hasOwn(x,k))||Object.keys(x).length!==IDENTITY.length)fail('Invalid signal reference');
  const key=signalKey(x);
  if(!catalog.has(key))fail('Binding to unknown signal refused: '+key);
  return key;
 }
 // Widgets are plain declarative descriptors; no functions, DOM or execution.
 function widget(x,definition){
  if(!plain(x)||!['type','label'].every(k=>Object.hasOwn(x,k))||Object.keys(x).length!==2)fail('Invalid widget descriptor');
  if(!WIDGET_TYPES.includes(x.type))fail('Unknown widget type');
  if(typeof x.label!=='string'||x.label.length===0||x.label.length>64)fail('Invalid widget label');
  if(['number','integer'].includes(definition.type)&&!finite(definition.min)&&!finite(definition.max))fail('Widget range requires a declared signal range');
  return Object.freeze(copy(x));
 }
 function matches(definition,value){
  const t=definition.type;
  const typed=t==='number'?finite(value):t==='integer'?Number.isSafeInteger(value):t==='boolean'?typeof value==='boolean':typeof value==='string'&&value.length>0;
  if(!typed)return false;
  if(finite(definition.min)&&value<definition.min)return false;
  if(finite(definition.max)&&value>definition.max)return false;
  return true;
 }
 function createBindingSet(definitions){
  const catalog=createSignalCatalog(definitions);
  const admitted=new Map(catalog.map(d=>[signalKey(d),d]));
  const bindings=new Map();
  return Object.freeze({
   definitions:()=>copy(catalog),
   bind(raw){
    if(bindings.size>=LIMITS.bindings)fail('Binding limit exceeded');
    if(!plain(raw)||!['id','kind','label','signal','widget'].every(k=>Object.hasOwn(raw,k))||Object.keys(raw).length!==5)fail('Invalid binding declaration');
    if(!ident(raw.id)||bindings.has(raw.id))fail('Invalid or duplicate binding identity');
    if(!BINDING_KINDS.includes(raw.kind))fail('Unknown binding kind');
    if(!label(raw.label))fail('Invalid binding label');
    const key=signalRef(raw.signal,admitted);
    const definition=admitted.get(key);
    const isWidget=raw.kind==='cockpit-widget';
    const hasWidget=plain(raw.widget);
    if(isWidget&&!hasWidget)fail('Cockpit widgets require a declarative widget descriptor');
    if(!isWidget&&raw.widget!==null)fail('Only cockpit widgets admit widget descriptors');
    const record=Object.freeze({id:raw.id,kind:raw.kind,label:raw.label,signalKey:key,signal:copy(raw.signal),widget:isWidget?widget(raw.widget,definition):null});
    bindings.set(raw.id,record);
    return record;
   },
   binding(id){const b=bindings.get(id);if(!b)fail('Unknown binding');return copy(b);},
   bindings(){return [...bindings.values()].map(copy);},
   // A binding without a valid, in-range sample stays unknown; no value is
   // inferred, clamped or substituted.
   resolve(id,sample){
    const b=bindings.get(id);if(!b)fail('Unknown binding');
    const definition=admitted.get(b.signalKey);
    const unknown=Object.freeze({bindingId:b.id,signalKey:b.signalKey,state:'unknown',value:null});
    if(sample===null||sample===undefined)return unknown;
    if(!plain(sample)||!['value','quality'].every(k=>Object.hasOwn(sample,k))||Object.keys(sample).length!==2)fail('Invalid sample');
    if(sample.quality!=='valid'||!matches(definition,sample.value))return unknown;
    return Object.freeze({bindingId:b.id,signalKey:b.signalKey,state:'known',quality:'valid',value:copy(sample.value)});
   },
   snapshot(){return copy({schema:'zarc.studio.sdv-bindings/1',bindings:[...bindings.values()]});}
  });
 }
 return {BINDING_KINDS,WIDGET_TYPES,LIMITS,createBindingSet};
}
export const {BINDING_KINDS,WIDGET_TYPES,LIMITS,createBindingSet}=createSdvBindings();