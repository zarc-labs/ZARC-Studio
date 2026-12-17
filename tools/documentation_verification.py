# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Documentation verification against actual executable behaviour (task DOC-033).

Deterministic, offline, read-only check of the Studio documentation corpus:

  1. Executable-behaviour gate: every documented `python <script>` or `node
     <script>` invocation in README.md, docs/*.md, lab/README.md and
     runtime/README.md must reference a script that exists in this
     repository. A documented command whose script is missing is a failure.
  2. Path-reference census: every backtick-quoted repository path reference
     is classified as present or missing. Missing references are recorded as
     documentation-drift findings (historical or planned documents); they
     are reported, never silently dropped, and they do not fail the gate
     because a reference to a planned artefact is not a false executable
     claim.

The report is deterministic: sorted documents, sorted findings, no clock.
Exit code 0 means the executable-behaviour gate passed; 1 means at least one
documented command does not resolve.

Usage:
  python tools/documentation_verification.py            run the check
  python tools/documentation_verification.py --out build/docs-verification.txt
"""
import argparse
import pathlib
import re
import sys

DEFAULT_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = DEFAULT_ROOT

SCHEMA = 'zarc-studio.documentation-verification/1'
TOOL = 'tools/documentation_verification.py'

COMMAND_PATTERN = re.compile(
    r'(?:python|node)\s+((?:tools|cli|lab|core|services|diagnostics|tests)/[A-Za-z0-9._/-]+?\.(?:py|mjs))')
PATH_PATTERN = re.compile(
    r'^(docs|tools|lab|core|cli|studio|services|tests|schemas|sdk|runtime|contracts|'
    r'architecture|examples|diagnostics|desktop|ui|public-site|requirements|evidence)/[A-Za-z0-9._/-]+$')
BACKTICK_PATTERN = re.compile(r'`([A-Za-z0-9._/-]+)`')

DOCUMENTS = ('README.md', 'lab/README.md', 'runtime/README.md')


def collect_documents():
    documents = [ROOT / name for name in DOCUMENTS if (ROOT / name).is_file()]
    documents += sorted(path for path in (ROOT / 'docs').glob('*.md'))
    return documents


def verify():
    command_total = command_missing = 0
    path_total = path_missing = 0
    command_findings = []
    path_findings = []
    for document in collect_documents():
        relative = document.relative_to(ROOT).as_posix()
        text = document.read_text(encoding='utf-8', errors='replace')
        for number, line in enumerate(text.splitlines(), start=1):
            for script in sorted(set(COMMAND_PATTERN.findall(line))):
                command_total += 1
                if not (ROOT / script).is_file():
                    command_missing += 1
                    command_findings.append({'document': relative, 'line': number, 'reference': script})
            for reference in sorted(set(BACKTICK_PATTERN.findall(line))):
                if not PATH_PATTERN.match(reference):
                    continue
                path_total += 1
                if not (ROOT / reference).exists():
                    path_missing += 1
                    path_findings.append({'document': relative, 'line': number, 'reference': reference})
    return {
        'schema': SCHEMA,
        'generatedBy': TOOL,
        'documents': [d.relative_to(ROOT).as_posix() for d in collect_documents()],
        'commandReferences': command_total,
        'commandGate': 'PASS' if command_missing == 0 else 'FAIL',
        'commandFindings': command_findings,
        'pathReferences': path_total,
        'pathFindings': path_missing,
        'pathDrift': path_findings,
    }


def render(report):
    lines = [
        'ZARC Studio documentation verification against actual executable behaviour',
        f'schema: {report["schema"]}',
        f'generatedBy: {report["generatedBy"]}',
        f'documents scanned: {len(report["documents"])}',
        '',
        f'Executable-behaviour gate: {report["commandGate"]}',
        f'documented python/node command references checked: {report["commandReferences"]}',
        f'documented commands that do not resolve: {len(report["commandFindings"])}',
    ]
    for finding in report['commandFindings']:
        lines.append(f'  COMMAND MISSING: {finding["document"]}:{finding["line"]}: {finding["reference"]}')
    lines += [
        '',
        f'Backtick repository path references checked: {report["pathReferences"]}',
        f'Path references that do not resolve (documentation-drift findings): {len(report["pathDrift"])}',
    ]
    for finding in report['pathDrift']:
        lines.append(f'  PATH DRIFT: {finding["document"]}:{finding["line"]}: {finding["reference"]}')
    lines += [
        '',
        'Findings are a deterministic projection of the documentation corpus at the recorded',
        'revision; a path-drift finding names a historical or planned reference, not a false',
        'executable claim. This check qualifies no behaviour and approves no requirement.',
    ]
    return '\n'.join(lines) + '\n'


def main(argv=None):
    parser = argparse.ArgumentParser(description='Verify Studio documentation against executable behaviour.')
    parser.add_argument('--out', default=None, help='also write the deterministic report to this path')
    args = parser.parse_args(argv)
    report = verify()
    text = render(report)
    sys.stdout.write(text)
    if args.out:
        out_path = pathlib.Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(text, encoding='utf-8', newline='\n')
    return 0 if report['commandGate'] == 'PASS' else 1


if __name__ == '__main__':
    sys.exit(main())