import test from 'node:test';
import assert from 'node:assert/strict';
import {admitObservation,ObservationLedger,missionProvenance} from '../studio/provenance-policy.mjs';
const base={origin:'simulation',sessionId:'session-1',sourceId:'ecu-1',sequence:1,observedAtMs:1000,value:42};
const native={...base,origin:'native',sourceRevision:'a'.repeat(40),artifactSha256:'b'.repeat(64)};
const receipt={...native,completed:true};
test('native and emulated claims require independently admitted matching host receipt',()=>{
  assert.throws(()=>admitObservation(native,{now:1001}),/UNVERIFIED/);
  assert.throws(()=>admitObservation(native,{now:1001,receipt:{...receipt,sessionId:'other'}}),/UNVERIFIED/);
  assert.throws(()=>admitObservation({...native,value:99},{now:1001,receipt}),/UNVERIFIED/);
  assert.equal(admitObservation(native,{now:1001,receipt}).quality,'HOST_ADMITTED');
  assert.equal(admitObservation(native,{now:20000,receipt,maxAgeMs:100}).quality,'STALE');
  assert.throws(()=>admitObservation({...native,origin:'emulated'},{now:1001,receipt}),/UNVERIFIED/);
});
test('simulation, historical replay and planned capability retain distinct labels',()=>{
  assert.equal(admitObservation(base,{now:1001}).quality,'MODELED');
  assert.equal(admitObservation({...base,origin:'recorded',originalOrigin:'native',recordingSha256:'c'.repeat(64)},{now:90000}).quality,'HISTORICAL');
  assert.throws(()=>admitObservation({...base,origin:'recorded'},{now:1001}),/RECORDING/);
  assert.throws(()=>admitObservation({...base,origin:'planned'},{now:1001}),/PLANNED/);
  assert.equal(admitObservation({origin:'planned',sessionId:'s',sourceId:'x',sequence:0},{now:1001}).quality,'PLANNED');
  assert.throws(()=>admitObservation({...base,observedAtMs:2000},{now:1001}),/TIME/);
});
test('ledger rejects replayed rows and source identity upgrades',()=>{
  const ledger=new ObservationLedger();ledger.append(base,{now:1001});
  assert.throws(()=>ledger.append(base,{now:1001}),/ORDER/);
  assert.throws(()=>ledger.append({...native,sequence:2},{now:1001,receipt:{...receipt,sequence:2}}),/IDENTITY_CHANGED/);
  ledger.append({...base,sequence:2},{now:1001});
  const snapshot=ledger.snapshot();snapshot[0].value=0;
  assert.equal(ledger.snapshot()[0].value,42);
});
test('browser board reports cannot elevate mission simulation to native',()=>{
  const view={vehicle:{},board:{program:'native-live',capture:{operationId:'op-1'}}};
  const p=missionProvenance(view,{sessionId:'session-1'});
  assert.equal(p.sources[0].origin,'simulation');assert.equal(p.sources[1].liveVerified,false);
  assert.equal(p.sources[1].quality,'PROVISIONAL_HOST_REPORT');
  assert.equal(missionProvenance(view,{sessionId:'session-1',replay:true}).sources[1].origin,'recorded');
  view.board.disconnected=true;
  assert.equal(missionProvenance(view,{sessionId:'session-1'}).sources[1].quality,'UNAVAILABLE');
});
