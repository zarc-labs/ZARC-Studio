# SPDX-License-Identifier: MIT
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import unittest
import subprocess
import time

SPEC = importlib.util.spec_from_file_location('bridge', Path(__file__).resolve().parents[1] / 'runtime/bridge.py')
bridge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bridge)

@unittest.skipUnless(sys.platform.startswith('linux'), 'Linux runner required')
class BridgeTests(unittest.TestCase):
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
