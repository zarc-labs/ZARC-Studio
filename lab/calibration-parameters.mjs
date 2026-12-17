/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Calibration parameter discovery and the virtual access-permission model
// (mission §31). Discovery reads declared vehicle/E-E model parameters; the
// permission model is a virtual role matrix only — it is not authentication
// and grants no authority over any physical target.
import {validate} from './domain.mjs';

const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);

// Virtual roles. 'lead' may manage datasets; every action is still virtual.
export const ROLES=Object.freeze(['viewer','engineer','lead']);
const ROLE_PERMISSIONS=Object.freeze({
 viewer:Object.freeze(['read']),
 engineer:Object.freeze(['read','edit']),
 lead:Object.freeze(['read','edit','snapshot','restore','import','export'])
});
export function authorize(role,action){
 check(ROLES.includes(role),'Unknown virtual role');
 const permissions=ROLE_PERMISSIONS[role];
 const admitted=permissions.includes(action);
 return copy({role,action,admitted,reason:admitted?null:'Virtual role '+role+' does not permit '+action,note:'Virtual permission model; not authentication and no physical authority'});
}

// Documented scalar ranges for the educational vehicle reference parameters.
// These are model discovery defaults, not vehicle certification limits.
const SCALAR_RANGES=Object.freeze({
 mass:{unit:'kg',min:100,max:50000,label:'Vehicle mass'},
 drag:{unit:'1',min:0,max:2,label:'Drag coefficient'},
 traction:{unit:'1',min:0,max:15,label:'Traction coefficient'}
});

// Parameter discovery from a validated lab domain project. Only the declared
// scalar vehicle parameters become calibration candidates; ECU and service
// structure is reported as discoverable context, never as editable values.
export function discoverCalibrationParameters(project){
 check(project&&plain(project),'Invalid project document');
 validate(project);
 const parameters=Object.keys(SCALAR_RANGES).filter(key=>Object.hasOwn(project.parameters,key)).map(key=>{
  const range=SCALAR_RANGES[key];
  return {id:'vehicle.'+key,kind:'scalar',label:range.label,unit:range.unit,min:range.min,max:range.max,value:project.parameters[key],source:'vehicle model parameter '+key};
 });
 check(parameters.length>0,'Project declares no discoverable calibration parameters');
 return copy({schema:'zarc-studio.calibration-discovery/1',informationClass:'SYNTHETIC',
  projectName:project.name,projectKind:project.kind,
  parameters,
  context:{ecuCount:project.ecus.length,serviceCount:project.services.length,ecuIds:project.ecus.map(e=>e.id)},
  interpretation:'Parameters discovered from the declared virtual vehicle model; ranges are documented model limits',
  acceptance:'NOT RUN'});
}

// An honest local actor identity: caller-declared, syntax-checked, never
// authenticated and never presented as a real authorship.
export function validateActor(actor){
 check(identifier(actor),'Invalid local actor identity');
 return actor;
}
export function actorNote(){return 'Caller-declared local identity; not authenticated and not verified authorship';}