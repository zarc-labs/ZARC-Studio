#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Read-only local P01 UART view backed by a trusted revision of ZARC."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys

HERE = Path(__file__).resolve().parent
PARSER_PATHS = (
    "simulation/virtual-lab/verification/p01_observations.py",
    "simulation/virtual-lab/visualization/p01_studio.py",
)
POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

def git(source, *args):
    return subprocess.check_output(["git", "-C", str(source), *args])

def load_snapshot(source, commit):
    source = source.resolve()
    if not re.fullmatch(r"[a-f0-9]{40}", commit) or git(source, "rev-parse", "HEAD").decode().strip() != commit:
        raise ValueError("Exact trusted ZARC checkout required")
    if git(source, "status", "--porcelain", "--untracked-files=no").strip():
        raise ValueError("Use a clean source checkout")
    for path in PARSER_PATHS:
        target = source / path
        if not target.is_file() or target.is_symlink() or source not in target.resolve().parents:
            continue
        if target.read_bytes() != git(source, "show", f"{commit}:{path}"):
            raise ValueError("Parser content differs from committed source")
        spec = importlib.util.spec_from_file_location("zarc_p01_observations", target)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        if not callable(module.snapshot):
            raise ValueError("Unsupported P01 observation interface")
        return module.snapshot
    raise ValueError("P01 observation provider unavailable at selected ZARC revision")

def make_server(snapshot, captures, guest, port=0):
    page = (HERE / "p01-studio.html").read_bytes()
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
                self.send_error(403)
                return
            try:
                if self.path == "/":
                    data, kind = page, "text/html; charset=utf-8"
                elif self.path == "/api/state":
                    data = json.dumps(snapshot(captures, guest)).encode("utf-8")
                    kind = "application/json; charset=utf-8"
                else:
                    self.send_error(404)
                    return
            except (OSError, ValueError):
                self.send_error(503, "Observation unavailable")
                return
            self.send_response(200)
            for name, value in (
                ("Content-Type", kind), ("Content-Length", str(len(data))),
                ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"),
                ("Content-Security-Policy", POLICY),
            ):
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(data)
    return ThreadingHTTPServer(("127.0.0.1", port), Handler)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--captures", type=Path, required=True)
    parser.add_argument("--guest", type=Path, required=True)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    try:
        snapshot = load_snapshot(args.source, args.commit)
        with make_server(snapshot, args.captures, args.guest, args.port) as server:
            print(f"Read-only P01 Studio: http://127.0.0.1:{server.server_port}", flush=True)
            server.serve_forever()
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, str(error) + "\n")
    return 0

if __name__ == "__main__":
    sys.exit(main())
