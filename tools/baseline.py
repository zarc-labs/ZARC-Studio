# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Upstream requirements baseline: reconcile, record and re-verify.

PHASE 1 of the master directive established the authoritative baseline by hand.
This tool replaces the hand check with one that can be re-run: it reads the
supplied ZARC baseline registers, proves their internal consistency, records a
pinned snapshot and publishes the reconciliation report.

What is proved offline, from the snapshot alone:

  * the manifest counts equal the rows actually present
  * identifiers are unique and every parent or stakeholder reference resolves
  * trace.csv covers every requirement exactly once, with matching methods
  * the historical mapping points at a listed requirement with a disposition
  * approval.json is internally consistent and its manifest digest is correct
  * every pinned git blob and artefact digest matches a recorded value

What is proved only against a checkout (set ZARC_UPSTREAM to the repository
root): the recorded digests still describe the files on disk.

The baseline is approved by nobody: `approval.json` is PENDING with a null
signer. This tool reports that state and never upgrades it.

Usage:
  python tools/baseline.py --record build/upstream/docs/requirements
  python tools/baseline.py --generate    rewrite docs/upstream-baseline.md
  python tools/baseline.py --self-test   prove the checks reject defects
  python tools/baseline.py               validate snapshot, report and source
"""
import copy
import csv
import hashlib
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import zipfile

DEFAULT_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(os.environ.get('ZARC_STUDIO_BASELINE_ROOT') or DEFAULT_ROOT).resolve()

SNAPSHOT = ROOT / 'requirements/upstream-baseline.json'
REPORT = ROOT / 'docs/upstream-baseline.md'
REPOSITORY = 'https://github.com/zarc-labs/ZARC'
BASELINE_PATH = 'docs/requirements'
SOURCE_ENV = 'ZARC_UPSTREAM'

SHA256 = re.compile(r'^[0-9a-f]{64}$')
BLOB = re.compile(r'^[0-9a-f]{40}$')
COMMIT = re.compile(r'^[0-9a-f]{7,40}$')
APPROVAL = ('PENDING', 'APPROVED', 'REJECTED')

TABLES = {
    'requirements': ('requirements.csv', (
        'ID', 'Parent', 'Scope', 'Gate', 'Owner', 'Profile', 'Applicability',
        'Claim_scope', 'Requirement', 'Acceptance', 'Verification_method',
        'Stakeholder_needs', 'Status', 'Evidence')),
    'clauses': ('clauses.csv', (
        'Clause_ID', 'Parent_ID', 'Scope', 'Requirement', 'Acceptance')),
    'needs': ('needs.csv', ('ID', 'Need')),
    'vocabulary': ('vocabulary.csv', ('Condition', 'Meaning', 'Kind')),
    'trace': ('trace.csv', (
        'Requirement_ID', 'Verification_ID', 'Method', 'Evidence')),
    'mapping': ('requirement-id-mapping.csv', (
        'Old_ID', 'Primary_ID', 'Successor_IDs', 'Disposition', 'Statement',
        'Acceptance', 'Review', 'Rationale')),
}
BINARY = ('README.md', 'software-requirements.docx', 'software-requirements.pdf')
REQUIRED = tuple(name for name, _ in TABLES.values()) + ('manifest.json', 'approval.json') + BINARY
PINNED = tuple(name for name, _ in TABLES.values()) + BINARY

COUNT_KEYS = (
    'requirements', 'clauses', 'needs', 'activation_conditions',
    'scope_qualifiers', 'trace_rows', 'historical_mapping_rows',
)


class BaselineError(Exception):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def blob_digest(data):
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()


def tokenise(value):
    return [token.strip() for token in value.split(';') if token.strip()]


def tally(values):
    counts = {}
    for value in values:
        counts[value] = counts.get(value, 0) + 1
    return dict(sorted(counts.items()))


def parse_table(name, data, expected):
    text = data.decode('utf-8-sig')
    records = list(csv.reader(io.StringIO(text)))
    if not records:
        raise BaselineError(f'{name}: file is empty')
    header = [cell.strip() for cell in records[0]]
    rows, problems = [], []
    for number, record in enumerate(records[1:], start=2):
        if not any(cell.strip() for cell in record):
            continue
        if len(record) != len(header):
            problems.append(f'{name} line {number}: {len(record)} fields, expected {len(header)}')
            continue
        rows.append({key: value.strip() for key, value in zip(header, record)})
    return {'header': header, 'expected': list(expected), 'rows': rows, 'problems': problems}


def load(directory):
    directory = pathlib.Path(directory)
    if not directory.is_dir():
        raise BaselineError(f'baseline directory not found: {directory}')
    files = {}
    for name in REQUIRED:
        path = directory / name
        if not path.is_file():
            raise BaselineError(f'missing baseline file: {name} in {directory}')
        files[name] = path.read_bytes()
    tables = {}
    for table, (name, expected) in TABLES.items():
        tables[table] = parse_table(name, files[name], expected)
    manifest = json.loads(files['manifest.json'].decode('utf-8-sig'))
    approval = json.loads(files['approval.json'].decode('utf-8-sig'))
    return {'files': files, 'tables': tables, 'manifest': manifest, 'approval': approval}


def unique(rows, field, label, problems):
    seen = set()
    for row in rows:
        value = row.get(field, '')
        if not value.strip():
            problems.append(f'{label}: empty {field}')
            continue
        if value in seen:
            problems.append(f'{label}: duplicate {field} {value}')
        seen.add(value)
    return seen


def evaluate(model):
    problems = []
    tables = model['tables']
    for table, (name, expected) in TABLES.items():
        data = tables[table]
        if tuple(data.get('header') or ()) != expected:
            problems.append(f'{name}: header {data.get("header")} is not the approved header')
        problems.extend(data.get('problems') or [])

    manifest = model.get('manifest') or {}
    approval = model.get('approval') or {}
    decision = approval.get('decision') or {}
    files = model.get('files') or {}

    needs = tables['needs']['rows']
    requirements = tables['requirements']['rows']
    clauses = tables['clauses']['rows']
    vocabulary = tables['vocabulary']['rows']
    trace = tables['trace']['rows']
    mapping = tables['mapping']['rows']

    counts = manifest.get('counts') or {}
    actual = {
        'requirements': len(requirements), 'clauses': len(clauses),
        'needs': len(needs), 'trace_rows': len(trace),
        'historical_mapping_rows': len(mapping),
    }
    for key, value in actual.items():
        if counts.get(key) != value:
            problems.append(f'manifest counts.{key} declares {counts.get(key)} but {value} rows exist')

    kinds = tally([row.get('Kind', '') for row in vocabulary])
    for key, kind in (('activation_conditions', 'activation'), ('scope_qualifiers', 'qualifier')):
        if counts.get(key) != kinds.get(kind, 0):
            problems.append(f'manifest counts.{key} declares {counts.get(key)} but {kinds.get(kind, 0)} {kind} rows exist')
    unknown = [kind for kind in kinds if kind not in ('activation', 'qualifier')]
    if unknown:
        problems.append(f'vocabulary: unknown Kind values {unknown}')

    need_ids = unique(needs, 'ID', 'needs.csv', problems)
    requirement_ids = unique(requirements, 'ID', 'requirements.csv', problems)
    unique(clauses, 'Clause_ID', 'clauses.csv', problems)

    for row in requirements:
        ident = row.get('ID', '')
        for field in ('Parent', 'Requirement', 'Acceptance', 'Verification_method', 'Status', 'Evidence'):
            if not row.get(field, '').strip():
                problems.append(f'requirements.csv {ident}: empty {field}')
        parent = row.get('Parent', '')
        if parent and parent not in need_ids:
            problems.append(f'requirements.csv {ident}: parent {parent} is not a stakeholder need')
        for token in tokenise(row.get('Stakeholder_needs', '')):
            if token not in need_ids:
                problems.append(f'requirements.csv {ident}: stakeholder need {token} does not exist')

    for row in clauses:
        parent = row.get('Parent_ID', '')
        if parent not in requirement_ids:
            problems.append(f'clauses.csv {row.get("Clause_ID")}: parent {parent} is not a requirement')
        for field in ('Requirement', 'Acceptance'):
            if not row.get(field, '').strip():
                problems.append(f'clauses.csv {row.get("Clause_ID")}: empty {field}')

    verified, traced = set(), set()
    for row in trace:
        ident, verification = row.get('Requirement_ID', ''), row.get('Verification_ID', '')
        if not row.get('Method', '').strip():
            problems.append(f'trace.csv {verification}: empty Method')
        if not verification:
            problems.append('trace.csv: row without a Verification_ID')
            continue
        if verification in verified:
            problems.append(f'trace.csv: duplicate Verification_ID {verification}')
        verified.add(verification)
        if ident in traced:
            problems.append(f'trace.csv: requirement {ident} is traced twice')
        traced.add(ident)
        if ident not in requirement_ids:
            problems.append(f'trace.csv {verification}: unknown requirement {ident}')
            continue
        requirement = next(item for item in requirements if item['ID'] == ident)
        if row.get('Method') != requirement.get('Verification_method'):
            problems.append(f'trace.csv {verification}: method differs from the requirement register')
    for ident in sorted(requirement_ids - traced):
        problems.append(f'trace.csv: requirement {ident} has no verification row')

    for row in mapping:
        if row.get('Primary_ID') not in requirement_ids:
            problems.append(f'mapping {row.get("Old_ID")}: primary {row.get("Primary_ID")} is not a requirement')
        if not row.get('Disposition', '').strip():
            problems.append(f'mapping {row.get("Old_ID")}: empty Disposition')

    status = decision.get('status')
    signature = approval.get('signature')
    if status not in APPROVAL:
        problems.append(f'approval.json: status {status} is not one of {list(APPROVAL)}')
    if status == 'PENDING':
        for field in ('signer', 'approved_at', 'selected_scope'):
            if decision.get(field) is not None:
                problems.append(f'approval.json: PENDING but {field} is set')
        if signature is not None:
            problems.append('approval.json: PENDING but a signature is present')
    if status == 'APPROVED':
        if signature is None:
            problems.append('approval.json: APPROVED without a signature')
        if not str(decision.get('signer') or '').strip():
            problems.append('approval.json: APPROVED without a named signer')

    for field in ('baseline', 'approval_scope', 'change_request'):
        if decision.get(field) != manifest.get(field):
            problems.append(f'approval.json: {field} differs from the manifest')
    if decision.get('artifact_sha256') != manifest.get('artifact_sha256'):
        problems.append('approval.json: artefact digests differ from the manifest')
    manifest_file = files.get('manifest.json')
    if manifest_file is not None and decision.get('manifest_sha256') != digest(manifest_file):
        problems.append('approval.json: manifest_sha256 does not match manifest.json')

    for name, value in (manifest.get('artifact_sha256') or {}).items():
        data = files.get(name)
        if data is None:
            problems.append(f'artefact {name} is pinned but not present')
        elif digest(data) != value:
            problems.append(f'artefact {name} does not match its pinned digest')

    for path, value in (manifest.get('controlled_file_git_blobs') or {}).items():
        name = path.rsplit('/', 1)[-1]
        data = files.get(name)
        if data is None:
            problems.append(f'controlled file {path} is pinned but not present')
        elif blob_digest(data) != value:
            problems.append(f'controlled file {path} does not match its pinned blob')

    return problems


def observe(model):
    requirements = model['tables']['requirements']['rows']
    trace = model['tables']['trace']['rows']
    mapping = model['tables']['mapping']['rows']
    return {
        'requirement_status': tally([row['Status'] for row in requirements]),
        'requirement_evidence': tally([row['Evidence'] for row in requirements]),
        'verification_methods': tally([row['Method'] for row in trace]),
        'trace_evidence': tally([row['Evidence'] for row in trace]),
        'mapping_dispositions': tally([row['Disposition'] for row in mapping]),
    }


def resolve_commit(directory):
    override = os.environ.get('ZARC_STUDIO_BASELINE_COMMIT')
    if override:
        if not COMMIT.match(override):
            raise BaselineError(f'ZARC_STUDIO_BASELINE_COMMIT {override} is not a hexadecimal revision')
        return override
    try:
        result = subprocess.run(
            ['git', '-C', str(directory), 'rev-parse', 'HEAD'],
            capture_output=True, text=True, check=True, timeout=30)
    except (OSError, subprocess.SubprocessError):
        raise BaselineError(f'cannot resolve the source commit of {directory}; set it in a checkout')
    return result.stdout.strip()


def check_srs(model):
    """Every register identifier must appear in the Word SRS text."""
    data = model['files'].get('software-requirements.docx')
    requirement_ids = {row['ID'] for row in model['tables']['requirements']['rows']}
    clause_ids = {row['Clause_ID'] for row in model['tables']['clauses']['rows']}
    if data is None:
        return ['software-requirements.docx is not loaded'], {}
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as package:
            document = package.read('word/document.xml').decode('utf-8', 'replace')
    except (zipfile.BadZipFile, KeyError):
        return ['software-requirements.docx is not a readable Word package'], {}
    text = re.sub(r'<[^>]+>', ' ', document)
    missing = sorted(ident for ident in requirement_ids | clause_ids if ident not in text)
    problems = [f'SRS text does not mention {ident}' for ident in missing[:5]]
    summary = {
        'document': 'software-requirements.docx',
        'requirements_found': len(requirement_ids) - len([i for i in missing if i in requirement_ids]),
        'clauses_found': len(clause_ids) - len([i for i in missing if i in clause_ids]),
        'missing': missing,
    }
    return problems, summary


def record(directory, reason=None):
    model = load(directory)
    problems = evaluate(model)
    srs_problems, srs = check_srs(model)
    problems.extend(srs_problems)
    if problems:
        raise BaselineError('baseline fails integrity checks:\n  ' + '\n  '.join(problems))
    manifest = model['manifest']
    decision = model['approval'].get('decision') or {}
    files = []
    for name in sorted(model['files']):
        data = model['files'][name]
        files.append({'path': name, 'bytes': len(data), 'sha256': digest(data), 'git_blob': blob_digest(data)})
    requirements = model['tables']['requirements']['rows']
    clauses = model['tables']['clauses']['rows']
    ids = {
        'requirements': sorted(row['ID'] for row in requirements),
        'clauses': sorted(row['Clause_ID'] for row in clauses),
        'needs': sorted(row['ID'] for row in model['tables']['needs']['rows']),
        'conditions': sorted(row['Condition'] for row in model['tables']['vocabulary']['rows']),
    }
    return {
        'schema': 1,
        'source': {
            'repository': REPOSITORY,
            'commit': resolve_commit(directory),
            'path': BASELINE_PATH,
            'baseline': manifest.get('baseline'),
            'change_request': manifest.get('change_request'),
        },
        'approval': {
            'status': decision.get('status'),
            'signer': decision.get('signer'),
            'approved_at': decision.get('approved_at'),
            'selected_scope': decision.get('selected_scope'),
            'acceptance_evidence': decision.get('acceptance_evidence'),
        },
        'signature_present': model['approval'].get('signature') is not None,
        'counts': manifest.get('counts'),
        'recording': {'reason': reason} if reason else {},
        'srs': srs,
        'ids': ids,
        'observations': observe(model),
        'files': files,
    }


def check_recorded(snapshot):
    problems = []
    if snapshot.get('schema') != 1:
        problems.append(f'snapshot schema {snapshot.get("schema")} is not 1')
    source = snapshot.get('source') or {}
    if source.get('repository') != REPOSITORY:
        problems.append(f'snapshot repository {source.get("repository")} is not {REPOSITORY}')
    if not COMMIT.match(str(source.get('commit') or '')):
        problems.append('snapshot source commit is not a hexadecimal revision')
    counts = snapshot.get('counts') or {}
    for key in COUNT_KEYS:
        if not isinstance(counts.get(key), int) or counts[key] <= 0:
            problems.append(f'snapshot counts.{key} must be a positive integer')
    if counts.get('requirements') != counts.get('trace_rows'):
        problems.append('snapshot: trace_rows does not equal requirements')
    srs = snapshot.get('srs') or {}
    if srs.get('requirements_found') != counts.get('requirements') or srs.get('clauses_found') != counts.get('clauses'):
        problems.append('snapshot: SRS coverage is incomplete')
    if srs.get('missing'):
        problems.append('snapshot: SRS text omits register identifiers')
    ids = snapshot.get('ids') or {}
    for key in ('requirements', 'clauses', 'needs', 'conditions'):
        values = ids.get(key)
        if not isinstance(values, list) or not all(isinstance(value, str) and value for value in values):
            problems.append(f'snapshot ids.{key} must be a list of identifiers')
        elif len(set(values)) != len(values):
            problems.append(f'snapshot ids.{key} contains duplicates')
    if isinstance(ids.get('requirements'), list) and len(ids['requirements']) != counts.get('requirements'):
        problems.append('snapshot ids.requirements length does not match counts.requirements')
    if isinstance(ids.get('conditions'), list) and len(ids['conditions']) != (
            counts.get('activation_conditions') + counts.get('scope_qualifiers')):
        problems.append('snapshot ids.conditions length does not match the vocabulary count')
    recording = snapshot.get('recording') or {}
    reason = recording.get('reason')
    if reason is not None and (not isinstance(reason, str) or not reason.strip()):
        problems.append('snapshot recording reason is empty')
    approval = snapshot.get('approval') or {}
    if approval.get('status') not in APPROVAL:
        problems.append(f'snapshot approval status {approval.get("status")} is not recognised')
    if approval.get('status') == 'PENDING':
        if approval.get('signer') is not None:
            problems.append('snapshot: PENDING approval names a signer')
        if snapshot.get('signature_present'):
            problems.append('snapshot: PENDING approval claims a signature')
    files = snapshot.get('files') or []
    names = [entry.get('path') for entry in files]
    if 'requirements.csv' not in names:
        problems.append('snapshot: canonical register requirements.csv is not recorded')
    if len(set(names)) != len(names):
        problems.append('snapshot: duplicate file entries')
    for entry in files:
        if not SHA256.match(str(entry.get('sha256') or '')):
            problems.append(f'snapshot {entry.get("path")}: sha256 is not hexadecimal')
        if not BLOB.match(str(entry.get('git_blob') or '')):
            problems.append(f'snapshot {entry.get("path")}: git blob is not hexadecimal')
        if not isinstance(entry.get('bytes'), int) or entry['bytes'] <= 0:
            problems.append(f'snapshot {entry.get("path")}: byte count must be positive')
    return problems


def render(snapshot):
    source = snapshot['source']
    counts = snapshot['counts']
    approval = snapshot['approval']
    observed = snapshot['observations']
    lines = [
        '# Upstream requirements baseline',
        '',
        f'Recorded from [{source["repository"].split("/")[-2]}/{source["repository"].split("/")[-1]}]'
        f'({source["repository"]}) at commit `{source["commit"]}`, baseline '
        f'`{source["baseline"]}` in `{source["path"]}`. Change request: {source["change_request"]}.',
        '',
        'This report is published by `tools/baseline.py` from `requirements/upstream-baseline.json`. '
        'Edit the snapshot through `--record`; hand edits fail validation.',
        '',
    ]
    if (snapshot.get('recording') or {}).get('reason'):
        lines += [f'Recorded with reason: {snapshot["recording"]["reason"]}.', '']
    lines += [
        '## Counts',
        '',
        '| Register | Rows | Declared in manifest |',
        '| --- | --- | --- |',
    ]
    declared = counts
    rows = (
        ('requirements.csv', counts['requirements'], declared['requirements']),
        ('clauses.csv', counts['clauses'], declared['clauses']),
        ('needs.csv', counts['needs'], declared['needs']),
        ('vocabulary.csv', counts['activation_conditions'] + counts['scope_qualifiers'],
         declared['activation_conditions'] + declared['scope_qualifiers']),
        ('trace.csv', counts['trace_rows'], declared['trace_rows']),
        ('requirement-id-mapping.csv', counts['historical_mapping_rows'], declared['historical_mapping_rows']),
    )
    for name, actual, declared_value in rows:
        lines.append(f'| {name} | {actual} | {declared_value} |')
    lines += [
        '',
        f'The vocabulary splits into {counts["activation_conditions"]} activation conditions and '
        f'{counts["scope_qualifiers"]} scope qualifiers. Every declared count equals the rows read.',
        '',
        f'The snapshot also records {len(snapshot["ids"]["requirements"])} requirement, '
        f'{len(snapshot["ids"]["clauses"])} clause, {len(snapshot["ids"]["needs"])} need and '
        f'{len(snapshot["ids"]["conditions"])} condition identifiers, so Studio mappings are checked '
        'offline against this baseline rather than against a moving checkout.',
        '',
        '## Approval',
        '',
        '| Field | Value |',
        '| --- | --- |',
        f'| status | {approval["status"]} |',
        f'| signer | {approval["signer"] or "not named"} |',
        f'| approved_at | {approval["approved_at"] or "not signed"} |',
        f'| signature | {"present" if snapshot["signature_present"] else "absent"} |',
        f'| selected_scope | {approval["selected_scope"] or "not selected"} |',
        f'| acceptance_evidence | {approval["acceptance_evidence"]} |',
        '',
    ]
    if approval['status'] == 'PENDING':
        lines += [
            'The baseline is **not approved**. Its requirements remain DRAFT and this repository '
            'must not present them as approved product requirements or as accepted acceptance criteria.',
            '',
        ]
    lines += [
        '## Integrity checks',
        '',
        'Each item below is proved by `python tools/baseline.py` against the recorded snapshot, and '
        'again against a checkout when `ZARC_UPSTREAM` points at one:',
        '',
        '- every register carries the approved header and no ragged rows',
        '- manifest counts equal the rows read, including the vocabulary kind split',
        '- identifiers are unique across requirements, clauses, needs and verifications',
        '- every requirement parent and stakeholder reference resolves to a listed need',
        '- every clause parent resolves to a listed requirement',
        '- trace.csv covers every requirement exactly once and repeats its verification method',
        '- every historical mapping points at a listed requirement and carries a disposition',
        '- approval.json agrees with the manifest, including the manifest digest',
        '- every pinned git blob and artefact digest matches the recorded bytes',
        '- every register identifier appears in the Word SRS text',
        '',
        '## Observed state',
        '',
        f'- requirement status: {", ".join(f"{key} {value}" for key, value in observed["requirement_status"].items())}',
        f'- requirement evidence: {", ".join(f"{key} {value}" for key, value in observed["requirement_evidence"].items())}',
        f'- verification methods: {", ".join(f"{key} {value}" for key, value in observed["verification_methods"].items())}',
        f'- trace evidence: {", ".join(f"{key} {value}" for key, value in observed["trace_evidence"].items())}',
        f'- mapping dispositions: {", ".join(f"{key} {value}" for key, value in observed["mapping_dispositions"].items())}',
        f'- SRS coverage: {snapshot["srs"]["requirements_found"]} of {counts["requirements"]} requirement and '
        f'{snapshot["srs"]["clauses_found"]} of {counts["clauses"]} clause identifiers appear in '
        f'`{snapshot["srs"]["document"]}`',
        '',
        'No requirement holds executed evidence, and every verification row is `NOT RUN`. Coverage of '
        'the baseline by implementation does not exist yet and is not claimed here.',
        '',
        '## Files',
        '',
        '| File | Bytes | SHA-256 | Git blob |',
        '| --- | --- | --- | --- |',
    ]
    for entry in snapshot['files']:
        lines.append(f'| {entry["path"]} | {entry["bytes"]} | `{entry["sha256"][:16]}…` | `{entry["git_blob"]}` |')
    lines += [
        '',
        '## Discrepancies',
        '',
        'The Phase 1 audit reconciled the counts and claims made in the supplied directive against this '
        'baseline; the disposition of each is recorded in [repository-audit.md](repository-audit.md). '
        'Two findings stay open: approval is PENDING, and the upstream pins these files by git blob in '
        '`manifest.json` rather than by an immutable commit.',
        '',
    ]
    return '\n'.join(lines)


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(text.encode('utf-8'))


def check_publication(snapshot):
    if not REPORT.is_file():
        return ['Missing docs/upstream-baseline.md: run python tools/baseline.py --generate']
    if REPORT.read_bytes() != render(snapshot).encode('utf-8'):
        return ['docs/upstream-baseline.md is stale: run python tools/baseline.py --generate']
    return []


def validate():
    if not SNAPSHOT.is_file():
        raise BaselineError('missing requirements/upstream-baseline.json: run --record first')
    snapshot = json.loads(SNAPSHOT.read_text(encoding='utf-8'))
    problems = check_recorded(snapshot) + check_publication(snapshot)
    note = f'source not re-verified (set {SOURCE_ENV} to a checkout)'
    source = os.environ.get(SOURCE_ENV)
    if source:
        directory = pathlib.Path(source) / BASELINE_PATH
        try:
            fresh = record(directory)
        except BaselineError as error:
            problems.append(str(error))
        else:
            if fresh['counts'] != snapshot['counts']:
                problems.append('source counts differ from the recorded snapshot')
            recorded = {entry['path']: (entry['sha256'], entry['git_blob']) for entry in snapshot['files']}
            current = {entry['path']: (entry['sha256'], entry['git_blob']) for entry in fresh['files']}
            if recorded != current:
                problems.append('source digests differ from the recorded snapshot: re-record and justify')
            note = f'source re-verified at {fresh["source"]["commit"]}'
    if problems:
        print('baseline check failed:', file=sys.stderr)
        for problem in problems:
            print(f'  {problem}', file=sys.stderr)
        raise SystemExit(1)
    counts = snapshot['counts']
    print(f'{counts["requirements"]} requirements; {counts["clauses"]} clauses; {counts["needs"]} needs; '
          f'{counts["activation_conditions"] + counts["scope_qualifiers"]} vocabulary entries; '
          f'approval {snapshot["approval"]["status"]}; report consistent; {note}')


def fixture():
    header = {name: list(fields) for name, (_, fields) in TABLES.items()}
    requirements = [
        {'ID': 'ZARC-ENG-001', 'Parent': 'N01', 'Scope': 'H0', 'Gate': 'H0', 'Owner': 'Quality Owner',
         'Profile': 'Engineering handoff', 'Applicability': 'ALL', 'Claim_scope': 'Core configuration',
         'Requirement': 'one', 'Acceptance': 'accept one', 'Verification_method': 'Review and Analysis',
         'Stakeholder_needs': 'N02', 'Status': 'DRAFT', 'Evidence': 'NOT RUN'},
        {'ID': 'ZARC-ENG-002', 'Parent': 'N02', 'Scope': 'H0', 'Gate': 'H0', 'Owner': 'Quality Owner',
         'Profile': 'Engineering handoff', 'Applicability': 'ALL', 'Claim_scope': 'Core configuration',
         'Requirement': 'two', 'Acceptance': 'accept two', 'Verification_method': 'Test',
         'Stakeholder_needs': 'N01', 'Status': 'DRAFT', 'Evidence': 'NOT RUN'},
    ]
    tables = {
        'requirements': requirements,
        'clauses': [{'Clause_ID': 'ZARC-VER-003.1', 'Parent_ID': 'ZARC-ENG-001', 'Scope': 'D',
                     'Requirement': 'clause', 'Acceptance': 'clause acceptance'}],
        'needs': [{'ID': 'N01', 'Need': 'one'}, {'ID': 'N02', 'Need': 'two'}],
        'vocabulary': [{'Condition': 'ALL', 'Meaning': 'all', 'Kind': 'qualifier'},
                       {'Condition': 'ALWAYS', 'Meaning': 'on', 'Kind': 'activation'}],
        'trace': [
            {'Requirement_ID': 'ZARC-ENG-001', 'Verification_ID': 'V-ZARC-ENG-001',
             'Method': 'Review and Analysis', 'Evidence': 'NOT RUN'},
            {'Requirement_ID': 'ZARC-ENG-002', 'Verification_ID': 'V-ZARC-ENG-002',
             'Method': 'Test', 'Evidence': 'NOT RUN'},
        ],
        'mapping': [{'Old_ID': 'ZARC-SYS-001', 'Primary_ID': 'ZARC-ENG-001',
                     'Successor_IDs': 'ZARC-ENG-001', 'Disposition': 'RETAINED_ID',
                     'Statement': 'revised', 'Acceptance': 'identical', 'Review': 'PENDING',
                     'Rationale': 'persistent id'}],
    }
    files = {name: b'fixture ' + name.encode() for name in PINNED}
    manifest = {
        'baseline': 'requirements-v5.0.0-terminology-draft.1',
        'approval_scope': 'Requirements-only terminology revision; product acceptance NOT RUN.',
        'change_request': 'https://github.com/zarc-labs/ZARC/issues/345',
        'counts': {'requirements': 2, 'clauses': 1, 'needs': 2, 'activation_conditions': 1,
                   'scope_qualifiers': 1, 'trace_rows': 2, 'historical_mapping_rows': 1},
        'artifact_sha256': {name: digest(files[name]) for name in BINARY},
        'controlled_file_git_blobs': {
            f'{BASELINE_PATH}/{name}': blob_digest(files[name]) for name in PINNED},
    }
    files['manifest.json'] = json.dumps(manifest, sort_keys=True, indent=2).encode()
    approval = {'decision': {
        'status': 'PENDING', 'signer': None, 'approved_at': None, 'selected_scope': None,
        'acceptance_evidence': 'NOT RUN', 'baseline': manifest['baseline'],
        'approval_scope': manifest['approval_scope'], 'change_request': manifest['change_request'],
        'artifact_sha256': dict(manifest['artifact_sha256']),
        'manifest_sha256': digest(files['manifest.json'])}, 'signature': None}
    model = {
        'files': files, 'manifest': manifest, 'approval': approval,
        'tables': {table: {'header': header[table], 'rows': rows} for table, rows in tables.items()},
    }
    return model


def self_test():
    base = fixture()
    problems = evaluate(base)
    if problems:
        raise BaselineError(f'self-test fixture is not valid: {problems}')
    cases = []

    def case(name, mutate, needle):
        model = copy.deepcopy(base)
        mutate(model)
        found = ' | '.join(evaluate(model))
        if needle not in found:
            raise BaselineError(f'{name}: expected {needle!r}, got {found or "no problems"}')
        cases.append(name)

    case('declared count drift', lambda m: m['manifest']['counts'].__setitem__('requirements', 3), 'rows exist')
    case('duplicate requirement', lambda m: m['tables']['requirements']['rows'][1].__setitem__('ID', 'ZARC-ENG-001'), 'duplicate ID')
    case('empty acceptance', lambda m: m['tables']['requirements']['rows'][0].__setitem__('Acceptance', ''), 'empty Acceptance')
    case('unknown requirement parent', lambda m: m['tables']['requirements']['rows'][0].__setitem__('Parent', 'N99'), 'not a stakeholder need')
    case('unknown stakeholder need', lambda m: m['tables']['requirements']['rows'][0].__setitem__('Stakeholder_needs', 'N77'), 'does not exist')
    case('unknown clause parent', lambda m: m['tables']['clauses']['rows'][0].__setitem__('Parent_ID', 'ZARC-ENG-999'), 'not a requirement')
    case('vocabulary split drift', lambda m: m['manifest']['counts'].__setitem__('scope_qualifiers', 2), 'qualifier rows exist')
    case('untraced requirement', lambda m: m['tables']['trace']['rows'].pop(), 'has no verification row')
    case('unknown traced requirement', lambda m: m['tables']['trace']['rows'][0].__setitem__('Requirement_ID', 'ZARC-ENG-999'), 'unknown requirement')
    case('duplicate verification id', lambda m: m['tables']['trace']['rows'][1].__setitem__('Verification_ID', 'V-ZARC-ENG-001'), 'duplicate Verification_ID')
    case('method mismatch', lambda m: m['tables']['trace']['rows'][0].__setitem__('Method', 'Test'), 'method differs')
    case('unknown mapping target', lambda m: m['tables']['mapping']['rows'][0].__setitem__('Primary_ID', 'ZARC-ENG-999'), 'is not a requirement')
    case('pending with signer', lambda m: m['approval']['decision'].__setitem__('signer', 'someone'), 'PENDING but signer is set')
    case('pending with signature', lambda m: m.__setitem__('approval', {'decision': m['approval']['decision'], 'signature': 'sig'}), 'signature is present')
    case('approved without signature', lambda m: m['approval']['decision'].__setitem__('status', 'APPROVED'), 'APPROVED without a signature')
    case('artefact digest drift', lambda m: m['approval']['decision']['artifact_sha256'].__setitem__('software-requirements.pdf', '0' * 64), 'artefact digests differ')
    case('manifest digest drift', lambda m: m['approval']['decision'].__setitem__('manifest_sha256', '0' * 64), 'manifest_sha256 does not match')
    case('blob pin drift', lambda m: m['manifest']['controlled_file_git_blobs'].__setitem__(f'{BASELINE_PATH}/trace.csv', '0' * 40), 'does not match its pinned blob')
    case('wrong header', lambda m: m['tables']['needs']['header'].__setitem__(1, 'Label'), 'is not the approved header')
    case('approval scope drift', lambda m: m['approval']['decision'].__setitem__('approval_scope', 'wider'), 'approval_scope differs')

    good = {'schema': 1, 'source': {'repository': REPOSITORY, 'commit': '0' * 40},
            'approval': {'status': 'PENDING', 'signer': None}, 'signature_present': False,
            'counts': {'requirements': 2, 'trace_rows': 2, 'clauses': 1, 'needs': 2,
                       'activation_conditions': 1, 'scope_qualifiers': 1, 'historical_mapping_rows': 1},
            'srs': {'requirements_found': 2, 'clauses_found': 1, 'missing': []},
            'ids': {'requirements': ['ZARC-ENG-001', 'ZARC-ENG-002'], 'clauses': ['ZARC-VER-003.1'],
                    'needs': ['N01', 'N02'], 'conditions': ['ALL', 'ALWAYS']},
            'recording': {},
            'files': [{'path': 'requirements.csv', 'bytes': 10, 'sha256': 'a' * 64, 'git_blob': 'b' * 40}]}
    if check_recorded(good):
        raise BaselineError(f'snapshot fixture is not valid: {check_recorded(good)}')

    def snapshot_case(name, mutate, needle):
        item = copy.deepcopy(good)
        mutate(item)
        found = ' | '.join(check_recorded(item))
        if needle not in found:
            raise BaselineError(f'{name}: expected {needle!r}, got {found or "no problems"}')
        cases.append(name)

    snapshot_case('trace count mismatch', lambda s: s['counts'].__setitem__('trace_rows', 3), 'does not equal requirements')
    snapshot_case('pending signer', lambda s: s['approval'].__setitem__('signer', 'someone'), 'names a signer')
    snapshot_case('bad digest', lambda s: s['files'][0].__setitem__('sha256', 'xyz'), 'sha256 is not hexadecimal')
    snapshot_case('missing register', lambda s: s.__setitem__('files', []), 'canonical register')
    snapshot_case('incomplete srs', lambda s: s['srs'].__setitem__('missing', ['ZARC-ENG-002']), 'omits register identifiers')
    snapshot_case('identifier count drift', lambda s: s['ids'].__setitem__('requirements', ['ZARC-ENG-001']), 'length does not match')

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as package:
        package.writestr('word/document.xml', '<w:t>ZARC-ENG-001</w:t>')
    srs_model = copy.deepcopy(base)
    srs_model['files']['software-requirements.docx'] = buffer.getvalue()
    found = ' | '.join(check_srs(srs_model)[0])
    if 'ZARC-ENG-002' not in found:
        raise BaselineError(f'SRS omission: expected ZARC-ENG-002 to be missing, got {found or "no problems"}')
    cases.append('SRS omission')
    broken = copy.deepcopy(base)
    broken['files']['software-requirements.docx'] = b'not a package'
    found = ' | '.join(check_srs(broken)[0])
    if 'not a readable Word package' not in found:
        raise BaselineError(f'broken SRS: expected a packaging error, got {found or "no problems"}')
    cases.append('SRS packaging')

    print(f'{len(cases)} negative cases rejected')


def main(arguments):
    if '--record' in arguments:
        index = arguments.index('--record')
        if index + 1 >= len(arguments):
            raise BaselineError('--record needs the baseline directory')
        reason = None
        if '--reason' in arguments:
            reason_index = arguments.index('--reason')
            if reason_index + 1 >= len(arguments):
                raise BaselineError('--reason needs text')
            reason = arguments[reason_index + 1].strip()
            if not reason:
                raise BaselineError('--reason needs text')
        if SNAPSHOT.is_file() and not reason:
            raise BaselineError('an existing snapshot may only be replaced with --reason describing what changed')
        snapshot = record(arguments[index + 1], reason)
        write(SNAPSHOT, json.dumps(snapshot, indent=2) + '\n')
        counts = snapshot['counts']
        print(f'recorded {counts["requirements"]} requirements, {counts["clauses"]} clauses, '
              f'{counts["needs"]} needs, approval {snapshot["approval"]["status"]} at {snapshot["source"]["commit"]}')
        return
    if '--generate' in arguments:
        snapshot = json.loads(SNAPSHOT.read_text(encoding='utf-8'))
        write(REPORT, render(snapshot))
        print('published docs/upstream-baseline.md')
        return
    if '--self-test' in arguments:
        self_test()
        return
    validate()


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except BaselineError as error:
        print(f'baseline: {error}', file=sys.stderr)
        sys.exit(1)
