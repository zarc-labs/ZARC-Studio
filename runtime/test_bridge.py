# SPDX-License-Identifier: MIT
import os
from pathlib import Path
import sys
import tempfile
import unittest
import bridge

class BridgeTests(unittest.TestCase):
    def test_bounded_success(self):
        with tempfile.TemporaryDirectory() as d:
            raw,err=bridge.bounded([sys.executable,"-c","print('ok')"],cwd=d,timeout=5)
            self.assertEqual(raw,b"ok\n")
            self.assertEqual(err,b"")
    def test_timeout_cancel_and_limit(self):
        with tempfile.TemporaryDirectory() as d:
            command=[sys.executable,"-c","import time; time.sleep(30)"]
            with self.assertRaises(bridge.TimedOut):
                bridge.bounded(command,cwd=d,timeout=.1)
            with self.assertRaises(bridge.Cancelled):
                bridge.bounded(command,cwd=d,timeout=5,cancel=lambda:True)
            with self.assertRaises(bridge.Failure):
                bridge.bounded([sys.executable,"-c","print('x'*10000)"],cwd=d,timeout=5,limit=100)
    def test_failed_process(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(bridge.Failure):
                bridge.bounded([sys.executable,"-c","raise SystemExit(4)"],cwd=d,timeout=5)
    @unittest.skipUnless(os.environ.get("ZARC_SOURCE"),"requires actual pinned ZARC checkout")
    def test_actual_execution(self):
        root=Path(os.environ["ZARC_SOURCE"])
        revision=bridge.PIN
        self.assertEqual(bridge.discovery(root,revision)["revision"],revision)
        with tempfile.TemporaryDirectory() as d:
            for value in (0,73,100):
                r=bridge.run("native-core",root,revision,Path(d)/str(value),value=value)
                self.assertEqual(r["state"],"COMPLETED",r.get("error"))
                self.assertTrue(r["verified_observations"])
                self.assertEqual(r["result"]["observations"][2]["value"],value)
                self.assertEqual(r["result"]["observations"][5]["services"],[3,3])
                self.assertEqual(r["result"]["build"]["binary_sha256"],bridge.sha(Path(d)/str(value)/"native-scenario"))
            for provider in ("reference-host","reference-socket"):
                r=bridge.run(provider,root,revision,Path(d)/provider,timeout=180)
                self.assertEqual(r["state"],"COMPLETED",r.get("error"))
                self.assertEqual(len(r["result"]["observations"]),24)
                self.assertEqual(r["origin"],"COMPILED_REFERENCE_FIXTURE")
            with self.assertRaises(bridge.Failure):
                bridge.checkout(root,"0"*40)
            with self.assertRaises(bridge.Failure):
                bridge.run("reference-host",root,revision,Path(d)/"refused",value=10)

if __name__=="__main__":
    unittest.main()
