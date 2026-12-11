/* SPDX-License-Identifier: MIT */
import {ArchitectureProject,compareArchitecture} from './architecture-topology.mjs';
import {template} from './domain.mjs';
import {parseProject,serializeProject,createSessionLedger} from './project.mjs';

// A separate offline configuration workspace. No simulation or hardware authority.
export function createTopologyWorkspace(initial=template()){
 const ledger=createSessionLedger();
 let active=new ArchitectureProject(parseProject(serializeProject(initial)));
 let baseline=active.snapshot();
 function edited(action){
  const result=action();
  ledger.beginReplacement();
  return result;
 }
 return {
  snapshot:()=>active.snapshot(),
  report:()=>active.architectureReport(),
  comparison:()=>compareArchitecture(baseline,active.snapshot()),
  setBaseline(){baseline=active.snapshot()},
  beginImport:()=>ledger.beginReplacement(),
  isCurrentImport:token=>ledger.isReplacement(token),
  installImport(token,text,confirm){
   if(!ledger.isReplacement(token))return false;
   const candidate=new ArchitectureProject(parseProject(text));
   if(typeof confirm!=='function'||!confirm(candidate.snapshot()))return false;
   if(!ledger.isReplacement(token))return false;
   active=candidate;baseline=active.snapshot();ledger.beginReplacement();ledger.commit();return true;
  },
  newTemplate(kind,architecture){
   const candidate=new ArchitectureProject(template(kind,architecture));
   active=candidate;baseline=active.snapshot();ledger.beginReplacement();ledger.commit();
  },
  connect:(from,to,kind)=>edited(()=>active.connect(from,to,kind)),
  disconnect:(from,to,kind)=>edited(()=>active.disconnect(from,to,kind)),
  undo:()=>edited(()=>active.undo()),
  redo:()=>edited(()=>active.redo()),
  exportProject:()=>serializeProject(active.snapshot())
 };
}
