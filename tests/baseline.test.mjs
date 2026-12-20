// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const python = process.platform === 'win32' ? 'python' : 'python3';
// Repo root from this module's URL, not the CWD (tests/ci-zarc-checkout-shared.test.mjs
// convention): the suite must pass when run from any working directory.
const repo = fileURLToPath(new URL('..', import.meta.url));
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

const crc32 = buffer => {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
};

function zipStore(name, content) {
  const entry = Buffer.from(name);
  const data = Buffer.from(content);
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x21, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(entry.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x21, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(entry.length, 28);
  const body = Buffer.concat([local, entry, data]);
  const directory = Buffer.concat([central, entry]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(body.length, 16);
  return Buffer.concat([body, directory, end]);
}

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
    'software-requirements.docx': zipStore('word/document.xml',
      '<w:t>ZARC-ENG-001 ZARC-ENG-001.1</w:t>'),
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
  assert.match(result.stdout, /382 requirements; 46 clauses; 54 needs; 132 vocabulary entries/);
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

test('replacing a snapshot needs a stated reason', () => {
  const root = tempRoot();
  mkdirSync(join(root, 'requirements'), { recursive: true });
  const source = fixture(join(root, 'baseline'));
  assert.equal(runAs(root, '--record', source).status, 0);
  const blind = runAs(root, '--record', source);
  assert.notEqual(blind.status, 0);
  assert.match(blind.stderr, /may only be replaced with --reason/);
  const stated = runAs(root, '--record', source, '--reason', 'fixture rerun');
  assert.equal(stated.status, 0, stated.stderr);
  const snapshot = JSON.parse(readFileSync(join(root, 'requirements/upstream-baseline.json'), 'utf8'));
  assert.equal(snapshot.recording.reason, 'fixture rerun');
  assert.equal(run(root, '--generate').status, 0);
  assert.match(readFileSync(join(root, 'docs/upstream-baseline.md'), 'utf8'), /Recorded with reason: fixture rerun/);
});

test('a baseline whose SRS omits a requirement is refused', () => {
  const root = tempRoot();
  mkdirSync(join(root, 'requirements'), { recursive: true });
  const source = fixture(join(root, 'baseline'));
  const manifest = JSON.parse(readFileSync(join(source, 'manifest.json'), 'utf8'));
  const docx = zipStore('word/document.xml', '<w:t>ZARC-ENG-001</w:t>');
  writeFileSync(join(source, 'software-requirements.docx'), docx);
  manifest.artifact_sha256['software-requirements.docx'] = sha(docx);
  manifest.controlled_file_git_blobs['docs/requirements/5.0.0/software-requirements.docx'] = gitBlob(docx);
  writeFileSync(join(source, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const approval = JSON.parse(readFileSync(join(source, 'approval.json'), 'utf8'));
  approval.decision.artifact_sha256 = manifest.artifact_sha256;
  approval.decision.manifest_sha256 = sha(Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
  writeFileSync(join(source, 'approval.json'), JSON.stringify(approval, null, 2) + '\n');
  const result = runAs(root, '--record', source);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /SRS text does not mention ZARC-ENG-001\.1/);
});
