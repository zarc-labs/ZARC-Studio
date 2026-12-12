#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Read-only vehicle observation presentation over a trusted ZARC checkout."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = None
snapshot = None
LiveView = None
VENDOR = {"three.min.js": "text/javascript; charset=utf-8",
          "three-license.txt": "text/plain; charset=utf-8"}
POLICY = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

def git(source, *args):
    return subprocess.check_output(["git", "-C", str(source), *args])

def configure(source, commit):
    global ROOT, snapshot, LiveView
    source = source.resolve()
    if not re.fullmatch(r"[a-f0-9]{40}", commit) or git(source, "rev-parse", "HEAD").decode().strip() != commit:
        raise ValueError("Exact trusted ZARC revision required")
    if git(source, "status", "--porcelain", "--untracked-files=no").strip():
        raise ValueError("Use a clean ZARC checkout")
    if ROOT is not None:
        if ROOT != source:
            raise ValueError("One upstream checkout per viewer process")
        return
    directory = source / "simulation/virtual-lab/visualization"
    names = ("vehicle_observations", "vehicle_studio")
    name = next((n for n in names if (directory / (n + ".py")).is_file()), None)
    if name is None:
        raise ValueError("ZARC vehicle observation provider unavailable")
    for path in [directory / (name + ".py"), directory / "vehicle_live_view.py",
                 *(source / "website/vendor" / n for n in VENDOR)]:
        if path.is_symlink() or source not in path.resolve().parents:
            raise ValueError("Unexpected provider or vendor path")
        if path.read_bytes() != git(source, "show", f"{commit}:{path.relative_to(source).as_posix()}"):
            raise ValueError("Provider or vendor bytes differ from committed source")
    sys.path[:0] = [str(directory), str(source / "src"), str(source)]
    provider = importlib.import_module(name)
    signals = importlib.import_module("vehicle_live_view")
    if Path(provider.__file__).resolve() != directory / (name + ".py") or Path(signals.__file__).resolve() != directory / "vehicle_live_view.py":
        raise ValueError("Unexpected imported provider")
    snapshot, LiveView, ROOT = provider.snapshot, signals.LiveView, source

def make_server(trace,port=0):
    if ROOT is None:
        raise ValueError("Configure a trusted ZARC checkout first")
    page=Path(__file__).with_name("vehicle-studio.html").read_bytes()
    live=Path(__file__).with_name("vehicle-live-3d.html").read_bytes()
    view=LiveView()
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass
        def do_GET(self):
            try:
                if self.headers.get("Host")!="127.0.0.1:"+str(self.server.server_port):
                    self.send_error(403)
                    return
                if self.path=="/":
                    content,kind=page,"text/html; charset=utf-8"
                elif self.path=="/live":
                    content,kind=live,"text/html; charset=utf-8"
                elif self.path=="/api/state":
                    content,kind=json.dumps(snapshot(trace)).encode(),"application/json"
                elif self.path=="/api/live":
                    content,kind=json.dumps(view.observe(snapshot(trace))).encode(),"application/json"
                elif self.path.startswith("/vendor/"):
                    name=self.path[len("/vendor/"):]
                    if name not in VENDOR:
                        self.send_error(404)
                        return
                    content,kind=(ROOT/"website/vendor"/name).read_bytes(),VENDOR[name]
                else:
                    self.send_error(404)
                    return
            except OSError:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type",kind)
            self.send_header("Content-Length",str(len(content)))
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Content-Security-Policy",POLICY)
            self.end_headers()
            self.wfile.write(content)
    return ThreadingHTTPServer(("127.0.0.1",port),Handler)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--trace", type=Path, required=True)
    parser.add_argument("--port", type=int, default=8767)
    args = parser.parse_args()
    try:
        configure(args.source, args.commit)
        with make_server(args.trace, args.port) as httpd:
            print(f"Read-only vehicle observations: http://127.0.0.1:{httpd.server_port}/live", flush=True)
            httpd.serve_forever()
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, str(error) + "\n")
    return 0

if __name__ == "__main__":
    sys.exit(main())
