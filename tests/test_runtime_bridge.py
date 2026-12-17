# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import unittest
import subprocess
import time
import json
from types import SimpleNamespace
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('bridge', Path(__file__).resolve().parents[1] / 'runtime/bridge.py')
bridge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bridge)

@unittest.skipUnless(sys.platform.startswith('linux'), 'Linux runner required')
class BridgeTests(unittest.TestCase):
    def test_native_batch_host_usage_real_child(self):
        runner = bridge.Runner(10)
        output, usage = bridge.measured_native_batch(
            runner, [sys.executable, "-I", "-B", "-c", "print(sum(range(10000)))"], Path.cwd())
        self.assertEqual(output.strip(), b"49995000")
        self.assertGreater(usage["elapsed_ns"], 0)
        self.assertGreater(usage["user_us"] + usage["system_us"], 0)
        self.assertEqual(usage["clock"], "HOST_MONOTONIC_NS")
        self.assertEqual(usage["acceptance"], "NOT RUN")
        self.assertNotIn("peak_rss_kib", usage)

    def test_native_batch_failed_command_has_no_result(self):
        with self.assertRaises(bridge.CommandFailed):
            bridge.measured_native_batch(bridge.Runner(10),
                                         [sys.executable, "-I", "-B", "-c", "raise SystemExit(2)"], Path.cwd())

    def test_p01_discovery_does_not_claim_missing_tap_device(self):
        runner = SimpleNamespace(run=lambda argv, cwd: b"0\n")
        with patch.object(bridge, "namespace_command", side_effect=lambda argv: argv):
            self.assertFalse(bridge.p01_namespace_device_ready(runner, Path.cwd()))
            runner.run = lambda argv, cwd: b"1\n"
            self.assertTrue(bridge.p01_namespace_device_ready(runner, Path.cwd()))

    def test_p01_project_pin_containment_and_review_boundary(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            output = root / "output"
            output.mkdir()
            project = root / "project.json"
            project.write_bytes(b'{"fixture":true}')
            pin = bridge.file_hash(project)
            args = SimpleNamespace(p01_project=project, p01_project_sha256=pin, commit="a" * 40)
            runner = SimpleNamespace(deadline=time.monotonic() + 120)
            with patch.object(bridge, "namespace_ready", return_value=False), patch.object(bridge, "python_call") as call:
                with self.assertRaisesRegex(ValueError, "containment required"):
                    bridge.native_p01(runner, root, output, args)
                call.assert_not_called()
            with patch.object(bridge, "namespace_ready", return_value=True), patch.object(bridge, "python_call") as call:
                with self.assertRaisesRegex(ValueError, "digest or size"):
                    bridge.native_p01(runner, root, output, SimpleNamespace(**dict(vars(args), p01_project_sha256="0"*64)))
                call.assert_not_called()
            self.assertFalse((output / "project-input.json").exists())

            def run_fixture(*positional, **kwargs):
                self.assertEqual(kwargs, {"contained": True})
                self.assertEqual(positional[3:6], (args.commit, output / "run", output / "project-input.json"))
                self.assertIn("verify_retained", positional[2])
                self.assertIn("short P01 project required", positional[2])
                self.assertEqual((output / "project-input.json").read_bytes(), project.read_bytes())
                run = output / "run"
                run.mkdir()
                (run / "project.json").write_bytes(project.read_bytes())
                report = {"run_id": "b"*32, "project_sha256": pin,
                          "observations": {"projection": {"frames": [{"explicit_fixture": True}]}}}
                (run / "campaign.json").write_text(json.dumps(report))
                return {"schema": "zarc.p01-retained-campaign-review/1", "source_commit": args.commit,
                        "reported_native_execution": "PASS_SCOPED", "retained_projection": "MATCH_SCOPED",
                        "raw_capture_inventory": "MATCH_SCOPED", "acceptance": "NOT RUN", "observed_grants": 1,
                        "campaign_sha256": bridge.file_hash(run / "campaign.json"), "run_id": report["run_id"]}
            with patch.object(bridge, "namespace_ready", return_value=True), patch.object(bridge, "python_call", side_effect=run_fixture):
                provider, observed = bridge.native_p01(runner, root, output, args)
            self.assertEqual(provider["project_input_sha256"], pin)
            self.assertEqual(provider["containment"], "PID_AND_NETWORK_NAMESPACE")
            self.assertEqual(observed["frames"], [{"explicit_fixture": True}])
            self.assertEqual(observed["scope"], bridge.P01_SCOPE)

    def test_real_subprocess(self):
        self.assertEqual(bridge.Runner(5).run([sys.executable, '-c', 'print(42)'], Path.cwd()), b'42\n')

    def test_timeout(self):
        with self.assertRaises(bridge.Deadline):
            bridge.Runner(1).run([sys.executable, '-c', 'import time; time.sleep(20)'], Path.cwd())

    def test_cancellation(self):
        start = time.monotonic()
        with self.assertRaises(bridge.Cancelled):
            bridge.Runner(5, lambda: time.monotonic()-start > 0.2).run([sys.executable, '-c', 'import time; time.sleep(20)'], Path.cwd())

    def test_output_bound(self):
        with self.assertRaisesRegex(ValueError, 'output limit'):
            bridge.Runner(5).run([sys.executable, '-c', 'import sys; sys.stdout.buffer.write(b"x"*9000000)'], Path.cwd())

    def test_nonzero(self):
        with self.assertRaisesRegex(ValueError, 'command failed'):
            bridge.Runner(5).run([sys.executable, '-c', 'raise SystemExit(4)'], Path.cwd())

    def test_seal(self):
        record = {'schema':'example/1','acceptance':'NOT RUN','value':2}
        envelope = {'record':record,'record_sha256':bridge.fingerprint(record)}
        self.assertEqual(bridge.sealed(envelope,'example/1'),record)
        record['value']=3
        with self.assertRaisesRegex(ValueError,'evidence mismatch'):
            bridge.sealed(envelope,'example/1')

    def test_checkout_pin_and_dirty(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            subprocess.run(['git','init','-q',temp],check=True)
            subprocess.run(['git','-C',temp,'-c','user.name=Test','-c','user.email=test@example.invalid','commit','--allow-empty','-qm','fixture'],check=True)
            runner=bridge.Runner(5)
            pin=bridge.checkout(runner,root)
            self.assertEqual(bridge.checkout(runner,root,pin),pin)
            with self.assertRaisesRegex(ValueError,'revision mismatch'):
                bridge.checkout(runner,root,'0'*40)
            (root/'dirty').touch()
            with self.assertRaisesRegex(ValueError,'dirty'):
                bridge.checkout(runner,root,pin)

    @unittest.skipUnless(os.environ.get("ZARC_TEST_NAMESPACE") == "1", "requires provisioned bubblewrap namespace")
    def test_detached_provider_cleanup(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.assertTrue(bridge.namespace_ready(bridge.Runner(5), root))
            for cancel in (True, False):
                ready = root / ("ready-cancel" if cancel else "ready-timeout")
                late = root / ("late-cancel" if cancel else "late-timeout")
                child = "import time; from pathlib import Path; time.sleep(2); Path(__import__('sys').argv[1]).touch()"
                script = ("import subprocess,sys,time; from pathlib import Path; "
                          "subprocess.Popen([sys.executable,'-c',sys.argv[1],sys.argv[2]],"
                          "start_new_session=True,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); "
                          "Path(sys.argv[3]).touch(); time.sleep(20)")
                runner = bridge.Runner(5 if cancel else 1, (lambda: ready.exists()) if cancel else (lambda: False))
                with self.assertRaises(bridge.Cancelled if cancel else bridge.Deadline):
                    runner.run(bridge.namespace_command([sys.executable, "-c", script, child, str(late), str(ready)]), root)
                self.assertTrue(ready.is_file(), "detached child was not launched")
                time.sleep(2.2)
                self.assertFalse(late.exists(), "detached process survived terminal cleanup")

class ProviderProtocolTests(unittest.TestCase):
    """Cross-platform: the supervisor only reads the advertisement the checkout publishes."""

    def document(self, root, **changes):
        document = {"schema": bridge.PROTOCOL_SCHEMA, "protocol_version": "1.0.0",
                    "protocol_supported": {"minimum": "1.0.0", "maximum": "1.0.0"},
                    "compatibility": bridge.PROTOCOL_RULE,
                    "scope": "fixture", "acceptance": "NOT RUN"}
        document.update(changes)
        path = root / bridge.PROTOCOL_PATH
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(document), encoding="utf-8")
        return path

    def test_publishes_the_advertised_version_and_range(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.document(root, protocol_supported={"minimum": "1.0.0", "maximum": "1.2.0"})
            self.assertEqual(bridge.provider_protocol(root),
                             {"state": "advertised", "version": "1.0.0",
                              "supported": ["1.0.0", "1.2.0"], "reason": None})

    def test_silent_checkout_is_reported_as_absent_not_compatible(self):
        with tempfile.TemporaryDirectory() as temp:
            outcome = bridge.provider_protocol(Path(temp))
            self.assertEqual(outcome["state"], "absent")
            self.assertIsNone(outcome["version"])
            self.assertIn("publishes no provider-bridge protocol advertisement", outcome["reason"])

    def test_unusable_advertisements_stay_apart_from_absent_ones(self):
        damaged = (
            ({"protocol_version": "1.0"}, "major.minor.patch"),
            ({"protocol_supported": {"minimum": "1.0.0"}}, "minimum and maximum"),
            ({"protocol_supported": {"minimum": "2.0.0", "maximum": "1.0.0"}}, "ordered"),
            ({"protocol_supported": {"minimum": "1.0.0", "maximum": "2.0.0"}}, "ordered"),
            ({"protocol_version": "1.5.0"}, "outside its own supported range"),
            ({"schema": "zarc.studio-provider-bridge-protocol/2"}, "schema identifier"),
            ({"compatibility": "best_effort"}, "compatibility rule"),
            ({"acceptance": "PASS"}, "acceptance"),
            ({"scope": ""}, "bounded description"),
            ({"protocol_supported": {"minimum": "1.0.0", "maximum": "1.0.0", "extra": "1.0.0"}},
             "protocol_supported"),
        )
        with tempfile.TemporaryDirectory() as temp:
            for changes, expected in damaged:
                with self.subTest(changes=sorted(changes)):
                    root = Path(temp) / ("-".join(sorted(changes)))
                    self.document(root, **changes)
                    outcome = bridge.provider_protocol(root)
                    self.assertEqual(outcome["state"], "invalid")
                    self.assertIsNone(outcome["version"])
                    self.assertIn(expected, outcome["reason"])

    def test_unparseable_and_repeated_fields_are_refused(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path = root / bridge.PROTOCOL_PATH
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("{", encoding="utf-8")
            self.assertIn("not valid JSON", bridge.provider_protocol(root)["reason"])
            path.write_text('{"schema": "x", "schema": "y"}', encoding="utf-8")
            self.assertIn("repeats the field schema", bridge.provider_protocol(root)["reason"])
            path.write_bytes(b"\xff\xfe\x00")
            self.assertIn("not valid JSON", bridge.provider_protocol(root)["reason"])
            path.write_text(json.dumps([1, 2]), encoding="utf-8")
            self.assertIn("not a JSON object", bridge.provider_protocol(root)["reason"])

    def test_discovery_carries_the_protocol_alongside_the_revision(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path = self.document(root)
            path.write_bytes(bridge.pinned_protocol_bytes())
            runner = SimpleNamespace(run=lambda argv, cwd: b"")
            with patch.object(bridge, "checkout", return_value="b" * 40):
                info = bridge.discovery(runner, root, "b" * 40)
            self.assertEqual(info["source_revision"], "b" * 40)
            self.assertEqual(info["provider_protocol"],
                             {"state": "advertised", "version": "1.0.0",
                              "supported": ["1.0.0", "1.0.0"], "reason": None})
            path.write_bytes(path.read_bytes() + b"\n")
            with patch.object(bridge, "checkout", return_value="b" * 40):
                drift = bridge.discovery(runner, root, "b" * 40)
            self.assertEqual(drift["provider_protocol"]["state"], "invalid")
            self.assertIn("differs from the admitted", drift["provider_protocol"]["reason"])
            path.unlink()
            with patch.object(bridge, "checkout", return_value="b" * 40):
                silent = bridge.discovery(runner, root, "b" * 40)
            self.assertEqual(silent["provider_protocol"]["state"], "absent")
            self.assertEqual(set(silent["providers"]) , set(bridge.PROFILES))

    def test_local_vendor_bytes_and_digests_are_verified(self):
        actual = bridge.pinned_protocol_bytes()
        source = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            vendor = root / "contracts/zarc-interfaces/studio-bridge/provider-protocol.json"
            vendor.parent.mkdir(parents=True)
            vendor.write_bytes(actual)
            (root / "contracts/integrity.json").write_bytes(
                (source / "contracts/integrity.json").read_bytes())
            self.assertEqual(bridge.pinned_protocol_bytes(root), actual)
            vendor.write_bytes(actual.replace(b"NOT RUN", b"INVALID", 1))
            with self.assertRaisesRegex(ValueError, "digest differs"):
                bridge.pinned_protocol_bytes(root)
        with patch.object(bridge, "pinned_protocol_bytes", side_effect=ValueError("fixture")):
            outcome = bridge.admitted_provider_protocol(Path.cwd())
        self.assertEqual(outcome["state"], "invalid")
        self.assertIn("integrity pin", outcome["reason"])


if __name__ == '__main__':
    unittest.main()
