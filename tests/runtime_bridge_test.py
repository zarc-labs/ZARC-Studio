# SPDX-License-Identifier: MIT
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

if __name__ == '__main__':
    unittest.main()
