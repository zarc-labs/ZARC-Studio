"""Mission §42 requirement realization maturity ladder (L0-L7), computed honestly.

The ladder classifies every authoritative Studio requirement by the realization
maturity its recorded evidence actually supports. Nothing in this tool can
inflate a level:

  * only blob-pinned trace links (requirements/trace.json source_trace) and
    recorded verification evidence raise a level;
  * task-register statuses (requirements/tasks.json) are bulk historical claims
    and never raise a level; they are reported as context only;
  * feature states (requirements/features.json) evidence integration at L4 but
    a feature's tests never substitute for requirement evidence;
  * documentation, mocks, screenshots and successful compilation raise nothing;
  * INTERNAL REVIEW is manual review: it never reaches L5 (automatically
    verified); L5 requires recorded INTERNAL TEST evidence;
  * L6 (end-to-end virtually validated) and L7 (physically or independently
    qualified) require evidence of those kinds; no such evidence exists in this
    repository, so no requirement reaches them. Physical qualification stays
    out of scope per mission §62 and owner_approval stays null.

The requirement-to-release-decision chain (Requirement > Architecture > Design
> Source Code > Build Artifact > Test Case > Test Execution > Verification
Evidence > Result > Release Decision) is checked per requirement; missing links
are recorded as honest MISSING gaps and are never fabricated.

Publications (generated, never hand-edited):
  docs/maturity-ladder.md    the human-readable ladder and chain-gap report
  docs/maturity-ladder.json  the machine-readable assessment

Usage:
  python tools/maturity.py --generate   rewrite both publications
  python tools/maturity.py --self-test  prove the assessment rejects inflation
  python tools/maturity.py              validate assessments and publications
"""
import hashlib
import json
import os
import pathlib
import sys

DEFAULT_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(os.environ.get('ZARC_STUDIO_MATURITY_ROOT') or DEFAULT_ROOT).resolve()

REGISTER = ROOT / 'requirements/register.json'
TRACE = ROOT / 'requirements/trace.json'
FEATURES = ROOT / 'requirements/features.json'
TASKS = ROOT / 'requirements/tasks.json'
PUBLICATION_MD = ROOT / 'docs/maturity-ladder.md'
PUBLICATION_JSON = ROOT / 'docs/maturity-ladder.json'

LEVELS = (
    (0, 'Missing'),
    (1, 'Defined'),
    (2, 'Designed'),
    (3, 'Implemented'),
    (4, 'Integrated'),
    (5, 'Automatically verified'),
    (6, 'End-to-end virtually validated'),
    (7, 'Physically or independently qualified'),
)
LEVEL_NAME = dict(LEVELS)
# Evidence floors: the highest level a recorded evidence row proves on its own.
# INTERNAL REVIEW is manual review and deliberately has no floor.
EVIDENCE_FLOORS = {'INTERNAL TEST': 5}
INTEGRATING_FEATURE_STATES = ('IMPLEMENTED', 'TESTED')
CHAIN_STAGES = (
    ('requirement', 'Requirement'),
    ('architecture', 'Architecture'),
    ('design', 'Design'),
    ('source_code', 'Source Code'),
    ('build_artifact', 'Build Artifact'),
    ('test_case', 'Test Case'),
    ('test_execution', 'Test Execution'),
    ('verification_evidence', 'Verification Evidence'),
    ('result', 'Result'),
    ('release_decision', 'Release Decision'),
)
RULES = (
    'L1 Defined: the requirement is declared in requirements/register.json with a statement, acceptance criteria and a verification method.',
    'L2 Designed: a blob-pinned design link is recorded in requirements/trace.json (source_trace.design).',
    'L3 Implemented: blob-pinned source links are recorded in requirements/trace.json (source_trace.source).',
    'L4 Integrated: L3 plus at least one product feature in requirements/features.json (state IMPLEMENTED or TESTED) realising the requirement; feature tests exercise the code but never substitute for requirement evidence.',
    'L5 Automatically verified: the authoritative trace record carries INTERNAL TEST evidence, a recorded automated test execution. INTERNAL REVIEW is manual review and never reaches L5.',
    'L6 End-to-end virtually validated and L7 Physically or independently qualified: require evidence of those kinds. No such evidence exists in this repository, so no requirement reaches L6 or L7; physical qualification remains out of scope per mission §62 and owner approval stays null.',
    'Task-register statuses, feature states alone, documentation, mocks, screenshots and successful compilation never raise a maturity level.',
)


class MaturityError(Exception):
    pass


def fail(message):
    raise MaturityError(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load():
    for path in (REGISTER, TRACE, FEATURES, TASKS):
        if not path.is_file():
            fail(f'missing {path.relative_to(ROOT)}')
    register = json.loads(REGISTER.read_text(encoding='utf-8'))
    trace = json.loads(TRACE.read_text(encoding='utf-8'))
    features = json.loads(FEATURES.read_text(encoding='utf-8'))
    tasks = json.loads(TASKS.read_text(encoding='utf-8'))
    if not isinstance(register.get('requirements'), list) or not register['requirements']:
        fail('register has no requirements')
    if not isinstance(trace.get('records'), list) or not trace['records']:
        fail('trace has no records')
    return register, trace, features, tasks


def _index_by(items, key):
    index = {}
    for item in items:
        ident = item.get(key)
        if isinstance(ident, str) and ident:
            index.setdefault(ident, []).append(item)
    return index


def _has_pin(record, *fields):
    return isinstance(record, dict) and all(
        isinstance(record.get(field), str) and record[field].strip() for field in fields)


def assess(requirement, trace_record, features_for_requirement, tasks_for_requirement):
    """Compute one requirement's honest maturity record from recorded evidence."""
    if requirement is None:
        return {'level': 0, 'basis': ['L0: no register record'], 'chain': {key: 'MISSING' for key, _ in CHAIN_STAGES},
                'blockers': ['requirement absent from the register']}
    ident = requirement['id']
    source_trace = (trace_record or {}).get('source_trace') or {}
    design = _has_pin(source_trace.get('design'), 'path', 'blob')
    sources = source_trace.get('source')
    sources = [entry for entry in sources if isinstance(entry, dict)] if isinstance(sources, list) else []
    source_linked = bool(sources) and all(_has_pin(entry, 'path', 'blob') for entry in sources)
    tests = source_trace.get('tests')
    tests = [entry for entry in tests if isinstance(entry, dict)] if isinstance(tests, list) else []
    evidence = (trace_record or {}).get('evidence') or 'NOT RUN'
    register_status = requirement.get('status')

    integrating = [feature['id'] for feature in features_for_requirement
                   if feature.get('state') in INTEGRATING_FEATURE_STATES]
    feature_tested = any(feature.get('tests') for feature in features_for_requirement)

    basis, level = [], 1
    basis.append('L1: register record with statement, acceptance and verification method')
    if design:
        level = max(level, 2)
        basis.append('L2: blob-pinned design link recorded in trace.json')
    if source_linked:
        level = max(level, 3)
        basis.append('L3: blob-pinned source links recorded in trace.json')
    if source_linked and integrating:
        level = max(level, 4)
        basis.append('L4: integrated through features ' + ', '.join(sorted(integrating)))
    floor = EVIDENCE_FLOORS.get(evidence, 0)
    if floor:
        level = max(level, floor)
        basis.append(f'L{floor}: {evidence} evidence recorded in trace.json')
    level = min(level, 5)  # L6/L7 require evidence kinds that do not exist here.

    chain = {
        'requirement': 'LINKED',
        'architecture': 'MISSING',  # no per-requirement architecture record exists
        'design': 'LINKED' if design else 'MISSING',
        'source_code': 'LINKED' if source_linked else 'MISSING',
        'build_artifact': 'MISSING',  # no per-requirement build artifact is recorded
        'test_case': 'LINKED' if (tests or feature_tested) else 'MISSING',
        'test_execution': 'LINKED' if evidence == 'INTERNAL TEST' else 'MISSING',
        'verification_evidence': 'LINKED' if evidence != 'NOT RUN' else 'MISSING',
        'result': 'LINKED' if register_status == 'TESTED' else 'MISSING',
        'release_decision': 'MISSING',  # no release exists; owner_approval is null
    }

    blockers = []
    if evidence == 'NOT RUN':
        blockers.append('verification evidence NOT RUN')
    if not design:
        blockers.append('no recorded design link (caps at L1)')
    if not source_linked:
        blockers.append('no recorded source link (caps below L3)')
    if not integrating:
        blockers.append('no product-feature integration recorded (caps below L4)')
    if evidence == 'INTERNAL REVIEW':
        blockers.append('internal review recorded; not automated verification (L5 requires INTERNAL TEST)')
    blockers.append('chain gap: no build artifact, release decision or owner approval recorded')
    return {
        'level': level,
        'basis': basis,
        'evidence': evidence,
        'register_status': register_status,
        'features': sorted(feature['id'] for feature in features_for_requirement),
        'tasks': sorted({task['id'] for task in tasks_for_requirement}),
        'chain': chain,
        'blockers': blockers,
    }


def build(register, trace, features, tasks):
    trace_by_req = _index_by(trace['records'], 'requirement_id')
    features_by_req = {}
    for feature in features.get('features') or []:
        for ident in feature.get('requirements') or []:
            features_by_req.setdefault(ident, []).append(feature)
    tasks_by_req = {}
    for task in tasks.get('tasks') or []:
        for ident in task.get('requirements') or []:
            tasks_by_req.setdefault(ident, []).append(task)
    assessments = []
    for requirement in register['requirements']:
        ident = requirement['id']
        if ident not in trace_by_req:
            fail(f'{ident} has no trace record')
        record = assess(requirement, trace_by_req[ident][0],
                        features_by_req.get(ident, []), tasks_by_req.get(ident, []))
        record = {'id': ident, 'domain': requirement.get('domain'), **record}
        assessments.append(record)
    level_counts = {f'L{level}': 0 for level, _ in LEVELS}
    for record in assessments:
        level_counts[f'L{record["level"]}'] += 1
    evidence_counts = {}
    for record in assessments:
        evidence_counts[record['evidence']] = evidence_counts.get(record['evidence'], 0) + 1
    chain_counts = {
        label: {
            'LINKED': sum(1 for r in assessments if r['chain'][key] == 'LINKED'),
            'MISSING': sum(1 for r in assessments if r['chain'][key] == 'MISSING'),
        }
        for key, label in CHAIN_STAGES
    }
    return {
        'schema': 1,
        'generated_by': 'tools/maturity.py',
        'inputs': {
            'requirements/register.json': digest(REGISTER),
            'requirements/trace.json': digest(TRACE),
            'requirements/features.json': digest(FEATURES),
            'requirements/tasks.json': digest(TASKS),
        },
        'ladder': [{'level': level, 'meaning': meaning} for level, meaning in LEVELS],
        'rules': list(RULES),
        'requirements': assessments,
        'summary': {
            'total': len(assessments),
            'level_counts': level_counts,
            'evidence_counts': evidence_counts,
            'chain': chain_counts,
        },
    }


def render_json(document):
    return json.dumps(document, indent=2, ensure_ascii=False) + '\n'


def render_md(document):
    summary = document['summary']
    lines = [
        '# Requirement realization maturity ladder (mission §42)',
        '',
        'Generated by `tools/maturity.py` from `requirements/register.json`, `requirements/trace.json`,',
        '`requirements/features.json` and `requirements/tasks.json`. Never edit this file by hand;',
        'run `python tools/maturity.py --generate` after any register change.',
        '',
        'Levels are computed only from recorded evidence. Documentation, mocks, screenshots, successful',
        'compilation, task-register claims and feature states never inflate a level; INTERNAL REVIEW is',
        'manual review and never reaches L5; L6 and L7 require end-to-end or physical/independent',
        'qualification evidence that does not exist in this repository, so no requirement reaches them.',
        'Physical qualification remains out of scope per mission §62 and owner approval stays null',
        '(`requirements/authority.json` `owner_approval: null`).',
        '',
        '## Ladder',
        '',
        '| Level | Meaning |', '|---|---|',
    ]
    lines += [f'| L{level} | {meaning} |' for level, meaning in LEVELS]
    lines += [
        '',
        '## Rules',
        '',
    ]
    lines += [f'{index + 1}. {rule}' for index, rule in enumerate(document['rules'])]
    lines += [
        '',
        '## Assessment summary',
        '',
        f'{summary["total"]} requirements assessed.',
        '',
        '| Level | Count |', '|---|---|',
    ]
    lines += [f'| {key} | {value} |' for key, value in summary['level_counts'].items()]
    lines += ['', '| Recorded trace evidence | Count |', '|---|---|']
    lines += [f'| {key} | {value} |' for key, value in sorted(summary['evidence_counts'].items())]
    lines += [
        '',
        '## Per-requirement assessment',
        '',
        '| Requirement | Register | Evidence | Level | Meaning | Basis |',
        '| --- | --- | --- | --- | --- | --- |',
    ]
    for record in document['requirements']:
        lines.append(
            f'| {record["id"]} | {record["register_status"]} | {record["evidence"]} | '
            f'L{record["level"]} | {LEVEL_NAME[record["level"]]} | '
            + '; '.join(record['basis']) + ' |')
    lines += [
        '',
        '## Requirement-to-release-decision chain completeness',
        '',
        'The chain from mission §42 is Requirement > Architecture > Design > Source Code > Build',
        'Artifact > Test Case > Test Execution > Verification Evidence > Result > Release Decision.',
        'A stage counts as LINKED only when a recorded artifact or register row pins it; every other',
        'stage is an honest MISSING gap and is never fabricated.',
        '',
        '| Stage | Linked | Missing |', '|---|---|---|',
    ]
    for _, label in CHAIN_STAGES:
        counts = summary['chain'][label]
        lines.append(f'| {label} | {counts["LINKED"]} | {counts["MISSING"]} |')
    lines += [
        '',
        'Recorded blockers and limitations per requirement:',
        '',
    ]
    for record in document['requirements']:
        lines.append(f'- {record["id"]}: ' + '; '.join(record['blockers']))
    lines += [
        '',
        '## Task-register context (never raises a level)',
        '',
        'Task statuses in `requirements/tasks.json` are bulk historical reconciliation claims;',
        'this tool reports them as context only. See `docs/governance/realization-honesty-reconciliation-2026-12-16.md`.',
        '',
    ]
    return '\n'.join(lines)


def generate():
    register, trace, features, tasks = load()
    document = build(register, trace, features, tasks)
    PUBLICATION_MD.parent.mkdir(parents=True, exist_ok=True)
    PUBLICATION_MD.write_text(render_md(document), encoding='utf-8', newline='\n')
    PUBLICATION_JSON.write_text(render_json(document), encoding='utf-8', newline='\n')
    print('published docs/maturity-ladder.md and docs/maturity-ladder.json')


def check_publication(document):
    for path, rendered in ((PUBLICATION_MD, render_md(document)), (PUBLICATION_JSON, render_json(document))):
        try:
            current = path.read_bytes()
        except FileNotFoundError:
            fail(f'Missing {path.relative_to(ROOT)}: run python tools/maturity.py --generate')
        if current != rendered.encode('utf-8'):
            fail(f'Publication drift: {path.relative_to(ROOT)} is stale; run python tools/maturity.py --generate')


def validate():
    register, trace, features, tasks = load()
    document = build(register, trace, features, tasks)
    check_publication(document)
    summary = document['summary']
    levels = ', '.join(f'{key} {value}' for key, value in summary['level_counts'].items() if value)
    print(f'{summary["total"]} requirements assessed ({levels}); chain and publications consistent')


def self_test():
    def requirement(ident='STU-TST-001', status='DRAFT'):
        return {'id': ident, 'domain': 'Test', 'statement': 'S', 'acceptance': 'A',
                'verification_id': 'V', 'method': 'test/review', 'status': status,
                'evidence': 'NOT RUN'}

    def record(evidence='NOT RUN', design=None, source=None, tests=None):
        entry = {'requirement_id': 'STU-TST-001', 'verification_id': 'V',
                 'method': 'test/review', 'evidence': evidence}
        trace = {}
        if design is not None:
            trace['design'] = design
        if source is not None:
            trace['source'] = source
        if tests is not None:
            trace['tests'] = tests
        if trace:
            entry['source_trace'] = {'state': 'PARTIAL', **trace}
        return entry

    def feature(ident='STU-FEAT-001', state='IMPLEMENTED', tests=('tests/x.test.mjs',)):
        return {'id': ident, 'state': state, 'requirements': ['STU-TST-001'], 'tests': list(tests)}

    def task(ident='TST-001', status='IMPLEMENTED'):
        return {'id': ident, 'status': status, 'requirements': ['STU-TST-001']}

    design = {'path': 'docs/architecture.md', 'blob': 'a' * 40}
    source = [{'path': 'lab/domain.mjs', 'selector': 'add(', 'blob': 'b' * 40}]
    tests = [{'path': 'tests/x.test.mjs', 'blob': 'c' * 40}]
    cases = []

    def case(name, condition):
        if not condition:
            fail(f'self-test case failed: {name}')
        cases.append(name)

    bare = assess(requirement(), record(), [], [task()])
    case('register record alone is L1', bare['level'] == 1)
    case('task claims never raise a level', bare['level'] == 1 and bare['chain']['source_code'] == 'MISSING')
    designed = assess(requirement(), record(design=design), [], [])
    case('design link reaches L2', designed['level'] == 2)
    implemented = assess(requirement(), record(design=design, source=source), [], [])
    case('source links reach L3', implemented['level'] == 3)
    integrated = assess(requirement(), record(design=design, source=source), [feature()], [])
    case('feature integration reaches L4', integrated['level'] == 4)
    reviewed = assess(requirement(status='TESTED'), record(evidence='INTERNAL REVIEW', design=design, source=source), [feature()], [])
    case('INTERNAL REVIEW never reaches L5', reviewed['level'] == 4)
    case('INTERNAL REVIEW is recorded as a limitation',
         any('not automated verification' in b for b in reviewed['blockers']))
    tested = assess(requirement(status='TESTED'), record(evidence='INTERNAL TEST'), [], [])
    case('INTERNAL TEST evidence floors at L5', tested['level'] == 5)
    case('test execution links only on INTERNAL TEST',
         tested['chain']['test_execution'] == 'LINKED' and bare['chain']['test_execution'] == 'MISSING')
    case('verification evidence links when recorded',
         tested['chain']['verification_evidence'] == 'LINKED' and bare['chain']['verification_evidence'] == 'MISSING')
    case('result links only on a TESTED register status',
         tested['chain']['result'] == 'LINKED' and bare['chain']['result'] == 'MISSING')
    case('release decision is always MISSING',
         all(assess(requirement(), record(evidence='INTERNAL TEST'), [feature()], [task()])['chain']['release_decision'] == 'MISSING'
             for _ in (0,)))
    case('architecture and build artifact stages are honest MISSING gaps',
         bare['chain']['architecture'] == 'MISSING' and bare['chain']['build_artifact'] == 'MISSING')
    case('no level ever exceeds the integration tier on unknown evidence kinds',
         assess(requirement(), record(evidence='E2E VALIDATED', design=design, source=source), [feature()], [])['level'] == 4)
    case('test case links via recorded trace tests',
         assess(requirement(), record(tests=tests), [], [])['chain']['test_case'] == 'LINKED')
    case('missing requirement is L0', assess(None, None, [], [])['level'] == 0)
    case('NOT RUN evidence is recorded as a blocker',
         any('NOT RUN' in b for b in bare['blockers']))
    print(f'{len(cases)} self-test cases enforced; maturity ladder rejects inflation')


def main(argv):
    if '--self-test' in argv:
        self_test()
        return 0
    if '--generate' in argv:
        generate()
        return 0
    validate()
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except MaturityError as error:
        print(f'maturity: {error}', file=sys.stderr)
        sys.exit(1)