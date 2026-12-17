# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""The foundation manifest pins bytes; this proves which tree those bytes came from.

`manifest.json` is not an inventory of this repository. It declares
`scope: HISTORICAL_SNAPSHOT` and records SHA-256 digests for 34 files as they were
at `source_commit` (a37c20c5, the commit that established the Studio foundation).
The header naming that scope was added two commits later, by 9a8dabb, which also
pinned the record as it stood at the snapshot through `source_manifest_blob`.

That distinction is the whole point. Validating a historical snapshot against HEAD
is the wrong baseline: three of the 34 pinned paths -- `src/app.mjs`,
`src/domain.mjs`, `src/style.css` -- are absent at HEAD because 122205d0 retired
that frontend afterwards. Their absence is evidence of the retirement, not of a
broken pin. An independent audit compared the pins with HEAD, found those three
paths missing and concluded the manifest was corrupt. Every one of the 34 digests
matches the tree at the commit the manifest actually names.

So this tool takes the baseline from the declared scope and refuses to guess it:

  * `HISTORICAL_SNAPSHOT` compares every pin with the tree at `source_commit`
  * `CURRENT_TREE` compares every pin with the tree at HEAD

A scope outside that map, or absent, is a failure, so changing what the pins are
measured against has to be a deliberate edit here rather than a silent one. Each
manifest is refused when it is internally inconsistent as well:

  * a pin whose digest does not match the committed bytes at the baseline
  * a pin naming a path that is not present at the baseline
  * a HISTORICAL_SNAPSHOT whose `source_manifest_blob` is not the blob of this file
    at `source_commit`, or whose pin map no longer matches the map inside that blob
    (that is what stops the record from being quietly regenerated against HEAD)
  * a CURRENT_TREE manifest that still names a `source_commit`, which would make the
    baseline it is checked against ambiguous
  * a malformed digest, an escaping path, or an empty pin map

Raw object bytes are read with `git cat-file`, never through the working tree, so no
clean or smudge filter -- including git-lfs -- can alter what gets hashed.

What this gate deliberately does not claim: it never says the manifest is complete.
A passing run proves 34 digests at one commit and nothing else, and it is silent
about the current tree. Coverage of today's shipped runtime files is a separate
concern, checked by a separate artifact: point `--manifest` at a CURRENT_TREE
manifest and this same tool validates it against HEAD. This repository does not
carry such a manifest, and this gate does not pretend that one is there.

Usage:
  python tools/manifest_pins.py                  validate manifest.json
  python tools/manifest_pins.py --manifest PATH  validate a different integrity manifest
  python tools/manifest_pins.py --self-test      prove the checks reject defects
"""
import copy
import hashlib
import json
import os
import pathlib
import re
import shutil
import stat
import subprocess
import sys
import tempfile

DEFAULT_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(os.environ.get('ZARC_STUDIO_MANIFEST_ROOT') or DEFAULT_ROOT).resolve()

MANIFEST = 'manifest.json'
HISTORICAL = 'HISTORICAL_SNAPSHOT'
CURRENT = 'CURRENT_TREE'
# The only scopes this repository recognises, each mapped to the git ref its pins
# are compared with. A scope outside this map is refused, so a change of intent
# cannot silently move the baseline: adding a baseline means editing this map.
SCOPE_BASELINE = {
    HISTORICAL: 'source_commit',
    CURRENT: 'HEAD',
}

SHA256 = re.compile(r'^[0-9a-f]{64}$')
COMMIT = re.compile(r'^[0-9a-f]{40}$')


class ManifestPinError(Exception):
    pass


def git(root, *args):
    """Run git in `root` and return (returncode, stdout bytes) without raising."""
    result = subprocess.run(['git', '-C', str(root), *args], capture_output=True)
    return result.returncode, result.stdout


def blob_id_at(root, ref, path):
    """The git blob id of `path` at `ref`, or None when that path is not in that tree."""
    code, out = git(root, 'rev-parse', '--verify', '-q', f'{ref}:{path}')
    return out.decode('utf-8', 'replace').strip() if code == 0 else None


def blob_at(root, ref, path):
    """The exact bytes committed at `ref` for `path`, or None when absent.

    Reading the object rather than the checkout is what keeps this honest: a
    filter, a dirty working tree or a different platform cannot change the digest
    of a commit.
    """
    blob = blob_id_at(root, ref, path)
    if blob is None:
        return None
    code, data = git(root, 'cat-file', 'blob', blob)
    return None if code else data


def tree_at(root, ref):
    """path -> blob id for every file in the tree at `ref`, from one git call."""
    code, out = git(root, 'ls-tree', '-r', '-z', ref)
    if code:
        return {}
    entries = {}
    for record in out.split(b'\0'):
        if not record:
            continue
        meta, _, path = record.partition(b'\t')
        fields = meta.split()
        if len(fields) >= 3 and fields[1] == b'blob':
            entries[path.decode('utf-8', 'replace')] = fields[2].decode('ascii')
    return entries


def batch_blobs(root, blobs):
    """Bytes for each blob id in one `git cat-file --batch` round trip.

    The whole pin set is read this way rather than one process per file: an
    integrity record is a single fact about one commit, and reading it should cost
    two git calls instead of sixty-eight.
    """
    wanted = list(dict.fromkeys(blobs))
    if not wanted:
        return {}
    result = subprocess.run(['git', '-C', str(root), 'cat-file', '--batch'],
                            input=b'\n'.join(b.encode('ascii') for b in wanted) + b'\n', capture_output=True)
    out = result.stdout
    data = {}
    if result.returncode:
        return data
    pointer = 0
    for blob in wanted:
        end = out.find(b'\n', pointer)
        if end < 0:
            return {}
        header = out[pointer:end].split()
        pointer = end + 1
        if len(header) >= 2 and header[1] == b'missing':
            data[blob] = None
            continue
        if len(header) < 3:
            return {}
        size = int(header[2])
        data[blob] = out[pointer:pointer + size]
        pointer += size + 1
    return data


def paths_at(root, ref):
    return set(tree_at(root, ref))


def resolve_baseline(root, document):
    """Return (ref, label, problems) for the tree the declared scope points at."""
    scope = document.get('scope')
    if scope not in SCOPE_BASELINE:
        allowed = ' or '.join(f'"{value}"' for value in SCOPE_BASELINE)
        return None, None, [f'scope {scope!r} is not one of {allowed}; '
                            'refusing to guess which tree the pins must be compared with']
    declared = SCOPE_BASELINE[scope]
    if declared == 'HEAD':
        return 'HEAD', 'HEAD (current tree)', []
    commit = str(document.get(declared) or '')
    if not COMMIT.match(commit):
        return None, None, [f'{scope} needs {declared} as a 40-hex commit id, got {commit!r}']
    code, _ = git(root, 'rev-parse', '--verify', '-q', f'{commit}^{{commit}}')
    if code:
        return None, None, [f'{declared} {commit[:12]} does not resolve to a commit in this repository']
    return commit, f'{commit[:12]} ({declared})', []


def check_path_shape(path):
    if not isinstance(path, str) or not path.strip():
        return 'pin path is empty'
    parts = path.split('/')
    if path.startswith('/') or '..' in parts or '.' in parts or path != path.strip():
        return f'pin path {path!r} is not a repository-relative path'
    if '\\' in path or os.path.isabs(path):
        return f'pin path {path!r} is not in POSIX form'
    return None


def check(root, document, manifest=MANIFEST):
    """Every way an integrity record can lie about the tree it describes."""
    problems = []
    if not isinstance(document, dict):
        return [f'{manifest} is not a JSON object']
    ref, label, resolved = resolve_baseline(root, document)
    problems += resolved
    scope = document.get('scope')

    files = document.get('files')
    if not isinstance(files, dict) or not files:
        return problems + [f'{manifest} needs a non-empty files map of path to sha256']
    tree = tree_at(root, ref) if ref is not None else {}
    blobs = batch_blobs(root, [tree[path] for path in files if path in tree])
    for path in sorted(files):
        shape = check_path_shape(path)
        if shape:
            problems.append(shape)
        digest = files[path]
        if not isinstance(digest, str) or not SHA256.match(digest):
            problems.append(f'{path}: pin {digest!r} is not 64 lower-case hex digits')
        elif ref is None:
            continue
        else:
            data = blobs.get(tree[path]) if path in tree else None
            if data is None:
                problems.append(f'{path} is not present at {label}; the baseline a scope names is '
                                'the only place its pins have to exist')
            elif hashlib.sha256(data).hexdigest() != digest:
                problems.append(f'{path}: digest {digest[:12]}... does not match the bytes committed '
                                f'at {label} (found {hashlib.sha256(data).hexdigest()[:12]}...)')

    if scope == HISTORICAL and ref is not None:
        recorded = str(document.get('source_manifest_blob') or '')
        actual = tree.get(manifest)
        if not COMMIT.match(recorded):
            problems.append(f'{HISTORICAL} needs source_manifest_blob as a 40-hex git blob id, got {recorded!r}')
        if actual is None:
            problems.append(f'{manifest} is not present at {ref[:12]}, so its recorded blob cannot be verified')
        elif COMMIT.match(recorded) and actual != recorded:
            problems.append(f'source_manifest_blob {recorded[:12]}... is not {manifest} at {ref[:12]} '
                            f'(that commit holds {actual[:12]}...); the header no longer describes the '
                            'snapshot it claims to pin')
        if COMMIT.match(recorded):
            # The recorded blob is the authority on what was pinned, so this comparison
            # holds even when the document under review is not that same file at that
            # same path -- which is what a tampering test needs to be able to show.
            stored = batch_blobs(root, [recorded]).get(recorded)
            if stored is None:
                problems.append(f'source_manifest_blob {recorded[:12]}... is not an object in this repository')
            else:
                try:
                    original = json.loads(stored.decode('utf-8'))
                except (UnicodeDecodeError, json.JSONDecodeError):
                    problems.append(f'source_manifest_blob {recorded[:12]}... is not readable JSON, so the '
                                    'pin map it holds cannot be compared with the one under review')
                else:
                    if original.get('files') != files:
                        problems.append('the pin map no longer matches the map inside source_manifest_blob; '
                                        'publish a separate CURRENT_TREE manifest rather than regenerating this '
                                        'historical record against HEAD')
    if scope == CURRENT:
        for field in ('source_commit', 'source_manifest_blob'):
            if document.get(field):
                problems.append(f'a {CURRENT} manifest must not name {field}: it pins the tree at HEAD, '
                                f'and {field} belongs to {HISTORICAL}')
    return problems


def coverage(root, document, manifest=MANIFEST):
    """Facts about what the record covers, so no reader has to infer them."""
    files = document.get('files') or {}
    head = paths_at(root, 'HEAD')
    present = sorted(path for path in files if path in head)
    absent = sorted(path for path in files if path not in head)
    return {
        'manifest': manifest,
        'scope': document.get('scope'),
        'pins': len(files),
        'label': resolve_baseline(root, document)[1],
        'head_total': len(head),
        'at_head': len(present),
        'absent': absent,
        'uncovered': len(head) - len(present),
        'record': str(document.get('source_manifest_blob') or '') or None,
    }


def render(facts):
    historical = facts['scope'] == HISTORICAL
    lines = [f"{facts['manifest']}: {facts['scope']} -- {facts['pins']} digests compared with "
             f"{facts['label']}, all {facts['pins']} match"]
    if historical and facts['record']:
        lines.append(f"  record identity: {facts['manifest']} at that commit is blob "
                     f"{facts['record'][:12]}, matching source_manifest_blob, and holds this same pin map")
    lines.append(f"  coverage: {facts['pins']} pins, of which {facts['at_head']} are still in the tree at "
                 f"HEAD; the other {facts['uncovered']} of {facts['head_total']} HEAD paths are not "
                 'described by this manifest at all')
    if facts['absent']:
        named = ', '.join(facts['absent'])
        qualifier = ('expected: they were retired after the snapshot was taken, which is a fact about HEAD, '
                     'not a defect in the record') if historical else 'unexpected for a current-tree record'
        lines.append(f"  named but absent at HEAD: {len(facts['absent'])} ({named}) -- {qualifier}")
    lines.append('  proven by this run: nothing except the digests above. Completeness of the pin set, '
                 'the behaviour of the current tree and the trustworthiness of HEAD are not asserted here.')
    return lines


def load(path):
    if not path.is_file():
        raise ManifestPinError(f'missing {path}')
    return json.loads(path.read_text(encoding='utf-8'))


def validate(root, manifest_path):
    try:
        relative = manifest_path.resolve().relative_to(root).as_posix()
    except ValueError:
        raise ManifestPinError(f'{manifest_path} is outside {root}; the gate reads pins by repository path')
    document = load(manifest_path)
    problems = check(root, document, relative)
    if problems:
        print(f'{relative} integrity check failed:', file=sys.stderr)
        for problem in problems:
            print(f'  {problem}', file=sys.stderr)
        raise SystemExit(1)
    for line in render(coverage(root, document, relative)):
        print(line)


def write_file(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data if isinstance(data, bytes) else data.encode('utf-8'))


def dispose(path):
    """Delete a fixture repository, clearing the read-only bits git leaves behind."""
    for entry in sorted(path.rglob('*'), key=lambda item: len(item.parts), reverse=True):
        try:
            entry.chmod(stat.S_IWRITE | (0 if entry.is_file() else stat.S_IEXEC))
        except OSError:
            pass
    shutil.rmtree(path, ignore_errors=False)


def self_test():
    root = pathlib.Path(tempfile.mkdtemp(prefix='zarc-manifest-pins-'))
    try:
        rejected, accepted = fixture_cases(root)
    finally:
        try:
            dispose(root)
        except OSError as error:
            # A leftover temporary directory is untidy, never a verdict: the checks
            # above have already passed or failed on their own evidence.
            print(f'warning: could not remove {root}: {error}', file=sys.stderr)
    print(f'{rejected} negative cases rejected, {accepted} valid records accepted')


def fixture_cases(root):
    """Build a throwaway repository shaped like this one and break the record in it.

    The fixture mirrors the real history: a snapshot commit whose `manifest.json`
    carries only pins, a later rewrite that adds the scope header pointing at that
    snapshot, then a commit retiring one pinned file. Without the deletion there is
    nothing to prove: the audit's error only becomes visible when the baseline and
    HEAD disagree.
    """
    cases = []
    valid = []

    def run(*args):
        code, out = git(root, *args)
        if code:
            raise ManifestPinError(f'fixture git {" ".join(args)} failed: {out.decode("utf-8", "replace")}')

    def commit(message):
        run('add', '-A')
        run('-c', 'commit.gpgsign=false', '-c', 'user.name=gate', '-c', 'user.email=gate@example.invalid',
            'commit', '-q', '-m', message)

    def digest_at(ref, path):
        return hashlib.sha256(blob_at(root, ref, path)).hexdigest()

    def rejects(name, document, needle):
        found = ' | '.join(check(root, document, MANIFEST))
        if needle not in found:
            raise ManifestPinError(f'{name}: expected {needle!r}, got {found or "no problems"}')
        cases.append(name)

    def accepts(name, document):
        problems = check(root, document, MANIFEST)
        if problems:
            raise ManifestPinError(f'{name}: expected acceptance, got {problems}')
        cases.append(name)
        valid.append(name)

    run('init', '-q')
    files = {'README.md': 'foundation\n',
             'docs/vision.md': 'vision\n',
             'src/app.mjs': 'export const app = 1;\n'}
    for path, text in files.items():
        write_file(root / path, text)
    # The snapshot manifest is header-less, exactly as a37c20c5 holds it: the pins
    # exist before anything declares which tree they describe.
    snapshot_manifest = {'status': 'DRAFT_UNSIGNED', 'version': '0.1.0-draft',
                         'files': {path: hashlib.sha256(text.encode('utf-8')).hexdigest()
                                   for path, text in files.items()}}
    write_file(root / MANIFEST, json.dumps(snapshot_manifest, indent=2) + '\n')
    commit('Establish snapshot')
    snapshot = git(root, 'rev-parse', 'HEAD')[1].decode().strip()
    record = blob_id_at(root, snapshot, MANIFEST)

    # Label the record after the fact, without touching a single pin.
    historical = {'scope': HISTORICAL, 'source_commit': snapshot, 'source_manifest_blob': record,
                  'status': 'DRAFT_UNSIGNED', 'version': '0.1.0-draft',
                  'files': dict(snapshot_manifest['files'])}
    write_file(root / MANIFEST, json.dumps(historical, indent=2) + '\n')
    commit('Label historical manifest')

    # Retire one pinned file, as 122205d0 did here.
    (root / 'src/app.mjs').unlink()
    commit('Retire previous frontend')
    # And drift another one, so a CURRENT_TREE record has a stale value to catch.
    write_file(root / 'README.md', 'foundation, rewritten\n')
    commit('Revise README')
    head = git(root, 'rev-parse', 'HEAD')[1].decode().strip()
    if blob_id_at(root, snapshot, MANIFEST) != record:
        raise ManifestPinError('fixture history no longer mirrors the repository shape')
    if {path: digest_at(snapshot, path) for path in files} != snapshot_manifest['files']:
        raise ManifestPinError('fixture pins do not describe the committed blobs')
    # Every rejection below depends on HEAD disagreeing with the snapshot. Assert the
    # drift first, so a fixture that quietly stopped retiring or revising anything
    # would turn the self-test into a test of nothing at all.
    if blob_id_at(root, head, MANIFEST) == record:
        raise ManifestPinError('fixture never labelled the record after the snapshot')
    if 'src/app.mjs' in paths_at(root, 'HEAD'):
        raise ManifestPinError('fixture never retired a pinned path')
    if digest_at(head, 'README.md') == digest_at(snapshot, 'README.md'):
        raise ManifestPinError('fixture README never drifted, so a stale current-tree pin would pass')

    accepts('historical record accepted at its own baseline', historical)

    tampered = copy.deepcopy(historical)
    tampered['files']['README.md'] = '0' * 64
    rejects('tampered digest', tampered, 'does not match the bytes committed at')

    escaping = copy.deepcopy(historical)
    escaping['files']['../outside.md'] = escaping['files'].pop('README.md')
    rejects('path escaping the repository', escaping, 'repository-relative path')

    ghost = copy.deepcopy(historical)
    ghost['files']['docs/never-committed.md'] = '1' * 64
    rejects('path absent at source_commit', ghost, 'is not present at')

    malformed = copy.deepcopy(historical)
    malformed['files']['README.md'] = 'zz' * 32
    rejects('malformed digest', malformed, 'not 64 lower-case hex digits')

    unknown = copy.deepcopy(historical)
    unknown['scope'] = 'SNAPSHOT_OF_STUFF'
    rejects('unknown scope', unknown, 'is not one of')

    unlabelled = copy.deepcopy(historical)
    del unlabelled['scope']
    rejects('missing scope', unlabelled, 'is not one of')

    # The audit's mistake, reproduced: same pins, baseline moved to HEAD, and the
    # retired path plus the drifted README become failures.
    moved = copy.deepcopy(historical)
    moved['scope'] = CURRENT
    rejects('scope silently moved to HEAD', moved, 'is not present at HEAD')

    orphan = copy.deepcopy(historical)
    del orphan['source_commit']
    rejects('historical scope without source_commit', orphan, 'needs source_commit')

    unreachable = copy.deepcopy(historical)
    unreachable['source_commit'] = 'f' * 40
    rejects('source_commit that is not a commit', unreachable, 'does not resolve to a commit')

    swapped = copy.deepcopy(historical)
    swapped['source_manifest_blob'] = '2' * 40
    rejects('source_manifest_blob that is not an object', swapped, 'is not an object in this repository')

    hijacked = copy.deepcopy(historical)
    hijacked['source_manifest_blob'] = blob_id_at(root, snapshot, 'README.md')
    rejects('source_manifest_blob pointing at another file', hijacked, 'is not readable JSON')

    regenerated = copy.deepcopy(historical)
    regenerated['files']['docs/vision.md'] = '0' * 64
    rejects('pin map edited away from its record', regenerated, 'no longer matches the map inside')

    empty = copy.deepcopy(historical)
    empty['files'] = {}
    rejects('empty pin map', empty, 'non-empty files map')

    current = {'scope': CURRENT,
               'files': {'README.md': digest_at(head, 'README.md'),
                         'docs/vision.md': digest_at(head, 'docs/vision.md'),
                         MANIFEST: digest_at(head, MANIFEST)}}
    accepts('current-tree record accepted against HEAD', current)

    drifted = copy.deepcopy(current)
    drifted['files']['README.md'] = digest_at(snapshot, 'README.md')
    rejects('current-tree digest left behind by a later commit', drifted, 'does not match the bytes committed at HEAD')

    ambiguous = copy.deepcopy(current)
    ambiguous['source_commit'] = snapshot
    rejects('current-tree manifest still naming a commit', ambiguous, 'must not name source_commit')

    retired_now = {'scope': CURRENT, 'files': {'src/app.mjs': digest_at(snapshot, 'src/app.mjs')}}
    rejects('retired path asserted as current', retired_now, 'is not present at HEAD')

    return len(cases) - len(valid), len(valid)


def main(arguments):
    if '--self-test' in arguments:
        self_test()
        return
    path = ROOT / MANIFEST
    if '--manifest' in arguments:
        index = arguments.index('--manifest')
        if index + 1 >= len(arguments):
            raise ManifestPinError('--manifest needs the integrity record to check')
        path = pathlib.Path(arguments[index + 1])
    validate(ROOT, path)


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except ManifestPinError as error:
        print(f'manifest-pins: {error}', file=sys.stderr)
        sys.exit(1)
    except (FileNotFoundError, json.JSONDecodeError) as error:
        print(f'manifest-pins: {error}', file=sys.stderr)
        sys.exit(1)
