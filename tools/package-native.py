#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Native packaging candidate. No downloads or publishing.

Unsigned candidates are labelled -unsigned and carry no signature sidecar.
With --signing-key, the built candidate is additionally signed with a locally
generated Ed25519 key (owner decision 2026-12-17 item 4):
tools/release-candidate-signing.mjs writes a detached <artifact>.sig record
binding the exact artifact digest. The signed path keeps the -unsigned
platform filename (platform signing stays NOT_SIGNED) but is clearly
distinguished by the presence of the .sig sidecar and the signing receipt; the
verification round trip is
`node tools/release-candidate-signing.mjs verify-artifact`. Keys are
per-environment and are never committed; signing establishes local integrity
and authorship only.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import plistlib
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
APP_PATHS = ('index.html', 'package.json', 'package-lock.json', 'LICENSE', 'desktop', 'core', 'lab', 'requirements', 'studio', 'diagnostics', 'runtime', 'services', 'ui', 'docs/requirements.md', 'docs/licences.md')
TARGETS = {'windows-x64': ('win32', 'x64'), 'linux-x64': ('linux', 'x64'), 'linux-arm64': ('linux', 'arm64'), 'macos-x64': ('darwin', 'x64'), 'macos-arm64': ('darwin', 'arm64')}


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def run(*args, cwd=None, env=None):
    subprocess.run(args, cwd=cwd, env=env, check=True)


def command(name):
    result = shutil.which(name)
    if not result:
        raise RuntimeError(f'Required operator-installed tool unavailable: {name}')
    return result


def archive_path(name):
    if not name or '\\' in name or ':' in name or name.startswith('/'):
        raise ValueError('Unsafe archive path')
    pieces = name.rstrip('/').split('/')
    if any(p in ('', '.', '..') for p in pieces):
        raise ValueError('Unsafe archive path')
    return PurePosixPath(*pieces)


def inside_link(path, target):
    if not target or target.startswith('/') or '\\' in target or ':' in target:
        raise ValueError('Unsafe archive link')
    stack = list(path.parent.parts)
    for piece in target.split('/'):
        if piece in ('', '.'):
            continue
        if piece == '..':
            if not stack:
                raise ValueError('Archive link escapes root')
            stack.pop()
        else:
            stack.append(piece)
    if not stack:
        raise ValueError('Archive link resolves to root')
    return PurePosixPath(*stack)


def extract(archive, root, *, symlinks=False):
    """Extract to a new private root; links only after every regular file."""
    root.mkdir()
    seen = set()
    links = []
    with zipfile.ZipFile(archive) as source:
        for entry in source.infolist():
            rel = archive_path(entry.filename)
            if rel in seen:
                raise ValueError('Duplicate archive entry')
            seen.add(rel)
            destination = root.joinpath(*rel.parts)
            mode = entry.external_attr >> 16
            kind = stat.S_IFMT(mode)
            if kind == stat.S_IFLNK:
                if not symlinks or entry.file_size > 4096:
                    raise ValueError('Archive link refused')
                target = source.read(entry).decode('utf-8')
                inside_link(rel, target)
                links.append((destination, target))
                continue
            if kind not in (0, stat.S_IFREG, stat.S_IFDIR):
                raise ValueError('Unsupported archive entry')
            if entry.is_dir():
                destination.mkdir(parents=True, exist_ok=True)
            else:
                destination.parent.mkdir(parents=True, exist_ok=True)
                with source.open(entry) as inp, destination.open('xb') as out:
                    shutil.copyfileobj(inp, out)
                destination.chmod(0o755 if mode & 0o111 else 0o644)
    for destination, target in links:
        if destination.parent.resolve() != destination.parent.absolute():
            raise ValueError('Archive link parent traverses another link')
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.symlink_to(target)
    for destination, _ in links:
        resolved = destination.resolve(strict=True)
        if not resolved.is_relative_to(root.resolve()):
            raise ValueError('Archive link escapes root')


def validate_admission_file(path, policy, runtime_zip, runtime_sha, target):
    """Use the reviewed revision's existing licence admission validator."""
    with path.open('rb') as stream:
        raw = stream.read(32769)
    if len(raw) > 32768:
        raise ValueError('Binary admission exceeds size limit')
    record = json.loads(raw)
    script = """import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
const {validateBinaryAdmission}=await import(pathToFileURL(process.argv[1]).href);
const result=validateBinaryAdmission(JSON.parse(readFileSync(0,'utf8')));
if(!result.ok){console.error(result.problems.join('; '));process.exitCode=1;}
"""
    subprocess.run([command('node'), '--input-type=module', '-e', script, str(policy)],
                   input=raw, check=True)
    platform, arch = TARGETS[target]
    filename = f"electron-v{record['version']}-{platform}-{arch}.zip"
    expected_source = f"https://github.com/electron/electron/releases/download/v{record['version']}/{filename}"
    if (record['package'], record['platform'], record['arch'], record['sha256'], record['source']) != (
            'electron', platform, arch, runtime_sha, expected_source) or runtime_zip.name != filename:
        raise ValueError('Binary admission does not match the selected Electron archive')
    return record


def retain_runtime_notices(runtime, resource, record):
    """Bind every declared notice to exact extracted bytes and preserve in bundle."""
    notices = record['notices']
    names = {notice['name'] for notice in notices}
    if not {'LICENSE', 'LICENSES.chromium.html'}.issubset(names):
        raise ValueError('Electron and Chromium licence notices must both be declared')
    destination = resource / 'zarc-runtime-notices'
    matched = []
    for notice in notices:
        candidates = [p for p in runtime.rglob(notice['name']) if p.is_file() and not p.is_symlink()]
        if len(candidates) != 1 or digest(candidates[0]) != notice['sha256']:
            raise ValueError('Missing, ambiguous or changed runtime notice: ' + notice['name'])
        matched.append((notice['name'], candidates[0]))
    destination.mkdir()
    for name, source in matched:
        shutil.copyfile(source, destination / name)
    return [{'path': 'zarc-runtime-notices/' + name, 'sha256': digest(destination / name)}
            for name, _ in sorted(matched)]


def tree_fingerprint(root):
    """Deterministic staged payload identity, not proof of executable reproducibility."""
    entries = []
    for path in sorted(root.rglob('*'), key=lambda p: p.relative_to(root).as_posix()):
        name = path.relative_to(root).as_posix()
        mode = path.lstat().st_mode
        if stat.S_ISLNK(mode):
            entries.append([name, 'link', os.readlink(path)])
        elif stat.S_ISREG(mode):
            entries.append([name, 'file', bool(mode & 0o111), path.stat().st_size, digest(path)])
        elif stat.S_ISDIR(mode):
            entries.append([name, 'directory'])
        else:
            raise ValueError('Unexpected staged payload entry: ' + name)
    data = json.dumps(entries, ensure_ascii=True, separators=(',', ':')).encode('utf-8')
    return {'algorithm': 'sha256-path-kind-executable-size-content-v1',
            'entries': len(entries), 'sha256': hashlib.sha256(data).hexdigest()}


def manifest(app, runtime_sha, target, revision):
    lock = json.loads((app / 'package-lock.json').read_text(encoding='utf-8'))
    return {'schema': 1, 'sourceRevision': revision, 'target': target, 'electronArchiveSha256': runtime_sha,
            'npmPackages': [{ 'path': name, 'version': value.get('version'), 'integrity': value.get('integrity')}
                            for name, value in sorted(lock['packages'].items()) if name],
            'signing': 'NOT_SIGNED', 'qualification': 'NOT_RUN', 'updates': 'MANUAL_REVIEWED_REINSTALL_ONLY'}


def stage_app(source_zip, app, runtime_sha, target, revision, env, admission, notices):
    extract(source_zip, app)
    run(command('npm.cmd' if os.name == 'nt' else 'npm'), 'ci', '--offline', '--ignore-scripts', '--omit=dev', cwd=app, env=env)
    inventory = manifest(app, runtime_sha, target, revision)
    inventory.update(runtimeAdmission=admission, runtimeNotices=notices, appPayload=tree_fingerprint(app))
    (app / 'native-build-inventory.json').write_text(json.dumps(inventory, indent=2) + '\n', encoding='utf-8')


def linux_candidate_version(epoch, revision, runtime_sha):
    """Deterministic candidate identity; not release sequence or approval."""
    if type(epoch) is not int or epoch < 0:
        raise ValueError('Nonnegative source commit timestamp required')
    if (type(revision) is not str or not re.fullmatch(r'[0-9a-f]{40}', revision)
            or type(runtime_sha) is not str or not re.fullmatch(r'[0-9a-f]{64}', runtime_sha)):
        raise ValueError('Exact candidate source and runtime digests required')
    # Debian compares numeric runs numerically, so raw hex can compare equal
    # for different strings (e.g. a01b2 vs a1b02). Encode digits as letters.
    alphabet = str.maketrans('0123456789', 'ghijklmnop')
    return f'0.3.0~draft+git{epoch}.{revision.translate(alphabet)}.runtime{runtime_sha.translate(alphabet)}'


def linux_package(runtime, output, arch, epoch, revision, runtime_sha):
    version = linux_candidate_version(epoch, revision, runtime_sha)
    package = runtime.parent / 'deb-root'
    destination = package / 'opt/zarc-studio'
    destination.parent.mkdir(parents=True)
    shutil.move(str(runtime), destination)
    (destination / 'electron').rename(destination / 'zarc-studio')
    control = package / 'DEBIAN'
    control.mkdir()
    (control / 'control').write_text(f'Package: zarc-studio\nVersion: {version}\nArchitecture: {arch}\nMaintainer: ZARC Labs\nDepends: libgtk-3-0, libnss3, libasound2, libgbm1, libxss1, shared-mime-info\nDescription: ZARC Studio unsigned native engineering candidate\n', encoding='utf-8')
    desktop = package / 'usr/share/applications/zarc-studio.desktop'
    desktop.parent.mkdir(parents=True)
    desktop.write_text('[Desktop Entry]\nType=Application\nName=ZARC Studio\nExec=/opt/zarc-studio/zarc-studio %f\nTerminal=false\nCategories=Development;Engineering;\nMimeType=application/vnd.zarc.project+json;application/vnd.zarc.workspace+json;\n', encoding='utf-8')
    mime = package / 'usr/share/mime/packages/zarc-studio.xml'
    mime.parent.mkdir(parents=True)
    mime.write_text('''<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
 <mime-type type="application/vnd.zarc.project+json"><comment>ZARC Studio project</comment><glob pattern="*.zarc-project"/></mime-type>
 <mime-type type="application/vnd.zarc.workspace+json"><comment>ZARC Studio workspace</comment><glob pattern="*.zarc-workspace"/></mime-type>
</mime-info>
''', encoding='utf-8')
    for path in package.rglob('*'):
        if not path.is_symlink():
            os.utime(path, (epoch, epoch))
    run(command('dpkg-deb'), '--root-owner-group', '--build', str(package), str(output), env=dict(os.environ, SOURCE_DATE_EPOCH=str(epoch)))



def windows_association_sections():
    install, uninstall = [], []
    command_line = r'$"$INSTDIR\ZARC-Studio.exe$" --document $"%1$"'
    for suffix, name in (('project', 'Project'), ('workspace', 'Workspace')):
        prog = 'ZarcStudio.' + name + '.Candidate'
        key = 'Software\\Classes\\' + prog
        extension = r'Software\Classes\.zarc-' + suffix + r'\OpenWithProgids'
        install.extend([f' WriteRegStr HKCU "{key}" "" "ZARC Studio {suffix}"',
                        f" WriteRegStr HKCU \"{key}\\shell\\open\\command\" \"\" '{command_line}'",
                        f' WriteRegStr HKCU "{extension}" "{prog}" ""'])
        uninstall.extend([f' ReadRegStr $0 HKCU "{key}\\shell\\open\\command" ""',
                          f" StrCmp $0 '{command_line}' 0 skip_{suffix}",
                          f' DeleteRegValue HKCU "{extension}" "{prog}"',
                          f' DeleteRegKey HKCU "{key}"', f' skip_{suffix}:'])
    return '\n'.join(install), '\n'.join(uninstall)


def macos_document_metadata():
    declarations, document_types = [], []
    for suffix, name in (('project', 'Project'), ('workspace', 'Workspace')):
        uti = 'org.zarc-labs.studio.' + suffix
        declarations.append({'UTTypeIdentifier': uti, 'UTTypeDescription': 'ZARC Studio ' + name,
                             'UTTypeConformsTo': ['public.json'], 'UTTypeTagSpecification': {
                                 'public.filename-extension': ['zarc-' + suffix],
                                 'public.mime-type': ['application/vnd.zarc.' + suffix + '+json']}})
        document_types.append({'CFBundleTypeName': 'ZARC Studio ' + name,
                               'CFBundleTypeRole': 'Editor', 'LSHandlerRank': 'Alternate',
                               'LSItemContentTypes': [uti]})
    return {'UTExportedTypeDeclarations': declarations, 'CFBundleDocumentTypes': document_types}

def windows_package(runtime, output, revision):
    if not re.fullmatch(r'[0-9a-f]{40}', revision):
        raise ValueError('Exact candidate revision required for Windows installation')
    (runtime / 'electron.exe').rename(runtime / 'ZARC-Studio.exe')
    # Do not let an installer or uninstaller recursively remove user data.
    def literal(path):
        value = str(path).replace('/', '\\')
        if any(c in value for c in ('\r', '\n', '"')):
            raise ValueError('Unsupported installer filename')
        return value.replace('$', '$$')

    files = sorted(p.relative_to(runtime) for p in runtime.rglob('*') if p.is_file())
    directories = sorted((p.relative_to(runtime) for p in runtime.rglob('*') if p.is_dir()), key=lambda p: (-len(p.parts), str(p)))
    deletes = '\n'.join(' Delete "$INSTDIR\\' + literal(p) + '"' for p in files)
    removals = '\n'.join(' RMDir "$INSTDIR\\' + literal(p) + '"' for p in directories)
    association_install, association_uninstall = windows_association_sections()
    script = runtime.parent / 'installer.nsi'
    script.write_text('''Unicode true
Name "ZARC Studio native candidate"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\\ZARC-Studio-Candidate\\0.3.0\\${REVISION}"
RequestExecutionLevel user
Page instfiles
Section "Install"
 IfFileExists "$INSTDIR\\." 0 new_candidate
 SetErrorLevel 1
 MessageBox MB_OK|MB_ICONSTOP "Choose a new candidate installation. Existing installation has not been changed." /SD IDOK
 Abort
 new_candidate:
 SetOutPath "$INSTDIR"
 File /r "${STAGE}\\*"
 CreateShortCut "$DESKTOP\\ZARC Studio Candidate ${REVISION}.lnk" "$INSTDIR\\ZARC-Studio.exe"
 WriteUninstaller "$INSTDIR\\Uninstall.exe"
''' + association_install + '''
SectionEnd
Section "Uninstall"
 Delete "$DESKTOP\\ZARC Studio Candidate ${REVISION}.lnk"
''' + association_uninstall + '\n' + deletes + '\n Delete "$INSTDIR\\Uninstall.exe"\n' + removals + '\n RMDir "$INSTDIR"\nSectionEnd\n', encoding='utf-8')
    run(command('makensis'), f'/DSTAGE={runtime}', f'/DOUTFILE={output}', f'/DREVISION={revision}', str(script))


def macos_package(runtime, output):
    app = runtime / 'Electron.app'
    destination = runtime / 'ZARC Studio.app'
    app.rename(destination)
    info = destination / 'Contents/Info.plist'
    with info.open('rb') as stream:
        metadata = plistlib.load(stream)
    metadata.update(CFBundleName='ZARC Studio', CFBundleDisplayName='ZARC Studio', CFBundleIdentifier='org.zarc-labs.studio.candidate', CFBundleShortVersionString='0.3.0')
    metadata.update(macos_document_metadata())
    with info.open('wb') as stream:
        plistlib.dump(metadata, stream)
    run(command('hdiutil'), 'create', '-volname', 'ZARC Studio Candidate', '-srcfolder', str(destination), '-format', 'UDZO', str(output))


def sign_candidate(output, key_path, *, node=None, signing_tool=None):
    """Attach a detached Ed25519 signature record to a built candidate (PKG-011).

    The record binds the exact artifact name, size and SHA-256 and is produced
    by tools/release-candidate-signing.mjs with an operator-supplied local key.
    Refuses missing inputs, missing Node, or an existing sidecar; never overwrites.
    """
    output = Path(output)
    key_path = Path(key_path)
    if not output.is_file():
        raise FileNotFoundError('Candidate artifact unavailable; refusing to sign: ' + str(output))
    if not key_path.is_file():
        raise ValueError('Signing key unavailable; refusing to sign without an explicitly provided Ed25519 key')
    signature = output.with_name(output.name + '.sig')
    if signature.exists():
        raise ValueError('Signature sidecar already exists; refusing to overwrite: ' + str(signature))
    node = node or command('node')
    tool = Path(signing_tool) if signing_tool else ROOT / 'tools/release-candidate-signing.mjs'
    result = subprocess.run([node, str(tool), 'sign-artifact', str(output), str(key_path)],
                            check=True, capture_output=True, text=True)
    signature.write_text(result.stdout, encoding='utf-8')
    return {'candidate': str(output), 'signature': str(signature),
            'signing': 'ED25519_LOCAL_CANDIDATE', 'platformSigning': 'NOT_SIGNED',
            'note': 'Locally generated key per owner decision 2026-12-17; keys are never committed; not a public trust chain.'}


def verify_signed_candidate(output, key_path, *, node=None, signing_tool=None):
    """Verification round trip for a signed candidate (PKG-011).

    Accepts the signing key path and verifies against the public key that
    keygen wrote beside it (or the given path itself when it already is the
    public key); verification fails closed when either is unavailable.
    """
    output = Path(output)
    signature = output.with_name(output.name + '.sig')
    if not signature.is_file():
        raise ValueError('Unsigned candidate or missing signature sidecar; nothing to verify')
    verification_key = Path(key_path)
    if not verification_key.name.endswith('.public.pem'):
        stem = verification_key.name
        stem = stem[:stem.rfind('.')] if '.' in stem else stem
        verification_key = verification_key.with_name((stem or 'key') + '.public.pem')
        if not verification_key.is_file():
            raise ValueError('Verification key unavailable; expected the public key beside the signing key: ' + str(verification_key))
    node = node or command('node')
    tool = Path(signing_tool) if signing_tool else ROOT / 'tools/release-candidate-signing.mjs'
    result = subprocess.run([node, str(tool), 'verify-artifact', str(output), str(signature), str(verification_key)],
                            check=True, capture_output=True, text=True)
    return json.loads(result.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--target', required=True, choices=TARGETS)
    parser.add_argument('--revision', required=True, help='Full reviewed Git commit SHA')
    parser.add_argument('--runtime-zip', required=True, type=Path, help='Operator-reviewed official Electron distribution ZIP')
    parser.add_argument('--runtime-sha256', required=True, help='SHA-256 from independently verified release metadata')
    parser.add_argument('--runtime-admission', required=True, type=Path, help='Owner-reviewed binary admission JSON, not generated by this tool')
    parser.add_argument('--output-dir', required=True, type=Path)
    parser.add_argument('--signing-key', type=Path, default=None,
                        help='Optional locally generated Ed25519 private key PEM (never committed); attaches a .sig record to the candidate')
    args = parser.parse_args()
    platform, architecture = TARGETS[args.target]
    if sys.platform != platform:
        parser.error('Build the candidate on the target OS')
    if not re.fullmatch(r'[0-9a-f]{40}', args.revision) or not re.fullmatch(r'[0-9a-f]{64}', args.runtime_sha256):
        parser.error('Full source and runtime digests required')
    runtime_zip = args.runtime_zip.resolve(strict=True)
    if not re.fullmatch(r'electron-v[0-9]+\.[0-9]+\.[0-9]+-' + re.escape(platform) + '-' + re.escape(architecture) + r'\.zip', runtime_zip.name):
        parser.error('Use the reviewed official Electron release ZIP for the chosen target')
    if digest(runtime_zip) != args.runtime_sha256:
        parser.error('Electron archive digest differs from approved input')
    git = command('git')
    epoch = int(subprocess.check_output([git, 'show', '-s', '--format=%ct', args.revision], cwd=ROOT, text=True).strip())
    env = dict(os.environ, SOURCE_DATE_EPOCH=str(epoch))
    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    suffix = {'win32': '.exe', 'linux': '.deb', 'darwin': '.dmg'}[platform]
    output = output_dir / f'zarc-studio-{args.revision[:12]}-{args.target}-unsigned{suffix}'
    if output.exists():
        parser.error('Output already exists; choose an empty output directory')
    with tempfile.TemporaryDirectory(prefix='zarc-native-') as name:
        work = Path(name)
        policy = work / 'licence-policy.mjs'
        policy.write_bytes(subprocess.check_output([git, 'show', args.revision + ':tools/licence-policy.mjs'], cwd=ROOT))
        admission = validate_admission_file(args.runtime_admission, policy, runtime_zip, args.runtime_sha256, args.target)
        runtime = work / 'runtime'
        extract(runtime_zip, runtime, symlinks=platform == 'darwin')
        resource = runtime / ('Electron.app/Contents/Resources' if platform == 'darwin' else 'resources')
        if not resource.is_dir() or not (runtime / {'win32':'electron.exe','linux':'electron','darwin':'Electron.app/Contents/MacOS/Electron'}[platform]).is_file():
            raise RuntimeError('Unexpected Electron distribution layout')
        default_app = resource / 'default_app.asar'
        if default_app.is_file():
            default_app.unlink()
        source_zip = work / 'source.zip'
        run(git, 'archive', '--format=zip', '-o', str(source_zip), args.revision, *APP_PATHS, cwd=ROOT)
        notices = retain_runtime_notices(runtime, resource, admission)
        stage_app(source_zip, resource / 'app', args.runtime_sha256, args.target, args.revision, env, admission, notices)
        inventory = (resource / 'app/native-build-inventory.json').read_text(encoding='utf-8')
        if platform == 'linux':
            linux_package(runtime, output, {'x64':'amd64','arm64':'arm64'}[architecture], epoch,
                          args.revision, args.runtime_sha256)
        elif platform == 'win32':
            windows_package(runtime, output, args.revision)
        else:
            macos_package(runtime, output)
    output.with_suffix(output.suffix + '.sha256').write_text(f'{digest(output)}  {output.name}\n', encoding='utf-8')
    output.with_suffix(output.suffix + '.inventory.json').write_text(inventory, encoding='utf-8')
    if args.signing_key:
        receipt = sign_candidate(output, args.signing_key)
        receipt_path = output.with_name(output.name + '.signing-receipt.json')
        receipt_path.write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
        print(f'Signed candidate (Ed25519 local key; platform signing NOT_SIGNED): {output}')
        print(f'Signature record: {receipt["signature"]}')
        print(f'Signing receipt: {receipt_path}')
    else:
        print(f'Unsigned candidate: {output}')


if __name__ == '__main__':
    main()
