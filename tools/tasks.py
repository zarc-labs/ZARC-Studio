# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Master task register: faithful import, validation and publication.

The supplied master directive (`requirements/studio-directive.md`) is the
assignment, not an approved ZARC baseline. This tool treats it as a pinned
source: every identifier, phase, priority and description in
`requirements/tasks.json` must still match the directive byte for byte, so no
task can be dropped, renumbered or quietly reworded.

Two kinds of truth stay separate on purpose:

  requirement verdicts  requirements/register.json, ladder in tools/register.py
  implementation tasks  requirements/tasks.json, rule set below

A task may name the requirement IDs it realises, but it can never promote one:
a task that claims TESTED or better must point at requirements that are already
TESTED, and ACCEPTED tasks need the same named owner approval the ladder needs.

Planning is recorded per task and is not execution evidence:

  requirements       controlled requirements the task actually realises
  features           controlled features whose requirements the task shares
  acceptance         prospective checks the task must pass when it is done
  expected_evidence  prospective artefacts a completed run must leave behind
  disposition        per-dimension justification when no controlled
                     requirement or feature applies to the task

A task without a requirement must carry a disposition for both dimensions, so
"not mapped" is always an argued statement rather than a blank. Acceptance and
expected evidence are plans; they never satisfy the evidence rule, which still
needs a recorded test command and a recorded result for TESTED or better.

A declared `expected_evidence` path is also checked for existence, and an
absent one is reported as its own state: "planned, not recorded". That is the
field's own definition working as intended — the artefact a completed run must
leave behind is not there because the run has not been recorded yet — so it is
a report, never a shape defect and never a gate failure. The default run prints
the counts; `--report-evidence-gaps` enumerates every declared path that is
planned but absent from disk.

Readiness is gated on verified foundations: a dependency that is only
IMPLEMENTED (code written, nothing executed) does not unblock its dependants.

Three populations are counted apart and every published figure names which one it
used (`status_evidence` in summarise, printed by the default run, published by
`--generate`): a recorded status, a recorded full 40-hex revision, and an
`evidence` entry that resolves to a file on disk. `TESTED`, `VERIFIED`,
`INDEPENDENT_REVIEW_REQUIRED` and `ACCEPTED` are refused unless they carry the
revision and the resolvable entry, so the strongest claims can never be bare.
`TESTED` is the strongest status an agent may record on its own — `ACCEPTED` needs
a named owner — so it is bound to the same proof (PRD-087). The register imported
from the supplied directive records 68 of its 82 TESTED rows without a revision;
the default run refuses any revision-bound row the dated debt baseline in
`requirements/tasks-proven-debt-2026-12-25.json` does not exempt — a row it never listed, or
one whose recorded deficit has since grown or whose claim has climbed past the listed status —
by name rather than demoting it, and
`docs/studio-progress.md` publishes both the baseline rows and the refusal rule. The
baseline is an upper bound that may only shrink: it records the deficit measured when the
rule landed so that repairing it is visible, and it is not an approval — reading the file
fails closed, so if it is missing or unparseable every refused row is a hard failure.
Closing the gap needs the real revisions supplied by the owners of those runs — this tool
will not invent them, and it will not re-label the rows.

Usage:
  python tools/tasks.py --import      re-import the directive, keep statuses
  python tools/tasks.py --generate    rewrite the TODO and progress dashboard
  python tools/tasks.py --self-test   prove the validator rejects defects
  python tools/tasks.py --report-evidence-gaps
  python tools/tasks.py --report-proven-gaps  list revision-bound rows with no
      full revision or no resolvable evidence entry (report only; the default
      validate run is what refuses them)
                                  enumerate expected_evidence paths that are
                                  planned but absent from disk
  python tools/tasks.py               validate everything, publications included
"""
import hashlib
import json
import os
import pathlib
import re
import sys

DEFAULT_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(os.environ.get('ZARC_STUDIO_TASKS_ROOT') or DEFAULT_ROOT).resolve()

DIRECTIVE = ROOT / 'requirements/studio-directive.md'
TASKS = ROOT / 'requirements/tasks.json'
REQUIREMENTS = ROOT / 'requirements/register.json'
FEATURES = ROOT / 'requirements/features.json'
TODO = ROOT / 'docs/internal/master-todo.md'
PROGRESS = ROOT / 'docs/studio-progress.md'

STATUSES = (
    'NOT_STARTED', 'IN_PROGRESS', 'IMPLEMENTED', 'TESTED', 'VERIFIED',
    'INDEPENDENT_REVIEW_REQUIRED', 'ACCEPTED', 'BLOCKED', 'NOT_APPLICABLE',
)
EVIDENCED = ('TESTED', 'VERIFIED', 'ACCEPTED')
IDLE = ('NOT_STARTED', 'BLOCKED', 'NOT_APPLICABLE')
DONE = ('IMPLEMENTED', 'TESTED', 'VERIFIED', 'INDEPENDENT_REVIEW_REQUIRED', 'ACCEPTED')
# A foundation is only a foundation once something has been executed against it.
VERIFIED = ('TESTED', 'VERIFIED', 'INDEPENDENT_REVIEW_REQUIRED', 'ACCEPTED')
# The strongest recorded statuses are never allowed to be a bare claim: each must
# name a full commit revision and point at an evidence entry that resolves to a
# file on disk. `TESTED` is bound here too (PRD-087): it is the strongest status an
# agent may record without an owner signature, so a TESTED row that names no
# revision and no artefact cannot be read as a production-readiness signal by any
# downstream consumer. The deficit in the imported register — 68 of 82 TESTED rows
# carry no revision — is refused by name and published as a list rather than hidden
# or re-labelled: see `proven_refusals` in summarise() and check_proven_status(). Those
# 68 are also the dated upper bound in requirements/tasks-proven-debt-2026-12-25.json, so
# the pre-existing debt is visible without letting a NEW unproven claim through the gate.
REVISION_BOUND = ('VERIFIED', 'INDEPENDENT_REVIEW_REQUIRED', 'ACCEPTED')
# `REVISION_BOUND` keeps its own meaning (the three owner-side statuses, which the
# self-test proves one control row at a time) and `TESTED` joins it for enforcement.
PROVEN_STATUSES = ('TESTED',) + REVISION_BOUND
DEFAULT_PRIORITY = 'P0'
PLANNING = ('features', 'acceptance', 'expected_evidence', 'disposition')
DIMENSIONS = ('requirements', 'features')

HEADING = re.compile(r'^#\s+(?P<title>\S.*?)\s*$')
PRIORITY_LINE = re.compile(r'^Priority:\s*(?P<priority>P\d(?:/P\d)*)\s*$')
TASK_LINE = re.compile(r'^- \[ \] (?P<id>[A-Z]{2,4}-\d{3}) — (?P<description>.+?)\s*$')
ANY_CHECKBOX = re.compile(r'^- \[ \] [A-Z]{2,4}-\d{3} — ', re.MULTILINE)
TASK_ID = re.compile(r'^[A-Z]{2,4}-\d{3}$')
COMMIT = re.compile(r'^[0-9a-f]{7,40}$')
# A recorded revision has to be addressable, not a truncated or borrowed prefix.
FULL_COMMIT = re.compile(r'^[0-9a-f]{40}$')
REQUIREMENT_ID = re.compile(r'^STU-[A-Z0-9]{2,4}-\d{3}$')
FEATURE_ID = re.compile(r'^STU-FEAT-\d{3}$')
EVIDENCE_PLAN = re.compile(r'^(evidence|docs|tests|schemas|architecture|requirements|lab|cli|desktop|services|ui)/[A-Za-z0-9._/-]+\.(txt|md|json|mjs|csv|yml|yaml)$')
STOPWORDS = frozenset(
    'the and for with into from that this shall must each every not without only where when which their then '
    'than been being are was were will its per via all any own use used using new'.split())


class TasksError(Exception):
    pass


def fail(message):
    raise TasksError(message)


def digest(path):
    return hashlib.sha256((ROOT / path).read_bytes()).hexdigest()


def load(path):
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except FileNotFoundError:
        fail(f'Missing {path.relative_to(ROOT)}')
    except json.JSONDecodeError as error:
        fail(f'Invalid JSON in {path.relative_to(ROOT)}: {error}')


def parse_directive():
    if not DIRECTIVE.is_file():
        fail('Missing requirements/studio-directive.md')
    text = DIRECTIVE.read_text(encoding='utf-8')
    parsed, phase, priority, priority_source = [], None, None, None
    for line in text.splitlines():
        heading = HEADING.match(line)
        if heading:
            phase, priority, priority_source = heading.group('title'), None, None
            continue
        declared = PRIORITY_LINE.match(line)
        if declared:
            priority, priority_source = declared.group('priority'), 'declared'
            continue
        task = TASK_LINE.match(line)
        if task:
            if phase is None:
                fail(f"{task.group('id')} appears before any phase heading")
            parsed.append({
                'id': task.group('id'),
                'phase': phase,
                'priority': priority or DEFAULT_PRIORITY,
                'priority_default': priority is None,
                'description': task.group('description'),
            })
    checkboxes = len(ANY_CHECKBOX.findall(text))
    if checkboxes != len(parsed):
        fail(f'directive has {checkboxes} task lines but only {len(parsed)} parsed')
    ids = [item['id'] for item in parsed]
    if len(ids) != len(set(ids)):
        fail('Duplicate task IDs in the directive')
    if not parsed:
        fail('The directive declares no tasks')
    return parsed


def import_tasks():
    parsed = parse_directive()
    previous, version = {}, '0.1.0'
    if TASKS.is_file():
        carried = load(TASKS)
        version = carried.get('version') or version
        for item in carried.get('tasks') or []:
            if isinstance(item, dict) and isinstance(item.get('id'), str):
                previous[item['id']] = item
    tasks = []
    for item in parsed:
        carried = previous.get(item['id']) or {}
        tasks.append({
            'id': item['id'],
            'phase': item['phase'],
            'priority': item['priority'],
            'priority_default': item['priority_default'],
            'description': item['description'],
            'status': carried.get('status') or 'NOT_STARTED',
            'dependencies': carried.get('dependencies') or [],
            'commit': carried.get('commit'),
            'tests': carried.get('tests') or [],
            'evidence': carried.get('evidence') or [],
            'blocker': carried.get('blocker'),
            'requirements': carried.get('requirements') or [],
            'features': carried.get('features') or [],
            'acceptance': carried.get('acceptance') or [],
            'expected_evidence': carried.get('expected_evidence') or [],
            'disposition': carried.get('disposition'),
            'approval': carried.get('approval'),
        })
    document = {
        'schema': 1,
        'version': version,
        'source': {'path': 'requirements/studio-directive.md', 'sha256': digest('requirements/studio-directive.md'), 'tasks': len(tasks)},
        'statuses': list(STATUSES),
        'rules': {
            'priority_without_declaration': DEFAULT_PRIORITY,
            'evidence_required': list(EVIDENCED),
            'requirement_verdicts_owned_by': 'requirements/register.json',
            'planning_fields': list(PLANNING),
            'planning_dimensions': list(DIMENSIONS),
            'readiness_requires': list(VERIFIED),
        },
        'tasks': tasks,
    }
    write(TASKS, dumps(document))
    return document


def dumps(document):
    lines, head = ['{'], {key: value for key, value in document.items() if key != 'tasks'}
    for key, value in head.items():
        lines.append('  ' + json.dumps(key) + ': ' + json.dumps(value, ensure_ascii=False) + ',')
    lines.append('  "tasks": [')
    for index, task in enumerate(document['tasks']):
        suffix = ',' if index < len(document['tasks']) - 1 else ''
        lines.append('    ' + json.dumps(task, ensure_ascii=False, separators=(', ', ': ')) + suffix)
    lines.append('  ]')
    lines.append('}')
    return '\n'.join(lines) + '\n'


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8', newline='\n')


def check_source(document):
    source = document.get('source')
    if not isinstance(source, dict):
        fail('Task register has no source record')
    if source.get('path') != 'requirements/studio-directive.md':
        fail('Task register does not name the directive as its source')
    if source.get('sha256') != digest('requirements/studio-directive.md'):
        fail('The directive changed since the register was imported: run python tools/tasks.py --import')


def check_structure(document, parsed):
    check_source(document)
    tasks = document.get('tasks')
    if not isinstance(tasks, list) or not tasks:
        fail('Task register has no task list')
    expected = [item['id'] for item in parsed]
    actual = [item.get('id') for item in tasks]
    if actual != expected:
        missing = [x for x in expected if x not in actual]
        invented = [x for x in actual if x not in expected]
        fail(f'Task register does not mirror the directive (missing {missing}, invented {invented})')
    by_id = {}
    for task, source in zip(tasks, parsed):
        for key in ('id', 'phase', 'priority', 'description'):
            if not isinstance(task.get(key), str) or not task[key].strip():
                fail(f'Task {task.get("id")} is missing {key}')
        if not TASK_ID.match(task['id']):
            fail(f'Malformed task ID {task["id"]}')
        if task['id'] in by_id:
            fail(f'Duplicate task ID {task["id"]}')
        by_id[task['id']] = task
        if task['description'] != source['description']:
            fail(f'{task["id"]} description differs from the directive')
        if task['phase'] != source['phase']:
            fail(f'{task["id"]} is filed under the wrong phase')
        if task['priority'] != source['priority']:
            fail(f'{task["id"]} has priority {task["priority"]} but the directive implies {source["priority"]}')
    return by_id


def tokens(text):
    found = set()
    for word in re.findall(r'[A-Za-z][A-Za-z0-9]+', text.lower()):
        if len(word) >= 4 and word not in STOPWORDS:
            found.add(word)
    return found


def check_planning(task, verdicts, feature_owner, feature_scope):
    ident, status = task['id'], task['status']
    requirements = task.get('requirements')
    if not isinstance(requirements, list):
        fail(f'{ident} requirements must be a list')
    if len(requirements) != len(set(requirements)):
        fail(f'{ident} repeats a requirement reference')
    for requirement in requirements:
        if not isinstance(requirement, str) or not REQUIREMENT_ID.match(requirement):
            fail(f'{ident} requirement {requirement!r} is not a controlled requirement identifier')
        if requirement not in verdicts:
            fail(f'{ident} links unknown requirement {requirement}')
        verdict = verdicts[requirement]['status']
        if status in EVIDENCED and verdict not in EVIDENCED:
            fail(f'{ident} claims {status} while linked requirement {requirement} is {verdict}')
        if status == 'ACCEPTED' and verdict != 'ACCEPTED':
            fail(f'{ident} is ACCEPTED while linked requirement {requirement} is {verdict}')
    features = task.get('features')
    if not isinstance(features, list):
        fail(f'{ident} features must be a list')
    if len(features) != len(set(features)):
        fail(f'{ident} repeats a feature reference')
    for feature in features:
        if not isinstance(feature, str) or not FEATURE_ID.match(feature):
            fail(f'{ident} feature {feature!r} is not a controlled feature identifier')
        if feature not in feature_owner:
            fail(f'{ident} links unknown feature {feature}')
        if not set(requirements) & feature_owner[feature]:
            fail(f'{ident} links feature {feature}, which shares no requirement with the task')
        if feature in feature_scope and ident not in feature_scope[feature]:
            fail(f'{ident} is outside the explicit task scope of {feature}')
    realised = sorted(feature for feature, owned in feature_owner.items()
                      if owned and owned <= set(requirements) and feature not in features
                      and (feature not in feature_scope or ident in feature_scope[feature]))
    if realised:
        fail(f'{ident} realises every requirement of {realised} but does not name the feature')
    acceptance = task.get('acceptance')
    if not isinstance(acceptance, list) or not acceptance:
        fail(f'{ident} has no planned acceptance check')
    if len(acceptance) > 3:
        fail(f'{ident} carries {len(acceptance)} planned acceptance checks; three is the plan limit')
    if len(acceptance) != len(set(acceptance)):
        fail(f'{ident} repeats a planned acceptance check')
    description = tokens(task['description'])
    for check in acceptance:
        if not isinstance(check, str) or not check.strip():
            fail(f'{ident} has a blank planned acceptance check')
        if len(check) > 240:
            fail(f'{ident} has a planned acceptance check longer than 240 characters')
        if ident not in check and not tokens(check) & description:
            fail(f'{ident} has a planned acceptance check that names neither the task nor its subject: {check[:60]!r}')
    expected = task.get('expected_evidence')
    if not isinstance(expected, list) or not expected:
        fail(f'{ident} has no planned evidence artefact')
    if len(expected) > 2:
        fail(f'{ident} carries {len(expected)} planned evidence artefacts; two is the plan limit')
    if len(expected) != len(set(expected)):
        fail(f'{ident} repeats a planned evidence artefact')
    for path in expected:
        if not isinstance(path, str) or not EVIDENCE_PLAN.match(path):
            fail(f'{ident} planned evidence {path!r} is not a repository artefact path')
        if ident.lower() not in path.lower():
            fail(f'{ident} planned evidence {path!r} does not name the task')
    disposition = task.get('disposition')
    if requirements:
        if disposition is not None:
            fail(f'{ident} links requirements but still carries a disposition')
        return
    if not isinstance(disposition, dict):
        fail(f'{ident} links no requirement and offers no disposition')
    if sorted(disposition) != sorted(DIMENSIONS):
        fail(f'{ident} disposition must argue exactly the dimensions {list(DIMENSIONS)}')
    for dimension in DIMENSIONS:
        reason = disposition[dimension]
        if not isinstance(reason, str) or not reason.strip():
            fail(f'{ident} disposition for {dimension} is blank')
        if len(reason) > 400:
            fail(f'{ident} disposition for {dimension} is longer than 400 characters')
    if features:
        fail(f'{ident} links features but no requirement, which the feature rule forbids')


def check_fields(tasks, by_id, requirements, features):
    verdicts = {item['id']: item for item in requirements}
    feature_owner = {item['id']: set(item['requirements']) for item in features}
    feature_scope = {}
    for item in features:
        if 'task_scope' not in item:
            continue
        selected = item['task_scope']
        if (not isinstance(selected, list) or not selected or
                not all(isinstance(t, str) and t in by_id for t in selected) or
                len(set(selected)) != len(selected) or
                not isinstance(item.get('task_scope_reason'), str) or not item['task_scope_reason'].strip()):
            fail(f'{item["id"]} has an invalid explicit task scope')
        if any(not feature_owner[item['id']] <= set(by_id[t]['requirements']) for t in selected):
            fail(f'{item["id"]} task scope includes a task without its requirement links')
        feature_scope[item['id']] = set(selected)
    for task in tasks:
        ident, status = task['id'], task.get('status')
        if status not in STATUSES:
            fail(f'{ident} has unknown status {status}')
        dependencies = task.get('dependencies')
        if not isinstance(dependencies, list):
            fail(f'{ident} dependencies must be a list')
        if len(dependencies) != len(set(dependencies)):
            fail(f'{ident} repeats a dependency')
        for dependency in dependencies:
            if dependency not in by_id:
                fail(f'{ident} depends on unknown task {dependency}')
            if dependency == ident:
                fail(f'{ident} depends on itself')
        commit = task.get('commit')
        if commit is not None and not COMMIT.match(str(commit)):
            fail(f'{ident} commit {commit} is not a hexadecimal revision')
        for key in ('tests', 'evidence'):
            if not isinstance(task.get(key), list):
                fail(f'{ident} {key} must be a list')
        blocker, approval = task.get('blocker'), task.get('approval')
        if status == 'BLOCKED':
            if not isinstance(blocker, str) or not blocker.strip():
                fail(f'{ident} is BLOCKED without a blocker statement')
        elif blocker:
            fail(f'{ident} is {status} but still names a blocker')
        if status in EVIDENCED:
            if not task['evidence']:
                fail(f'{ident} is {status} without evidence')
            if not task['tests']:
                fail(f'{ident} is {status} without a recorded test command')
        else:
            if task['evidence']:
                fail(f'{ident} is {status} but claims evidence')
            if status in IDLE and task['tests']:
                fail(f'{ident} is {status} but claims executed tests')
        if status == 'ACCEPTED':
            if not isinstance(approval, dict) or not str(approval.get('authority') or '').strip():
                fail(f'{ident} is ACCEPTED without a named approval authority')
            if 'agent' in str(approval['authority']).lower():
                fail(f'{ident} is ACCEPTED by the agent; only a named owner may sign')
        elif approval:
            fail(f'{ident} carries an approval but is {status}')
        if status in REVISION_BOUND:
            if not FULL_COMMIT.match(str(task.get('commit') or '')):
                fail(f'{ident} is {status} without a full 40-hex revision')
            if not any(isinstance(entry, str) and '/' in entry and (ROOT / entry).is_file()
                       for entry in task['evidence']):
                fail(f'{ident} is {status} without an evidence entry that resolves to a file')
        check_planning(task, verdicts, feature_owner, feature_scope)
    check_cycles(by_id)


def evidence_resolves(task):
    """True when one `evidence` entry is a repository path that exists on disk.

    The field also holds prose, so an entry only counts when it is a path and the
    file is present in this checkout — the same test `check_fields` applies to the
    owner-side statuses.
    """
    return any(isinstance(entry, str) and '/' in entry and (ROOT / entry).is_file()
               for entry in task.get('evidence') or [])


def proven_refusals(tasks):
    """Every PROVEN_STATUSES row that carries no full revision or no resolvable artefact.

    Collected instead of raised one row at a time so the register's owners get the
    whole list: the row is refused, not demoted, and it stays visible until the
    person who ran the test records what they ran.
    """
    refused = []
    for task in tasks:
        status = task.get('status')
        if status not in PROVEN_STATUSES:
            continue
        gaps = []
        if not FULL_COMMIT.match(str(task.get('commit') or '')):
            gaps.append('no full 40-hex revision')
        if not evidence_resolves(task):
            gaps.append('no evidence entry that resolves to a file')
        if gaps:
            refused.append({'id': task['id'], 'status': status, 'gaps': gaps})
    return refused


def proven_debt_baseline():
    """The dated, published deficit recorded when PRD-087-style enforcement landed.

    An upper bound, not an approval: `check_proven_status` refuses every revision-bound row
    the baseline does not exempt (see `grandfathered`), so no new unproven claim can enter the
    register, and the listed rows stay visible in `docs/studio-progress.md` until their owner
    records a revision. Each entry keeps the status and the gap set it was measured with,
    because the exemption is only as wide as the deficit that was actually recorded.
    Fails closed — a missing or unparseable file means an empty baseline, i.e. strict refusal
    of everything, never a silent pass.
    """
    path = ROOT / 'requirements/tasks-proven-debt-2026-12-25.json'
    try:
        document = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}
    entries = {}
    for item in document.get('baseline', []):
        ident = str(item.get('id') or '')
        if not ident:
            continue
        entries[ident] = {
            'status': str(item.get('status') or ''),
            'gaps': frozenset(str(gap) for gap in item.get('gaps') or []),
        }
    return entries


def grandfathered(refusal, entries):
    """True only when the dated baseline records THIS deficit at THIS status or stronger.

    Matching on the row id alone would let a baselined row slide: drop the evidence entry it
    had when the deficit was measured, or climb from `TESTED` to `VERIFIED` on the same bare
    claim, and still pass the gate. Where the recorded entry carries the deficit it measured
    (`gaps`) and the status it measured it against, the exemption therefore requires both
    statuses to be proven statuses, the recorded one at least as strong as the current claim,
    and the recorded gap set to be a superset of the gaps measured now. A worsened or
    escalated deficit is refused and named; it is never exempted by an older, smaller entry.
    An entry that records nothing but the id predates that detail, so it keeps the tolerance
    it was written with — the published baseline carries both fields for all of its rows.
    """
    entry = entries.get(refusal['id'])
    if not entry:
        return False
    recorded_gaps, recorded_status = entry['gaps'], entry['status']
    if recorded_gaps and set(refusal['gaps']) - recorded_gaps:
        return False
    if recorded_status in PROVEN_STATUSES and refusal['status'] in PROVEN_STATUSES:
        return STATUSES.index(refusal['status']) <= STATUSES.index(recorded_status)
    return True


def check_proven_status(tasks):
    """PRD-087: a recorded TESTED-or-stronger status must be reproducible or it is refused."""
    refused = proven_refusals(tasks)
    if not refused:
        return refused
    baseline = proven_debt_baseline()
    new = [item for item in refused if not grandfathered(item, baseline)]
    if new:
        named = ', '.join(f"{item['id']}[{item['status']}] ({'; '.join(item['gaps'])})"
                          for item in new[:12])
        more = f' and {len(new) - 12} more' if len(new) > 12 else ''
        fail(f"{len(new)} task rows claim a revision-bound status without the proof that "
             f"status requires (a full 40-hex `commit` plus an `evidence` entry that resolves "
             f"to a file) and the dated debt baseline does not record that deficit for that "
             f"row at that status or stronger: {named}{more}. They are "
             f"refused, not demoted. Baseline rows are published by --generate in "
             f"{PROGRESS.relative_to(ROOT)}; adding a row to that baseline is an owner act, "
             f"never a way to pass this gate.")
    return refused


def check_cycles(by_id):
    state = {}

    def visit(node):
        if state.get(node) == 1:
            fail(f'Dependency cycle through {node}')
        if state.get(node) == 2:
            return
        state[node] = 1
        for dependency in by_id[node]['dependencies']:
            visit(dependency)
        state[node] = 2

    for node in sorted(by_id):
        visit(node)


def summarise(tasks):
    counts = {status: 0 for status in STATUSES}
    for task in tasks:
        counts[task['status']] += 1
    done = sum(counts[status] for status in DONE)
    tested = sum(counts[status] for status in EVIDENCED)
    paths = recorded_paths(tasks)
    by_status = {status: [task for task in tasks if task['status'] == status] for status in STATUSES}

    def shaped(status):
        group = by_status[status]
        return {
            'total': len(group),
            'with_revision': sum(1 for task in group if FULL_COMMIT.match(str(task.get('commit') or ''))),
            'with_recorded_path': sum(1 for task in group if task['id'] in paths),
            'with_expected_path_on_disk': sum(1 for task in group if any(
                isinstance(path, str) and (ROOT / path).is_file()
                for path in task.get('expected_evidence') or [])),
        }

    return {
        'total': len(tasks),
        'counts': counts,
        'implemented_or_better': done,
        'tested_or_better': tested,
        # Every published count names the population it counted: a recorded status,
        # a recorded full revision, or an evidence entry that resolves on disk.
        # These three populations disagree, and the disagreement is the claim's limit.
        'status_evidence': {status: shaped(status) for status in ('IMPLEMENTED', 'TESTED')},
        # PRD-087: the rows the revision-bound rule refuses, listed by id and gap so
        # the published register names them instead of quietly counting them as TESTED.
        'proven_refusals': proven_refusals(tasks),
        'not_started': counts['NOT_STARTED'],
        'blocked': counts['BLOCKED'],
        'planning': planning_summary(tasks),
    }


def planning_summary(tasks):
    """Planned references counted apart from execution evidence.

    A planned link never promotes a task: it records which controlled
    requirement or feature a task is meant to realise, which prospective
    check a completed task must pass, which artefact a completed run must
    leave behind, or which justified disposition stands in for a dimension
    that no controlled requirement currently covers.
    """
    referenced, featured = {}, {}
    for task in tasks:
        for requirement in task.get('requirements') or []:
            referenced.setdefault(requirement, set()).add(task['id'])
        for feature in task.get('features') or []:
            featured.setdefault(feature, set()).add(task['id'])
    return {
        'linked': sum(1 for task in tasks if task.get('requirements')),
        'features': sum(1 for task in tasks if task.get('features')),
        'dispositions': sum(1 for task in tasks if task.get('disposition')),
        'acceptance': sum(1 for task in tasks if task.get('acceptance')),
        'expected_evidence': sum(1 for task in tasks if task.get('expected_evidence')),
        'referenced': referenced,
        'featured': featured,
    }


def recorded_paths(tasks):
    """`evidence` entries that resolve to a file in this checkout.

    The field deliberately holds prose as well as paths — an entry such as
    "8 node tests and 18 validator negative cases reject reworded tasks" is a
    statement, not an artefact — so only an entry that is a repository-relative
    path present on disk counts as a resolvable record. This is what lets the
    published figures distinguish "status recorded" from "evidence on disk",
    instead of letting a status name stand in for either.
    """
    resolved = {}
    for task in tasks:
        hits = [entry for entry in task.get('evidence') or []
                if isinstance(entry, str) and '/' in entry and (ROOT / entry).is_file()]
        if hits:
            resolved[task['id']] = hits
    return resolved


def evidence_gaps(tasks):
    """Declared `expected_evidence` artefacts that are not on disk yet.

    The field is prospective by definition (module docstring): it names the
    artefact a completed run must leave behind, so an absent path means only
    that the run has not been recorded yet. The result is the distinct,
    reportable state "planned, not recorded" — never a shape defect and never
    a gate failure. Shape validation stays with check_planning.
    """
    gaps = []
    for task in tasks:
        for path in task.get('expected_evidence') or []:
            if isinstance(path, str) and not (ROOT / path).is_file():
                gaps.append({'task': task['id'], 'status': task.get('status'), 'path': path})
    return gaps


def evidence_gap_totals(tasks):
    declared = sum(len(task.get('expected_evidence') or []) for task in tasks)
    gaps = evidence_gaps(tasks)
    return {'declared': declared, 'recorded': declared - len(gaps), 'gaps': gaps}


def scope():
    """Controlled requirement and feature lists, read once for the publications."""
    requirements = load(REQUIREMENTS).get('requirements')
    features = load(FEATURES).get('features')
    if not isinstance(requirements, list) or not requirements:
        fail('Requirement register has no requirement list')
    if not isinstance(features, list) or not features:
        fail('Feature register has no feature list')
    return requirements, features


def phases(tasks):
    order = []
    for task in tasks:
        if task['phase'] not in order:
            order.append(task['phase'])
    return order


def render_todo(document):
    tasks, stats = document['tasks'], summarise(document['tasks'])
    by_id, counts = {task['id']: task for task in tasks}, stats['counts']
    lines = [
        '# ZARC Studio master implementation TODO', '',
        'Generated from `requirements/tasks.json`, which is a faithful import of',
        f"`requirements/studio-directive.md` (sha256 `{document['source']['sha256']}`).",
        'Edit the register with `python tools/tasks.py --import`; never edit this file.', '',
        'Requirement verdicts stay owned by `requirements/register.json` and the ladder in',
        '`tools/register.py`. This checklist tracks implementation tasks and cannot promote',
        'a requirement: a task that claims TESTED must name requirements that are already',
        'TESTED, and ACCEPTED needs a named owner approval. The agent never signs acceptance.', '',
        f"Progress: {stats['total']} tasks; {stats['implemented_or_better']} implemented or better; "
        f"{stats['tested_or_better']} tested or better; {stats['blocked']} blocked; "
        f"{stats['not_started']} not started.",
        'Both progress counts name a recorded status only. Recorded evidence is a separate',
        'population and the two disagree: of the tasks at `TESTED`, '
        f"{stats['status_evidence']['TESTED']['with_revision']} carry a full revision and "
        f"{stats['status_evidence']['TESTED']['with_recorded_path']} an evidence entry that resolves on disk, "
        f"while `IMPLEMENTED` — which the rules forbid from claiming recorded evidence — has "
        f"{stats['status_evidence']['IMPLEMENTED']['with_expected_path_on_disk']} tasks whose planned "
        'artefact is already on disk. Readiness figures therefore name their population; see '
        '"What each status count is backed by" in `docs/studio-progress.md`.', '',
        'Blocked and not-applicable tasks are never counted as implemented features.', '',
        f"Planning: {stats['planning']['linked']} tasks name a controlled requirement, "
        f"{stats['planning']['dispositions']} argue a disposition for a dimension no requirement covers, "
        f"{stats['planning']['acceptance']} carry a planned acceptance check and "
        f"{stats['planning']['expected_evidence']} planned evidence artefacts. Planning is prospective:",
        'it never counts as an executed test, a recorded result or an approval.', '',
        'Sections without task identifiers (definition of done, execution loop, reporting',
        'format, final acceptance criteria) are process rules rather than tasks, so they are',
        'not renumbered here; they still gate every task they describe.', '',
    ]
    for phase in phases(tasks):
        group = [task for task in tasks if task['phase'] == phase]
        done = sum(1 for task in group if task['status'] in DONE)
        lines.append(f'## {phase}')
        lines.append(f'{len(group)} tasks, {done} implemented or better, '
                     f"{sum(1 for task in group if task['status'] == 'BLOCKED')} blocked, "
                     f"{sum(1 for task in group if task.get('requirements'))} requirement-linked, "
                     f"{sum(1 for task in group if task.get('disposition'))} dispositions")
        lines.append('')
        for task in group:
            box = 'x' if task['status'] in DONE else ' '
            line = f"- [{box}] {task['id']} — {task['description']}"
            if task['status'] != 'NOT_STARTED':
                line += f" — `{task['status']}`"
            if task['blocker']:
                line += f" (blocked: {task['blocker']})"
            if ready(task, by_id):
                line += ' (ready: prerequisites verified)'
            lines.append(line)
        lines.append('')
    return '\n'.join(lines).rstrip('\n') + '\n'


def ready(task, by_id):
    """A task is only ready when every prerequisite is verified, not merely written.

    IMPLEMENTED means code exists and nothing has been executed against it, so
    it is deliberately excluded: a dependant built on an unexecuted foundation
    would inherit an unproven base.
    """
    if task['status'] != 'NOT_STARTED':
        return False
    return all(by_id[dependency]['status'] in VERIFIED for dependency in task['dependencies'])


def render_progress(document):
    tasks, stats = document['tasks'], summarise(document['tasks'])
    counts, by_id = stats['counts'], {task['id']: task for task in tasks}
    refused = stats['proven_refusals']
    planning = stats['planning']
    requirements, features = scope()
    if refused:
        refusal_block = (['| Task | Status | Missing |', '|---|---|---|'] +
                         [f"| `{item['id']}` | `{item['status']}` | {'; '.join(item['gaps'])} |"
                          for item in refused] +
                         ['', 'None of these rows was demoted to make the gate pass; each is listed',
                          'with the specific field its owner has to record. They are the dated debt',
                          'baseline in `requirements/tasks-proven-debt-2026-12-25.json`, which may',
                          'only shrink: `python tools/tasks.py` refuses the register outright for any',
                          'revision-bound row that is not on that list.', ''])
    else:
        refusal_block = ['No revision-bound row is missing a full revision or a resolvable',
                         'evidence entry.', '']
    lines = [
        '# Task progress', '',
        'Derived from `requirements/tasks.json` by `python tools/tasks.py --generate`.',
        'Counts are computed from the register, never typed by hand. Implementation,',
        'verification and acceptance progress are reported separately because they are',
        'different claims; blocked and not-applicable work is excluded from both.', '',
        '| Measure | Count |', '|---|---|',
        f"| Tasks imported from the directive | {stats['total']} |",
        f"| Not started | {counts['NOT_STARTED']} |",
        f"| In progress | {counts['IN_PROGRESS']} |",
        f"| Implemented, not yet tested | {counts['IMPLEMENTED']} |",
        f"| Tested | {counts['TESTED']} |",
        f"| Verified | {counts['VERIFIED']} |",
        f"| Awaiting independent review | {counts['INDEPENDENT_REVIEW_REQUIRED']} |",
        f"| Accepted | {counts['ACCEPTED']} |",
        f"| Blocked | {counts['BLOCKED']} |",
        f"| Not applicable | {counts['NOT_APPLICABLE']} |", '',
        '## What each status count is backed by', '',
        'The three populations below are different questions, and the register answers',
        'them differently. A status is a recorded claim; a revision is an addressable',
        'commit; a recorded path is an `evidence` entry that resolves to a file in this',
        'checkout. Read the row label, not the status name, to know what is being claimed.', '',
        '| Population | Tasks | with a full 40-hex revision | with a recorded evidence entry on disk | with its planned artefact on disk |',
        '|---|---|---|---|---|',
        f"| At `IMPLEMENTED` | {stats['status_evidence']['IMPLEMENTED']['total']} | "
        f"{stats['status_evidence']['IMPLEMENTED']['with_revision']} | "
        f"{stats['status_evidence']['IMPLEMENTED']['with_recorded_path']} (none permitted) | "
        f"{stats['status_evidence']['IMPLEMENTED']['with_expected_path_on_disk']} |",
        f"| At `TESTED` | {stats['status_evidence']['TESTED']['total']} | "
        f"{stats['status_evidence']['TESTED']['with_revision']} | "
        f"{stats['status_evidence']['TESTED']['with_recorded_path']} | "
        f"{stats['status_evidence']['TESTED']['with_expected_path_on_disk']} |", '',
        '**Rule now enforced (PRD-087).** `TESTED` is the strongest status an agent may',
        'record without an owner signature, and it is a stronger claim than `IMPLEMENTED`.',
        'It is therefore revision-bound like the owner-side statuses: the validator refuses',
        'a `TESTED` row unless it names a full 40-hex commit **and** carries an `evidence`',
        'entry that resolves to a file in this checkout. `IMPLEMENTED` carries no recorded',
        'evidence at all by rule — the validator refuses evidence on a status that claims',
        'nothing was executed — so the comparison below is between a planned artefact that',
        'exists and a recorded result that must now be pinned to a revision.', '',
        'The refusal is published as a list, not absorbed by re-labelling rows. Closing it',
        'needs the actual revisions and evidence runs recorded by the people who performed',
        'them, and no agent may invent them. Until then, readiness figures quoted from this',
        'page name which of the three populations they use, and a `TESTED` row that is',
        'refused below may not be quoted as production-readiness evidence at all.', '',
        f"### Rows refused by the revision gate: {len(refused)} of {stats['total']}", '',
        *refusal_block,
        '## By phase', '',
        '| Phase | Tasks | Implemented or better | Blocked | Not started |',
        '|---|---|---|---|---|',
    ]
    for phase in phases(tasks):
        group = [task for task in tasks if task['phase'] == phase]
        lines.append('| {0} | {1} | {2} | {3} | {4} |'.format(
            phase,
            len(group),
            sum(1 for task in group if task['status'] in DONE),
            sum(1 for task in group if task['status'] == 'BLOCKED'),
            sum(1 for task in group if task['status'] == 'NOT_STARTED'),
        ))
    queue = [task for task in tasks if ready(task, by_id)]
    rank = {prefix: index for index, prefix in enumerate(('P0', 'P1', 'P2', 'P3'))}
    queue.sort(key=lambda task: (rank.get(task['priority'].split('/')[0], len(rank)), tasks.index(task)))
    lines += ['', '## Planning traceability', '',
              'Planned references are prospective: they record what a task must realise,',
              'which check a completed task must pass and which artefact a completed run',
              'must leave behind. They are counted apart from executed tests, recorded',
              'results and approvals, which they can never stand in for. A task that no',
              'controlled requirement covers argues both disposition dimensions instead of',
              'leaving a blank.', '',
              '| Measure | Count |', '|---|---|',
              f"| Tasks naming a controlled requirement | {planning['linked']} / {stats['total']} |",
              f"| Tasks arguing both disposition dimensions | {planning['dispositions']} / {stats['total']} |",
              f"| Tasks naming a controlled feature | {planning['features']} / {stats['total']} |",
              f"| Tasks with a planned acceptance check | {planning['acceptance']} / {stats['total']} |",
              f"| Tasks with planned evidence artefacts | {planning['expected_evidence']} / {stats['total']} |",
              f"| Controlled requirements referenced | {len(planning['referenced'])} / {len(requirements)} |",
              f"| Controlled features referenced | {len(planning['featured'])} / {len(features)} |", '',
              '## Planning coverage by phase', '',
              '| Phase | Tasks | Requirement links | Dispositions | Feature links |',
              '|---|---|---|---|---|']
    for phase in phases(tasks):
        group = [task for task in tasks if task['phase'] == phase]
        lines.append('| {0} | {1} | {2} | {3} | {4} |'.format(
            phase,
            len(group),
            sum(1 for task in group if task.get('requirements')),
            sum(1 for task in group if task.get('disposition')),
            sum(1 for task in group if task.get('features')),
        ))
    lines += ['', '## Next unblocked tasks', '',
              'Priority order, dependencies verified. Code written but never executed does',
              'not unblock a dependant, so a prerequisite counts only once it is tested;',
              'a task is not tested until a recorded command has passed.', '']
    for task in queue[:12]:
        lines.append(f"- {task['id']} ({task['priority']}) — {task['description']}")
    if not queue:
        lines.append('- None: every remaining task is either started, blocked or waiting on a dependency.')
    lines += ['', '## Blockers', '']
    blocked = [task for task in tasks if task['status'] == 'BLOCKED']
    for task in blocked:
        lines.append(f"- {task['id']} — {task['blocker']}")
    if not blocked:
        lines.append('- None recorded.')
    return '\n'.join(lines) + '\n'


def generate(document):
    write(TODO, render_todo(document))
    write(PROGRESS, render_progress(document))


def check_publication(document):
    for path, rendered in ((TODO, render_todo(document)), (PROGRESS, render_progress(document))):
        try:
            current = path.read_bytes()
        except FileNotFoundError:
            fail(f'Missing {path.relative_to(ROOT)}: run python tools/tasks.py --generate')
        if current != rendered.encode('utf-8'):
            fail(f'Publication drift: {path.relative_to(ROOT)} is stale, run python tools/tasks.py --generate')


def validate():
    document = load(TASKS)
    if document.get('schema') != 1:
        fail(f"Unsupported task register schema {document.get('schema')}")
    parsed = parse_directive()
    by_id = check_structure(document, parsed)
    requirements, features = scope()
    check_fields(document['tasks'], by_id, requirements, features)
    check_proven_status(document['tasks'])
    check_publication(document)
    return document


def self_test():
    document = load(TASKS)
    parsed = parse_directive()
    requirements, features = scope()
    draft = next(item['id'] for item in requirements if item['status'] == 'DRAFT')
    cases, gates = [], []

    def case(name, mutate):
        copy = json.loads(json.dumps(document))
        mutate(copy)
        try:
            by_id = check_structure(copy, parsed)
            check_fields(copy['tasks'], by_id, requirements, features)
        except TasksError:
            cases.append(name)
            return
        fail(f'Self-test case not rejected: {name}')

    def pick(task_list, key):
        return next(task for task in task_list['tasks'] if task.get(key))

    def unknown_status(task_list):
        task_list['tasks'][0]['status'] = 'DONE'

    def duplicate_id(task_list):
        task_list['tasks'][1]['id'] = task_list['tasks'][0]['id']

    def dropped_task(task_list):
        del task_list['tasks'][3]

    def reworded_task(task_list):
        task_list['tasks'][2]['description'] += ' (reworded)'

    def wrong_phase(task_list):
        task_list['tasks'][2]['phase'] = 'PHASE 99 — INVENTED'

    def wrong_priority(task_list):
        task_list['tasks'][2]['priority'] = 'P3'

    def stale_source(task_list):
        task_list['source']['sha256'] = '0' * 64

    def tested_without_evidence(task_list):
        target = next(task for task in task_list['tasks'] if task['id'] == 'EXEC-002')
        target['status'], target['evidence'] = 'TESTED', []

    def tested_without_tests(task_list):
        target = next(task for task in task_list['tasks'] if task['id'] == 'EXEC-002')
        target['status'], target['tests'], target['evidence'] = 'TESTED', [], ['x']

    def evidence_on_idle(task_list):
        target = next(task for task in task_list['tasks'] if task['status'] in IDLE)
        target['evidence'] = ['claim without execution']

    def draft_requirement_promotion(task_list):
        target = next(task for task in task_list['tasks'] if task['id'] == 'EXEC-002')
        target.update(status='TESTED', evidence=['x'], tests=['python tools/tasks.py'], requirements=[draft])

    def blocked_without_reason(task_list):
        task_list['tasks'][0]['status'] = 'BLOCKED'

    def accepted_without_approval(task_list):
        target = next(task for task in task_list['tasks'] if task['id'] == 'EXEC-002')
        target.update(status='ACCEPTED', evidence=['x'], tests=['python tools/tasks.py'])

    def agent_signed(task_list):
        target = next(task for task in task_list['tasks'] if task['id'] == 'EXEC-002')
        target.update(status='ACCEPTED', evidence=['x'], tests=['python tools/tasks.py'],
                      approval={'authority': 'coding agent'})

    def verified_without_revision(task_list):
        target = next(task for task in task_list['tasks'] if task['id'] == 'EXEC-002')
        target.update(status='VERIFIED', commit=None, tests=['python tools/tasks.py'],
                      evidence=['evidence/tasks/exec-003.txt'])

    def verified_without_recorded_path(task_list):
        target = next(task for task in task_list['tasks'] if task['id'] == 'EXEC-002')
        target.update(status='VERIFIED', commit='a' * 40, tests=['python tools/tasks.py'],
                      evidence=['a statement, not an artefact'])

    def dangling_dependency(task_list):
        task_list['tasks'][0]['dependencies'] = ['GHOST-001']

    def dependency_cycle(task_list):
        task_list['tasks'][0]['dependencies'] = ['EXEC-002']
        task_list['tasks'][1]['dependencies'] = ['EXEC-001']

    def unknown_requirement(task_list):
        task_list['tasks'][0]['requirements'] = ['STU-GHOST-001']

    def bad_commit(task_list):
        task_list['tasks'][0]['commit'] = 'not-a-sha'

    def repeated_requirement(task_list):
        target = pick(task_list, 'requirements')
        repeated = target['requirements'][0]
        target['requirements'] = [repeated, repeated]

    def repeated_dependency(task_list):
        target = pick(task_list, 'dependencies')
        repeated = target['dependencies'][0]
        target['dependencies'] = [repeated, repeated]

    def planless_task(task_list):
        pick(task_list, 'acceptance')['acceptance'] = []

    def vague_acceptance(task_list):
        pick(task_list, 'acceptance')['acceptance'] = ['it works as expected']

    def unplanned_evidence(task_list):
        pick(task_list, 'expected_evidence')['expected_evidence'] = ['reviewed']

    def evidence_without_task_name(task_list):
        pick(task_list, 'expected_evidence')['expected_evidence'] = ['evidence/generic-report.txt']

    def unknown_feature(task_list):
        pick(task_list, 'features')['features'] = ['STU-FEAT-999']

    def feature_without_requirement(task_list):
        target = pick(task_list, 'features')
        target['requirements'] = []
        target['disposition'] = {'requirements': 'no controlled requirement applies', 'features': 'argued'}

    def feature_sharing_no_requirement(task_list):
        target = pick(task_list, 'requirements')
        tangent = next(item['id'] for item in features
                       if not set(item['requirements']) & set(target['requirements']))
        target['features'] = [tangent]

    def covered_requirement_without_feature(task_list):
        def realises(task):
            named = task.get('features') or []
            return any(owner['id'] in named and set(owner['requirements']) <= set(task['requirements'])
                       for owner in features)
        target = next(task for task in task_list['tasks'] if realises(task))
        target['features'] = []

    def scoped_feature_outside_task(task_list):
        scoped = next(item for item in features if item.get('task_scope'))
        target = next(task for task in task_list['tasks'] if task['id'] not in scoped['task_scope']
                      and set(scoped['requirements']) <= set(task['requirements']))
        target['features'] = [scoped['id']]

    def disposition_with_requirements(task_list):
        pick(task_list, 'requirements')['disposition'] = {
            'requirements': 'argued anyway', 'features': 'argued anyway'}

    def disposition_missing_dimension(task_list):
        pick(task_list, 'disposition')['disposition'] = {'requirements': 'only one dimension argued'}

    def disposition_blank_reason(task_list):
        pick(task_list, 'disposition')['disposition'] = {'requirements': '  ', 'features': 'argued'}

    def missing_disposition(task_list):
        target = pick(task_list, 'disposition')
        target['disposition'] = None

    for name, mutate in (
        ('unknown status', unknown_status), ('duplicate ID', duplicate_id), ('dropped task', dropped_task),
        ('reworded task', reworded_task), ('wrong phase', wrong_phase), ('wrong priority', wrong_priority),
        ('stale directive hash', stale_source), ('TESTED without evidence', tested_without_evidence),
        ('TESTED without tests', tested_without_tests), ('evidence on idle task', evidence_on_idle),
        ('DRAFT requirement promotion', draft_requirement_promotion), ('BLOCKED without reason', blocked_without_reason),
        ('ACCEPTED without approval', accepted_without_approval), ('agent-signed acceptance', agent_signed),
        ('VERIFIED without a full revision', verified_without_revision),
        ('VERIFIED without an evidence entry on disk', verified_without_recorded_path),
        ('dangling dependency', dangling_dependency), ('dependency cycle', dependency_cycle),
        ('unknown requirement', unknown_requirement), ('malformed commit', bad_commit),
        ('repeated requirement', repeated_requirement), ('repeated dependency', repeated_dependency),
        ('task without a planned check', planless_task), ('vague planned check', vague_acceptance),
        ('planned evidence that is not an artefact', unplanned_evidence),
        ('planned evidence that names no task', evidence_without_task_name),
        ('unknown feature', unknown_feature), ('feature without a requirement', feature_without_requirement),
        ('feature sharing no requirement', feature_sharing_no_requirement),
        ('covered requirement without a feature', covered_requirement_without_feature),
        ('feature outside explicit task scope', scoped_feature_outside_task),
        ('disposition despite a requirement', disposition_with_requirements),
        ('disposition with one dimension', disposition_missing_dimension),
        ('disposition with a blank reason', disposition_blank_reason),
        ('uncovered task without a disposition', missing_disposition),
    ):
        case(name, mutate)

    # Non-vacuity control for the revision-bound rule: the same row carrying a full
    # revision plus an evidence entry that resolves on disk must pass the shape check,
    # otherwise the two cases above would reject everything and prove nothing.
    bounds = []
    for bound_status in REVISION_BOUND:
        copy = json.loads(json.dumps(document))
        bound = next(task for task in copy['tasks'] if task['id'] == 'EXEC-002')
        bound.update(status=bound_status, commit='a' * 40, tests=['python tools/tasks.py'],
                     evidence=['evidence/tasks/exec-003.txt'],
                     approval=None if bound_status != 'ACCEPTED' else
                     {'authority': 'owner@example.test', 'decision': 'APPROVED'})
        try:
            check_structure(copy, parsed)
        except TasksError as error:
            fail(f'Self-test: revision-bound control row {bound_status} was rejected: {error}')
        bounds.append(bound_status)

    for name, foundation_status in (('BLOCKED', 'BLOCKED'), ('IMPLEMENTED', 'IMPLEMENTED')):
        copy = json.loads(json.dumps(document))
        dependant = next(task for task in copy['tasks'] if task['status'] == 'NOT_STARTED')
        foundation = next(task for task in copy['tasks'] if task['status'] == 'TESTED')
        dependant['dependencies'] = [foundation['id']]
        foundation['status'] = foundation_status
        foundation['tests'], foundation['evidence'] = [], []
        if foundation_status == 'BLOCKED':
            foundation['blocker'] = 'external gate'
        by_id = check_structure(copy, parsed)
        check_fields(copy['tasks'], by_id, requirements, features)
        if ready(dependant, by_id):
            fail(f'Self-test: a {name} prerequisite unblocked its dependant')
        gates.append(name)

    copy = json.loads(json.dumps(document))
    dependant = next(task for task in copy['tasks'] if task['status'] == 'NOT_STARTED')
    foundation = next(task for task in copy['tasks'] if task['status'] == 'TESTED')
    dependant['dependencies'] = [foundation['id']]
    by_id = check_structure(copy, parsed)
    check_fields(copy['tasks'], by_id, requirements, features)
    if not ready(dependant, by_id):
        fail('Self-test: a verified prerequisite failed to unblock its dependant')
    gates.append('verified')

    # Known-answer control for the gap report: one artefact that is on disk and
    # one that cannot be, so the detector must flag exactly the absent one.
    control = evidence_gaps([
        {'id': 'CTL-000', 'status': 'NOT_STARTED', 'expected_evidence': ['requirements/register.json']},
        {'id': 'CTL-001', 'status': 'NOT_STARTED',
         'expected_evidence': ['evidence/tasks/ctl-001-known-absent-control.txt']},
    ])
    if [entry['path'] for entry in control] != ['evidence/tasks/ctl-001-known-absent-control.txt']:
        fail('Self-test: the evidence-gap control mis-reported a known answer')

    # Non-vacuity control for PRD-087: the refusal must discriminate, not reject
    # everything. A TESTED row carrying a full revision plus an evidence entry that
    # resolves on disk is accepted, an otherwise identical row with neither is named
    # with both gaps, and an IMPLEMENTED row is out of scope for this rule at all.
    proven_control = proven_refusals([
        {'id': 'CTL-100', 'status': 'TESTED', 'commit': 'b' * 40,
         'evidence': ['requirements/register.json']},
        {'id': 'CTL-101', 'status': 'TESTED', 'commit': None, 'evidence': ['a prose record, not a path']},
        {'id': 'CTL-102', 'status': 'IMPLEMENTED', 'commit': None, 'evidence': []},
    ])
    if [entry['id'] for entry in proven_control] != ['CTL-101']:
        fail(f'Self-test: the revision-bound TESTED rule mis-reported {proven_control}')
    if proven_control[0]['gaps'] != ['no full 40-hex revision',
                                     'no evidence entry that resolves to a file']:
        fail('Self-test: the revision-bound TESTED refusal does not name the gaps it detected')

    # Known-answer control for the baseline exemption: a listed deficit is exempt, and the
    # same row is refused again the moment the deficit grows or the claim gets stronger than
    # what the baseline records. Without this, id-only matching would exempt both.
    debt = {'CTL-200': {'status': 'TESTED',
                        'gaps': frozenset({'no full 40-hex revision'})}}
    if not grandfathered({'id': 'CTL-200', 'status': 'TESTED',
                          'gaps': ['no full 40-hex revision']}, debt):
        fail('Self-test: the dated baseline no longer exempts the deficit it recorded')
    for slide in (
        {'id': 'CTL-200', 'status': 'TESTED',
         'gaps': ['no full 40-hex revision', 'no evidence entry that resolves to a file']},
        {'id': 'CTL-200', 'status': 'VERIFIED', 'gaps': ['no full 40-hex revision']},
        {'id': 'CTL-201', 'status': 'TESTED', 'gaps': ['no full 40-hex revision']},
    ):
        if grandfathered(slide, debt):
            fail(f'Self-test: the baseline exempted a deficit it never recorded: {slide}')
    # A legacy entry that names only the id keeps the tolerance it was written with; an id it
    # never named is still refused.
    legacy = {'CTL-202': {'status': '', 'gaps': frozenset()}}
    if not grandfathered({'id': 'CTL-202', 'status': 'VERIFIED',
                          'gaps': ['no full 40-hex revision']}, legacy):
        fail('Self-test: an id-only baseline entry stopped exempting the row it listed')
    if grandfathered({'id': 'CTL-203', 'status': 'TESTED',
                      'gaps': ['no full 40-hex revision']}, legacy):
        fail('Self-test: an id-only baseline entry exempted a row it never listed')

    print(f'{len(cases)} negative cases rejected; {len(gates)} readiness cases enforced; '
          f'{len(bounds)} revision-bound control rows accepted; '
          'evidence-gap control verified; task register enforced')


def main(argv):
    if '--self-test' in argv:
        self_test()
        return 0
    if '--import' in argv:
        document = import_tasks()
        generate(document)
        stats = summarise(document['tasks'])
        print(f"imported {stats['total']} tasks from requirements/studio-directive.md")
        return 0
    if '--generate' in argv:
        document = load(TASKS)
        check_structure(document, parse_directive())
        generate(document)
        print(f'wrote {TODO.relative_to(ROOT)} and {PROGRESS.relative_to(ROOT)}')
        return 0
    if '--report-proven-gaps' in argv:
        # Report only, by design: the machine-readable list of rows the revision gate
        # refuses, so an owner can work through it. The refusal itself is the default
        # validate run's job; listing never hides it.
        document = load(TASKS)
        refused = proven_refusals(document['tasks'])
        for entry in refused:
            print(f"{entry['id']} [{entry['status']}] refused: {'; '.join(entry['gaps'])}")
        bound = [task for task in document['tasks'] if task.get('status') in PROVEN_STATUSES]
        print(f"{len(refused)} of {len(bound)} revision-bound rows are refused; "
              f"{sum(1 for e in refused if 'no full 40-hex revision' in e['gaps'])} of them name "
              f"no full revision and {sum(1 for e in refused if 'no evidence entry that resolves to a file' in e['gaps'])} "
              'of them name no evidence entry that resolves on disk')
        return 0
    if '--report-evidence-gaps' in argv:
        # Report only, by design: the shape gate stays with the default validate
        # run, and an absent prospective artefact never fails this mode.
        document = load(TASKS)
        totals = evidence_gap_totals(document['tasks'])
        for entry in sorted(totals['gaps'], key=lambda item: (item['task'], item['path'])):
            print(f"{entry['task']} [{entry['status']}] planned, not recorded: {entry['path']}")
        print(f"{len(totals['gaps'])} of {totals['declared']} planned evidence artefacts "
              'are planned, not recorded')
        return 0
    document = validate()
    stats = summarise(document['tasks'])
    by_id = {task['id']: task for task in document['tasks']}
    planning = stats['planning']
    requirements, features = scope()
    print(f"{stats['total']} tasks; {stats['implemented_or_better']} implemented or better; "
          f"{stats['tested_or_better']} tested or better; {stats['blocked']} blocked; publications consistent; "
          f"{sum(1 for task in document['tasks'] if ready(task, by_id))} ready")
    print(f"planning: {planning['linked']} requirement-linked, {planning['dispositions']} dispositions, "
          f"{len(planning['referenced'])}/{len(requirements)} requirements and "
          f"{len(planning['featured'])}/{len(features)} features referenced, "
          f"{planning['acceptance']} planned checks, {planning['expected_evidence']} planned artefacts")
    totals = evidence_gap_totals(document['tasks'])
    print(f"evidence gaps: {totals['declared']} expected_evidence artefacts declared; "
          f"{totals['recorded']} recorded on disk; {len(totals['gaps'])} planned, not recorded "
          '(a prospective state, reported apart from the gates; absence never fails the register)')
    shaped = stats['status_evidence']
    print(f"status versus evidence: TESTED {shaped['TESTED']['total']} tasks, "
          f"{shaped['TESTED']['with_revision']} with a full revision, "
          f"{shaped['TESTED']['with_recorded_path']} with a recorded evidence entry on disk; "
          f"IMPLEMENTED {shaped['IMPLEMENTED']['total']} tasks, "
          f"{shaped['IMPLEMENTED']['with_revision']} with a full revision, "
          f"{shaped['IMPLEMENTED']['with_recorded_path']} with recorded evidence (none permitted), "
          f"{shaped['IMPLEMENTED']['with_expected_path_on_disk']} with the planned artefact already on disk "
          '(a recorded status is not a recorded result; the inversion is documented in docs/governance.md)')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except TasksError as error:
        print(f'tasks: {error}', file=sys.stderr)
        sys.exit(1)
