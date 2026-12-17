# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Run the local Foundation checks against one clean Studio revision.

This is local candidate evidence, not hosted CI, independent QA or acceptance.
Dependencies must already be installed; this tool does not fetch or install them.
"""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys


FOUNDATION = (
    ('licence', ('node', 'tools/licence.mjs', '--check')),
    ('requirements', ('python', 'tools/verify.py')),
    ('register-self-test', ('python', 'tools/register.py', '--self-test')),
    ('tasks', ('python', 'tools/tasks.py')),
    ('tasks-self-test', ('python', 'tools/tasks.py', '--self-test')),
    ('baseline', ('python', 'tools/baseline.py')),
    ('baseline-self-test', ('python', 'tools/baseline.py', '--self-test')),
    ('features', ('python', 'tools/features.py')),
    ('features-self-test', ('python', 'tools/features.py', '--self-test')),
    ('benchmark', ('python', 'tools/benchmark.py')),
    ('benchmark-self-test', ('python', 'tools/benchmark.py', '--self-test')),
    ('architecture', ('python', 'tools/architecture.py')),
    ('architecture-self-test', ('python', 'tools/architecture.py', '--self-test')),
    ('integration-preflight-self-test', ('python', '-B', 'tests/test_integration_preflight.py')),
)


def git(root, *args):
    return subprocess.check_output(('git', *args), cwd=root).decode('utf-8', 'strict').strip()


def snapshot(root):
    revision = git(root, 'rev-parse', '--verify', 'HEAD')
    clean = not git(root, 'status', '--porcelain=v1', '--untracked-files=all')
    return revision, clean


def plan(root):
    files = git(root, 'ls-files', '-z', '--', 'tests/*.test.mjs').split('\0')
    tests = sorted(p for p in files if re.fullmatch(r'tests/[^/]+\.test\.mjs', p))
    if not tests:
        raise ValueError('No tracked Foundation Node tests')
    return FOUNDATION + (('node-tests', ('node', '--test', *tests)),)


def execute(root, argv, timeout):
    command = (sys.executable, *argv[1:]) if argv[0] == 'python' else argv
    try:
        result = subprocess.run(command, cwd=root, timeout=timeout, check=False,
                                stdout=sys.stderr, stderr=sys.stderr)
        return {'status': 'passed' if result.returncode == 0 else 'failed',
                'exitCode': result.returncode}
    except subprocess.TimeoutExpired:
        return {'status': 'timeout', 'exitCode': None}
    except OSError:
        return {'status': 'unavailable', 'exitCode': None}


def assess(root, expected, timeout, *, state=snapshot, steps=plan, run=execute):
    report = {'schema': 'zarc-studio.local-foundation/1', 'studioRevision': expected,
              'status': 'BLOCKED', 'checks': [], 'blockers': [],
              'notRun': ['hosted-ci', 'browser', 'actual-provider', 'independent-qa', 'product-acceptance'],
              'acceptance': 'NOT_RUN'}
    try:
        if not re.fullmatch(r'[0-9a-f]{40}', expected):
            raise ValueError('Expected full lowercase Git SHA')
        if state(root) != (expected, True):
            raise ValueError('Revision mismatch or dirty checkout')
        commands = steps(root)
        if not commands:
            raise ValueError('No Foundation checks planned')
        for name, argv in commands:
            if state(root) != (expected, True):
                raise ValueError('Checkout changed during checks')
            outcome = run(root, argv, timeout)
            report['checks'].append({'id': name, 'command': list(argv), **outcome})
            if outcome['status'] != 'passed' or outcome['exitCode'] != 0:
                report['blockers'].append(name + ': ' + outcome['status'])
        if state(root) != (expected, True):
            raise ValueError('Checkout changed during checks')
        if len(report['checks']) == len(commands) and commands and not report['blockers']:
            report['status'] = 'LOCAL_FOUNDATION_PASSED'
    except (OSError, ValueError, UnicodeError, subprocess.SubprocessError) as error:
        report['blockers'].append(str(error))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--revision', required=True)
    parser.add_argument('--timeout', type=int, default=300, choices=range(1, 1801), metavar='SECONDS')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    result = assess(root, args.revision, args.timeout)
    print(json.dumps(result, indent=2))
    return 0 if result['status'] == 'LOCAL_FOUNDATION_PASSED' else 1


if __name__ == '__main__':
    sys.exit(main())
