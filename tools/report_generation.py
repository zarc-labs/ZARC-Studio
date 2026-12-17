# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Common report-generation service (task DOC-001 and the DOC-002..DOC-022 report kinds).

One deterministic, offline, read-only service projects controlled repository
artifacts (registers, task status, recorded QA snapshots, inventories, SBOM)
into fifteen report kinds and six export formats. Every report is a projection
of recorded artefacts: it never executes a simulation, never qualifies
hardware and never approves a requirement. Each run is recorded in an
append-only JSONL run log whose entries are content-addressed (no clock, no
randomness), so a second run with the same inputs reproduces the recorded
result byte for byte.

Inputs that the service must refuse (an unknown report kind, an unknown export
format, or a missing required source artefact) are refused with a stated
reason, the refusal is recorded in the run log and the process exits 2.

Usage:
  python tools/report_generation.py --list
  python tools/report_generation.py --kind requirements --format markdown --out build/reports
  python tools/report_generation.py --kind sbom --all-formats --out build/reports \
      --run-log evidence/reports/run-log.jsonl
"""
import argparse
import csv
import hashlib
import html as html_module
import io
import json
import pathlib
import sys
import zipfile

DEFAULT_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = DEFAULT_ROOT

SCHEMA = 'zarc-studio.report/1'
RUN_SCHEMA = 'zarc-studio.report-run/1'
TOOL = 'tools/report_generation.py'

SCOPE_NOTE = ('Educational development candidate. This report is a deterministic projection of '
              'recorded repository artefacts only; it is not a qualification, certification, '
              'acceptance or physical claim, and it never approves a requirement.')

FORMAT_EXTENSIONS = {
    'markdown': 'md',
    'html': 'html',
    'json': 'json',
    'csv': 'csv',
    'pdf': 'pdf',
    'docx': 'docx',
}


class Refused(Exception):
    """An input the service must refuse, carrying the stated reason."""


def digest(path):
    return hashlib.sha256((ROOT / path).read_bytes()).hexdigest()


def rel(path):
    return pathlib.PurePath(path).as_posix()


def load_json(path):
    full = ROOT / path
    if not full.is_file():
        raise Refused(f'required source artefact {path} is missing')
    try:
        return json.loads(full.read_text(encoding='utf-8'))
    except json.JSONDecodeError:
        raise Refused(f'required source artefact {path} is not valid JSON')


def listed(rel_dir, suffixes=None, limit=400):
    base = ROOT / rel_dir
    if not base.is_dir():
        raise Refused(f'required source directory {rel_dir} is missing')
    found = []
    for path in sorted(base.rglob('*')):
        if not path.is_file():
            continue
        if suffixes and path.suffix not in suffixes:
            continue
        found.append(rel(path.relative_to(ROOT)))
    return found[:limit]


def task_register():
    document = load_json('requirements/tasks.json')
    return document.get('tasks') or []


def task_counts(prefix):
    tasks = [t for t in task_register() if t['id'].startswith(prefix + '-')]
    counts = {}
    for task in tasks:
        counts[task['status']] = counts.get(task['status'], 0) + 1
    return len(tasks), dict(sorted(counts.items()))


def artefact_section(heading, paths, note=None):
    lines = []
    for path in paths:
        lines.append(f'{path}  sha256:{digest(path)}')
    if note:
        lines.append(note)
    return {'heading': heading, 'lines': lines}


def count_section(heading, pairs, note=None):
    lines = [f'{key}: {value}' for key, value in pairs]
    if note:
        lines.append(note)
    return {'heading': heading, 'lines': lines}


# ---------------------------------------------------------------- builders

def build_requirements():
    register = load_json('requirements/register.json')
    requirements = register.get('requirements') or []
    by_status = {}
    by_domain = {}
    for item in requirements:
        by_status[item['status']] = by_status.get(item['status'], 0) + 1
        by_domain[item['domain']] = by_domain.get(item['domain'], 0) + 1
    tasks = task_register()
    task_status = {}
    for task in tasks:
        task_status[task['status']] = task_status.get(task['status'], 0) + 1
    features = load_json('requirements/features.json')
    feature_list = features.get('features') or []
    feature_state = {}
    for feature in feature_list:
        feature_state[feature['state']] = feature_state.get(feature['state'], 0) + 1
    sections = [
        count_section(f'Requirements ({len(requirements)})', sorted(by_status.items()),
                      'Verdicts are owned by requirements/register.json; this report never promotes one.'),
        count_section('Requirements by domain', sorted(by_domain.items())),
        count_section(f'Tasks ({len(tasks)})', sorted(task_status.items())),
        count_section(f'Features ({len(feature_list)})', sorted(feature_state.items())),
    ]
    return ('Requirements report', sections,
            ['requirements/register.json', 'requirements/tasks.json', 'requirements/features.json'])


def build_architecture():
    boundaries = load_json('architecture/boundaries.json')
    layers = boundaries.get('layers') or []
    lines = [f'{item.get("id", "?")}: {item.get("name", "?")}' for item in layers] if isinstance(layers, list) else []
    adr = listed('docs/adr', suffixes={'.md'})
    sections = [
        {'heading': f'Enforced boundaries ({len(layers) if isinstance(layers, list) else 0})', 'lines': lines},
        artefact_section('Platform stack and reuse catalog',
                         ['architecture/platform-stack.json', 'architecture/reuse-catalog.json']),
        artefact_section(f'Architecture decision records ({len(adr)})', adr),
    ]
    return ('Architecture report', sections,
            ['architecture/boundaries.json', 'architecture/platform-stack.json', 'architecture/reuse-catalog.json'] + adr)


def build_interfaces():
    contracts = listed('contracts', limit=200)
    interface_files = listed('contracts/zarc-interfaces', limit=200)
    sections = [
        artefact_section(f'Contract package ({len(contracts)} files)', contracts),
        artefact_section(f'Vendored interface package ({len(interface_files)} files)', interface_files,
                         'Pinned to contracts/integrity.json, not to moving upstream main.'),
        artefact_section('Interface documentation', ['docs/api-contracts.md', 'docs/interoperability.md']),
    ]
    return ('Interface specification report', sections,
            contracts + interface_files + ['docs/api-contracts.md', 'docs/interoperability.md', 'contracts/integrity.json'])


def build_test_spec():
    tests = listed('tests', suffixes={'.mjs', '.py'})
    sections = [
        artefact_section(f'Test suites ({len(tests)})', tests,
                         'Suites are deterministic node:test / unittest files; expected behaviour is '
                         'recorded in each suite, not in this report.'),
    ]
    return ('Test specification report', sections, tests)


def build_test_results():
    snapshots = listed('docs/qa', suffixes={'.json'})
    sections = [
        artefact_section(f'Recorded QA snapshots ({len(snapshots)})', snapshots,
                         'Recorded snapshots only; this service executes no tests and makes no live run claim.'),
    ]
    return ('Test result report', sections, snapshots)


def build_coverage():
    sources = {}
    for directory in ('core', 'lab', 'cli', 'studio', 'services', 'desktop', 'ui', 'diagnostics'):
        files = listed(directory, suffixes={'.mjs', '.py', '.css'})
        sources[directory] = len(files)
    tests = listed('tests', suffixes={'.mjs', '.py'})
    sections = [
        count_section('Source inventory by directory', sorted(sources.items())),
        count_section(f'Test inventory ({len(tests)})', [('test files', len(tests))]),
        {'heading': 'Coverage gap (honest)', 'lines': [
            'No numeric line-coverage run is recorded in this repository; a coverage percentage '
            'would be fabricated here. Executed coverage requires a recorded coverage tool run.',
        ]},
    ]
    return ('Coverage report', sections, ['tests/'] + [f'{d}/' for d in sources])


def build_safety():
    total, counts = task_counts('SAF')
    docs = [p for p in ('docs/safety-applicability-register.md', 'docs/safety-validation-plan.md',
                        'docs/safety-review-record.md') if (ROOT / p).is_file()]
    sections = [
        count_section(f'Safety tasks ({total})', sorted(counts.items())),
        artefact_section('Safety documentation', docs),
    ]
    return ('Safety report', sections, docs)


def build_cybersecurity():
    total, counts = task_counts('SEC')
    docs = [p for p in ('docs/security-review-phase-n.md', 'docs/wp07-engineering-ai-security-review.md',
                        'docs/trust.md') if (ROOT / p).is_file()]
    sections = [
        count_section(f'Cybersecurity tasks ({total})', sorted(counts.items())),
        artefact_section('Security documentation', docs),
    ]
    return ('Cybersecurity report', sections, docs)


def build_measurement():
    total, counts = task_counts('MCL')
    docs = sorted(p for p in listed('docs', suffixes={'.md'}) if p.split('/')[-1].startswith('measurement-'))
    sections = [
        count_section(f'Measurement tasks ({total})', sorted(counts.items())),
        artefact_section('Measurement documentation', docs),
        artefact_section('Measurement implementation', ['lab/measurement.mjs', 'lab/instruments.mjs']),
    ]
    return ('Measurement report', sections, docs + ['lab/measurement.mjs', 'lab/instruments.mjs'])


def build_calibration():
    matches = []
    for path in sorted((ROOT / 'docs').glob('*.md')):
        text = (ROOT / path).read_text(encoding='utf-8', errors='replace').lower()
        if 'calibration' in text:
            matches.append(rel(path.relative_to(ROOT)))
    sections = [
        artefact_section(f'Documents mentioning calibration ({len(matches)})', matches),
        {'heading': 'Calibration gap (honest)', 'lines': [
            'No dedicated calibration register or calibration run record exists in this '
            'repository; calibration reporting projects the documents that discuss calibration '
            'and nothing more. Instrument calibration qualification remains open.'],
        },
    ]
    inputs = matches + (['lab/measurement.mjs'] if (ROOT / 'lab/measurement.mjs').is_file() else [])
    return ('Calibration report', sections, inputs)


def build_diagnostics():
    total, counts = task_counts('DIA')
    files = listed('diagnostics')
    sections = [
        count_section(f'Diagnostics tasks ({total})', sorted(counts.items())),
        artefact_section(f'Diagnostics implementation ({len(files)} files)', files),
    ]
    return ('Diagnostics report', sections, files)


def build_timing():
    total, counts = task_counts('TIM')
    docs = ['docs/clock-contracts.md', 'docs/adr/ADR-006-clock-contracts.md']
    sections = [
        count_section(f'Timing tasks ({total})', sorted(counts.items())),
        artefact_section('Clock contract documentation', docs),
    ]
    return ('Timing report', sections, docs)


def build_audit():
    total, counts = task_counts('REP')
    snapshots = listed('docs/governance/audit-snapshots', limit=100)
    sections = [
        count_section(f'Audit/reporting tasks ({total})', sorted(counts.items())),
        artefact_section('Repository audit', ['docs/repository-audit.md']),
        artefact_section(f'Audit snapshots ({len(snapshots)})', snapshots),
    ]
    return ('Audit report', sections,
            ['docs/repository-audit.md'] + snapshots)


def build_release_readiness():
    total, counts = task_counts('REL')
    docs = ['docs/qa/release-text-review-2026-12-13.json', 'docs/qa/release-text-review-2026-12-13.md']
    sections = [
        count_section(f'Release tasks ({total})', sorted(counts.items())),
        artefact_section('Release authority and manifest', ['requirements/authority.json', 'manifest.json']),
        artefact_section('Recorded release reviews', docs),
        {'heading': 'Release gap (honest)', 'lines': [
            'Owner approval remains PENDING with a null signer; release readiness is reported as '
            'recorded state only and is never signed or approved by this tooling.'],
        },
    ]
    return ('Release readiness report', sections,
            ['requirements/authority.json', 'manifest.json'] + docs)


def build_sbom():
    sbom = load_json('docs/software-bill-of-materials.json')
    keys = ('schema', 'product', 'version', 'rootLicense', 'lockfileVersion',
            'lockfileSha256', 'componentCount', 'generatedBy')
    lines = [(key, sbom[key]) for key in keys if key in sbom]
    sections = [
        count_section('Software bill of materials projection', lines),
        artefact_section('Dependency lockfile', ['package-lock.json']),
        {'heading': 'SBOM gap (honest)', 'lines': [
            sbom.get('note') or 'The lockfile carries no license metadata; the SBOM note stands.'],
        },
    ]
    return ('SBOM report', sections, ['docs/software-bill-of-materials.json', 'package-lock.json'])


KINDS = {
    'requirements': build_requirements,
    'architecture': build_architecture,
    'interfaces': build_interfaces,
    'test-spec': build_test_spec,
    'test-results': build_test_results,
    'coverage': build_coverage,
    'safety': build_safety,
    'cybersecurity': build_cybersecurity,
    'measurement': build_measurement,
    'calibration': build_calibration,
    'diagnostics': build_diagnostics,
    'timing': build_timing,
    'audit': build_audit,
    'release-readiness': build_release_readiness,
    'sbom': build_sbom,
}


# ---------------------------------------------------------------- report model

def make_report(kind, fmt):
    builder = KINDS[kind]
    title, sections, inputs = builder()
    input_digests = {}
    for path in sorted(set(inputs)):
        full = ROOT / path
        if full.is_file():
            input_digests[path] = digest(path)
        elif full.is_dir():
            input_digests[path] = 'directory'
        else:
            raise Refused(f'required source artefact {path} is missing')
    return {
        'schema': SCHEMA,
        'kind': kind,
        'format': fmt,
        'title': title,
        'scope': SCOPE_NOTE,
        'generatedBy': TOOL,
        'inputs': input_digests,
        'sections': sections,
    }


# ---------------------------------------------------------------- exporters

def render_json(report):
    return json.dumps(report, indent=2, ensure_ascii=False) + '\n'


def render_markdown(report):
    out = [f'# {report["title"]}', '', report['scope'], '',
           f'Generated by `{report["generatedBy"]}` · schema `{report["schema"]}` · kind `{report["kind"]}`', '']
    out.append('## Input artefacts (SHA-256)')
    out.append('')
    for path, value in report['inputs'].items():
        out.append(f'- `{path}` — {value}')
    for section in report['sections']:
        out += ['', f'## {section["heading"]}', '']
        out += [f'- {line}' for line in section['lines']] or ['- (none)']
    return '\n'.join(out) + '\n'


def render_html(report):
    esc = html_module.escape
    out = ['<!DOCTYPE html>', '<html lang="en">', '<head>', '<meta charset="utf-8">',
           f'<title>{esc(report["title"])}</title>', '</head>', '<body>',
           f'<h1>{esc(report["title"])}</h1>',
           f'<p>{esc(report["scope"])}</p>',
           f'<p>Generated by <code>{esc(report["generatedBy"])}</code> · schema '
           f'<code>{esc(report["schema"])}</code> · kind <code>{esc(report["kind"])}</code></p>',
           '<h2>Input artefacts (SHA-256)</h2>', '<ul>']
    for path, value in report['inputs'].items():
        out.append(f'<li><code>{esc(path)}</code> — {esc(value)}</li>')
    out.append('</ul>')
    for section in report['sections']:
        out.append(f'<h2>{esc(section["heading"])}</h2>')
        out.append('<ul>')
        out += [f'<li>{esc(line)}</li>' for line in section['lines']]
        out.append('</ul>')
    out += ['</body>', '</html>', '']
    return '\n'.join(out)


def csv_rows(report):
    yield ('section', 'heading', 'entry')
    for section in report['sections']:
        for line in section['lines']:
            yield (section['heading'], '', line)


def render_csv(report):
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator='\n')
    for row in csv_rows(report):
        writer.writerow(row)
    return buffer.getvalue()


def pdf_lines(report):
    lines = [report['title'], '=' * len(report['title']), '', report['scope'], '',
             f'Generated by {report["generatedBy"]} | schema {report["schema"]} | kind {report["kind"]}', '',
             'Input artefacts (SHA-256):']
    lines += [f'  {path}: {value}' for path, value in report['inputs'].items()]
    for section in report['sections']:
        lines += ['', section['heading'], '-' * len(section['heading'])]
        lines += [f'  - {line}' for line in section['lines']] or ['  - (none)']
    return lines


def _pdf_escape(text):
    return (text.replace('\\', r'\\').replace('(', r'\(').replace(')', r'\)')
                .encode('latin-1', 'replace').decode('latin-1'))


def render_pdf(report):
    lines = [_pdf_escape(line[:110]) for line in pdf_lines(report)]
    per_page = 58
    pages = [lines[i:i + per_page] for i in range(0, len(lines), per_page)] or [[]]
    objects = []  # (bytes) built in order; object numbers assigned below
    # Object layout: 1 catalog, 2 pages, then per page: page obj + content obj, then font.
    font_num = 3 + 2 * len(pages)
    kids = ' '.join(f'{3 + 2 * i} 0 R' for i in range(len(pages)))
    objects.append(f'<< /Type /Catalog /Pages 2 0 R >>'.encode('ascii'))
    objects.append(f'<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>'.encode('ascii'))
    for index, page_lines in enumerate(pages):
        page_num = 3 + 2 * index
        content_num = page_num + 1
        objects.append((f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] '
                        f'/Resources << /Font << /F1 {font_num} 0 R >> >> /Contents {content_num} 0 R >>').encode('ascii'))
        stream = io.BytesIO()
        stream.write(b'BT /F1 9 Tf 40 800 Td 11 TL\n')
        for line in page_lines:
            stream.write(b'(' + line.encode('latin-1') + b') T*\n')
        stream.write(b'ET')
        payload = stream.getvalue()
        objects.append(b'<< /Length ' + str(len(payload)).encode('ascii') + b' >>\nstream\n' + payload + b'\nendstream')
    objects.append(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    out = io.BytesIO()
    out.write(b'%PDF-1.4\n')
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(str(number).encode('ascii') + b' 0 obj\n' + body + b'\nendobj\n')
    xref_at = out.tell()
    out.write(b'xref\n0 ' + str(len(objects) + 1).encode('ascii') + b'\n')
    out.write(b'0000000000 65535 f \n')
    for offset in offsets:
        out.write(f'{offset:010d} 00000 n \n'.encode('ascii'))
    out.write(b'trailer\n<< /Size ' + str(len(objects) + 1).encode('ascii') +
              b' /Root 1 0 R >>\nstartxref\n' + str(xref_at).encode('ascii') + b'\n%%EOF\n')
    return out.getvalue()


def _docx_paragraphs(report):
    def escape(text):
        return html_module.escape(text, quote=False)
    paragraphs = [f'<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">{escape(report["title"])}</w:t></w:r></w:p>']
    for text in (report['scope'],
                 f'Generated by {report["generatedBy"]} | schema {report["schema"]} | kind {report["kind"]}',
                 'Input artefacts (SHA-256):'):
        paragraphs.append(f'<w:p><w:r><w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>')
    for path, value in report['inputs'].items():
        paragraphs.append(f'<w:p><w:r><w:t xml:space="preserve">  {escape(path)}: {escape(value)}</w:t></w:r></w:p>')
    for section in report['sections']:
        paragraphs.append(f'<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">{escape(section["heading"])}</w:t></w:r></w:p>')
        for line in section['lines'] or ['(none)']:
            paragraphs.append(f'<w:p><w:r><w:t xml:space="preserve">  - {escape(line)}</w:t></w:r></w:p>')
    return paragraphs


def render_docx(report):
    body = ''.join(_docx_paragraphs(report))
    document = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                f'<w:body>{body}<w:sectPr/></w:body></w:document>').encode('utf-8')
    content_types = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                     '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                     '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                     '<Default Extension="xml" ContentType="application/xml"/>'
                     '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-'
                     'officedocument.wordprocessingml.document.main+xml"/></Types>').encode('utf-8')
    root_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                 '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                 '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/'
                 'relationships/officeDocument" Target="word/document.xml"/></Relationships>').encode('utf-8')
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name, payload in (('[Content_Types].xml', content_types),
                              ('_rels/.rels', root_rels),
                              ('word/document.xml', document)):
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0
            archive.writestr(info, payload)
    return buffer.getvalue()


RENDERERS = {
    'markdown': render_markdown,
    'html': render_html,
    'json': render_json,
    'csv': render_csv,
    'pdf': render_pdf,
    'docx': render_docx,
}


# ---------------------------------------------------------------- run record

def write_run_log(run_log_path, entry):
    run_log_path.parent.mkdir(parents=True, exist_ok=True)
    with run_log_path.open('a', encoding='utf-8', newline='\n') as handle:
        handle.write(json.dumps(entry, ensure_ascii=False, sort_keys=True) + '\n')


def run_id_for(kind, fmt, inputs, outcome):
    material = json.dumps({'schema': RUN_SCHEMA, 'kind': kind, 'format': fmt,
                           'inputs': inputs, 'outcome': outcome}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(material.encode('utf-8')).hexdigest()[:32]


def generate(kind, fmt, out_dir, run_log):
    try:
        report = make_report(kind, fmt)
    except Refused as refusal:
        entry = {
            'runId': run_id_for(kind, fmt, {}, {'status': 'refused', 'reason': str(refusal)}),
            'schema': RUN_SCHEMA, 'kind': kind, 'format': fmt, 'status': 'refused',
            'reason': str(refusal), 'generatedBy': TOOL,
        }
        write_run_log(run_log, entry)
        print(f'refused: {refusal}', file=sys.stderr)
        return 2
    renderer = RENDERERS[fmt]
    rendered = renderer(report)
    payload = rendered if isinstance(rendered, bytes) else rendered.encode('utf-8')
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f'zarc-{kind}.{FORMAT_EXTENSIONS[fmt]}'
    out_path.write_bytes(payload)
    outcome = {'status': 'generated', 'output': rel(out_path.relative_to(ROOT)) if out_path.is_relative_to(ROOT) else str(out_path),
               'sha256': hashlib.sha256(payload).hexdigest()}
    write_run_log(run_log, {
        'runId': run_id_for(kind, fmt, report['inputs'], outcome),
        'schema': RUN_SCHEMA, 'kind': kind, 'format': fmt, 'status': 'generated',
        'inputs': report['inputs'], 'output': outcome['output'], 'sha256': outcome['sha256'],
        'generatedBy': TOOL,
    })
    print(f'{kind}/{fmt}: {outcome["output"]} sha256:{outcome["sha256"]}')
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description='Deterministic ZARC Studio report generation service.')
    parser.add_argument('--list', action='store_true', help='list report kinds and export formats')
    parser.add_argument('--kind', help='report kind to generate')
    parser.add_argument('--format', help='export format')
    parser.add_argument('--all-formats', action='store_true', help='generate every export format for --kind')
    parser.add_argument('--out', default='build/reports', help='output directory (default build/reports)')
    parser.add_argument('--run-log', default=None, help='append-only JSONL run log (default <out>/run-log.jsonl)')
    args = parser.parse_args(argv)

    if args.list:
        print('kinds: ' + ', '.join(sorted(KINDS)))
        print('formats: ' + ', '.join(sorted(FORMAT_EXTENSIONS)))
        return 0
    if not args.kind:
        print('report_generation: --kind is required (see --list)', file=sys.stderr)
        return 2
    if args.kind not in KINDS:
        entry_kind, entry_format = args.kind, args.format or 'n/a'
        reason = f'unknown report kind {args.kind!r}; known kinds: {", ".join(sorted(KINDS))}'
        write_run_log(pathlib.Path(args.run_log or (pathlib.Path(args.out) / 'run-log.jsonl')), {
            'runId': run_id_for(entry_kind, entry_format, {}, {'status': 'refused', 'reason': reason}),
            'schema': RUN_SCHEMA, 'kind': entry_kind, 'format': entry_format, 'status': 'refused',
            'reason': reason, 'generatedBy': TOOL,
        })
        print(f'refused: {reason}', file=sys.stderr)
        return 2
    formats = sorted(FORMAT_EXTENSIONS) if args.all_formats else ([args.format] if args.format else None)
    if formats is None:
        print('report_generation: --format or --all-formats is required', file=sys.stderr)
        return 2
    run_log = pathlib.Path(args.run_log) if args.run_log else pathlib.Path(args.out) / 'run-log.jsonl'
    status = 0
    for fmt in formats:
        if fmt not in RENDERERS:
            reason = f'unknown export format {fmt!r}; known formats: {", ".join(sorted(FORMAT_EXTENSIONS))}'
            write_run_log(run_log, {
                'runId': run_id_for(args.kind, fmt, {}, {'status': 'refused', 'reason': reason}),
                'schema': RUN_SCHEMA, 'kind': args.kind, 'format': fmt, 'status': 'refused',
                'reason': reason, 'generatedBy': TOOL,
            })
            print(f'refused: {reason}', file=sys.stderr)
            status = 2
            continue
        status = max(status, generate(args.kind, fmt, pathlib.Path(args.out), run_log))
    return status


if __name__ == '__main__':
    sys.exit(main())