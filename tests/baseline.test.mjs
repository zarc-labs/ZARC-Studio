import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const python = process.platform === 'win32' ? 'python' : 'python3';
const repo = process.cwd();
const run = (root, ...args) => spawnSync(python, [join(repo, 'tools/baseline.py'), ...args], {
  cwd: repo, encoding: 'utf8', env: { ...process.env, ZARC_STUDIO_BASELINE_ROOT: root },
});
const runAs = (root, ...args) => spawnSync(python, [join(repo, 'tools/baseline.py'), ...args], {
  cwd: repo, encoding: 'utf8',
  env: { ...process.env, ZARC_STUDIO_BASELINE_ROOT: root, ZARC_STUDIO_BASELINE_COMMIT: 'a'.repeat(40) },
});
const tempRoot = () => mkdtempSync(join(tmpdir(), 'zarc-baseline-'));
const list = (header, rows) => [header.join(','), ...rows.map(row => row.join(','))].join('\n') + '\n';
const sha = data => createHash('sha256').update(data).digest('hex');
const gitBlob = data => createHash('sha1')
  .update(Buffer.concat([Buffer.from(`blob ${data.length}\0`), data])).digest('hex');

const requirements = ['ID', 'Parent', 'Scope', 'Gate', 'Owner', 'Profile', 'Applicability', 'Claim_scope',
  'Requirement', 'Acceptance', 'Verification_method', 'Stakeholder_needs', 'Status', 'Evidence'];
const pinned = ['requirements.csv', 'clauses.csv', 'needs.csv', 'vocabulary.csv', 'trace.csv',
  'mapping-1.0.0-to-5.0.0.csv', 'README.md', 'software-requirements.docx', 'software-requirements.pdf'];

function fixture(directory) {
  const files = {
    'requirements.csv': list(requirements, [['ZARC-ENG-001', 'N01', 'H0', 'H0', 'Quality Owner',
      'Engineering handoff', 'ALL', 'Core configuration', 'one', 'accept one', 'Test and Analysis',
      'N01', 'DRAFT', 'NOT RUN']]),
    'clauses.csv': list(['Clause_ID', 'Parent_ID', 'Scope', 'Requirement', 'Acceptance'],
      [['ZARC-ENG-001.1', 'ZARC-ENG-001', 'D', 'clause', 'accept clause']]),
    'needs.csv': list(['ID', 'Need'], [['N01', 'one']]),
    'vocabulary.csv': list(['Condition', 'Meaning', 'Kind'],
      [['ALL', 'all', 'qualifier'], ['ALWAYS', 'on', 'activation']]),
    'trace.csv': list(['Requirement_ID', 'Verification_ID', 'Method', 'Evidence'],
      [['ZARC-ENG-001', 'V-ZARC-ENG-001', 'Test and Analysis', 'NOT RUN']]),
    'mapping-1.0.0-to-5.0.0.csv': list(['Old_ID', 'Primary_ID', 'Successor_IDs', 'Disposition',
      'Statement', 'Acceptance', 'Review', 'Rationale'],
    [['ZARC-SYS-001', 'ZARC-ENG-001', 'ZARC-ENG-001', 'RETAINED_ID', 'revised', 'identical',
      'PENDING', 'persistent id']]),
    'README.md': 'readme\n',
    'software-requirements.docx': 'docx bytes\n',
    'software-requirements.pdf': 'pdf bytes\n',
  };
  const manifest = {
    baseline: 'requirements-v5.0.0-terminology-draft.1',
    approval_scope: 'Requirements-only terminology revision; product acceptance NOT RUN.',
    change_request: 'https://github.com/zarc-labs/ZARC/issues/345',
    counts: {
      requirements: 1, clauses: 1, needs: 1, activation_conditions: 1, scope_qualifiers: 1,
      trace_rows: 1, historical_mapping_rows: 1,
    },
    artifact_sha256: {
      'software-requirements.docx': sha(Buffer.from(files['software-requirements.docx'])),
      'software-requirements.pdf': sha(Buffer.from(files['software-requirements.pdf'])),
    },
    controlled_file_git_blobs: Object.fromEntries(pinned.map(name =>
      [`docs/requirements/5.0.0/${name}`, gitBlob(Buffer.from(files[name]))])),
  };
  files['manifest.json'] = JSON.stringify(manifest, null, 2) + '\n';
  const approval = {
    decision: {
      status: 'PENDING', signer: null, approved_at: null, selected_scope: null,
      acceptance_evidence: 'NOT RUN', baseline: manifest.baseline,
      approval_scope: manifest.approval_scope, change_request: manifest.change_request,
      artifact_sha256: manifest.artifact_sha256,
      manifest_sha256: sha(Buffer.from(files['manifest.json'])),
    },
    signature: null,
  };
  files['approval.json'] = JSON.stringify(approval, null, 2) + '\n';
  mkdirSync(directory, { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(directory, name), content);
  return directory;
}

test('self-test rejects every mutation class', () => {
  const result = run(repo, '--self-test');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^\d+ negative cases rejected$/m);
});

test('the recorded snapshot and report agree with this repository', () => {
  const result = run(repo);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /380 requirements; 46 clauses; 54 needs; 131 vocabulary entries/);
  assert.match(result.stdout, /approval PENDING/);
  assert.match(result.stdout, /report consistent/);
});

test('a snapshot whose trace count disagrees is rejected', () => {
  const root = tempRoot();
  mkdirSync(join(root, 'requirements'), { recursive: true });
  const snapshot = JSON.parse(readFileSync(join(repo, 'requirements/upstream-baseline.json'), 'utf8'));
  snapshot.counts.trace_rows = 381;
  writeFileSync(join(root, 'requirements/upstream-baseline.json'), JSON.stringify(snapshot));
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /does not equal requirements/);
});

test('a hand-edited report is rejected as stale', () => {
  const root = tempRoot();
  cpSync(join(repo, 'requirements/upstream-baseline.json'), join(root, 'requirements/upstream-baseline.json'));
  mkdirSync(join(root, 'docs'), { recursive: true });
  cpSync(join(repo, 'docs/upstream-baseline.md'), join(root, 'docs/upstream-baseline.md'));
  writeFileSync(join(root, 'docs/upstream-baseline.md'), readFileSync(join(root, 'docs/upstream-baseline.md'), 'utf8') + '\nhand edit\n');
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /stale/);
});

test('a consistent baseline directory records and publishes', () => {
  const root = tempRoot();
  mkdirSync(join(root, 'requirements'), { recursive: true });
  const source = fixture(join(root, 'baseline'));
  const record = runAs(root, '--record', source);
  assert.equal(record.status, 0, record.stderr);
  assert.match(record.stdout, /recorded 1 requirements, 1 clauses, 1 needs, approval PENDING/);
  const snapshot = JSON.parse(readFileSync(join(root, 'requirements/upstream-baseline.json'), 'utf8'));
  assert.equal(snapshot.counts.requirements, 1);
  assert.equal(snapshot.approval.status, 'PENDING');
  const generated = run(root, '--generate');
  assert.equal(generated.status, 0, generated.stderr);
  assert.match(readFileSync(join(root, 'docs/upstream-baseline.md'), 'utf8'), /\*\*not approved\*\*/);
});

test('a baseline with an undeclared row is refused', () => {
  const root = tempRoot();
  mkdirSync(join(root, 'requirements'), { recursive: true });
  const source = fixture(join(root, 'baseline'));
  writeFileSync(join(source, 'needs.csv'), list(['ID', 'Need'], [['N01', 'one'], ['N02', 'two']]));
  const result = runAs(root, '--record', source);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /counts\.needs declares 1 but 2 rows exist/);
});
