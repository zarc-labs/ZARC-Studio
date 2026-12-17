# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Packaging mechanics tests; fixture bytes are not an Electron distribution."""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import unittest
import zipfile

SPEC = importlib.util.spec_from_file_location('package_native', Path(__file__).resolve().parents[1] / 'tools/package-native.py')
package = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(package)


class NativePackageTest(unittest.TestCase):
    def test_archive_paths_and_link_escape(self):
        for name in ('../outside', '/absolute', 'x/../../outside', 'C:/bad', 'x\\bad'):
            with self.assertRaises(ValueError):
                package.archive_path(name)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            archive = root / 'fixture.zip'
            with zipfile.ZipFile(archive, 'w') as stream:
                stream.writestr('../outside', 'not allowed')
            with self.assertRaises(ValueError):
                package.extract(archive, root / 'stage')
            self.assertFalse((root / 'outside').exists())
            self.assertEqual(str(package.inside_link(Path('a/b'), '../c')), 'c')
            with self.assertRaises(ValueError):
                package.inside_link(Path('a/b'), '../../outside')

    def test_regular_archive_and_lock_inventory(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            archive = root / 'fixture.zip'
            with zipfile.ZipFile(archive, 'w') as stream:
                info = zipfile.ZipInfo('electron')
                info.external_attr = (stat.S_IFREG | 0o755) << 16
                stream.writestr(info, 'fixture only')
                stream.writestr('package-lock.json', json.dumps({'packages': {'': {}, 'node_modules/example': {'version': '1.0.0', 'integrity': 'fixture'}}}))
            stage = root / 'stage'
            package.extract(archive, stage)
            self.assertEqual((stage / 'electron').read_text(), 'fixture only')
            inventory = package.manifest(stage, 'a' * 64, 'linux-x64', 'b' * 40)
            self.assertEqual(inventory['npmPackages'][0]['version'], '1.0.0')
            self.assertEqual(inventory['signing'], 'NOT_SIGNED')
            self.assertEqual(inventory['qualification'], 'NOT_RUN')

    @unittest.skipUnless(shutil.which('dpkg-deb'), 'dpkg-deb not available')
    def test_debian_fixture_package_contains_launcher_and_desktop_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            runtime = root / 'runtime'
            runtime.mkdir()
            (runtime / 'electron').write_text('fixture only')
            (runtime / 'electron').chmod(0o755)
            (runtime / 'resources').mkdir()
            output = root / 'fixture.deb'
            package.linux_package(runtime, output, 'amd64', 1700000000, 'a' * 40, 'b' * 64)
            self.assertEqual(subprocess.check_output(['dpkg-deb', '-f', str(output), 'Architecture'], text=True).strip(), 'amd64')
            version = subprocess.check_output(['dpkg-deb', '-f', str(output), 'Version'], text=True).strip()
            self.assertEqual(version, '0.3.0~draft+git1700000000.' + 'a' * 40 + '.runtime' + 'b' * 64)
            listing = subprocess.check_output(['dpkg-deb', '-c', str(output)], text=True)
            self.assertIn('./opt/zarc-studio/zarc-studio', listing)
            self.assertIn('./usr/share/applications/zarc-studio.desktop', listing)
            self.assertIn('./usr/share/mime/packages/zarc-studio.xml', listing)
            extract = root / 'installed'
            subprocess.check_call(['dpkg-deb', '-x', str(output), str(extract)])
            desktop = (extract / 'usr/share/applications/zarc-studio.desktop').read_text()
            self.assertIn('Exec=/opt/zarc-studio/zarc-studio %f', desktop)
            self.assertIn('application/vnd.zarc.project+json', desktop)
            mime = (extract / 'usr/share/mime/packages/zarc-studio.xml').read_text()
            self.assertIn('*.zarc-project', mime)
            self.assertIn('*.zarc-workspace', mime)

    @unittest.skipUnless(shutil.which('node'), 'node unavailable')
    def test_reviewed_admission_is_bound_to_runtime_and_notice_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            runtime = root / 'runtime'
            resource = runtime / 'resources'
            resource.mkdir(parents=True)
            for name in ('LICENSE', 'LICENSES.chromium.html'):
                (runtime / name).write_text(name + ' fixture only')
            record = {'package': 'electron', 'version': '1.2.3', 'platform': 'linux', 'arch': 'x64',
                      'sha256': 'a' * 64, 'source': 'https://github.com/electron/electron/releases/download/v1.2.3/electron-v1.2.3-linux-x64.zip',
                      'notices': [{'name': name, 'sha256': package.digest(runtime / name)}
                                  for name in ('LICENSE', 'LICENSES.chromium.html')]}
            admission = root / 'admission.json'
            admission.write_text(json.dumps(record))
            archive = root / 'electron-v1.2.3-linux-x64.zip'
            # Fixture policy verifies delegation; the real policy is separately maintained in the repository.
            policy = root / 'policy.mjs'
            policy.write_text("export function validateBinaryAdmission(v){return {ok:v.package==='electron',problems:['fixture refusal']}}")
            self.assertEqual(package.validate_admission_file(admission, policy, archive, 'a' * 64, 'linux-x64'), record)
            with self.assertRaises(ValueError):
                package.validate_admission_file(admission, policy, archive, 'b' * 64, 'linux-x64')
            with self.assertRaises(ValueError):
                package.validate_admission_file(admission, policy, archive, 'a' * 64, 'windows-x64')
            refused = dict(record, package='other')
            admission.write_text(json.dumps(refused))
            with self.assertRaises(subprocess.CalledProcessError):
                package.validate_admission_file(admission, policy, archive, 'a' * 64, 'linux-x64')
            with self.assertRaises(ValueError):
                package.retain_runtime_notices(runtime, resource, dict(record, notices=record['notices'][:1]))
            (runtime / 'LICENSE').write_text('changed')
            with self.assertRaises(ValueError):
                package.retain_runtime_notices(runtime, resource, record)
            (runtime / 'LICENSE').write_text('LICENSE fixture only')
            result = package.retain_runtime_notices(runtime, resource, record)
            self.assertEqual(len(result), 2)
            self.assertEqual(result[0]['sha256'], package.digest(resource / result[0]['path']))

    def test_staged_payload_fingerprint_detects_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            a, b = root / 'a', root / 'b'
            a.mkdir()
            b.mkdir()
            for folder in (a, b):
                (folder / 'sub').mkdir()
                (folder / 'sub' / 'source').write_text('fixture')
            first = package.tree_fingerprint(a)
            self.assertEqual(first, package.tree_fingerprint(b))
            self.assertEqual(first['entries'], 2)
            (b / 'sub' / 'source').write_text('changed')
            self.assertNotEqual(first, package.tree_fingerprint(b))

    def test_staged_fingerprint_ignores_timestamps_but_records_empty_directories(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            payload = root / 'fixture'
            payload.write_text('fixture only')
            before = package.tree_fingerprint(root)
            os.utime(payload, (1700000000, 1700000000))
            self.assertEqual(package.tree_fingerprint(root), before)
            (root / 'empty').mkdir()
            after = package.tree_fingerprint(root)
            self.assertEqual(after['entries'], before['entries'] + 1)
            self.assertNotEqual(after['sha256'], before['sha256'])
            (root / 'empty').rmdir()
            self.assertEqual(package.tree_fingerprint(root), before)

    @unittest.skipUnless(os.name == 'posix', 'POSIX executable bits unavailable')
    def test_staged_fingerprint_records_executable_state_not_unrelated_mode_bits(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            payload = root / 'fixture'
            payload.write_text('fixture only')
            payload.chmod(0o644)
            before = package.tree_fingerprint(root)
            payload.chmod(0o600)
            self.assertEqual(package.tree_fingerprint(root), before)
            payload.chmod(0o700)
            executable = package.tree_fingerprint(root)
            self.assertNotEqual(executable['sha256'], before['sha256'])
            payload.chmod(0o755)
            self.assertEqual(package.tree_fingerprint(root), executable)
            payload.chmod(0o644)
            self.assertEqual(package.tree_fingerprint(root), before)

    @unittest.skipUnless(shutil.which('dpkg-deb'), 'dpkg-deb not available')
    def test_debian_fixture_reproducibility(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            outputs = []
            for name in ('first', 'second'):
                runtime = root / name / 'runtime'
                runtime.mkdir(parents=True)
                (runtime / 'electron').write_text('fixture only')
                (runtime / 'electron').chmod(0o755)
                (runtime / 'resources').mkdir()
                output = root / (name + '.deb')
                package.linux_package(runtime, output, 'amd64', 1700000000, 'a' * 40, 'b' * 64)
                outputs.append(package.digest(output))
            self.assertEqual(outputs[0], outputs[1])

    def test_linux_candidate_version_requires_exact_identity(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            runtime = root / 'runtime'
            runtime.mkdir()
            (runtime / 'electron').write_text('fixture only')
            for epoch, revision, runtime_sha in ((-1, 'a' * 40, 'b' * 64),
                    (True, 'a' * 40, 'b' * 64), (1700000000, 'main', 'b' * 64),
                    (1700000000, 'a' * 40, 'b' * 63), (1700000000, None, 'b' * 64)):
                with self.subTest(epoch=epoch, revision=revision, runtime_sha=runtime_sha), self.assertRaises(ValueError):
                    package.linux_package(runtime, root / 'invalid.deb', 'amd64', epoch, revision, runtime_sha)
                self.assertTrue((runtime / 'electron').is_file())
                self.assertFalse((root / 'deb-root').exists())

    @unittest.skipUnless(shutil.which('dpkg-deb'), 'dpkg-deb not available')
    def test_debian_candidate_version_distinguishes_source_and_runtime(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            versions = []
            for name, revision, runtime_sha in (('first', 'a' * 40, 'b' * 64),
                    ('second', 'c' * 40, 'b' * 64), ('third', 'a' * 40, 'd' * 64)):
                runtime = root / name / 'runtime'
                runtime.mkdir(parents=True)
                (runtime / 'electron').write_text('fixture only')
                (runtime / 'electron').chmod(0o755)
                (runtime / 'resources').mkdir()
                output = root / (name + '.deb')
                package.linux_package(runtime, output, 'amd64', 1700000000, revision, runtime_sha)
                versions.append(subprocess.check_output(['dpkg-deb', '-f', str(output), 'Version'], text=True).strip())
            self.assertEqual(len(set(versions)), 3)

    @unittest.skipUnless(shutil.which('dpkg'), 'dpkg not available')
    def test_debian_comparison_distinguishes_digest_digits(self):
        a = package.linux_candidate_version(1700000000, 'a01b2' + 'c' * 35, 'b' * 64)
        b = package.linux_candidate_version(1700000000, 'a1b02' + 'c' * 35, 'b' * 64)
        subprocess.run(['dpkg', '--compare-versions', a, 'ne', b], check=True)

    def test_windows_candidate_installs_are_revision_isolated(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for revision in ('a' * 40, 'b' * 40):
                runtime = root / revision / 'runtime'
                runtime.mkdir(parents=True)
                (runtime / 'electron.exe').write_bytes(b'fixture only')
                output = root / (revision + '.exe')
                with patch.object(package, 'command', return_value='makensis'), \
                        patch.object(package, 'run') as invoke:
                    package.windows_package(runtime, output, revision)
                script = (runtime.parent / 'installer.nsi').read_text(encoding='utf-8')
                self.assertIn(r'InstallDir "$LOCALAPPDATA\ZARC-Studio-Candidate\0.3.0\${REVISION}"', script)
                self.assertIn(r'IfFileExists "$INSTDIR\." 0 new_candidate', script)
                self.assertLess(script.index('Abort'), script.index('File /r'))
                self.assertEqual(script.count(r'$DESKTOP\ZARC Studio Candidate ${REVISION}.lnk'), 2)
                self.assertIn('/DREVISION=' + revision, invoke.call_args.args)
                self.assertNotIn('RMDir /r', script)
            runtime = root / 'invalid'
            runtime.mkdir()
            (runtime / 'electron.exe').write_bytes(b'fixture only')
            with self.assertRaises(ValueError):
                package.windows_package(runtime, root / 'bad.exe', 'main')
            self.assertTrue((runtime / 'electron.exe').is_file())

    def test_windows_and_macos_association_metadata(self):
        install, uninstall = package.windows_association_sections()
        for suffix, name in (('project', 'Project'), ('workspace', 'Workspace')):
            self.assertIn('.zarc-' + suffix, install)
            self.assertIn('ZarcStudio.' + name + '.Candidate', install)
            self.assertIn('skip_' + suffix, uninstall)
        self.assertIn('--document', install)
        self.assertNotIn('HKEY_LOCAL_MACHINE', install)
        metadata = package.macos_document_metadata()
        self.assertEqual(len(metadata['CFBundleDocumentTypes']), 2)
        self.assertEqual({d['LSHandlerRank'] for d in metadata['CFBundleDocumentTypes']}, {'Alternate'})
        self.assertEqual({d['UTTypeTagSpecification']['public.filename-extension'][0] for d in metadata['UTExportedTypeDeclarations']}, {'zarc-project', 'zarc-workspace'})

    @unittest.skipUnless(shutil.which('node'), 'node unavailable')
    def test_signed_candidate_round_trip_and_refusals(self):
        """PKG-011: Ed25519 signing of package artifacts with a locally
        generated key; signed and unsigned candidate paths stay distinct."""
        signing_tool = package.ROOT / 'tools' / 'release-candidate-signing.mjs'
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            key_path = root / 'local-signing-private.pem'
            generated = subprocess.run(['node', str(signing_tool), 'keygen', str(key_path)],
                                       check=True, capture_output=True, text=True)
            self.assertTrue(key_path.is_file())
            self.assertTrue((root / 'local-signing-private.public.pem').is_file())
            self.assertEqual(len(json.loads(generated.stdout)['keySha256']), 64)
            candidate = root / 'zarc-studio-fixture-target-unsigned.exe'
            candidate.write_bytes(b'fixture candidate bytes')
            receipt = package.sign_candidate(candidate, key_path)
            self.assertEqual(receipt['signing'], 'ED25519_LOCAL_CANDIDATE')
            self.assertEqual(receipt['platformSigning'], 'NOT_SIGNED')
            signature = candidate.with_name(candidate.name + '.sig')
            self.assertTrue(signature.is_file())
            proof = package.verify_signed_candidate(candidate, key_path)
            self.assertTrue(proof['verified'])
            self.assertEqual(proof['platformSigning'], 'NOT_SIGNED')
            # Tampered artifact: verification round trip fails closed.
            candidate.write_bytes(b'tampered candidate bytes!!')
            with self.assertRaises(subprocess.CalledProcessError):
                package.verify_signed_candidate(candidate, key_path)
            # Signed and unsigned paths stay distinct: a fresh unsigned
            # candidate carries no sidecar and cannot be verified as signed.
            unsigned = root / 'zarc-studio-fixture-target-unsigned-other.exe'
            unsigned.write_bytes(b'unsigned fixture')
            self.assertFalse(unsigned.with_name(unsigned.name + '.sig').exists())
            with self.assertRaises(ValueError):
                package.verify_signed_candidate(unsigned, key_path)
            # Refusals: missing key, existing sidecar, missing artifact.
            with self.assertRaises(ValueError):
                package.sign_candidate(unsigned, root / 'missing-key.pem')
            candidate.write_bytes(b'fixture candidate bytes')
            with self.assertRaises(ValueError):
                package.sign_candidate(candidate, key_path)
            with self.assertRaises(FileNotFoundError):
                package.sign_candidate(root / 'absent.exe', key_path)


if __name__ == '__main__':
    unittest.main()
