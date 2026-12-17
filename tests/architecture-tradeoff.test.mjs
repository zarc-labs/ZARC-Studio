// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {template,architectures,types} from '../lab/domain.mjs';
import {architectureTradeoff,compareArchitectureTradeoffs,referenceArchitectureReview} from '../lab/architecture-model.mjs';
test('known explicit wiring and energy assumptions reproduce declared fixture',()=>{
 const p=template('EV','distributed');p.ecus=p.ecus.slice(0,2);p.services=[];p.ecus[0].xyz=[0,0,0];p.ecus[1].xyz=[3,4,0];p.ecus[1].enabled=false;p.links=[{from:p.ecus[0].id,to:p.ecus[1].id,kind:'network'},{from:p.ecus[0].id,to:p.ecus[1].id,kind:'power'}];
 const before=JSON.stringify(p),r=architectureTradeoff(p,{routeMultiplier:2,wireCostPerM:3,enabledEcuWatts:40,durationHours:2});
 assert.equal(r.configuredEcus,2);assert.equal(r.enabledEcus,1);assert.equal(r.bom.length,2);assert.equal(r.declaredCpu,40);assert.equal(r.allocatedCpu,0);assert.equal(r.enabledCpu,20);
 assert.equal(r.anchorNetworkM,5);assert.equal(r.anchorPowerM,5);assert.equal(r.estimatedWireM,20);assert.equal(r.ecuCost,240);assert.equal(r.wireCost,60);assert.equal(r.totalIllustrativeCost,300);assert.equal(r.enabledPowerW,40);assert.equal(r.energyKWh,.08);assert.equal(JSON.stringify(p),before);
});
test('unknown assumptions are never silently zero, explicit zero is retained',()=>{
 const p=template('EV','centralized'),r=architectureTradeoff(p);
 for(const k of ['estimatedWireM','wireCost','totalIllustrativeCost','enabledPowerW','energyKWh'])assert.equal(r[k],null);
 const zero=architectureTradeoff(p,{routeMultiplier:1,wireCostPerM:0,enabledEcuWatts:0,durationHours:0});
 assert.equal(zero.estimatedWireM,0);assert.equal(zero.wireCost,0);assert.equal(zero.totalIllustrativeCost,120);assert.equal(zero.energyKWh,0);
 assert.equal(architectureTradeoff(p,{enabledEcuWatts:10}).energyKWh,null);
});
test('all supported vehicle/architecture comparisons preserve source and reject unsupported assumptions',()=>{
 for(const kind of Object.keys(types)){const p=template(kind,'zonal'),before=JSON.stringify(p),rows=compareArchitectureTradeoffs(p);
 assert.equal(rows.length,6);assert.deepEqual(rows.slice(1).map(r=>r.architecture),architectures);assert.equal(rows[0].name,p.name);assert.equal(JSON.stringify(p),before);}
 const p=template();for(const invalid of [{routeMultiplier:.5},{routeMultiplier:Infinity},{wireCostPerM:-1},{enabledEcuWatts:'4'},{durationHours:NaN},{currency:'EUR'},[],null])assert.throws(()=>architectureTradeoff(p,invalid));
});

test('all five reference graph semantics are explicit and preserve active configuration',()=>{
 const expected=[['distributed',6,5,0,5],['domain',3,2,2,3],['zonal',3,2,2,3],['centralized',1,0,5,0],['hybrid',3,2,2,3]];
 for(const kind of Object.keys(types)){
  const p=template(kind,'zonal'),before=JSON.stringify(p),rows=referenceArchitectureReview(p);
  assert.deepEqual(rows.map(r=>[r.architecture,r.ecus,r.networkLinks,r.sameHostDependencies,r.crossHostDependencies]),expected);
  assert.ok(rows.every(r=>r.unreachableDependencies===0&&r.reference.services.length===6&&r.powerLinks===0));
  assert.deepEqual(rows.find(r=>r.architecture==='zonal').placementChanges,[]);
  assert.equal(JSON.stringify(p),before);
 }
});
test('review reports declared changes against an edited active topology',()=>{
 const p=template();p.ecus[0].enabled=false;p.links.push({from:'ecu-0',to:'ecu-1',kind:'power'});
 const row=referenceArchitectureReview(p).find(r=>r.architecture==='zonal');
 assert.equal(row.comparison.newlyAvailable.length,6);assert.ok(row.comparison.ecus.changed.includes('ecu-0'));
 assert.equal(row.comparison.links.removed.length,1);assert.equal(row.reference.ecus[0].enabled,true);
 assert.equal(p.ecus[0].enabled,false);assert.equal(p.links.length,3);
});
