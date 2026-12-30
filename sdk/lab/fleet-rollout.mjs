// SPDX-License-Identifier: Apache-2.0
// Descriptive paired-cohort review. This module never deploys software.
const fail = message => { throw new Error(message); };
const id = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const keys = ['vehicle','hardware','version','phase','fault','timeMs','observed'];
const phases = ['baseline','candidate'];
const finite = n => Number.isFinite(n) && n >= 0 && n <= 1;

export function ingestFleetRows(rows, { authorized = false, origin = 'SUPPLIED' } = {}) {
  if (authorized !== true) fail('Explicit authorization to review this dataset is required');
  if (!['SUPPLIED','SYNTHETIC'].includes(origin)) fail('Unsupported observation origin');
  if (!Array.isArray(rows) || rows.length > 50000) fail('Invalid observation population');
  const seen = new Set(), hardware = new Map(), result = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r) ||
      Object.keys(r).length !== keys.length || !keys.every(k => Object.hasOwn(r,k)) ||
      ![r.vehicle,r.hardware,r.version].every(id) || !phases.includes(r.phase) ||
      !(r.fault === null || id(r.fault)) || typeof r.observed !== 'boolean' ||
      !Number.isSafeInteger(r.timeMs) || r.timeMs < 0 ||
      (!r.observed && r.fault !== null)) fail('Invalid observation');
    const key = JSON.stringify([r.vehicle,r.phase]);
    if (seen.has(key)) fail('Duplicate vehicle and phase');
    if (hardware.has(r.vehicle) && hardware.get(r.vehicle) !== r.hardware) fail('Conflicting vehicle hardware');
    seen.add(key); hardware.set(r.vehicle,r.hardware);
    result.push(Object.fromEntries(keys.map(k => [k,r[k]])));
  }
  return { schema:'zarc.studio.fleet-ingestion/1', origin, rows:result };
}

// Wilson score interval at 95%. Cohorts are descriptive; paired observations
// are correlated, so subtracting interval bounds is a conservative screening
// rule and does not establish a causal or statistically paired treatment effect.
export function wilsonInterval(affected, observed) {
  if (!Number.isSafeInteger(affected) || !Number.isSafeInteger(observed) ||
    affected < 0 || observed < affected) fail('Invalid counts');
  if (!observed) return null;
  const z = 1.959963984540054, p = affected / observed, d = 1 + z*z/observed;
  const center = (p + z*z/(2*observed))/d;
  const half = z*Math.sqrt(p*(1-p)/observed + z*z/(4*observed*observed))/d;
  return [Math.max(0,center-half), Math.min(1,center+half)];
}

export function reviewFleetRollout(dataset, policy) {
  if (dataset?.schema !== 'zarc.studio.fleet-ingestion/1') fail('Invalid dataset');
  const admitted = ingestFleetRows(dataset.rows,{authorized:true,origin:dataset.origin});
  const {fault,baselineVersion,candidateVersion,minSample=20,maxIncrease=0,startMs=0,endMs=Number.MAX_SAFE_INTEGER,
    stage='pilot',previousStageReviewed=false} = policy ?? {};
  const stages = ['pilot','canary','limited'];
  if (![fault,baselineVersion,candidateVersion].every(id) || baselineVersion === candidateVersion ||
    !Number.isSafeInteger(minSample) || minSample < 1 || minSample > 50000 || !finite(maxIncrease) ||
    !Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 || endMs < startMs ||
    !stages.includes(stage) || typeof previousStageReviewed !== 'boolean')
    fail('Invalid rollout policy');
  const groups = new Map(), pairs = new Map();
  for (const r of admitted.rows) {
    if (r.timeMs < startMs || r.timeMs > endMs ||
      r.version !== (r.phase === 'baseline' ? baselineVersion : candidateVersion)) continue;
    if (!groups.has(r.hardware)) groups.set(r.hardware, Object.fromEntries(phases.map(p => [p,{total:0,observed:0,affected:0}])));
    const g = groups.get(r.hardware)[r.phase];
    g.total++; if (r.observed) { g.observed++; if (r.fault === fault) g.affected++; }
    if (!pairs.has(r.hardware)) pairs.set(r.hardware,new Map());
    const pair = pairs.get(r.hardware);
    if (!pair.has(r.vehicle)) pair.set(r.vehicle,new Set());
    if (r.observed) pair.get(r.vehicle).add(r.phase);
  }
  const cohorts = [...groups].sort(([a],[b]) => a.localeCompare(b)).map(([hardware,g]) => {
    for (const phase of phases) {
      const c = g[phase]; c.rate = c.observed ? c.affected/c.observed : null;
      c.interval95 = wilsonInterval(c.affected,c.observed);
    }
    const paired = [...pairs.get(hardware).values()].filter(p => p.size === 2).length;
    const enough = phases.every(p => g[p].observed >= minSample && g[p].total === g[p].observed) &&
      paired === g.baseline.total && paired === g.candidate.total;
    const upperIncrease = enough ? g.candidate.interval95[1] - g.baseline.interval95[0] : null;
    const lowerIncrease = enough ? g.candidate.interval95[0] - g.baseline.interval95[1] : null;
    const verdict = !enough ? 'INSUFFICIENT_DATA' : upperIncrease <= maxIncrease ? 'WITHIN_THRESHOLD' :
      lowerIncrease > maxIncrease ? 'REGRESSION' : 'INCONCLUSIVE';
    return {hardware,...g,paired,upperIncrease,lowerIncrease,verdict};
  });
  const recommendation = (stage !== 'pilot' && !previousStageReviewed) || !cohorts.length || cohorts.some(c => c.verdict !== 'WITHIN_THRESHOLD') ?
    'HOLD_FOR_REVIEW' : 'ELIGIBLE_FOR_HUMAN_REVIEW';
  return {schema:'zarc.studio.fleet-rollout-review/1',origin:admitted.origin,
    policy:{fault,baselineVersion,candidateVersion,minSample,maxIncrease,startMs,endMs,stage,previousStageReviewed},
    cohorts,recommendation, nextStage:recommendation==='ELIGIBLE_FOR_HUMAN_REVIEW' ? (stages[stages.indexOf(stage)+1]??null) : null,
    deploymentAuthorized:false,
    limitations:'Descriptive Wilson intervals. Paired dependence and confounding require independent review.'};
}
