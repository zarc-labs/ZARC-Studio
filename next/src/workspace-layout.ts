// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {TEXT_SCALE_STEPS} from "../../lab/accessibility-model.mjs";
import {perspectiveIds} from "../../lab/w3-ux-perspectives.mjs";
export const LAYOUT_VIEWS=["Vehicle","Architecture","Hardware","Software","Simulation","Measurement","Diagnostics","Requirements","Verification","Project","Assistant","Comparison","Genesis"] as const;
export type LayoutView=typeof LAYOUT_VIEWS[number];
export type Layout={schema:"zarc.studio.next.layout/1";view:LayoutView;secondary:LayoutView|null;direction:"horizontal"|"vertical";split:number;explorer:boolean;inspector:boolean;metrics:boolean;role:string;preset:string;textScale:number;reduced:boolean;contrast:boolean};
type Named={name:string;layout:Layout};
type Storage=Pick<StorageLike,"getItem"|"setItem">;
interface StorageLike{getItem(k:string):string|null;setItem(k:string,v:string):void}
const KEY="zarc.studio.next.named-layouts.v1";
const FIELDS=["schema","view","secondary","direction","split","explorer","inspector","metrics","role","preset","textScale","reduced","contrast"];
const roles=["","oem","executive","architect","engineer","supplier","vendor","test","student","explorer","developer"];
const fields=(v:unknown,keys:string[]):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const hasView=(v:unknown):v is LayoutView=>typeof v==="string"&&(LAYOUT_VIEWS as readonly string[]).includes(v);
export function validateLayout(raw:unknown):Layout{
 if(!fields(raw,FIELDS)||raw.schema!=="zarc.studio.next.layout/1"||!hasView(raw.view)||(raw.secondary!==null&&(!hasView(raw.secondary)||raw.secondary===raw.view))||
 !["horizontal","vertical"].includes(String(raw.direction))||typeof raw.split!=="number"||!Number.isInteger(raw.split)||raw.split<30||raw.split>70||
 !["explorer","inspector","metrics","reduced","contrast"].every(k=>typeof raw[k]==="boolean")||typeof raw.role!=="string"||!roles.includes(raw.role)||
 typeof raw.preset!=="string"||(raw.preset!==""&&!perspectiveIds.includes(raw.preset))||typeof raw.textScale!=="number"||!TEXT_SCALE_STEPS.includes(raw.textScale))throw Error("Invalid candidate workspace layout");
 return structuredClone(raw) as Layout;
}
function nameOf(value:unknown){
 if(typeof value!=="string"||!value.trim()||value.trim().length>64||/[\u0000-\u001f\u007f]/.test(value))throw Error("Invalid layout name");
 return value.trim().normalize("NFC");
}
function read(storage:Storage):Named[]{
 const text=storage.getItem(KEY);if(text===null)return [];
 if(text.length>100_000)throw Error("Layout storage exceeds local limit");
 const raw:unknown=JSON.parse(text);
 if(!Array.isArray(raw)||raw.length>20)throw Error("Invalid saved layouts");
 const seen=new Set<string>();
 return raw.map(v=>{
  if(!fields(v,["name","layout"]))throw Error("Invalid saved layout");
  const name=nameOf(v.name),key=name.toLowerCase();if(seen.has(key))throw Error("Duplicate saved layout name");seen.add(key);
  return {name,layout:validateLayout(v.layout)};
 });
}
export function createLayoutStore(storage:Storage){
 function persist(next:Named[]){
  storage.setItem(KEY,JSON.stringify(next));const observed=read(storage);
  if(JSON.stringify(observed)!==JSON.stringify(next))throw Error("Saved layout read-back differs; outcome unconfirmed");
  return observed;
 }
 return {list:()=>read(storage),save(name:string,layout:Layout){
  const next=read(storage),normalized=nameOf(name),key=normalized.toLowerCase();
  if(next.some(n=>n.name.toLowerCase()===key))throw Error("Layout name already exists; remove it before replacing");
  if(next.length>=20)throw Error("Saved layout limit reached");
  next.push({name:normalized,layout:validateLayout(layout)});return persist(next);
 },remove(name:string){
  const next=read(storage);if(!next.some(n=>n.name===name))throw Error("Saved layout not found");
  return persist(next.filter(n=>n.name!==name));
 }};
}
export function parseLayout(text:string){if(typeof text!=="string"||text.length>20_000)throw Error("Layout file exceeds local size limit");return validateLayout(JSON.parse(text))}
export function exportLayout(layout:Layout){return JSON.stringify(validateLayout(layout),null,2)}
