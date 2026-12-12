# SPDX-License-Identifier: MIT
from http.client import HTTPConnection
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest

from p01_view import load_snapshot, make_server

class ObserverTest(unittest.TestCase):
    def test_revision_and_observation_http_boundary(self):
        source = Path(os.environ["ZARC_SOURCE"])
        commit = os.environ["ZARC_COMMIT"]
        with self.assertRaises(ValueError):
            load_snapshot(source, "0" * 40)
        snapshot = load_snapshot(source, commit)
        with TemporaryDirectory() as tmp:
            directory = Path(tmp)
            guest = directory / "guest.uart"
            missing = snapshot(directory, guest)
            self.assertEqual(missing["nodes"]["front"]["capture"], "MISSING")
            (directory / "front.uart").write_text(
                "ZARC-P01-NET front READY runtime=1\nZARC-P01-PLANT front adc=42 demand=1 output=0 seq=9\n")
            with make_server(snapshot, directory, guest) as server:
                thread = Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    def fetch(path, headers=None):
                        c = HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                        try:
                            c.request("GET", path, headers=headers or {})
                            r = c.getresponse()
                            return r.status, dict(r.getheaders()), r.read()
                        finally:
                            c.close()
                    code, headers, body = fetch("/")
                    self.assertEqual(code, 200)
                    self.assertIn(b"Read-only native UART observer", body)
                    self.assertIn("frame-ancestors 'none'", headers["Content-Security-Policy"])
                    code, _, body = fetch("/api/state")
                    self.assertEqual(code, 200)
                    state = json.loads(body)
                    self.assertEqual(state["nodes"]["front"]["last_sample"]["adc"], 42)
                    self.assertEqual(state["nodes"]["rear"]["capture"], "MISSING")
                    self.assertIn("not proof", state["scope"])
                    self.assertEqual(fetch("/api/state", {"Host": "invalid.example"})[0], 403)
                    self.assertEqual(fetch("/unknown")[0], 404)
                finally:
                    server.shutdown()
                    thread.join(timeout=5)

if __name__ == "__main__":
    unittest.main()
