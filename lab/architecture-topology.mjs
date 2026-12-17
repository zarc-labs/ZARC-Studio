/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Compatibility projection over the shared declared-topology analysis.
// Keep the original API and omit layout/extended service metadata.
import {Project as BaseProject} from './domain.mjs';
import {inspectArchitecture as inspectShared,compareArchitectureReports} from './architecture-model.mjs';
const fail=message=>{throw new Error(message)};
export function inspectArchitecture(p){
 const {layout,...report}=inspectShared(p);
 return {...report,services:report.services.map(s=>({id:s.id,name:s.name,ecu:s.ecu,signal:s.signal,unit:s.unit,
  cpu:s.cpu,version:s.version,requires:s.requires,available:s.available}))};
}
export function compareArchitecture(before,after){
 const result=compareArchitectureReports(inspectArchitecture(before),inspectArchitecture(after));
 const {schema,scope,architecture,kind,...rest}=result;
 return {schema,scope,architecture,kind,...rest};
}

export class ArchitectureProject extends BaseProject {
  architectureReport(){return inspectArchitecture(this.snapshot())}
  compareArchitecture(other){return compareArchitecture(this.snapshot(),other)}
  // A declared network edge is undirected: inspectArchitecture walks it both
  // ways, so the reversed pair names the same link. Match it in either order on
  // the way in, exactly as disconnect and the domain model already do, or a
  // reversed declaration would store a second edge that a single disconnect
  // leaves behind.
  connect(from,to,kind="network"){this.edit(p=>{if(p.links.some(l=>l.kind===kind&&((l.from===from&&l.to===to)||(l.from===to&&l.to===from))))fail("Duplicate link");p.links.push({from,to,kind})})}
  disconnect(from,to,kind="network"){this.edit(p=>{const index=p.links.findIndex(l=>l.kind===kind&&((l.from===from&&l.to===to)||(l.from===to&&l.to===from)));if(index<0)fail("Unknown link");p.links.splice(index,1)})}
}
