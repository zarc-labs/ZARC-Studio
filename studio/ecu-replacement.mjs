// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Declared virtual replacement only; preserve logical topology and validate before commit.
import {validate} from '../lab/domain.mjs';
export function replacementTypes(configuration){
  validate(configuration);
  const types=[{id:'reference',name:'Reference virtual controller',cpu:20,cost:120,source:'built-in reference'}];
  for(const p of configuration.packages)for(const e of p.ecuTypes??[]){
    types.push({id:JSON.stringify([p.id,p.version,e.id]),name:e.name,cpu:e.cpu,cost:e.cost,source:p.id+' @ '+p.version+' / '+e.id});
  }
  return types;
}
export function planEcuReplacement(configuration,id,typeId){
  const types=replacementTypes(configuration),type=types.find(t=>t.id===typeId);
  if(!type)throw Error('Unknown or no longer installed declared ECU type');
  const current=configuration.ecus.find(e=>e.id===id);
  if(!current)throw Error('Unknown logical ECU');
  const next=JSON.parse(JSON.stringify(configuration));
  const replacement=next.ecus.find(e=>e.id===id);
  // Declarative type records specify name, CPU and illustrative cost only.
  // Never infer additional capabilities or change configured enabled state.
  Object.assign(replacement,{name:type.name,cpu:type.cpu,cost:type.cost});
  validate(next);
  const services=configuration.services.filter(s=>s.ecu===id);
  return {candidate:next,summary:{ecu:id,source:type.source,oldName:current.name,newName:type.name,oldCpu:current.cpu,newCpu:type.cpu,oldCost:current.cost,newCost:type.cost,allocatedCpu:services.reduce((n,s)=>n+s.cpu,0),services:services.map(s=>s.id),signals:services.map(s=>s.signal),enabled:current.enabled}};
}
