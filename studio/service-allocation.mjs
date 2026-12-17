// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Validated virtual allocation candidate, not deployment or safety qualification.
import {Project,availability} from '../lab/domain.mjs';
import {inspectArchitecture} from '../lab/architecture-model.mjs';
export function planServiceAllocation(configuration,serviceId,hostId,{safetyReview=null}={}){
 const p=new Project(configuration),before=p.snapshot();
 const service=before.services.find(s=>s.id===serviceId),host=before.ecus.find(e=>e.id===hostId);
 if(!service||!host)throw Error('Unknown service or target ECU');
 if(service.ecu===hostId)throw Error('Service is already allocated to this ECU');
 // Existing safety links are advisory free-text references, not executable placement constraints.
 // Do not infer their meaning or silently invalidate a linked review by moving an allocation.
 if(safetyReview?.goals?.some(g=>g.architectureRefs.length>0))throw Error('Safety goals with architecture references require separate allocation review');
 p.assign(serviceId,hostId);
 const candidate=p.snapshot(),oldAvailability=availability(before),newAvailability=availability(candidate);
 if(!newAvailability[serviceId])throw Error('Service prerequisites are unavailable on candidate configuration');
 const newlyUnavailable=before.services.filter(s=>oldAvailability[s.id]&&!newAvailability[s.id]);
 if(newlyUnavailable.length)throw Error('Dependent services would become unavailable');
 const report=inspectArchitecture(candidate),related=new Set([serviceId]);
 // Check the transitive prerequisite chain and the downstream dependency closure.
 const services=new Map(candidate.services.map(s=>[s.id,s]));
 const prerequisites=[serviceId];
 for(let i=0;i<prerequisites.length;i++)for(const required of services.get(prerequisites[i]).requires)if(!prerequisites.includes(required))prerequisites.push(required);
 for(const id of prerequisites)related.add(id);
 const downstream=[serviceId];
 for(let i=0;i<downstream.length;i++)for(const s of candidate.services)if(s.requires.includes(downstream[i])&&!downstream.includes(s.id))downstream.push(s.id);
 for(const id of downstream)related.add(id);
 const problems=report.dependencies.filter(d=>related.has(d.fromService)&&related.has(d.toService)&&d.network!=='same-host'&&d.network!=='declared-path');
 if(problems.length)throw Error('Unavailable declared dependency path: '+problems.map(d=>d.fromService+' → '+d.toService).join(', '));
 const affected=report.dependencies.filter(d=>d.fromService===serviceId||d.toService===serviceId);
 const target=report.ecus.find(e=>e.id===hostId);
 return {candidate,summary:{service:serviceId,from:service.ecu,to:hostId,allocatedCpu:target.allocatedCpu,declaredCpu:target.declaredCpu,remainingCpu:target.remainingCpu,dependencies:affected.map(d=>({from:d.fromService,to:d.toService,path:d.network})),newlyAvailable:before.services.filter(s=>!oldAvailability[s.id]&&newAvailability[s.id]).map(s=>s.id),classification:'Declared virtual topology only; safety qualification NOT RUN'}};
}
