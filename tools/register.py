# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Register validation, evidence ladder and publication for ZARC Studio.

The ladder is deliberate:

  DRAFT     nothing has been executed; evidence must read NOT RUN.
  TESTED    an internal record in requirements/evidence.json covers the whole
            acceptance criterion; its source hashes still match the tree.
  ACCEPTED  a named owner approval exists in requirements/authority.json and
            its manifest digest matches the accepted records. The agent never
            writes this state.

Usage:
  python tools/register.py             validate everything and the publication
  python tools/register.py --generate  rewrite docs/requirements.md
  python tools/register.py --check     fail when the publication is stale
  python tools/register.py --self-test prove the validator rejects defects
"""
import hashlib
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
REGISTER = ROOT / 'requirements/register.json'
TRACE = ROOT / 'requirements/trace.json'
EVIDENCE = ROOT / 'requirements/evidence.json'
AUTHORITY = ROOT / 'requirements/authority.json'
PUBLICATION = ROOT / 'docs/requirements.md'

STATUSES = ('DRAFT', 'TESTED', 'ACCEPTED')
KINDS = {'INTERNAL TEST': 'internal-test', 'INTERNAL REVIEW': 'internal-review', 'BROWSER SMOKE': 'browser-smoke'}
FIELDS = ('id', 'domain', 'statement', 'acceptance', 'verification_id', 'method', 'status', 'evidence')
RECORD_FIELDS = ('verification_id', 'kind', 'state', 'source', 'environment', 'input', 'expected', 'actual', 'limitations', 'reviewer', 'timestamp')
CRITERION_FIELDS = ('id', 'domain', 'statement', 'acceptance', 'verification_id', 'method')
EVIDENCE_V1 = 'studio.evidence/1'
EVIDENCE_V2 = 'studio.evidence/2'
APPROVAL_V2 = 'studio.approval/2'


class RegisterError(Exception):
    pass


def fail(message):
    raise RegisterError(message)


def digest(path):
    return hashlib.sha256((ROOT / path).read_bytes()).hexdigest()


def tree_digest(files):
    canon = '\n'.join(f'{path} {sha}' for path, sha in sorted(files.items()))
    return hashlib.sha256(canon.encode()).hexdigest()


def canonical_digest(domain, value):
    """Versioned digest of canonical JSON; exact text, no Unicode normalization."""
    try:
        # Keep the canonical value domain independent of floating-point formatting.
        def check(value):
            if isinstance(value, dict):
                if not all(isinstance(key, str) for key in value):
                    fail('Canonical JSON object keys must be strings')
                for child in value.values():
                    check(child)
            elif isinstance(value, list):
                for child in value:
                    check(child)
            elif value is not None and type(value) not in (str, bool, int):
                fail('Canonical JSON permits only strings, booleans, integers and null')
        check(value)
        encoded = json.dumps(value, sort_keys=True, ensure_ascii=True,
                             separators=(',', ':'), allow_nan=False).encode('ascii')
    except (TypeError, ValueError, UnicodeError) as error:
        fail(f'Invalid canonical JSON: {error}')
    return hashlib.sha256(domain.encode('ascii') + b'\n' + encoded).hexdigest()


def criterion_digest(item):
    return canonical_digest('studio.criterion/1', {key: item[key] for key in CRITERION_FIELDS})


def evidence_record_digest(record):
    # The self digest is the only excluded field; unknown fields remain bound.
    return canonical_digest(EVIDENCE_V2, {key: value for key, value in record.items()
                                        if key != 'record_sha256'})


def check_provenance(item, record):
    if record.get('criterion_sha256') != criterion_digest(item):
        fail(f"{item['verification_id']} criterion revision is stale or missing")
    if record.get('record_sha256') != evidence_record_digest(record):
        fail(f"{item['verification_id']} evidence record digest is stale or missing")


def approval_scope(reqs, by_vid):
    scope = []
    for item in sorted((x for x in reqs if x['status'] == 'ACCEPTED'), key=lambda x: x['id']):
        record = by_vid[item['verification_id']]
        check_provenance(item, record)
        scope.append({'requirement_id': item['id'],
                      'criterion_sha256': record['criterion_sha256'],
                      'record_sha256': record['record_sha256']})
    return scope


def load(path):
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except FileNotFoundError:
        fail(f'Missing {path.relative_to(ROOT)}')
    except json.JSONDecodeError as error:
        fail(f'Invalid JSON in {path.relative_to(ROOT)}: {error}')


def check_register(register):
    reqs = register.get('requirements')
    if not isinstance(reqs, list) or not reqs:
        fail('Register has no requirement list')
    for index, item in enumerate(reqs):
        for key in FIELDS:
            if not isinstance(item.get(key), str) or not item[key].strip():
                fail(f'Requirement #{index} is missing {key}')
        if item['status'] not in STATUSES:
            fail(f"{item['id']} has unknown status {item['status']}")
        if item['status'] == 'DRAFT' and item['evidence'] != 'NOT RUN':
            fail(f"{item['id']} is DRAFT but claims evidence {item['evidence']}")
        if item['status'] != 'DRAFT' and item['evidence'] not in KINDS:
            fail(f"{item['id']} is {item['status']} without an admitted evidence kind")
    ids = [item['id'] for item in reqs]
    vids = [item['verification_id'] for item in reqs]
    if len(ids) != len(set(ids)):
        fail('Duplicate requirement IDs')
    if len(vids) != len(set(vids)):
        fail('Duplicate verification IDs')
    return reqs


def check_trace(reqs, trace):
    records = trace.get('records')
    if not isinstance(records, list):
        fail('Trace has no record list')
    if [(x.get('requirement_id'), x.get('verification_id'), x.get('method'), x.get('evidence')) for x in records] != [
        (x['id'], x['verification_id'], x['method'], x['evidence']) for x in reqs
    ]:
        fail('Trace drift: requirements/trace.json does not mirror the register')


def check_evidence(reqs, evidence):
    schema = evidence.get('schema', EVIDENCE_V1)
    if schema not in (EVIDENCE_V1, EVIDENCE_V2):
        fail('Unknown evidence schema')
    records = evidence.get('records')
    if not isinstance(records, list):
        fail('Evidence file has no record list')
    for index, record in enumerate(records):
        if not isinstance(record, dict) or not isinstance(record.get('verification_id'), str) or not record['verification_id'].strip():
            fail(f'Evidence record #{index} is malformed: verification_id is missing or not a non-empty string')
    by_vid = {x['verification_id']: x for x in records}
    if len(by_vid) != len(records):
        fail('Duplicate evidence records')
    known = {x['verification_id'] for x in reqs}
    for vid in by_vid:
        if vid not in known:
            fail(f'Dangling evidence record {vid}')
    for item in reqs:
        if item['status'] == 'DRAFT':
            if item['verification_id'] in by_vid:
                fail(f"{item['id']} is DRAFT but has an evidence record")
            continue
        record = by_vid.get(item['verification_id'])
        if record is None:
            fail(f"{item['id']} is {item['status']} without an evidence record")
        for key in RECORD_FIELDS:
            if not record.get(key):
                fail(f"{record['verification_id']} is missing {key}")
        if record['kind'] != KINDS[item['evidence']]:
            fail(f"{record['verification_id']} kind {record['kind']} does not match {item['evidence']}")
        if record['state'] != item['status']:
            fail(f"{record['verification_id']} state {record['state']} does not match {item['status']}")
        if schema == EVIDENCE_V2:
            check_provenance(item, record)
        elif 'criterion_sha256' in record or 'record_sha256' in record:
            fail(f"{record['verification_id']} bound evidence requires schema {EVIDENCE_V2}")
        elif item['status'] == 'ACCEPTED':
            fail('Legacy evidence cannot establish a new ACCEPTED decision')
        source = record['source']
        files = source.get('files') if isinstance(source, dict) else None
        if not files:
            fail(f"{record['verification_id']} pins no source files")
        for path, sha in files.items():
            target = ROOT / path
            if not target.is_file():
                fail(f"{record['verification_id']} pins a missing file {path}")
            if digest(path) != sha:
                fail(f"{record['verification_id']} is stale: {path} changed since the record was written")
        if source.get('tree') != tree_digest(files):
            fail(f"{record['verification_id']} has an inconsistent tree digest")
    return by_vid


def check_acceptance(reqs, by_vid, authority):
    accepted = [item['id'] for item in reqs if item['status'] == 'ACCEPTED']
    approval = authority.get('owner_approval')
    if not accepted:
        if approval is not None:
            fail('Owner approval names nothing accepted')
        return 0
    if not isinstance(approval, dict):
        fail('ACCEPTED requirements need a named owner approval')
    for key in ('authority', 'timestamp', 'manifest_sha256'):
        if not isinstance(approval.get(key), str) or not approval[key].strip():
            fail(f'Owner approval is missing {key}')
    if sorted(approval.get('requirements') or []) != sorted(accepted):
        fail('Owner approval does not name exactly the accepted requirements')
    if approval.get('schema') != APPROVAL_V2:
        fail('ACCEPTED requirements need revision-bound owner approval')
    scope = approval_scope(reqs, by_vid)
    if approval.get('scope') != scope:
        fail('Owner approval scope does not bind exactly the reviewed criterion and evidence records')
    manifest = canonical_digest(APPROVAL_V2, scope)
    if approval['manifest_sha256'] != manifest:
        fail('Owner approval manifest is stale')
    return len(accepted)


def validate(root_docs=True):
    register = load(REGISTER)
    reqs = check_register(register)
    check_trace(reqs, load(TRACE))
    by_vid = check_evidence(reqs, load(EVIDENCE))
    accepted = check_acceptance(reqs, by_vid, load(AUTHORITY))
    if root_docs:
        expected = render(reqs)
        if PUBLICATION.read_bytes() != expected.encode('utf-8'):
            fail('Publication drift: run python tools/register.py --generate')
    tested = sum(1 for item in reqs if item['status'] == 'TESTED')
    return reqs, tested, accepted


def render(reqs):
    lines = [
        '# Generated Studio requirements', '',
        'Derived from `requirements/register.json`; edit the register, never this table.', '',
        'DRAFT means nothing was executed. TESTED means an internal evidence record in',
        '`requirements/evidence.json` covers the whole acceptance criterion and its source',
        'hashes still match. ACCEPTED additionally requires a named owner approval in',
        '`requirements/authority.json`; no requirement is accepted without one.', '',
        '| ID | Domain | Requirement | Acceptance | Verification | Status | Evidence |',
        '|---|---|---|---|---|---|---|'
    ]
    for item in reqs:
        cells = [item[key].replace('|', '\\|') for key in ('id', 'domain', 'statement', 'acceptance', 'verification_id', 'status', 'evidence')]
        lines.append('| ' + ' | '.join(cells) + ' |')
    return '\n'.join(lines) + '\n'


def provenance_self_test():
    """Synthetic fixtures only: does not read or modify controlled evidence."""
    item = dict(id='STU-FIXTURE', domain='Fixture', statement='Exact café',
                acceptance='Expected 1', verification_id='V-FIXTURE',
                method='test', status='ACCEPTED', evidence='INTERNAL TEST')
    record = dict(verification_id='V-FIXTURE', kind='internal-test', state='ACCEPTED',
                  actual='1', source={'files': {'a': 'digest'}, 'tree': 'tree'},
                  criterion_sha256=criterion_digest(item))
    record['record_sha256'] = evidence_record_digest(record)
    by_vid = {'V-FIXTURE': record}
    scope = approval_scope([item], by_vid)
    authority = {'owner_approval': {'schema': APPROVAL_V2, 'authority': 'synthetic fixture',
                 'timestamp': '2000-01-01T00:00:00Z', 'requirements': ['STU-FIXTURE'],
                 'scope': scope, 'manifest_sha256': canonical_digest(APPROVAL_V2, scope)}}
    assert check_acceptance([item], by_vid, authority) == 1
    assert criterion_digest(dict(reversed(list(item.items())))) == criterion_digest(item)
    assert evidence_record_digest(dict(reversed(list(record.items())))) == record['record_sha256']
    assert criterion_digest(dict(item, status='TESTED', evidence='INTERNAL REVIEW')) == criterion_digest(item)

    def rejected(name, operation):
        try:
            operation()
        except RegisterError:
            return
        fail(f'Provenance self-test case not rejected: {name}')

    for key in CRITERION_FIELDS:
        rejected(key, lambda: check_provenance(dict(item, **{key: item[key] + ' changed'}), record))
    for key in ('actual', 'kind', 'state', 'source', 'criterion_sha256'):
        rejected(key, lambda: check_provenance(item, dict(record, **{key: 'changed'})))
    rejected('additional record field', lambda: check_provenance(item, dict(record, extra='changed')))
    rejected('missing binding', lambda: check_provenance(item, {'verification_id': 'V-FIXTURE'}))
    revised = dict(record, actual='different result')
    revised['record_sha256'] = evidence_record_digest(revised)
    rejected('approval of different record', lambda: check_acceptance([item], {'V-FIXTURE': revised}, authority))
    rejected('legacy approval', lambda: check_acceptance([item], by_vid,
             {'owner_approval': dict(authority['owner_approval'], schema='studio.approval/1')}))
    rejected('float in canonical payload', lambda: canonical_digest('fixture/1', {'value': 1.5}))
    print('Provenance synthetic regression checks passed; no actual evidence or approval created')


def self_test():
    register = load(REGISTER)
    trace = load(TRACE)
    evidence = load(EVIDENCE)
    authority = load(AUTHORITY)
    cases = []

    def case(name, mutate):
        copies = [json.loads(json.dumps(x)) for x in (register, trace, evidence, authority)]
        mutate(*copies)
        try:
            reqs = check_register(copies[0])
            check_trace(reqs, copies[1])
            by_vid = check_evidence(reqs, copies[2])
            check_acceptance(reqs, by_vid, copies[3])
        except RegisterError:
            cases.append(name)
            return
        fail(f'Self-test case not rejected: {name}')

    def missing_field(reg, *_):
        del reg['requirements'][0]['acceptance']

    def duplicate_id(reg, *_):
        reg['requirements'][1]['id'] = reg['requirements'][0]['id']

    def dangling_trace(reg, tr, *_):
        tr['records'][0]['requirement_id'] = 'STU-GHOST-001'

    def draft_with_evidence(reg, *_):
        reg['requirements'][0]['evidence'] = 'INTERNAL TEST'

    def tested_without_record(reg, *_):
        reg['requirements'][0]['status'] = 'TESTED'
        reg['requirements'][0]['evidence'] = 'INTERNAL TEST'

    def kind_mismatch(reg, _tr, ev, *_):
        target = next(x for x in reg['requirements'] if x['status'] != 'DRAFT')
        record = next(x for x in ev['records'] if x['verification_id'] == target['verification_id'])
        record['kind'] = 'browser-smoke' if record['kind'] != 'browser-smoke' else 'internal-review'

    def stale_source(reg, _tr, ev, *_):
        target = next(x for x in reg['requirements'] if x['status'] != 'DRAFT')
        record = next(x for x in ev['records'] if x['verification_id'] == target['verification_id'])
        path = sorted(record['source']['files'])[0]
        record['source']['files'][path] = '0' * 64

    def accepted_without_approval(reg, *_):
        reg['requirements'][0]['status'] = 'ACCEPTED'
        reg['requirements'][0]['evidence'] = 'INTERNAL TEST'

    def orphan_record(reg, _tr, ev, *_):
        ev['records'].append(dict(ev['records'][0], verification_id='V-STU-GHOST-001'))

    def unknown_status(reg, *_):
        reg['requirements'][0]['status'] = 'VERIFIED'

    for name, mutate in (
        ('missing field', missing_field), ('duplicate ID', duplicate_id), ('dangling trace', dangling_trace),
        ('DRAFT with evidence', draft_with_evidence), ('TESTED without record', tested_without_record),
        ('evidence kind mismatch', kind_mismatch), ('stale source hash', stale_source),
        ('ACCEPTED without approval', accepted_without_approval), ('orphan evidence record', orphan_record),
        ('unknown status', unknown_status),
    ):
        case(name, mutate)
    print(f'{len(cases)} negative cases rejected; ladder enforced')
    provenance_self_test()


KNOWN_FLAGS = ('--generate', '--check', '--self-test', '--provenance-self-test')


def main(argv):
    unknown = [flag for flag in argv if flag.startswith('-') and flag not in KNOWN_FLAGS]
    if unknown:
        fail('Unknown flag(s): ' + ', '.join(unknown) + '; admitted flags: ' + ', '.join(KNOWN_FLAGS))
    if '--provenance-self-test' in argv:
        provenance_self_test()
        return 0
    if '--self-test' in argv:
        self_test()
        return 0
    if '--generate' in argv:
        register = load(REGISTER)
        PUBLICATION.write_text(render(check_register(register)), encoding='utf-8', newline='\n')
        print(f'wrote {PUBLICATION.relative_to(ROOT)}')
        return 0
    # --check is the default path: validate everything including the publication.
    reqs, tested, accepted = validate()
    print(f'{len(reqs)} unique requirements; {tested} tested; {accepted} accepted; publication consistent')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except RegisterError as error:
        print(f'register: {error}', file=sys.stderr)
        sys.exit(1)
