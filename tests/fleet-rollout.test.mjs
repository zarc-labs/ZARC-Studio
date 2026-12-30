import test from 'node:test';
import assert from 'node:assert/strict';
import {ingestFleetRows,reviewFleetRollout,wilsonInterval} from '../lab/fleet-rollout.mjs';
const rows=()=>Array.from({length:100},(_,i)=>[
  {vehicle:'v'+i,hardware:'zone-a',version:'1.0.0',phase:'baseline',fault:i<60?'timeout':null,timeMs:0,observed:true},
  {vehicle:'v'+i,hardware:'zone-a',version:'2.0.0',phase:'candidate',fault:i<5?'timeout':null,timeMs:1,observed:true}
]).flat();
const policy={fault:'timeout',baselineVersion:'1.0.0',candidateVersion:'2.0.0',minSample:20,maxIncrease:0};
const admit=r=>ingestFleetRows(r,{authorized:true});
test('requires explicit authorization and rejects duplicate or conflicting observations',()=>{
  assert.throws(()=>ingestFleetRows(rows()));
  const r=rows();assert.throws(()=>admit([...r,r[0]]));
  r[1].hardware='other';assert.throws(()=>admit(r));
});
test('reviews paired cohorts without authorizing deployment',()=>{
  const result=reviewFleetRollout(admit(rows()),policy);
  assert.equal(result.cohorts[0].verdict,'WITHIN_THRESHOLD');
  assert.equal(result.recommendation,'ELIGIBLE_FOR_HUMAN_REVIEW');
  assert.equal(result.deploymentAuthorized,false);
});
test('missing observations and time windows prevent a favorable decision',()=>{
  const r=rows();r[0].observed=false;r[0].fault=null;
  assert.equal(reviewFleetRollout(admit(r),policy).cohorts[0].verdict,'INSUFFICIENT_DATA');
  assert.equal(reviewFleetRollout(admit(r),{...policy,startMs:100}).recommendation,'HOLD_FOR_REVIEW');
});
test('regressions and uncertain comparisons remain visible',()=>{
  const r=rows();for(const x of r)x.fault=x.phase==='candidate'?'timeout':null;
  assert.equal(reviewFleetRollout(admit(r),policy).cohorts[0].verdict,'REGRESSION');
  assert.deepEqual(wilsonInterval(0,0),null);
  assert.throws(()=>wilsonInterval(2,1));
  assert.throws(()=>reviewFleetRollout(admit(r),{...policy,maxIncrease:-1}));
});
