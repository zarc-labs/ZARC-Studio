/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Mission §63 completion-dashboard tests: mapping coverage, count reconciliation,
// committed-output freshness, determinism, physical-qualification separation and
// honest-disclosure guards. The generator is python (tools/completion-dashboard.py);
// these tests drive it via --dry-run/--check and re-derive counts independently.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const repo=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,repo),'utf8');
const json=p=>JSON.parse(read(p));

const inventory=json('requirements/mission-inventory.json');
const mapping=json('requirements/dashboard-domains.json');
const items=inventory.items;

function dryRun(){
  const out=execFileSync('python',['tools/completion-dashboard.py','--dry-run'],{cwd:fileURLToPath(repo),encoding:'utf8',maxBuffer:64*1024*1024});
  return JSON.parse(out);
}

function evidenceText(it){
  const e=it.evidence;
  if(e==null)return '';
  return Array.isArray(e)?e.join(' '):String(e);
}

function expand(stream){
  const c=mapping.composite_streams.assignments;
  return c[stream]?c[stream]:[stream];
}

test('controlled inventory copy carries provenance and unique ids',()=>{
  const cc=inventory.controlled_copy;
  assert.ok(cc&&cc.source_path&&/^[0-9a-f]{64}$/.test(cc.source_sha256),'recorded source digest');
  assert.equal(inventory.schema,'studio-mission-inventory');
  const ids=new Set(items.map(i=>i.id));
  assert.equal(ids.size,items.length,'inventory deduplicated: unique ids');
  assert.equal(items.length,inventory.counts.total);
});

test('committed dashboard outputs are fresh (generator --check)',()=>{
  const out=execFileSync('python',['tools/completion-dashboard.py','--check'],{cwd:fileURLToPath(repo),encoding:'utf8'});
  assert.match(out,/OK: completion dashboard up to date/);
});

test('mapping covers every non-excluded inventory item exactly per the declared rule',()=>{
  const ev=dryRun();
  const excludedSections=new Set(mapping.excluded_sections.sections);
  const unmapped=new Set(Object.keys(mapping.unmapped_streams.streams));
  const streamDomains=new Map();
  for(const d of mapping.domains)for(const s of d.streams){
    if(!streamDomains.has(s))streamDomains.set(s,[]);
    streamDomains.get(s).push(d.name);
  }
  let covered=0,unmappedCount=0,excludedCount=0;
  const seenInDomains=new Set();
  for(const it of items){
    if(excludedSections.has(it.section)){excludedCount++;continue;}
    if(unmapped.has(it.stream)){unmappedCount++;continue;}
    const streams=expand(it.stream);
    const hit=streams.some(s=>streamDomains.has(s));
    assert.ok(hit,`item ${it.id} (stream ${it.stream}) must map to a domain`);
    for(const d of mapping.domains){
      if(streams.some(s=>d.streams.includes(s))){
        assert.ok(ev.domains[d.name].item_ids.includes(it.id),`${it.id} listed in ${d.name}`);
        seenInDomains.add(it.id);
      }
    }
    covered++;
  }
  assert.equal(covered+unmappedCount+excludedCount,items.length,'reconciliation identity');
  assert.equal(seenInDomains.size,ev.reconciliation.unique_items_in_dashboard_domains);
  assert.equal(ev.reconciliation.excluded_items,excludedCount);
  assert.equal(ev.reconciliation.items_on_streams_without_dashboard_row,unmappedCount);
  assert.equal(mapping.domains.length,28,'28 §63 domains');
});

test('per-domain counts reconcile with inventory statuses and proxy predicates',()=>{
  const ev=dryRun();
  const excludedSections=new Set(mapping.excluded_sections.sections);
  const unmapped=new Set(Object.keys(mapping.unmapped_streams.streams));
  const repoPat=new RegExp(mapping.column_semantics.integrated_evidence_path_regex);
  const testPat=new RegExp(mapping.column_semantics.verified_evidence_path_regex);
  for(const d of mapping.domains){
    const row=ev.domains[d.name];
    const members=items.filter(it=>!excludedSections.has(it.section)&&!unmapped.has(it.stream)&&expand(it.stream).some(s=>d.streams.includes(s)));
    assert.equal(row.required_features,members.length,`${d.name} required`);
    const impl=members.filter(it=>it.status==='IMPLEMENTED');
    assert.equal(row.implemented,impl.length,`${d.name} implemented`);
    assert.equal(row.integrated_proxy,impl.filter(it=>repoPat.test(evidenceText(it))).length,`${d.name} integrated proxy`);
    assert.equal(row.verified_proxy,impl.filter(it=>testPat.test(evidenceText(it))).length,`${d.name} verified proxy`);
    assert.equal(row.remaining,row.required_features-row.implemented);
    const breakdownSum=Object.values(row.status_breakdown).reduce((a,b)=>a+b,0);
    assert.equal(breakdownSum,row.required_features,`${d.name} breakdown sums to required`);
  }
  // Inventory status totals are echoed unchanged (never invented).
  for(const [status,n] of Object.entries(inventory.counts.by_status)){
    assert.equal(ev.inventory.status_totals[status],n,`status total ${status}`);
  }
});

test('unmapped streams and excluded sections are disclosed with real counts',()=>{
  const ev=dryRun();
  const doc=read('docs/completion-dashboard.md');
  for(const [s,u] of Object.entries(ev.streams_without_dashboard_row)){
    assert.ok(u.total>0,`stream ${s} reported`);
    assert.ok(doc.includes(`| ${s} | ${u.name} | ${u.total} |`),`stream ${s} caveat row visible in doc`);
  }
  assert.equal(Object.keys(ev.streams_without_dashboard_row).length,6,'all six unmapped streams disclosed');
  assert.match(doc,/Caveats \(disclosed, not hidden\)/);
  assert.match(doc,/Composite-stream double-count rule/);
  assert.ok(ev.reconciliation.cross_domain_double_counted_rows>0,'double-count disclosed');
});

test('dashboard document carries the exact §63 table, all 28 domains and a separate physical section',()=>{
  const doc=read('docs/completion-dashboard.md');
  assert.match(doc,/\| Engineering domain \| Required features \| Implemented \| Integrated \| Verified \| Remaining \|/);
  const ev=dryRun();
  for(const d of mapping.domains){
    assert.ok(doc.includes(`| ${d.name} | ${ev.domains[d.name].required_features} | ${ev.domains[d.name].implemented} |`),`domain row ${d.name}`);
  }
  // Physical qualification reported separately; software numbers never leak into it.
  const phys=doc.slice(doc.indexOf('## Physical qualification'));
  assert.match(phys,/Report software completion and physical qualification separately/);
  for(const p of ev.physical_qualification){
    assert.ok(phys.includes(`| ${p.id} |`),`physical item ${p.id}`);
    assert.match(phys,new RegExp(`${p.id} \\| [^|]+ \\| ${p.status} \\| DEFERRED`),`${p.id} deferral recorded`);
  }
  // Honest-disclosure guard: the doc may only mention certification/acceptance in
  // negated form; no affirmative certification/qualification/acceptance claim.
  for(const m of doc.matchAll(/certif\w*/gi)){
    const line=doc.slice(doc.lastIndexOf('\n',m.index)+1,doc.indexOf('\n',m.index+1));
    assert.match(line,/No certification|Neither column claims certification|not .{0,40}certif/i,`certification mention must be negated: ${line}`);
  }
  assert.ok(!/owner has accepted|is hereby approved|qualification granted/i.test(doc),'no affirmative acceptance claims');
  // Proxy labelling is visible next to the columns.
  assert.match(doc,/PROXY columns pending owner confirmation/);
});

test('regeneration is deterministic (doc has no volatile content; dry-run reproducible)',()=>{
  const a=dryRun();
  const b=dryRun();
  const {generated_at:_a,generated_by_commit:_b,...stableA}=a;
  const {generated_at:_c,generated_by_commit:_d,...stableB}=b;
  assert.deepEqual(stableA,stableB,'evidence stable across runs');
  const doc=read('docs/completion-dashboard.md');
  assert.ok(!/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(doc),'no timestamps in the document');
  assert.match(doc,/GENERATED FILE — do not edit by hand/);
});