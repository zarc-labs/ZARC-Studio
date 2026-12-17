"""Linux/Bash regression for the offline dependency installation evidence runner."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import base64
import functools
import hashlib
import http.server
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import threading
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "tools/verify-offline-install.sh"


class OfflineInstallTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name) / "workspace"
        self.root.mkdir()
        (self.root / "tools").mkdir()
        shutil.copyfile(SCRIPT, self.root / "tools/verify-offline-install.sh")
        self.registry = Path(temporary.name) / "registry"
        self.registry.mkdir()
        self.requests = []
        observed = self.requests
        self.request_hooks = []
        hooks = self.request_hooks

        class Handler(http.server.SimpleHTTPRequestHandler):
            def do_GET(self):
                observed.append(self.path)
                for hook in hooks:
                    hook()
                super().do_GET()

            def log_message(self, *_):
                pass

        self.server = http.server.ThreadingHTTPServer(
            ("127.0.0.1", 0), functools.partial(Handler, directory=str(self.registry)))
        thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(thread.join, 5)
        self.addCleanup(self.server.shutdown)
        address = f"http://127.0.0.1:{self.server.server_port}"
        self.env = dict(os.environ, npm_config_registry=address, npm_config_audit="false",
                        npm_config_fund="false", npm_config_fetch_retries="0",
                        npm_config_update_notifier="false")
        # A lifecycle script would fail installation if the ignore-scripts policy regressed.
        manifest = {"name": "zarc-test-fixture", "version": "1.0.0",
                    "scripts": {"install": 'node -e "process.exit(99)"'}}
        tarball = self.registry / "fixture.tgz"
        with tarfile.open(tarball, "w:gz") as archive:
            for name, raw in (("package/package.json", json.dumps(manifest).encode()),
                              ("package/index.js", b"module.exports = 42;\n")):
                entry = tarfile.TarInfo(name)
                entry.size = len(raw)
                archive.addfile(entry, io.BytesIO(raw))
        integrity = "sha512-" + base64.b64encode(hashlib.sha512(tarball.read_bytes()).digest()).decode()
        package = {"name": "offline-test", "version": "1.0.0", "private": True,
                   "dependencies": {"zarc-test-fixture": "1.0.0"}}
        lock = {"name": package["name"], "version": package["version"], "lockfileVersion": 3,
                "requires": True, "packages": {"": package, "node_modules/zarc-test-fixture": {
                    "version": "1.0.0", "resolved": address + "/fixture.tgz",
                    "integrity": integrity, "hasInstallScript": True}}}
        for name, value in (("package.json", package), ("package-lock.json", lock)):
            (self.root / name).write_text(json.dumps(value) + "\n", encoding="utf-8")
        self.git("init", "-q")
        self.git("add", "package.json", "package-lock.json", "tools/verify-offline-install.sh")
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "synthetic fixture")

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True, timeout=15)

    def invoke(self, name):
        return subprocess.run(["bash", "tools/verify-offline-install.sh", name], cwd=self.root,
                              env=self.env, text=True, capture_output=True, timeout=90)

    def status(self, name, stage, code):
        evidence = self.root / name
        self.assertEqual((evidence / "final-stage.txt").read_text().strip(), stage)
        self.assertEqual((evidence / "exit-code.txt").read_text().strip(), str(code))

    def test_seed_and_fresh_offline_restore(self):
        result = self.invoke("evidence")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.status("evidence", "complete", 0)
        evidence = self.root / "evidence"
        self.assertEqual((evidence / "studio-revision.txt").read_bytes(),
                         (evidence / "studio-revision-recheck.txt").read_bytes())
        self.assertEqual(self.requests, ["/fixture.tgz"])
        self.assertEqual((self.root / "evidence/install-differences.txt").read_text(), "")
        self.assertNotEqual(self.invoke("evidence").returncode, 0)
        self.status("evidence", "complete", 0)

    def test_existing_install_survives_success_and_failed_recovery(self):
        installed = self.root / "node_modules"
        installed.mkdir()
        marker = installed / "existing-install.txt"
        marker.write_bytes(b"keep existing installation")
        result = self.invoke("successful-recovery")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(marker.read_bytes(), b"keep existing installation")
        (self.registry / "fixture.tgz").unlink()
        result = self.invoke("failed-recovery")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(marker.read_bytes(), b"keep existing installation")
        self.assertEqual(list(installed.iterdir()), [marker])

    def test_source_drift_refused_before_install(self):
        package = self.root / "package.json"
        package.write_text(package.read_text() + "\n", encoding="utf-8")
        result = self.invoke("evidence")
        self.assertNotEqual(result.returncode, 0)
        self.status("evidence", "source-identity", result.returncode)
        self.assertEqual(self.requests, [])

    def test_nested_directory_is_refused_before_install(self):
        nested = self.root / "nested"
        nested.mkdir()
        for name in ("package.json", "package-lock.json"):
            shutil.copyfile(self.root / name, nested / name)
        result = subprocess.run(["bash", str(self.root / "tools/verify-offline-install.sh"),
                                 str(self.root / "evidence")], cwd=nested,
                                env=self.env, text=True, capture_output=True, timeout=30)
        self.assertNotEqual(result.returncode, 0)
        self.status("evidence", "source-identity", result.returncode)
        self.assertEqual(self.requests, [])

    def test_untracked_install_input_is_refused_before_retrieval(self):
        self.git("rm", "--cached", "package-lock.json")
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "remove lock from tracked inputs")
        result = self.invoke("untracked-input")
        self.assertNotEqual(result.returncode, 0)
        self.status("untracked-input", "source-identity", result.returncode)
        self.assertEqual(self.requests, [])

    def test_revision_change_holds_evidence_even_when_inputs_match(self):
        def advance_revision():
            self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                     "commit", "--allow-empty", "-qm", "advance fixture revision")

        self.request_hooks.append(advance_revision)
        result = self.invoke("revision-change")
        self.assertNotEqual(result.returncode, 0)
        self.status("revision-change", "compare", result.returncode)
        evidence = self.root / "revision-change"
        self.assertNotEqual((evidence / "studio-revision.txt").read_bytes(),
                            (evidence / "studio-revision-recheck.txt").read_bytes())
        self.assertEqual(self.requests, ["/fixture.tgz"])

    def test_missing_package_retains_seed_failure(self):
        (self.registry / "fixture.tgz").unlink()
        result = self.invoke("evidence")
        self.assertNotEqual(result.returncode, 0)
        self.status("evidence", "seed-cache", result.returncode)
        self.assertTrue((self.root / "evidence/seed-install.log").is_file())
        self.assertFalse((self.root / "evidence/offline-install.log").exists())


if __name__ == "__main__":
    unittest.main()
