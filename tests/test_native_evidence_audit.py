# SPDX-License-Identifier: Apache-2.0
"""Synthetic parser fixtures only. These tests do not execute native firmware."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import native_evidence_audit as audit
from paired_native import TESTS, assess


class EvidenceAuditTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.studio, self.zarc = "a" * 40, "b" * 40
        tap = "".join(f"ok {n} - {name}\n" for n, name in enumerate(TESTS, 1)).encode()
        (self.root / "native.tap").write_bytes(tap)
        self.report = {"schema": "zarc.studio.paired-native-host/1", "studio_commit": self.studio,
                       "zarc_commit": self.zarc, "tap_sha256": audit.sha(tap),
                       "tests": assess(tap.decode()), "exit_code": 0, "timed_out": False,
                       "source_unchanged": True, "native_host_verdict": "PASS"}
        self.write("report.json", self.report)
        for profile in audit.PROFILES:
            path = self.root / "native" / profile
            path.mkdir(parents=True)
            actual = "native-core-scenario" if profile.startswith("native-core-scenario-") else profile
            record = {"frames": [{"event": "test"}]}
            if actual in ("native-service", "native-core-scenario"):
                binary = b"synthetic test binary"
                (path / actual).write_bytes(binary)
                record["binary_sha256"] = audit.sha(binary)
            if actual == "native-core-scenario":
                raw = b'{"event":"test"}\n'
                (path / "native.stdout.jsonl").write_bytes(raw)
                record["stdout_sha256"] = audit.sha(raw)
            provider = json.dumps(record).encode()
            (path / "provider.json").write_bytes(provider)
            self.write(f"native/{profile}/session.json", {
                "schema": "zarc-studio.runtime-session/1", "state": "COMPLETED",
                "studio_revision": self.studio, "source_revision": self.zarc,
                "acceptance": "NOT RUN", "profile": actual, "origin": audit.ORIGINS[actual],
                "provider_sha256": audit.sha(provider), "observations": {"frames": record["frames"]},
            })

    def write(self, name, data):
        (self.root / name).write_text(json.dumps(data), encoding="utf-8")

    def classify(self, provision="success", execution="success"):
        return audit.classify(self.root, provision, execution, self.studio, self.zarc)

    def test_complete_fixture(self):
        result = self.classify()
        self.assertEqual(result["verdict"], "PASS")
        self.assertEqual(result["acceptance"], "NOT RUN")
        self.assertEqual(result["producer_authentication"], "NOT VERIFIED")

    def test_changed_provider_and_capture_are_rejected(self):
        path = self.root / "native/native-service/provider.json"
        path.write_text("{}")
        self.assertEqual(self.classify()["verdict"], "EVIDENCE_FAILURE")

    def test_changed_binary_is_rejected(self):
        (self.root / "native/native-core-scenario-17/native-core-scenario").write_bytes(b"bad")
        self.assertEqual(self.classify()["verdict"], "EVIDENCE_FAILURE")

    def test_missing_session_is_rejected(self):
        (self.root / "native/host-socket/session.json").unlink()
        self.assertEqual(self.classify()["verdict"], "EVIDENCE_FAILURE")

    def test_timeout_and_infrastructure_are_distinct(self):
        self.assertEqual(self.classify(provision="failure")["verdict"], "INFRASTRUCTURE_FAILURE")
        self.report["timed_out"] = True
        self.write("report.json", self.report)
        self.assertEqual(self.classify(execution="failure")["verdict"], "TIMED_OUT")
        self.report["timed_out"] = False
        self.report["source_unchanged"] = False
        self.write("report.json", self.report)
        self.assertEqual(self.classify()["verdict"], "INFRASTRUCTURE_FAILURE")

    def test_failed_or_skipped_tests_cannot_pass(self):
        (self.root / "native.tap").write_text("ok 1 - skipped # SKIP\n")
        self.assertEqual(self.classify()["verdict"], "EVIDENCE_FAILURE")
        self.report["native_host_verdict"] = "FAIL_OR_NOT_RUN"
        self.write("report.json", self.report)
        self.assertEqual(self.classify(execution="failure")["verdict"], "EXECUTION_FAILURE")

    def test_wrong_revision_and_path_escape(self):
        self.studio = "c" * 40
        self.assertEqual(self.classify()["verdict"], "EVIDENCE_FAILURE")
        with self.assertRaises(ValueError):
            audit.read_bytes(self.root, "../outside")


if __name__ == "__main__":
    unittest.main()
