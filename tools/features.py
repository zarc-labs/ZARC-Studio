# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Studio product features: identifiers, mappings and the test matrix.

ZARC requirements and Studio features are different things. A feature is a
proposed product capability; it names the Studio requirements it realises and
the recorded upstream baseline identifiers it claims to apply to, and it names
the tests that exercise it. Nothing here can raise a requirement verdict: the
ladder in `tools/register.py` stays the only way a Studio requirement moves.

The publication `docs/features.md` carries the requirement-to-feature-to-test
matrix, generated so it cannot drift from the register or from this file.

Usage:
  python tools/features.py --generate   rewrite docs/features.md
  python tools/features.py --self-test  prove the checks reject defects
  python tools/features.py              validate features and publication
"""
import copy
import json
import os
import pathlib
import re
import sys

DEFAULT_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(os.environ.get('ZARC_STUDIO_FEATURES_ROOT') or DEFAULT_ROOT).resolve()

FEATURES = ROOT / 'requirements/features.json'
REGISTER = ROOT / 'requirements/register.json'
SNAPSHOT = ROOT / 'requirements/upstream-baseline.json'
TRACE = ROOT / 'requirements/trace.json'
EVIDENCE = ROOT / 'requirements/evidence.json'
PUBLICATION = ROOT / 'docs/features.md'

STATES = ('PROPOSED', 'IMPLEMENTED', 'TESTED')
IDENTIFIER = re.compile(r'^STU-FEAT-\d{3}$')
RECONCILED_NOTE = 'Reconciled 2026-12-16 (W1-RECONCILE)'


class FeaturesError(Exception):
    pass


def load():
    if not FEATURES.is_file():
        raise FeaturesError('missing requirements/features.json')
    document = json.loads(FEATURES.read_text(encoding='utf-8'))
    register = json.loads(REGISTER.read_text(encoding='utf-8'))
    snapshot = json.loads(SNAPSHOT.read_text(encoding='utf-8'))
    return document, register, snapshot


try:
    from . import register as register_checks
except ImportError:
    import register as register_checks


def automated_evidence_ids(reqs, by_vid):
    return {item['id'] for item in reqs
            if item.get('evidence') == 'INTERNAL TEST'
            and by_vid.get(item['verification_id'], {}).get('kind') == 'internal-test'}


def evidenced_requirements():
    """Only validated internal automated test evidence admits TESTED features."""
    try:
        reqs = register_checks.check_register(register_checks.load(REGISTER))
        register_checks.check_trace(reqs, register_checks.load(TRACE))
        records = register_checks.check_evidence(reqs, register_checks.load(EVIDENCE))
    except register_checks.RegisterError as error:
        raise FeaturesError(str(error)) from error
    return automated_evidence_ids(reqs, records)


def check_document(document, requirement_ids, baseline_ids, exists, evidenced=frozenset()):
    problems = []
    if document.get('schema') != 1:
        problems.append(f'features schema {document.get("schema")} is not 1')
    features = document.get('features')
    if not isinstance(features, list) or not features:
        return problems + ['features must be a non-empty list']
    seen = set()
    for feature in features:
        ident = feature.get('id')
        if not isinstance(ident, str) or not IDENTIFIER.match(ident):
            problems.append(f'feature {ident} does not match STU-FEAT-nnn')
            continue
        if ident in seen:
            problems.append(f'duplicate feature identifier {ident}')
        seen.add(ident)
        if not str(feature.get('name') or '').strip():
            problems.append(f'{ident} has no name')
        if not str(feature.get('summary') or '').strip():
            problems.append(f'{ident} has no summary')
        state = feature.get('state')
        if state not in STATES:
            problems.append(f'{ident} has unknown state {state}')
        links = feature.get('requirements')
        if not isinstance(links, list) or not links:
            problems.append(f'{ident} names no Studio requirement')
            links = []
        for requirement in links:
            if requirement not in requirement_ids:
                problems.append(f'{ident} links unknown requirement {requirement}')
        if len(set(links)) != len(links):
            problems.append(f'{ident} repeats a requirement')
        task_scope = feature.get('task_scope')
        reason = feature.get('task_scope_reason')
        if task_scope is not None:
            if (not isinstance(task_scope, list) or not task_scope or
                    not all(isinstance(t, str) and re.fullmatch(r'[A-Z]+-\d{3}', t) for t in task_scope) or
                    len(set(task_scope)) != len(task_scope)):
                problems.append(f'{ident} has an invalid explicit task scope')
            if not isinstance(reason, str) or not reason.strip() or len(reason) > 400:
                problems.append(f'{ident} explicit task scope needs a rationale')
        elif reason is not None:
            problems.append(f'{ident} task scope rationale has no scope')
        baseline = feature.get('baseline') or []
        if not isinstance(baseline, list):
            problems.append(f'{ident} baseline must be a list')
            baseline = []
        for record in baseline:
            if record not in baseline_ids:
                problems.append(f'{ident} links unknown baseline record {record}')
        if len(set(baseline)) != len(baseline):
            problems.append(f'{ident} repeats a baseline record')
        tests = feature.get('tests') or []
        if not isinstance(tests, list):
            problems.append(f'{ident} tests must be a list')
            tests = []
        for path in tests:
            if not exists(path):
                problems.append(f'{ident} names a missing test {path}')
        if state == 'TESTED' and not tests:
            problems.append(f'{ident} is TESTED without a test')
        if state == 'TESTED':
            unevidenced = [link for link in links if link not in evidenced]
            if unevidenced:
                problems.append(
                    f'{ident} is TESTED while requirements '
                    f'{", ".join(unevidenced)} carry no recorded evidence in requirements/trace.json')
        if state == 'PROPOSED' and tests:
            problems.append(f'{ident} is PROPOSED but names executed tests')
        for path in feature.get('docs') or []:
            if not exists(path):
                problems.append(f'{ident} names a missing document {path}')
        if not feature.get('docs'):
            problems.append(f'{ident} names no supporting document')
    return problems


def render(document, register, snapshot):
    requirements = register['requirements']
    features = document['features']
    baseline_ids = set(snapshot['ids']['requirements']) | set(snapshot['ids']['clauses'])
    lines = [
        '# Studio product features',
        '',
        'Published by `tools/features.py` from `requirements/features.json`, the Studio requirement '
        'register and the recorded upstream baseline. A feature is a proposed Studio capability; it '
        'does not raise a requirement verdict and it never claims upstream approval. A feature may '
        'only be marked TESTED when every Studio requirement it realises carries validated INTERNAL TEST evidence '
        'in `requirements/trace.json`; feature-level tests never substitute for requirement evidence.',
        '',
        '## Features',
        '',
        '| Identifier | Feature | State | Requirements | Baseline records | Tests |',
        '| --- | --- | --- | --- | --- | --- |',
    ]
    for feature in features:
        baseline = ', '.join(feature.get('baseline') or []) or 'none'
        lines.append(
            f'| {feature["id"]} | {feature["name"]} | {feature["state"]} | '
            f'{len(feature["requirements"])} | {baseline} | {len(feature.get("tests") or [])} |')
    lines += [
        '',
        f'All {len(features)} features name at least one Studio requirement and one supporting document; '
        f'{sum(1 for feature in features if feature["baseline"])} claim applicability to a recorded '
        f'baseline record out of {len(baseline_ids)} available identifiers.',
        '',
    ]
    notes = [feature for feature in features if feature.get('note')]
    if notes:
        lines += ['## Notes', '']
        for feature in notes:
            lines.append(f'- {feature["id"]}: {feature["note"]}')
            if feature.get('task_scope'):
                lines.append(f'  - Task scope: {", ".join(feature["task_scope"])}. {feature["task_scope_reason"]}')
        lines.append('')
    lines += [
        '## Requirement-to-feature-to-test matrix',
        '',
        'Every Studio requirement appears once. A requirement without a feature is planned work, not '
        'an implemented capability.',
        '',
        '| Requirement | Status | Feature | Tests |',
        '| --- | --- | --- | --- |',
    ]
    for requirement in requirements:
        matched = [feature for feature in features if requirement['id'] in feature['requirements']]
        names = ', '.join(feature['id'] for feature in matched) or 'no feature'
        tests = sorted({path for feature in matched for path in feature.get('tests') or []})
        lines.append(
            f'| {requirement["id"]} | {requirement["status"]} | {names} | '
            f'{", ".join(tests) or "none"} |')
    lines += [
        '',
        'Evidence remains per-requirement in the register; a test listed here exercises code that '
        'the requirement describes, and is not by itself a verdict.',
        '',
    ]
    return '\n'.join(lines)


def check_publication(document, register, snapshot):
    if not PUBLICATION.is_file():
        return ['Missing docs/features.md: run python tools/features.py --generate']
    if PUBLICATION.read_bytes() != render(document, register, snapshot).encode('utf-8'):
        return ['docs/features.md is stale: run python tools/features.py --generate']
    return []


def validate():
    document, register, snapshot = load()
    requirement_ids = {requirement['id'] for requirement in register['requirements']}
    baseline_ids = set(snapshot['ids']['requirements']) | set(snapshot['ids']['clauses'])
    problems = check_document(
        document, requirement_ids, baseline_ids,
        lambda path: (ROOT / path).is_file(), evidenced_requirements())
    problems += check_publication(document, register, snapshot)
    if problems:
        print('feature check failed:', file=sys.stderr)
        for problem in problems:
            print(f'  {problem}', file=sys.stderr)
        raise SystemExit(1)
    states = {}
    for feature in document['features']:
        states[feature['state']] = states.get(feature['state'], 0) + 1
    summary = ', '.join(f'{key} {value}' for key, value in sorted(states.items()))
    print(f'{len(document["features"])} features ({summary}); {len(requirement_ids)} requirements in the matrix; publication consistent')


def self_test():
    requirement_ids = {'STU-GOV-001', 'STU-GOV-002'}
    baseline_ids = {'ZARC-ENG-001'}
    document = {
        'schema': 1,
        'features': [{
            'id': 'STU-FEAT-001', 'name': 'Demo', 'summary': 'One feature.', 'state': 'TESTED',
            'requirements': ['STU-GOV-001'], 'baseline': ['ZARC-ENG-001'],
            'tests': ['tests/example.test.mjs'], 'docs': ['docs/governance.md'],
        }],
    }
    if check_document(document, requirement_ids, baseline_ids, lambda path: True,
                      evidenced={'STU-GOV-001'}):
        raise FeaturesError(f'feature fixture is not valid: {check_document(document, requirement_ids, baseline_ids, lambda path: True, evidenced={"STU-GOV-001"})}')
    cases = []
    sample = {'id': 'STU-GOV-001', 'verification_id': 'V', 'evidence': 'INTERNAL REVIEW'}
    if automated_evidence_ids([sample], {'V': {'kind': 'internal-review'}}):
        raise FeaturesError('manual review must not admit TESTED features')
    if automated_evidence_ids([dict(sample, evidence='UNKNOWN')], {'V': {'kind': 'internal-test'}}):
        raise FeaturesError('unknown evidence must not admit TESTED features')
    if automated_evidence_ids([dict(sample, evidence='INTERNAL TEST')], {}):
        raise FeaturesError('unbound evidence must not admit TESTED features')

    def case(name, mutate, needle):
        item = copy.deepcopy(document)
        mutate(item['features'][0])
        found = ' | '.join(check_document(item, requirement_ids, baseline_ids, lambda path: True,
                                          evidenced={'STU-GOV-001'}))
        if needle not in found:
            raise FeaturesError(f'{name}: expected {needle!r}, got {found or "no problems"}')
        cases.append(name)

    case('unknown requirement', lambda f: f.__setitem__('requirements', ['STU-GOV-999']), 'unknown requirement')
    case('unknown baseline record', lambda f: f.__setitem__('baseline', ['ZARC-ENG-999']), 'unknown baseline record')
    case('unknown state', lambda f: f.__setitem__('state', 'DONE'), 'unknown state')
    case('tested without tests', lambda f: f.__setitem__('tests', []), 'TESTED without a test')
    case('tested without requirement evidence',
         lambda f: f.__setitem__('requirements', ['STU-GOV-002']),
         'carry no recorded evidence')
    case('proposed with tests', lambda f: f.__setitem__('state', 'PROPOSED'), 'PROPOSED but names executed tests')
    case('no requirement', lambda f: f.__setitem__('requirements', []), 'names no Studio requirement')
    case('duplicate requirement', lambda f: f.__setitem__('requirements', ['STU-GOV-001', 'STU-GOV-001']), 'repeats a requirement')
    case('missing summary', lambda f: f.__setitem__('summary', ''), 'has no summary')

    duplicate = copy.deepcopy(document)
    duplicate['features'].append(copy.deepcopy(document['features'][0]))
    found = ' | '.join(check_document(duplicate, requirement_ids, baseline_ids, lambda path: True))
    if 'duplicate feature identifier' not in found:
        raise FeaturesError(f'duplicate feature: expected a rejection, got {found or "no problems"}')
    cases.append('duplicate feature')

    missing = copy.deepcopy(document)
    missing['features'][0]['docs'] = ['docs/missing.md']
    found = ' | '.join(check_document(missing, requirement_ids, baseline_ids, lambda path: False))
    if 'missing document' not in found:
        raise FeaturesError(f'missing document: expected a rejection, got {found or "no problems"}')
    cases.append('missing document')

    print(f'{len(cases)} negative cases rejected')


def main(arguments):
    if '--generate' in arguments:
        document, register, snapshot = load()
        PUBLICATION.parent.mkdir(parents=True, exist_ok=True)
        PUBLICATION.write_bytes(render(document, register, snapshot).encode('utf-8'))
        print('published docs/features.md')
        return
    if '--self-test' in arguments:
        self_test()
        return
    validate()


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except (FeaturesError, FileNotFoundError, json.JSONDecodeError) as error:
        print(f'features: {error}', file=sys.stderr)
        sys.exit(1)
