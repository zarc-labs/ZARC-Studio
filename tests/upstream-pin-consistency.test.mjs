/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Upstream revision-literal consistency. Two workflows carry the adopted ZARC revision as a
// dispatch default and an env fallback, which is a second copy of a value that
// requirements/upstream-baseline.json owns. When that record moved from the versioned layout
// (commit a5455760…, docs/requirements/5.0.0) to the unversioned layout (5fb3c33e…, docs/requirements)
// the copies did not move with it, so a planned campaign would silently target a tree whose
// pinned path no longer resolves. This test pins the copies to the record and proves the
// extraction can fail. It checks tracked bytes only; it executes nothing and reviews nobody.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const HEX40 = /\b[0-9a-f]{40}\b/g;
const ENV_KEY = 'ZARC_COMMIT';
const INPUT_KEY = 'zarc_commit:';
// Files, plus how many revision bindings each is expected to yield. The counts are the
// anti-vacuity control: an extraction that stops matching its own syntax reports 0 and fails
// here instead of passing on an empty set.
const WORKFLOWS = [
  ['linked-unit-campaign.yml', 3],
  ['upstream-candidate-plan.yml', 1],
];

// Scoped to the lines that bind a ZARC revision (an env assignment carries the value on the
// same line; an input default carries it within the following lines). Action `uses:` pins are
// also 40-hex, so a blanket scan would either drown in them or hide a real binding.
function boundRevisions(text) {
  const lines = text.split('\n');
  const found = [];
  lines.forEach((line, index) => {
    if (line.includes(ENV_KEY)) found.push(...(line.match(HEX40) ?? []));
    else if (line.trim() === INPUT_KEY) {
      for (const next of lines.slice(index + 1, index + 5)) {
        found.push(...(next.match(HEX40) ?? []));
        if (next.includes('default:')) break;
      }
    }
  });
  return found;
}

function baselineSource() {
  return JSON.parse(readFileSync(join(repoRoot, 'requirements', 'upstream-baseline.json'), 'utf8')).source;
}

test('the baseline record is a full commit at an unversioned path', () => {
  const source = baselineSource();
  assert.match(source.commit, /^[0-9a-f]{40}$/, 'source.commit must be a full 40-hex ZARC revision');
  assert.doesNotMatch(`/${source.path}/`, /\/\d+\.\d+\.\d+\//,
    'source.path must not carry a version segment; upstream de-versioned the controlled tree');
});

test('every workflow ZARC-revision literal equals the baseline record', () => {
  const {commit} = baselineSource();
  for (const [name, expected] of WORKFLOWS) {
    const text = readFileSync(join(repoRoot, '.github', 'workflows', name), 'utf8');
    const revisions = boundRevisions(text);
    assert.equal(revisions.length, expected,
      `${name} yielded ${revisions.length} revision binding(s), expected ${expected}; the extractor no longer matches this file's shape`);
    for (const value of revisions) {
      assert.equal(value, commit,
        `${name} binds ${value}, but requirements/upstream-baseline.json records ${commit}`);
    }
  }
});

test('a stale binding is reported rather than passing vacuously', () => {
  const stale = [
    '      zarc_commit:',
    '        type: string',
    "        default: '0000000000000000000000000000000000000000'",
    "      ZARC_COMMIT: ${{ inputs.zarc_commit || '1111111111111111111111111111111111111111' }}",
    "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
  ].join('\n');
  assert.deepEqual(boundRevisions(stale),
    ['0000000000000000000000000000000000000000', '1111111111111111111111111111111111111111'],
    'two stale bindings must yield two findings, and an action pin must not be counted');
});

// PRD-100. The record used to describe its pinned revision as "live ZARC main"; that claim decayed
// the moment upstream moved and nothing measured it. The reason field now carries a DATED measurement
// plus the command that re-derives it. This gate proves two separate things: no currency claim survives
// in the record or the published report, and the lag is a DERIVATION whose arithmetic genuinely works,
// exercised against a throwaway repository this test builds and destroys. When ZARC_UPSTREAM points at
// a real checkout the same derivation is run against it and disclosed rather than asserted: an upstream
// tip that moved since the record was taken is the expected state, only a stale claim is a defect.
function deriveLag(checkout,pinned,ref){
  const ancestry=spawnSync('git',['-C',checkout,'merge-base','--is-ancestor',pinned,ref],{encoding:'utf8'});
  if(ancestry.error||ancestry.status!==0)return null;
  const count=spawnSync('git',['-C',checkout,'rev-list','--count',pinned+'..'+ref],{encoding:'utf8'});
  if(count.error||count.status!==0)return null;
  return Number(count.stdout.trim());
}

test('the upstream lag is a re-derivation and the record claims no currency',()=>{
  const snapshot=JSON.parse(readFileSync(join(repoRoot,'requirements','upstream-baseline.json'),'utf8'));
  const reason=snapshot.recording.reason;
  const report=readFileSync(join(repoRoot,'docs','upstream-baseline.md'),'utf8');
  assert.doesNotMatch(reason,/\blive\b/,'the recorded reason may not describe any upstream revision as live');
  assert.doesNotMatch(report,/\blive\b/,'the published report may not describe any upstream revision as live');
  assert.ok(report.includes(reason),'the published report must render the recorded reason verbatim');
  assert.match(reason,/measured 2026-12-24/i,'the lag statement must carry the date it was measured on');
  assert.ok(reason.includes('rev-list --count '+snapshot.source.commit+'..origin/main'),
    'the reason must carry the re-measurement command for the commit it pins');
  assert.doesNotMatch(reason,/live ZARC main/,'the record must not call the pin live ZARC main');
  assert.equal(snapshot.source.commit,'5fb3c33e011c42ddf763127b75eff42d744ff9e6',
    'this dated pin must stay the revision the workflow bindings above are pinned to');

  const workspace=mkdtempSync(join(tmpdir(),'zarc-upstream-lag-'));
  try{
    const git=(...args)=>spawnSync('git',['-C',workspace,...args],{encoding:'utf8'});
    assert.equal(git('init','-q','--initial-branch=main').status,0,'the lag fixture needs a working git init');
    const commit=name=>{
      writeFileSync(join(workspace,name),name);
      assert.equal(git('add',name).status,0,'the lag fixture must stage');
      assert.equal(git('-c','user.name=DELEGATED_AGENT','-c','user.email=delegated-agent@localhost','commit','-q','-m',name).status,0,
        'the lag fixture must commit');
      return git('rev-parse','HEAD').stdout.trim();
    };
    const base=commit('base.txt');
    assert.equal(git('checkout','-q','-b','side').status,0,'the lag fixture needs a divergent branch');
    const side=commit('side.txt');
    assert.equal(git('checkout','-q','main').status,0,'returning to main must work');
    commit('one.txt');commit('two.txt');
    assert.equal(deriveLag(workspace,base,'main'),2,'two commits after the pin must derive as 2');
    assert.equal(deriveLag(workspace,side,'main'),null,'a divergent revision must derive as null, never as 0');
    assert.equal(deriveLag(workspace,'0'.repeat(40),'main'),null,'an unknown revision must derive as null');
  }finally{rmSync(workspace,{recursive:true,force:true})}

  // Real-checkout re-derivation is disclosed, never pinned: the record is a dated snapshot.
  const checkout=process.env.ZARC_UPSTREAM;
  if(checkout){
    const lag=deriveLag(checkout,snapshot.source.commit,'origin/main');
    process.stdout.write('upstream lag re-derived against '+checkout+': '+String(lag)+'\n');
    assert.ok(lag===null||Number.isInteger(lag),'the derivation must return an integer or null');
  }
});
