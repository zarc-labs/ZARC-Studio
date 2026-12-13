"""Packaging mechanics tests; fixture bytes are not an Electron distribution."""
import importlib.util
import json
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
            package.linux_package(runtime, output, 'amd64', 1700000000)
            self.assertEqual(subprocess.check_output(['dpkg-deb', '-f', str(output), 'Architecture'], text=True).strip(), 'amd64')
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


if __name__ == '__main__':
    unittest.main()
