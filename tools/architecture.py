# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Layering that is checked rather than asserted.

`architecture/boundaries.json` declares which layer each source file belongs
to, which layers it may import, whether it may use a Node built-in, and which
bare specifiers are admitted for it. This tool resolves the real import graph
and refuses:

  * a declared layer pattern that resolves to no file on disk, so the manifest cannot
    keep classifying a module the tree no longer has
  * a `_planned` entry that has appeared on disk, which would silently turn a planned
    module into an unclassified real source
  * a file in a covered tree that belongs to no layer
  * a relative import that leaves the covered trees
  * an edge the source layer does not declare
  * a Node built-in outside the tooling layers
  * a bare specifier that is not admitted for that file
  * an import cycle
  * a hand-edited publication

`docs/architecture-boundaries.md` is generated from the manifest and the
resolved graph, so the document cannot drift from the code.

Usage:
  python tools/architecture.py --generate   rewrite the publication
  python tools/architecture.py --self-test     prove the checks reject defects
  python tools/architecture.py --scope-report  the modules the gate does NOT reach, as JSON
  python tools/architecture.py                 validate manifest, graph and publication
"""
import json
import os
import pathlib
import re
import sys

DEFAULT_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(os.environ.get('ZARC_STUDIO_ARCHITECTURE_ROOT') or DEFAULT_ROOT).resolve()

MANIFEST = ROOT / 'architecture/boundaries.json'
PUBLICATION = ROOT / 'docs/architecture-boundaries.md'

SUFFIX = '.mjs'
GLOB = re.compile(r'^(?P<root>[^/*]+)/(?P<name>\*|[^*]+)\.mjs$')
LAYER_ID = re.compile(r'^[a-z][a-z0-9-]{1,24}$')
FROM = re.compile(r"""(?:^|[;\s])(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"](?P<spec>[^'"]+)['"]""")
DYNAMIC = re.compile(r"""import\s*\(\s*['"](?P<spec>[^'"]+)['"]\s*\)""")


class ArchitectureError(Exception):
    pass


def load():
    return json.loads(MANIFEST.read_text(encoding='utf-8'))


def expand(pattern, available):
    match = GLOB.match(pattern)
    if not match:
        raise ArchitectureError(f'layer file pattern {pattern!r} must look like dir/*.mjs or dir/name.mjs')
    root = match['root']
    if match['name'] == '*':
        return sorted(path for path in available if path.startswith(root + '/') and path.count('/') == 1)
    path = f'{root}/{match["name"]}{SUFFIX}'
    return [path] if path in available else []


def covered_roots(manifest):
    roots = set()
    for layer in manifest.get('layers') or []:
        for pattern in layer.get('files') or []:
            match = GLOB.match(str(pattern))
            if match:
                roots.add(match['root'])
    return roots


def files_on_disk(manifest):
    files = []
    for root in sorted(covered_roots(manifest)):
        directory = ROOT / root
        if directory.is_dir():
            files += sorted(path.relative_to(ROOT).as_posix() for path in directory.glob(f'*{SUFFIX}'))
    return files


# JS-module families the import graph never parses. The Electron preload scripts are the measured
# set: they run in the renderer, so an import that breaks the layer table there is invisible here.
JS_FAMILY_SUFFIXES = ('.cjs', '.js')


def scope_report(manifest):
    """Say out loud what the enforced enumeration does not reach.

    `files_on_disk` globs exactly one level below each covered root, because every layer pattern the
    manifest can carry is `dir/*.mjs` or `dir/name.mjs` (see `GLOB`). A module in a subdirectory of a
    covered root is therefore never classified and never import-checked, and a JS-family file whose
    suffix is not `.mjs` is never even listed. That limit was measured, not documented: at
    0ae79303 six test modules under `tests/` and two Electron preload scripts sat outside the gate
    while the run reported 955 classified files and a consistent publication.

    This function re-derives that excluded set from the tree on every call, so the gap is a number a
    test can pin instead of an implication nobody reads. A newly nested module appears here the
    moment it is written, which is the point: the enumeration stays a declared scope, and growing it
    silently is what stops being possible.
    """
    roots = sorted(covered_roots(manifest))
    enumerated = set(files_on_disk(manifest))
    nested, other_suffix = [], []
    for root in roots:
        directory = ROOT / root
        if not directory.is_dir():
            continue
        for path in sorted(directory.rglob('*')):
            if not path.is_file():
                continue
            relative = path.relative_to(ROOT).as_posix()
            if relative in enumerated:
                continue
            if path.suffix == SUFFIX:
                nested.append(relative)
            elif path.suffix in JS_FAMILY_SUFFIXES:
                other_suffix.append(relative)
    return {
        'schema': 'zarc-studio.architecture-scope/1',
        'enumeration': {
            'roots': roots,
            'depth': 1,
            'suffix': SUFFIX,
            'patternForms': ['<dir>/*.mjs', '<dir>/<name>.mjs'],
        },
        'enforcedFileCount': len(enumerated),
        'nestedModulesUnenforced': nested,
        'jsFamilyUnenforced': other_suffix,
        'limits': (
            'The layering gate classifies and import-checks only depth-1 ' + SUFFIX + ' modules under '
            'the roots the manifest names. Modules nested deeper, and JS-family files with any other '
            'suffix, are reported here and enforced nowhere; this document records that scope, it '
            'does not certify the excluded files, and it is not an approval of them.'
        ),
    }


def on_disk(path):
    """Whether a repository-relative source file really exists.

    The gate asks the filesystem under ROOT, which is the same tree the manifest
    claims to describe, so a stale entry fails identically on a contributor machine
    and on CI. `--self-test` passes a virtual disk instead, so the case where a
    planned file has appeared can be proven without writing into the repository.
    """
    return (ROOT / path).is_file()


COMMENT_LINE = re.compile(r'^[ \t]*(?://|/\*|\*)')


def live_source(text):
    """The module's own lines, with commented-out prose and code removed.

    Both specifier patterns below are textual, so a documentation line that quotes a
    specifier is read as a dependency. `tools/run-tests.mjs` carries exactly that: its
    re-measure recipe tells a reader to run `import('./tests/python-bridge.mjs')` in a
    scratch process, and the gate reported the runner as importing a file outside the
    covered trees. An `import` form can never be a top-level statement on a line whose
    first token is `//`, `/*` or `*`, so removing those lines drops no real edge. A
    trailing comment after live code is left in place, and a block comment only suppresses
    lines while a `/*` opened at the start of a line is still open -- no line that carries
    an executable statement is skipped, which is what `--self-test` proves.
    """
    kept = []
    block = False
    for line in text.splitlines():
        if block:
            block = '*/' not in line
            continue
        if COMMENT_LINE.match(line):
            if line.lstrip().startswith('/*') and '*/' not in line[line.index('/*') + 2:]:
                block = True
            continue
        kept.append(line)
    return '\n'.join(kept)


def open_literal(text, offset):
    """The quote character whose string literal encloses `offset`, or None.

    `live_source` removes lines that are entirely comment; this handles the other way prose
    imitates code: a line that carries a real statement and quotes an import form as data. A test
    that asserts a source file contains `"await import('./x.mjs')"` does not import it, but a
    textual specifier pattern cannot tell the two apart, so the edge was published.
    Only the text between the start of `offset`'s line and `offset` is scanned, which is what keeps
    a multi-line `import {\\n ...\\n} from './x.mjs'` an edge: its match starts on the opening line,
    before any quote. The reading is deliberately conservative -- a backtick anywhere earlier on the
    line makes the position unclassifiable and the match is kept, and an unterminated apostrophe in
    a trailing comment suppresses only matches that follow it on that same line. Measured over all
    966 classified files, the filter removes exactly the class above and no published edge.
    """
    line_start = text.rfind('\n', 0, offset) + 1
    state = {'"': False, "'": False}
    index = line_start
    while index < offset:
        char = text[index]
        if char == '\\':
            index += 2
            continue
        if char == '`':
            return None
        if char in state:
            # An apostrophe inside a double-quoted literal is content, not a delimiter, and
            # vice versa; only a quote of the type that is not already open starts or ends one.
            other = '"' if char == "'" else "'"
            if not state[other]:
                state[char] = not state[char]
        index += 1
    for kind, opened in state.items():
        if opened:
            return kind
    return None


def specs(text):
    text = live_source(text)
    found = []
    for pattern in (FROM, DYNAMIC):
        for match in pattern.finditer(text):
            if open_literal(text, match.start()) is not None:
                continue
            found.append(match.group('spec'))
    return found


def resolve(source, specifier):
    origin = pathlib.PurePosixPath(source).parent
    parts = []
    for part in (origin / specifier).parts:
        if part == '.':
            continue
        if part == '..':
            if not parts:
                return None
            parts.pop()
            continue
        parts.append(part)
    return '/'.join(parts)


def check_manifest(manifest, sources, disk=None):
    problems = []
    available = sorted(sources)

    def present(path):
        """Whether a repository-relative path counts as existing. The real check has
        no `disk` and queries the tree; `--self-test` supplies a virtual universe."""
        return path in disk if disk is not None else on_disk(path)

    if manifest.get('schema') != 1:
        problems.append(f'manifest schema {manifest.get("schema")} is not 1')
    layers = manifest.get('layers')
    if not isinstance(layers, list) or not layers:
        return problems + ['manifest needs a non-empty layers list'], {}, {}
    by_id, owner, declared = {}, {}, {}
    for layer in layers:
        ident = layer.get('id')
        if not isinstance(ident, str) or not LAYER_ID.match(ident):
            problems.append(f'layer id {ident!r} is not lower-case kebab-case')
            continue
        if ident in by_id:
            problems.append(f'duplicate layer {ident}')
            continue
        if not str(layer.get('description') or '').strip():
            problems.append(f'layer {ident} has no description')
        by_id[ident] = layer
    for layer in by_id.values():
        ident = layer['id']
        allowed = layer.get('may_import')
        if not isinstance(allowed, list):
            problems.append(f'layer {ident} may_import must be a list')
            allowed = []
        for target in allowed:
            if target not in by_id:
                problems.append(f'layer {ident} may_import names unknown layer {target}')
            if target == ident:
                problems.append(f'layer {ident} may_import names itself')
        if not isinstance(layer.get('may_import_node'), bool):
            problems.append(f'layer {ident} must state may_import_node as a boolean')
        patterns = layer.get('files')
        if not isinstance(patterns, list) or not patterns:
            problems.append(f'layer {ident} has no file patterns')
            continue
        for pattern in patterns:
            match = GLOB.match(str(pattern))
            if not match:
                problems.append(f'layer {ident} pattern {pattern!r} must look like dir/*.mjs')
                continue
            declared[str(pattern)] = ident
            resolved = expand(pattern, available)
            if not resolved:
                # A pattern that reaches no file is the drift this check exists for:
                # the manifest still names a module the tree consolidated away, the
                # layer keeps its published description, and nothing anywhere fails.
                problems.append(
                    f'layer {ident} pattern {pattern!r} matches no file on disk'
                    if match['name'] == '*' else
                    f'layer {ident} pattern {pattern!r} does not exist on disk')
                continue
            for path in resolved:
                if path in owner:
                    problems.append(f'{path} belongs to layers {owner[path]} and {ident}')
                owner[path] = ident
    for path in sorted(sources):
        if path not in owner:
            problems.append(f'{path} belongs to no layer')
    # `_planned` is a claim about absence, so it is checked in both directions: an
    # entry must not name a file that is really there, or the day it is written it
    # becomes an unclassified source in a covered tree while the document still
    # describes it as unbuilt.
    planned = manifest.get('_planned')
    if planned is not None:
        if not isinstance(planned, dict):
            problems.append('manifest _planned must be a mapping of directory to planned paths')
        else:
            seen = set()
            for group, entries in planned.items():
                if group == 'note':
                    continue
                if not isinstance(entries, list):
                    problems.append(f'_planned {group!r} must be a list of paths')
                    continue
                for path in entries:
                    match = GLOB.match(str(path))
                    if not match or match['name'] == '*':
                        problems.append(f'_planned entry {path!r} must name one concrete dir/name.mjs file')
                        continue
                    if match['root'] != group:
                        problems.append(f'_planned entry {path!r} is listed under _planned {group!r}, not {match["root"]!r}')
                        continue
                    if path in seen:
                        problems.append(f'duplicate _planned entry {path!r}')
                        continue
                    seen.add(path)
                    if present(path):
                        problems.append(f'_planned entry {path!r} exists on disk; declare it in a layer instead')
                    if path in owner:
                        problems.append(f'_planned entry {path!r} is also classified in layer {owner[path]}')
                    elif path in declared:
                        problems.append(f'_planned entry {path!r} is also declared by layer {declared[path]}')
    bare = manifest.get('bare')
    if not isinstance(bare, list):
        problems.append('manifest bare must be a list')
        bare = []
    for entry in bare:
        specifier = entry.get('specifier')
        if not isinstance(specifier, str) or not specifier.strip():
            problems.append('bare entry has no specifier')
            continue
        if not str(entry.get('reason') or '').strip():
            problems.append(f'bare specifier {specifier} has no reason')
        for path in entry.get('files') or []:
            if path not in owner:
                problems.append(f'bare specifier {specifier} admits unknown file {path}')
    admitted_edges = manifest.get('admitted_edges')
    if not isinstance(admitted_edges, list):
        problems.append('manifest admitted_edges must be a list')
        admitted_edges = []
    for entry in admitted_edges:
        source, target = entry.get('from'), entry.get('to')
        if source not in owner:
            problems.append(f'admitted edge source {source} is not a covered file')
        if target not in owner:
            problems.append(f'admitted edge target {target} is not a covered file')
        if not str(entry.get('reason') or '').strip():
            problems.append(f'admitted edge {source} -> {target} has no reason')
    return problems, by_id, owner


def check_graph(manifest, by_id, owner, sources):
    problems = []
    bare = {}
    for entry in manifest.get('bare') or []:
        for path in entry.get('files') or []:
            bare.setdefault(path, set()).add(entry.get('specifier'))
    # Named file pairs, never layer pairs, so admitting one harness cannot open
    # the edge for every other file in its layer.
    cross_layer = {(str(e.get('from')), str(e.get('to'))) for e in manifest.get('admitted_edges') or []}
    edges = {}
    for path in sorted(sources):
        if path not in owner:
            continue
        layer = by_id[owner[path]]
        for specifier in specs(sources[path]):
            if specifier.startswith('node:'):
                if layer.get('may_import_node') is not True:
                    problems.append(f'{path} imports the Node built-in {specifier} outside the tooling layers')
                continue
            if not specifier.startswith('.'):
                if specifier not in bare.get(path, set()):
                    problems.append(f'{path} imports bare specifier {specifier} that is not admitted for it')
                continue
            target = resolve(path, specifier)
            if target is None:
                problems.append(f'{path} imports {specifier} above the repository root')
                continue
            if target not in owner:
                problems.append(f'{path} imports {specifier}, which is outside the covered trees')
                continue
            edges.setdefault(path, set()).add(target)
            allowed = layer.get('may_import') or []
            if owner[target] != layer['id'] and owner[target] not in allowed:
                if (path, target) not in cross_layer:
                    problems.append(
                        f'{path} ({layer["id"]}) imports {target} ({owner[target]}), which {layer["id"]} may not import')
    problems += check_cycles(edges)
    return problems, edges


def check_cycles(edges):
    problems = []
    state = {}
    trail = []

    def visit(node):
        state[node] = 'open'
        trail.append(node)
        for target in sorted(edges.get(node) or ()):
            if state.get(target) == 'open':
                cycle = trail[trail.index(target):]
                # Rotate the cycle so it is named from its lexicographically first
                # member. Which node the walk enters from depends on unrelated
                # imports elsewhere in the tree, so without this the same illegal
                # graph would be reported under different rotations.
                pivot = min(range(len(cycle)), key=lambda index: cycle[index])
                cycle = cycle[pivot:] + cycle[:pivot]
                problems.append('import cycle: ' + ' -> '.join(cycle + [cycle[0]]))
            elif target not in state:
                visit(target)
        trail.pop()
        state[node] = 'done'

    for node in sorted(edges):
        if node not in state:
            visit(node)
    return problems


def check_document(manifest, sources, disk=None):
    problems, by_id, owner = check_manifest(manifest, sources, disk)
    if problems:
        return problems, by_id, owner, {}
    graph, edges = check_graph(manifest, by_id, owner, sources)
    return graph, by_id, owner, edges


def render(manifest, by_id, owner, edges):
    counts = {}
    for path in sorted(owner):
        counts[owner[path]] = counts.get(owner[path], 0) + 1
    lines = [
        '# Architecture boundaries',
        '',
        'Published by `tools/architecture.py` from `architecture/boundaries.json` and the resolved import '
        'graph. Every statement below is a fact read from this repository; edit the manifest or the code, '
        'never this file.',
        '',
        '## Layers',
        '',
        '| Layer | Files | May import | Node built-ins | Description |',
        '| --- | --- | --- | --- | --- |',
    ]
    for layer in manifest['layers']:
        allowed = ', '.join(layer['may_import']) or 'nothing'
        lines.append(
            f'| {layer["id"]} | {counts.get(layer["id"], 0)} | {allowed} | '
            f'{"permitted" if layer["may_import_node"] else "refused"} | {layer["description"]} |')
    lines += ['', '## Members', '']
    for layer in manifest['layers']:
        members = sorted(path for path in owner if owner[path] == layer['id'])
        lines.append(f'### {layer["id"]}')
        lines.append('')
        if not members:
            lines += ['No file is classified here yet.', '']
            continue
        for path in members:
            targets = ', '.join(sorted(edges.get(path) or ())) or 'none'
            lines.append(f'- `{path}` imports: {targets}')
        lines.append('')
    admitted = manifest.get('bare') or []
    lines += ['## Admitted bare specifiers', '']
    if not admitted:
        lines += ['No file may import an external package directly.', '']
    for entry in admitted:
        lines.append(f'- `{entry["specifier"]}` in {", ".join(f"`{p}`" for p in entry["files"])}: {entry["reason"]}')
    if admitted:
        lines.append('')
    edges_admitted = manifest.get('admitted_edges') or []
    lines += ['## Admitted cross-layer edges', '']
    if not edges_admitted:
        lines += ['No edge outside a layer\'s `may_import` is admitted.', '']
    for entry in edges_admitted:
        lines.append(f'- `{entry["from"]}` imports `{entry["to"]}`: {entry["reason"]}')
    if edges_admitted:
        lines.append('')
    lines += [
        '## Rules enforced here',
        '',
        '- Every file pattern a layer declares must resolve to at least one source on disk, so the '
        'manifest cannot keep naming a module that a later consolidation removed.',
        '- A `_planned` entry must not name a file that exists: if it does, that file is either an '
        'unclassified source or a claim about work that is already finished.',
        '- A file in a covered tree that belongs to no layer is a failure, so a new directory cannot be added silently.',
        '- A relative import must resolve inside a covered tree; the layering is closed, not advisory.',
        '- An edge is permitted only when the source layer lists the target layer in `may_import`.',
        '- Node built-ins are refused outside the tooling layers, so `core` and `domain` stay environment-neutral.',
        '- A bare specifier is permitted only for the file that declares it, with a stated reason.',
        '- An edge outside a layer\'s `may_import` is admitted only when both files are named individually, so a '
        'grant for one harness never opens the edge for its layer.',
        '- An import cycle is a failure: layering that loops cannot be compiled down or tested independently.',
        '',
        '## Limits',
        '',
        '- The check parses static `import`, re-export and literal dynamic `import()` forms. It does not evaluate '
        'computed module specifiers, so a path built at run time would escape the check; there are none today.',
        '- Layer membership is expressed by directory and file patterns, not by symbol, so a legal edge can still '
        'carry an unsuitable symbol.',
        '- This is a structural check inside one repository. It says nothing about runtime isolation, process '
        'boundaries or packaging, which remain unbuilt.',
        '',
    ]
    return '\n'.join(lines)


def read_sources(paths):
    return {path: (ROOT / path).read_text(encoding='utf-8') for path in paths}


def check_publication(manifest, by_id, owner, edges):
    if not PUBLICATION.is_file():
        return ['Missing docs/architecture-boundaries.md: run python tools/architecture.py --generate']
    if PUBLICATION.read_bytes() != render(manifest, by_id, owner, edges).encode('utf-8'):
        return ['docs/architecture-boundaries.md is stale: run python tools/architecture.py --generate']
    return []


def validate():
    manifest = load()
    sources = read_sources(files_on_disk(manifest))
    problems, by_id, owner, edges = check_document(manifest, sources)
    if not problems:
        problems += check_publication(manifest, by_id, owner, edges)
    if problems:
        print('architecture check failed:', file=sys.stderr)
        for problem in problems:
            print(f'  {problem}', file=sys.stderr)
        raise SystemExit(1)
    print(f'{len(by_id)} layers, {len(owner)} classified files, {sum(len(v) for v in edges.values())} edges; publication consistent')


def self_test():
    manifest = {
        'schema': 1,
        'layers': [
            {'id': 'core', 'description': 'core', 'files': ['core/*.mjs'], 'may_import': [],
             'may_import_node': False},
            {'id': 'domain', 'description': 'domain', 'files': ['lab/model.mjs', 'lab/scene.mjs'],
             'may_import': ['core'],
             'may_import_node': False},
            {'id': 'tooling', 'description': 'tooling', 'files': ['tools/*.mjs'],
             'may_import': ['core', 'domain'], 'may_import_node': True},
        ],
        'bare': [{'specifier': 'engine', 'files': ['lab/scene.mjs'], 'reason': 'stated'}],
        'admitted_edges': [],
        '_planned': {'note': 'planned', 'services': ['services/workspace.mjs']},
    }
    sources = {
        'core/bus.mjs': "import {expect} from './errors.mjs';\n",
        'core/errors.mjs': 'export const x=1;\n',
        'lab/model.mjs': "import {expect} from '../core/errors.mjs';\n",
        'lab/scene.mjs': "import {Model} from './model.mjs';\nimport {engine} from 'engine';\n",
        'tools/check.mjs': "import {readFileSync} from 'node:fs';\nimport {Model} from '../lab/model.mjs';\n",
    }
    # The fixture carries its own universe of existing files, so no case below depends
    # on what happens to be in the working tree when --self-test runs.
    disk = set(sources)
    problems, by_id, owner, edges = check_document(manifest, sources, disk)
    if problems:
        raise ArchitectureError(f'fixture is not valid: {problems}')
    cases = []

    def case(name, mutate, needle, extra=()):
        import copy
        item = copy.deepcopy(manifest)
        texts = dict(sources)
        if mutate:
            mutate(item, texts)
        found = ' | '.join(check_document(item, texts, disk | set(extra))[0])
        if needle not in found:
            raise ArchitectureError(f'{name}: expected {needle!r}, got {found or "no problems"}')
        cases.append(name)

    def layer(ident):
        return lambda m, t: next(item for item in m['layers'] if item['id'] == ident)

    case('unclassified file', lambda m, t: t.__setitem__('lab/extra.mjs', 'export const y=2;\n'), 'belongs to no layer')
    case('duplicate ownership', lambda m, t: layer('domain')(m, t)['files'].append('core/*.mjs'), 'belongs to layers')
    case('unknown allowed layer', lambda m, t: layer('domain')(m, t)['may_import'].append('ghost'), 'unknown layer')
    case('self import', lambda m, t: layer('domain')(m, t)['may_import'].append('domain'), 'names itself')
    case('bad layer id', lambda m, t: layer('core')(m, t).__setitem__('id', 'Core Layer'), 'kebab-case')
    case('duplicate layer', lambda m, t: layer('domain')(m, t).__setitem__('id', 'core'), 'duplicate layer')
    case('unnamed pattern', lambda m, t: layer('core')(m, t)['files'].append('core'), 'must look like dir/*.mjs')
    case('forbidden edge', lambda m, t: t.__setitem__('lab/scene.mjs', "import {x} from '../tools/check.mjs';\n"),
         'may not import')
    case('node builtin outside tooling',
         lambda m, t: t.__setitem__('core/bus.mjs', "import {readFileSync} from 'node:fs';\n"), 'outside the tooling layers')
    case('unadmitted bare specifier',
         lambda m, t: t.__setitem__('lab/model.mjs', "import {engine} from 'engine';\n"), 'not admitted for it')
    case('import above root',
         lambda m, t: t.__setitem__('core/bus.mjs', "import {x} from '../../../escape.mjs';\n"), 'above the repository root')
    case('import outside trees',
         lambda m, t: t.__setitem__('core/bus.mjs', "import {x} from '../node_modules/x/index.mjs';\n"),
         'outside the covered trees')
    case('import cycle',
         lambda m, t: (t.__setitem__('core/errors.mjs', "import {b} from './bus.mjs';\nexport const x=1;\n")),
         'import cycle')
    case('missing description', lambda m, t: layer('core')(m, t).__setitem__('description', ''), 'no description')
    case('non-boolean node flag', lambda m, t: layer('core')(m, t).__setitem__('may_import_node', 'no'),
         'boolean')
    case('bare without reason', lambda m, t: m['bare'][0].__setitem__('reason', ''), 'no reason')
    case('bare for unknown file', lambda m, t: m['bare'][0]['files'].append('lab/missing.mjs'), 'unknown file')
    case('admitted edge without reason',
         lambda m, t: m.__setitem__('admitted_edges',
                                    [{'from': 'lab/scene.mjs', 'to': 'tools/check.mjs', 'reason': ''}]),
         'has no reason')
    case('admitted edge for uncovered file',
         lambda m, t: m.__setitem__('admitted_edges',
                                    [{'from': 'lab/ghost.mjs', 'to': 'tools/check.mjs', 'reason': 'stated'}]),
         'is not a covered file')

    # Existence of what the manifest names. Without these, a layer can keep a pattern
    # for a file the tree no longer has, and a `_planned` entry can be satisfied by a
    # file that already exists, which is how four phantom frontend modules survived.
    case('layer wildcard with no file behind it',
         lambda m, t: layer('core')(m, t).__setitem__('files', ['ghost/*.mjs']), 'matches no file on disk')
    case('declared file absent from disk',
         lambda m, t: layer('domain')(m, t)['files'].append('lab/ghost.mjs'), 'does not exist on disk')
    case('planned entry that exists on disk', None, 'exists on disk; declare it in a layer', ('services/workspace.mjs',))
    case('planned entry also declared by a layer',
         lambda m, t: layer('tooling')(m, t)['files'].append('services/workspace.mjs'), 'is also declared by layer')
    case('planned entry under the wrong directory',
         lambda m, t: m['_planned'].__setitem__('core', ['services/other.mjs']), 'is listed under _planned')
    case('planned entry that is a wildcard',
         lambda m, t: m['_planned']['services'].append('services/*.mjs'), 'must name one concrete dir/name.mjs file')
    case('planned section that is not a mapping',
         lambda m, t: m.__setitem__('_planned', ['services/workspace.mjs']), 'must be a mapping of directory')

    # An admission must name both files: granting one pair cannot open the edge
    # for every other file in the source layer.
    escaped = dict(sources, **{'lab/scene.mjs': "import {x} from '../tools/check.mjs';\n"})
    granted = json.loads(json.dumps(manifest))
    granted['admitted_edges'] = [{'from': 'lab/scene.mjs', 'to': 'tools/check.mjs', 'reason': 'stated'}]
    found = ' | '.join(check_document(granted, escaped, disk)[0])
    if 'may not import' in found:
        raise ArchitectureError(f'named edge was still refused: {found}')
    shifted = json.loads(json.dumps(granted))
    shifted['admitted_edges'][0]['from'] = 'lab/model.mjs'
    found = ' | '.join(check_document(shifted, escaped, disk)[0])
    if 'may not import' not in found:
        raise ArchitectureError('admission opened the edge for another file')
    cases.append('cross-layer admission is per file pair')

    # The extractor must not invent an edge out of prose, and must not lose one because
    # prose sits next to it. Both halves are checked: the first is the false positive that
    # made tools/run-tests.mjs report a tests/ import, the second is the reason the fix is
    # comment-line suppression rather than a looser pattern.
    guards = []
    quoted = dict(sources, **{'core/bus.mjs':
        '//   node --input-type=module -e "import(\'../node_modules/x/index.mjs\')"\n'
        'export const y=1;\n'})
    found = ' | '.join(check_document(manifest, quoted, disk)[0])
    if 'outside the covered trees' in found:
        raise ArchitectureError(f'a comment became an import edge: {found}')
    guards.append('comment-only mention of an uncovered path is not an edge')
    beside = dict(sources, **{'core/bus.mjs':
        "// mentioned above\nimport {x} from '../node_modules/x/index.mjs';\n"})
    found = ' | '.join(check_document(manifest, beside, disk)[0])
    if 'outside the covered trees' not in found:
        raise ArchitectureError(f'a live import beside a comment went undetected: {found}')
    guards.append('the same specifier on a live line is still an edge')
    # A block comment that opened at the start of a line must suppress its body and release
    # at the closer, so code after `*/` on a later line is still read.
    blocked = dict(sources, **{'core/bus.mjs':
        '/*\nimport {x} from \'../node_modules/x/index.mjs\';\n*/\n'
        "import './errors.mjs';\nexport const y=1;\n"})
    found = ' | '.join(check_document(manifest, blocked, disk)[0])
    if 'outside the covered trees' in found:
        raise ArchitectureError(f'a block comment became an import edge: {found}')
    blocked_live = dict(sources, **{'core/bus.mjs':
        '/*\nheader\n*/\nimport {x} from \'../node_modules/x/index.mjs\';\n'})
    found = ' | '.join(check_document(manifest, blocked_live, disk)[0])
    if 'outside the covered trees' not in found:
        raise ArchitectureError(f'a live import after a block comment went undetected: {found}')
    guards.append('a block comment suppresses its body and releases at the closer')
    # The remaining two guards are the same false-positive class reaching live code: an import form
    # quoted as *data* on a line that carries a statement, and a real specifier whose statement is
    # split across lines. The first must not become an edge; the second must stay one, because the
    # suppression scans only the enclosing line up to the match.
    quoted_data = dict(sources, **{'core/bus.mjs':
        "export const y=1;\nconst probe=\"await import('../node_modules/x/index.mjs')\";\n"})
    found = ' | '.join(check_document(manifest, quoted_data, disk)[0])
    if 'outside the covered trees' in found:
        raise ArchitectureError(f'an import form quoted as data became an import edge: {found}')
    live_dynamic = dict(sources, **{'core/bus.mjs':
        "export const y=1;\nconst load=async()=>await import('../node_modules/x/index.mjs');\n"})
    found = ' | '.join(check_document(manifest, live_dynamic, disk)[0])
    if 'outside the covered trees' not in found:
        raise ArchitectureError(f'a live dynamic import went undetected: {found}')
    guards.append('an import form quoted as data is not an edge; the same call live is')
    wrapped = dict(sources, **{'core/bus.mjs':
        "import {\n  Model,\n} from '../node_modules/x/index.mjs';\nexport const y=1;\n"})
    found = ' | '.join(check_document(manifest, wrapped, disk)[0])
    if 'outside the covered trees' not in found:
        raise ArchitectureError(f'a multi-line import statement went undetected: {found}')
    guards.append('an import statement split across lines is still one edge')
    print(f'{len(cases)} negative cases rejected')
    print(f'{len(guards)} positive guards held')


def main(arguments):
    if '--generate' in arguments:
        manifest = load()
        sources = read_sources(files_on_disk(manifest))
        problems, by_id, owner, edges = check_document(manifest, sources)
        if problems:
            for problem in problems:
                print(f'  {problem}', file=sys.stderr)
            raise ArchitectureError('refusing to publish an invalid graph')
        PUBLICATION.parent.mkdir(parents=True, exist_ok=True)
        PUBLICATION.write_bytes(render(manifest, by_id, owner, edges).encode('utf-8'))
        print('published docs/architecture-boundaries.md')
        return
    if '--self-test' in arguments:
        self_test()
        return
    if '--scope-report' in arguments:
        manifest = load()
        print(json.dumps(scope_report(manifest), indent=1, sort_keys=False))
        return
    validate()


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except (ArchitectureError, FileNotFoundError, json.JSONDecodeError) as error:
        print(f'architecture: {error}', file=sys.stderr)
        sys.exit(1)
