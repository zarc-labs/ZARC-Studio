#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Run the existing actual-native Studio regression against an exact ZARC commit."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

TESTS = (
    "revision discovery and actual native runtime session",
    "actual upstream host-vehicle",
    "actual upstream host-socket",
    "actual upstream host-guest-pair",
    "actual upstream host-guests",
    "actual upstream native-core",
    "actual configurable core request and event queue (two distinct stimuli)",
)

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], text=True).strip()

def requirements_manifest(source):
    # Declared by the baseline record so a ZARC re-layout is a one-field change.
    record = Path(__file__).resolve().parents[1] / "requirements/upstream-baseline.json"
    directory = json.loads(record.read_text(encoding="utf-8"))["source"]["path"]
    return source / directory / "manifest.json"

def assess(tap):
    """Require each selected test exactly once, passed and not skipped."""
    results = {}
    for name in TESTS:
        matches = re.findall(r"^(not ok|ok) \d+ - " + re.escape(name) + r"([^\r\n]*)$", tap, re.M)
        results[name] = ("PASS" if matches == [("ok", "")] else "FAIL_OR_NOT_RUN")
    return results

def check(source, commit):
    """Validate the exact-revision source preconditions of run() without
    executing any native campaign; every execution field stays NOT RUN. The
    Studio tree state is reported as data: run() still requires both trees
    clean before launching."""
    studio = Path(__file__).resolve().parents[1]
    source = source.resolve()
    if not re.fullmatch(r"[a-f0-9]{40}", commit) or git(source, "rev-parse", "HEAD") != commit:
        raise ValueError("Exact ZARC revision required")
    if source == studio:
        raise ValueError("Use separate source and an external evidence directory")
    if git(source, "status", "--porcelain", "--untracked-files=no"):
        raise ValueError("Tracked source must be clean")
    manifest = requirements_manifest(source)
    report = {
        "schema": "zarc.studio.paired-native-host-check/1",
        "zarc_commit": commit, "studio_commit": git(studio, "rev-parse", "HEAD"),
        "studio_tracked_clean": not git(studio, "status", "--porcelain", "--untracked-files=no"),
        "requirements_manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
        "preconditions": "OK", "native_campaign": "NOT RUN",
        "emulator_campaign": "NOT RUN", "physical_hardware": "NOT RUN",
        "requirement_acceptance": "NOT RUN",
    }
    print(json.dumps(report, indent=2))
    return 0

def run(source, commit, output):
    studio = Path(__file__).resolve().parents[1]
    source, output = source.resolve(), output.resolve()
    if not re.fullmatch(r"[a-f0-9]{40}", commit) or git(source, "rev-parse", "HEAD") != commit:
        raise ValueError("Exact ZARC revision required")
    if source == studio or any(root == output or root in output.parents for root in (source, studio)):
        raise ValueError("Use separate source and an external evidence directory")
    for root in (source, studio):
        if git(root, "status", "--porcelain", "--untracked-files=no"):
            raise ValueError("Tracked source must be clean")
    studio_revision = git(studio, "rev-parse", "HEAD")
    manifest = requirements_manifest(source)
    manifest_digest = hashlib.sha256(manifest.read_bytes()).hexdigest()
    output.mkdir(parents=True, exist_ok=False)
    env = dict(os.environ, ZARC_SOURCE=str(source), ZARC_COMMIT=commit,
               ZARC_RUNTIME_EVIDENCE=str(output / "native"))
    pattern = "^(?:" + "|".join(re.escape(name) for name in TESTS) + ")$"
    log = output / "native.tap"
    timed_out = False
    with log.open("wb") as stream:
        try:
            result = subprocess.run(
                ["node", "--test", "--test-reporter=tap", "--test-name-pattern=" + pattern,
                 "tests/runtime-bridge.test.mjs"], cwd=studio, env=env,
                stdout=stream, stderr=subprocess.STDOUT, timeout=1800, check=False)
            code = result.returncode
        except subprocess.TimeoutExpired:
            timed_out, code = True, None
    tests = assess(log.read_text(encoding="utf-8", errors="replace"))
    unchanged = all(git(root, "rev-parse", "HEAD") == rev and
                    not git(root, "status", "--porcelain", "--untracked-files=no")
                    for root, rev in ((source, commit), (studio, studio_revision)))
    passed = code == 0 and unchanged and all(v == "PASS" for v in tests.values())
    report = {
        "schema": "zarc.studio.paired-native-host/1",
        "zarc_commit": commit, "studio_commit": studio_revision,
        "requirements_manifest_sha256": manifest_digest,
        "tests": tests, "exit_code": code, "timed_out": timed_out,
        "source_unchanged": unchanged,
        "tap_sha256": hashlib.sha256(log.read_bytes()).hexdigest(),
        "native_host_verdict": "PASS" if passed else "FAIL_OR_NOT_RUN",
        "emulator_campaign": "NOT RUN", "physical_hardware": "NOT RUN",
        "requirement_acceptance": "NOT RUN",
    }
    (output / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0 if passed else 1

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--check", action="store_true",
                        help="validate exact-revision preconditions without running the native campaign")
    args = parser.parse_args()
    try:
        if args.check:
            if args.output is not None:
                parser.error("--output is not used with --check")
            sys.exit(check(args.source, args.commit))
        if args.output is None:
            parser.error("--output is required unless --check is given")
        sys.exit(run(args.source, args.commit, args.output))
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, str(error) + "\n")
