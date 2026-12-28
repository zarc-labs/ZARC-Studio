# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Competitive benchmark: sourced claims only, and no invented measurements.

BEN-001 to BEN-026 describe tool families to compare. This tool refuses the
shortcut of writing a plausible comparison from memory: a family may only carry
capability text when it cites a public source with an access date, and only an
EVALUATED or PARTIAL family may carry any. A family with no review stays
NOT_EVALUATED and contributes nothing to the comparison.

Studio product targets (BEN-030) are separate: each names a measure, an
acceptance rule and the Studio requirement it descends from. A target is not a
result; `current` stays null until somebody measures it.

Usage:
  python tools/benchmark.py --generate   rewrite docs/competitive-benchmark.md
  python tools/benchmark.py --self-test  prove the checks reject defects
  python tools/benchmark.py              validate the register and publication
"""
import copy
import json
import os
import pathlib
import re
import sys

DEFAULT_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(os.environ.get('ZARC_STUDIO_BENCHMARK_ROOT') or DEFAULT_ROOT).resolve()

BENCHMARK = ROOT / 'requirements/benchmark.json'
REGISTER = ROOT / 'requirements/register.json'
PUBLICATION = ROOT / 'docs/competitive-benchmark.md'

STATES = ('NOT_EVALUATED', 'PARTIAL', 'EVALUATED')
FAMILIES = tuple(f'BEN-{number:03d}' for number in range(1, 27))
IDENTIFIER = re.compile(r'^BEN-\d{3}$')
TARGET = re.compile(r'^T\d+$')
URL = re.compile(r'^https://[^\s]+$')
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
# A measured target is a claim about a run, so it is pinned the way a run is pinned: a check that exists in
# this repository, the revision it executed at, and the Actions run id that recorded it.
REVISION = re.compile(r'^[0-9a-f]{7,40}$')


class BenchmarkError(Exception):
    pass


def load():
    benchmark = json.loads(BENCHMARK.read_text(encoding='utf-8'))
    register = json.loads(REGISTER.read_text(encoding='utf-8'))
    return benchmark, register


def check_targets(targets, requirement_ids):
    problems = []
    if not isinstance(targets, list) or not targets:
        return ['targets must be a non-empty list']
    seen = set()
    for target in targets:
        ident = target.get('id')
        if not isinstance(ident, str) or not TARGET.match(ident):
            problems.append(f'target {ident} does not match Tn')
            continue
        if ident in seen:
            problems.append(f'duplicate target {ident}')
        seen.add(ident)
        for field in ('name', 'measure', 'acceptance'):
            if not str(target.get(field) or '').strip():
                problems.append(f'target {ident} has no {field}')
        if target.get('requirement') not in requirement_ids:
            problems.append(f'target {ident} links unknown requirement {target.get("requirement")}')
        status = target.get('status')
        if status not in ('not measured', 'measured'):
            problems.append(f'target {ident} has unknown status {status}')
        if status == 'measured':
            if target.get('current') in (None, ''):
                problems.append(f'target {ident} is measured without a current value')
            proof = str(target.get('measured_by') or '').strip()
            if not proof:
                problems.append(f'target {ident} is measured without a named check')
            else:
                carrier = re.split(r'[:\s]', proof, maxsplit=1)[0]
                if not (DEFAULT_ROOT / carrier).is_file():
                    problems.append(f'target {ident} names a check that does not exist: {carrier}')
            if not REVISION.match(str(target.get('at_revision') or '')):
                problems.append(f'target {ident} does not pin the revision it was measured at')
            if not isinstance(target.get('run'), int) or isinstance(target.get('run'), bool) or target['run'] <= 0:
                problems.append(f'target {ident} has no Actions run id behind the measurement')
            if not DATE.match(str(target.get('measured_on') or '')):
                problems.append(f'target {ident} has no ISO date for the measurement')
        if status == 'not measured' and target.get('current') not in (None, ''):
            problems.append(f'target {ident} claims a current value while unmeasured')
        if status == 'not measured' and not str(target.get('blocker') or '').strip():
            problems.append(f'target {ident} is unmeasured without naming the blocker')
    return problems


def check_family(family, requirement_ids):
    problems = []
    ident = family.get('id')
    if not isinstance(ident, str) or not IDENTIFIER.match(ident):
        return [f'family {ident} does not match BEN-nnn']
    if ident not in FAMILIES:
        problems.append(f'family {ident} is outside BEN-001 to BEN-026')
    for field in ('tool', 'vendor', 'category'):
        if not str(family.get(field) or '').strip():
            problems.append(f'{ident} has no {field}')
    state = family.get('state')
    if state not in STATES:
        problems.append(f'{ident} has unknown state {state}')
    sources = family.get('sources') or []
    if not isinstance(sources, list):
        problems.append(f'{ident} sources must be a list')
        sources = []
    for source in sources:
        if not URL.match(str(source.get('url') or '')):
            problems.append(f'{ident} source url is not https')
        if not DATE.match(str(source.get('accessed') or '')):
            problems.append(f'{ident} source has no ISO access date')
        if not str(source.get('title') or '').strip():
            problems.append(f'{ident} source has no title')
    capabilities = family.get('capabilities') or []
    if not isinstance(capabilities, list):
        problems.append(f'{ident} capabilities must be a list')
        capabilities = []
    for claim in capabilities:
        if not str(claim.get('claim') or '').strip():
            problems.append(f'{ident} has an empty claim')
        index = claim.get('source')
        if not isinstance(index, int) or not 0 <= index < len(sources):
            problems.append(f'{ident} claim cites a source that does not exist')
    restrictions = family.get('restrictions') or []
    for claim in restrictions:
        if not str(claim.get('claim') or '').strip():
            problems.append(f'{ident} has an empty restriction')
        index = claim.get('source')
        if not isinstance(index, int) or not 0 <= index < len(sources):
            problems.append(f'{ident} restriction cites a source that does not exist')
    gaps = family.get('studio_gap') or []
    if not isinstance(gaps, list):
        problems.append(f'{ident} studio_gap must be a list')
        gaps = []
    pending = str(family.get('pending') or '')
    if state == 'EVALUATED':
        if not sources or not capabilities:
            problems.append(f'{ident} is EVALUATED without sourced claims')
        if not gaps:
            problems.append(f'{ident} is EVALUATED without a Studio gap assessment')
        if pending:
            problems.append(f'{ident} is EVALUATED but still pending work')
    elif state == 'PARTIAL':
        if not sources or not capabilities:
            problems.append(f'{ident} is PARTIAL without sourced claims')
        if not pending:
            problems.append(f'{ident} is PARTIAL without a pending statement')
    else:
        if capabilities or restrictions:
            problems.append(f'{ident} is NOT_EVALUATED but carries claims')
        if pending:
            problems.append(f'{ident} is NOT_EVALUATED but lists pending work')
    return problems


def check_document(benchmark, requirement_ids):
    problems = []
    if benchmark.get('schema') != 1:
        problems.append(f'benchmark schema {benchmark.get("schema")} is not 1')
    problems += check_targets(benchmark.get('targets'), requirement_ids)
    families = benchmark.get('families')
    if not isinstance(families, list) or not families:
        return problems + ['families must be a non-empty list']
    seen = set()
    for family in families:
        ident = family.get('id')
        if ident in seen:
            problems.append(f'duplicate family {ident}')
        seen.add(ident)
        problems += check_family(family, requirement_ids)
    missing = [ident for ident in FAMILIES if ident not in seen]
    if missing:
        problems.append(f'families are incomplete: {", ".join(missing[:5])}')
    return problems


def render(benchmark, register):
    families = benchmark['families']
    targets = benchmark['targets']
    states = {}
    for family in families:
        states[family['state']] = states.get(family['state'], 0) + 1
    requirements = {item['id']: item for item in register['requirements']}
    lines = [
        '# Competitive benchmark',
        '',
        'Published by `tools/benchmark.py` from `requirements/benchmark.json`. Every capability below '
        'is a paraphrased statement from a public source with an access date, and every Studio '
        'statement is about this repository. Nothing here is a hands-on evaluation, a measurement of '
        'a vendor product, or a ranking.',
        '',
        f'Evaluated: {states.get("EVALUATED", 0)} of {len(FAMILIES)} families. '
        f'Partial: {states.get("PARTIAL", 0)}. Not evaluated: {states.get("NOT_EVALUATED", 0)}. '
        'Unevaluated families contribute no claims and no conclusions.',
        '',
        '## Product targets (BEN-030)',
        '',
        '| Target | Target statement | Measure | Acceptance | Requirement | Status |',
        '| --- | --- | --- | --- | --- | --- |',
    ]
    for target in targets:
        requirement = requirements[target['requirement']]
        lines.append(
            f'| {target["id"]} | {target["name"]} | {target["measure"]} | {target["acceptance"]} | '
            f'{target["requirement"]} ({requirement["status"]}) | {target["status"]} |')
    lines += [
        '',
        'Targets are goals, not results. A `measured` target states the check that produced the number, the '
        'revision it ran at and the GitHub Actions run that recorded it; a `not measured` target says what is '
        'missing. The benchmark does not fill a gap with an estimate.',
        '',
        '### Target evidence and blockers',
        '',
    ]
    for target in targets:
        if target['status'] == 'measured':
            lines.append(
                f'- {target["id"]}: `{target["current"]}` — {target["measured_by"]}, at revision '
                f'`{target["at_revision"]}`, Actions run {target["run"]}, measured {target["measured_on"]}.')
        else:
            lines.append(f'- {target["id"]}: not measured — {target["blocker"]}')
    lines += [
        '',
        '## Families',
        '',
        '| Family | Tool | Vendor | State | Sources | Sourced claims |',
        '| --- | --- | --- | --- | --- | --- |',
    ]
    for family in families:
        lines.append(
            f'| {family["id"]} | {family["tool"]} | {family["vendor"]} | {family["state"]} | '
            f'{len(family.get("sources") or [])} | {len(family.get("capabilities") or [])} |')
    reviewed = [family for family in families if family['state'] in ('EVALUATED', 'PARTIAL')]
    lines += ['', '## Reviewed entries', '']
    if not reviewed:
        lines += ['No family has been reviewed yet.', '']
    for family in reviewed:
        lines += [
            f'### {family["id"]} {family["tool"]} ({family["state"]})',
            '',
            f'{family["vendor"]}, {family["category"]}.',
            '',
        ]
        for claim in family['capabilities']:
            source = family['sources'][claim['source']]
            lines.append(f'- {claim["claim"]} [{claim["source"] + 1}]')
        lines += ['', 'Sources:', '']
        for index, source in enumerate(family['sources'], start=1):
            lines.append(f'{index}. [{source["title"]}]({source["url"]}), accessed {source["accessed"]}.')
        lines += ['', 'Studio position:', '']
        for gap in family['studio_gap']:
            lines.append(f'- {gap}')
        if family.get('restrictions'):
            lines += ['', 'Restrictions stated by the source:', '']
            for claim in family['restrictions']:
                lines.append(f'- {claim["claim"]} [{claim["source"] + 1}]')
        if family.get('pending'):
            lines += ['', f'Pending: {family["pending"]}']
        lines += ['', f'Note: {family["note"]}' if family.get('note') else '', '']
    lines += [
        '## Method and limits',
        '',
        '- A family is reviewed only from public product documentation; no vendor product was installed, '
        'licensed, measured or benchmarked by execution.',
        '- A claim appears only when the cited page states it; marketing adjectives are not repeated as findings.',
        '- An unevaluated family is not a conclusion that the tool lacks the capability.',
        '- BEN-027 (feature-by-feature matrix), BEN-028 (open-source alternatives) and BEN-029 (licensing '
        'and integration restrictions) stay open until enough families are reviewed to support them.',
        '',
    ]
    return '\n'.join(lines)


def check_publication(benchmark, register):
    if not PUBLICATION.is_file():
        return ['Missing docs/competitive-benchmark.md: run python tools/benchmark.py --generate']
    if PUBLICATION.read_bytes() != render(benchmark, register).encode('utf-8'):
        return ['docs/competitive-benchmark.md is stale: run python tools/benchmark.py --generate']
    return []


def validate():
    benchmark, register = load()
    requirement_ids = {item['id'] for item in register['requirements']}
    problems = check_document(benchmark, requirement_ids)
    if not problems:
        problems += check_publication(benchmark, register)
    if problems:
        print('benchmark check failed:', file=sys.stderr)
        for problem in problems:
            print(f'  {problem}', file=sys.stderr)
        raise SystemExit(1)
    states = {}
    for family in benchmark['families']:
        states[family['state']] = states.get(family['state'], 0) + 1
    summary = ', '.join(f'{key} {value}' for key, value in sorted(states.items()))
    print(f'{len(benchmark["families"])} families ({summary}); {len(benchmark["targets"])} targets; publication consistent')


def self_test():
    requirement_ids = {'STU-DATA-002', 'STU-PERF-003'}
    document = {
        'schema': 1,
        'targets': [{'id': 'T1', 'name': 'Local-first', 'measure': 'outbound origins',
                     'acceptance': 'zero', 'requirement': 'STU-DATA-002', 'status': 'not measured',
                     'blocker': 'no run has been recorded'}],
        'families': [
            {'id': 'BEN-001', 'tool': 'Tool A', 'vendor': 'Vendor A', 'category': 'category',
             'state': 'EVALUATED',
             'sources': [{'url': 'https://example.invalid/page', 'title': 'Page', 'accessed': '2026-12-11'}],
             'capabilities': [{'claim': 'States one capability.', 'source': 0}],
             'studio_gap': ['Studio does not implement it.'], 'restrictions': [], 'pending': '', 'note': ''},
        ] + [
            {'id': f'BEN-{number:03d}', 'tool': f'Tool {number}', 'vendor': 'Vendor',
             'category': 'category', 'state': 'NOT_EVALUATED', 'sources': [],
             'capabilities': [], 'studio_gap': [], 'restrictions': [], 'pending': '', 'note': ''}
            for number in range(2, 27)
        ],
    }
    problems = check_document(document, requirement_ids)
    if problems:
        raise BenchmarkError(f'benchmark fixture is not valid: {problems}')
    cases = []

    def case(name, mutate, needle):
        item = copy.deepcopy(document)
        mutate(item)
        found = ' | '.join(check_document(item, requirement_ids))
        if needle not in found:
            raise BenchmarkError(f'{name}: expected {needle!r}, got {found or "no problems"}')
        cases.append(name)

    family = lambda item: item['families'][0]
    case('unknown requirement', lambda d: d['targets'][0].__setitem__('requirement', 'STU-GOV-999'), 'unknown requirement')
    case('target without measure', lambda d: d['targets'][0].__setitem__('measure', ''), 'has no measure')
    case('measured without value', lambda d: d['targets'][0].__setitem__('status', 'measured'), 'without a current value')
    case('unmeasured with value', lambda d: d['targets'][0].__setitem__('current', '0'), 'while unmeasured')
    case('non-https source', lambda d: family(d)['sources'][0].__setitem__('url', 'http://example.invalid'), 'not https')
    case('source without date', lambda d: family(d)['sources'][0].__setitem__('accessed', 'today'), 'ISO access date')
    case('claim without source', lambda d: family(d)['capabilities'][0].__setitem__('source', 5), 'source that does not exist')
    case('evaluated without claims', lambda d: family(d).__setitem__('capabilities', []), 'without sourced claims')
    case('evaluated without gap', lambda d: family(d).__setitem__('studio_gap', []), 'without a Studio gap')
    case('pending evaluated', lambda d: family(d).__setitem__('pending', 'more'), 'still pending work')
    case('unevaluated with claims', lambda d: family(d).update(state='NOT_EVALUATED'), 'carries claims')
    case('partial without pending', lambda d: family(d).__setitem__('state', 'PARTIAL'), 'without a pending statement')
    case('unknown state', lambda d: family(d).__setitem__('state', 'DONE'), 'unknown state')
    case('family outside range', lambda d: family(d).__setitem__('id', 'BEN-099'), 'outside BEN-001 to BEN-026')
    case('duplicate family', lambda d: d['families'][1].__setitem__('id', 'BEN-001'), 'duplicate family')
    case('incomplete families', lambda d: d['families'].pop(), 'incomplete')
    case('unmeasured without a blocker', lambda d: d['targets'][0].__setitem__('blocker', ''),
         'without naming the blocker')

    # The measurement rules are only honest if they accept a complete measurement; a control that proves the
    # positive path is what keeps a newly added field from quietly making every target unmeasurable.
    measured = copy.deepcopy(document)
    measured['targets'][0].update(
        status='measured', current='0 outbound origins across 11 views',
        measured_by='tests/benchmark.test.mjs: the register and publication agree with this repository',
        at_revision='0123456789abcdef', run=52228844378, measured_on='2026-12-28', blocker=None)
    accepted = check_document(measured, requirement_ids)
    if accepted:
        raise BenchmarkError(f'a complete measurement was rejected: {accepted}')

    def mcase(name, mutate, needle):
        item = copy.deepcopy(measured)
        mutate(item)
        found = ' | '.join(check_document(item, requirement_ids))
        if needle not in found:
            raise BenchmarkError(f'{name}: expected {needle!r}, got {found or "no problems"}')
        cases.append(name)

    mcase('measured without a check', lambda d: d['targets'][0].__delitem__('measured_by'),
          'without a named check')
    mcase('measured naming an absent check',
          lambda d: d['targets'][0].__setitem__('measured_by', 'tests/never-existed.test.mjs: nothing'),
          'names a check that does not exist')
    mcase('measured without a revision', lambda d: d['targets'][0].__delitem__('at_revision'),
          'does not pin the revision')
    mcase('measured without a run', lambda d: d['targets'][0].__delitem__('run'), 'no Actions run id')
    mcase('measured without a date', lambda d: d['targets'][0].__delitem__('measured_on'),
          'no ISO date for the measurement')

    print(f'{len(cases)} negative cases rejected')


def main(arguments):
    if '--generate' in arguments:
        benchmark, register = load()
        PUBLICATION.parent.mkdir(parents=True, exist_ok=True)
        PUBLICATION.write_bytes(render(benchmark, register).encode('utf-8'))
        print('published docs/competitive-benchmark.md')
        return
    if '--self-test' in arguments:
        self_test()
        return
    validate()


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except (BenchmarkError, FileNotFoundError, json.JSONDecodeError) as error:
        print(f'benchmark: {error}', file=sys.stderr)
        sys.exit(1)
