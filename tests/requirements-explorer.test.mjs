import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrace,filterRows,exportCsv} from '../requirements/studio/trace-model.mjs';
const load=()=>['register','trace','evidence','features','upstream-baseline'].map(n=>JSON.parse(readFileSync(new URL('../requirements/'+n+'.json',import.meta.url))));
test('trace report joins repository records without promoting recorded verdicts',()=>{
 const data=load(),m=buildTrace(...data);
 assert.equal(m.counts.requirements,data[0].requirements.length);
 assert.equal(m.counts.traceRecords,data[1].records.length);
 assert.equal(m.counts.evidenceRecords,data[2].records.length);
 assert.equal(m.counts.upstreamRequirements,data[4].ids.requirements.length);
 assert.equal(m.counts.missingTrace,0);
 for(const r of m.rows){assert.equal(r.status,data[0].requirements.find(x=>x.id===r.id).status);assert.equal(r.integrity,r.evidencePresent?'NOT CHECKED':'NO RECORD')}
 assert.equal(m.upstreamApproval,data[4].approval.status);
});
test('filter combines domain, search and explicit gap',()=>{
 const m=buildTrace(...load());const r=m.rows.find(r=>r.gaps.length);
 assert.ok(r);assert.ok(filterRows(m.rows,{query:r.id,domain:r.domain,gap:r.gaps[0]}).some(x=>x.id===r.id));
 assert.equal(filterRows(m.rows,{query:'zz-no-such-requirement-zz'}).length,0);
});
test('duplicate, dangling and mismatched records are rejected',()=>{
 let d=load();d[0].requirements.push(d[0].requirements[0]);assert.throws(()=>buildTrace(...d),/duplicate/);
 d=load();d[1].records[0].verification_id='V-MISMATCH';assert.throws(()=>buildTrace(...d),/inconsistent/);
 d=load();d[2].records.push({verification_id:'V-UNKNOWN'});assert.throws(()=>buildTrace(...d),/orphan/);
 d=load();d[3].features[0].baseline.push('ZARC-UNKNOWN');assert.throws(()=>buildTrace(...d),/unknown baseline/);
});
test('missing trace is explicit and CSV escapes formulas and quotes',()=>{
 const d=load(),id=d[1].records.shift().requirement_id,m=buildTrace(...d);
 assert.ok(m.rows.find(x=>x.id===id).gaps.includes('MISSING_TRACE'));
 const csv=exportCsv([{id:'=1+1',statement:'a,"b"'}]);
 assert.ok(csv.includes('"\'=1+1"'));assert.ok(csv.includes('"a,""b"""'));
});
