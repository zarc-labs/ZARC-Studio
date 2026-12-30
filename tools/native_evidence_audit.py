#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Audit retained paired-native evidence without elevating it to acceptance.

This checks consistency and byte integrity, not the authenticity of the producer.
The producer and CI environment must be trusted independently.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

PROFILES = (
    "native-service", "host-vehicle", "host-socket", "host-guest-pair",
    "host-guests", "native-core",
    *(f"native-core-scenario-{n}" for n in (0, 17, 73, 83, 100)),
)
REVISION = re.compile(r"[a-f0-9]{40}")
DIGEST = re.compile(r"[a-f0-9]{64}")
MAX_JSON = 16 * 1024 * 1024
ORIGINS = {
    "native-service": "fresh-native-core-scenario",
    "native-core-scenario": "fresh-native-core-scenario",
    "host-vehicle": "fresh-compiled-reference-fixture",
    "host-socket": "fresh-compiled-reference-fixture",
    "host-guest-pair": "fresh-native-host-guest-scenario",
    "host-guests": "fresh-native-host-guest-test",
    "native-core": "fresh-native-core-test",
}


def read_bytes(root, relative):
    """Only read regular files beneath the explicitly selected evidence root."""
    root = Path(root).resolve()
    path = root / relative
    if path.is_symlink() or not path.resolve().is_relative_to(root):
        raise ValueError(f"Evidence path escapes root: {relative}")
    if not path.is_file() or path.stat().st_size > MAX_JSON:
        raise ValueError(f"Missing or oversized evidence: {relative}")
    return path.read_bytes()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def document(root, relative):
    data = json.loads(read_bytes(root, relative))
    if not isinstance(data, dict):
        raise ValueError(f"Expected object: {relative}")
    return data


def audit(root, studio, zarc):
    if not REVISION.fullmatch(studio) or not REVISION.fullmatch(zarc):
        raise ValueError("Both expected revisions must be full commit SHAs")
    report = document(root, "report.json")
    if report.get("schema") != "zarc.studio.paired-native-host/1":
        raise ValueError("Unexpected paired report schema")
    if report.get("studio_commit") != studio or report.get("zarc_commit") != zarc:
        raise ValueError("Paired report revision mismatch")
    tap = read_bytes(root, "native.tap")
    if report.get("tap_sha256") != sha(tap):
        raise ValueError("TAP digest mismatch")
    # Re-parse the retained TAP instead of relying on the report's verdict alone.
    from paired_native import TESTS, assess
    tests = assess(tap.decode("utf-8", errors="replace"))
    if (report.get("tests") != tests or any(v != "PASS" for v in tests.values())
            or report.get("exit_code") != 0 or report.get("timed_out") is not False
            or report.get("source_unchanged") is not True
            or report.get("native_host_verdict") != "PASS"):
        raise ValueError("Paired native run failed, changed, or did not execute")
    sessions = []
    for profile in PROFILES:
        prefix = f"native/{profile}/"
        session = document(root, prefix + "session.json")
        provider = read_bytes(root, prefix + "provider.json")
        if (session.get("schema") != "zarc-studio.runtime-session/1"
                or session.get("state") != "COMPLETED"
                or session.get("studio_revision") != studio
                or session.get("source_revision") != zarc
                or session.get("acceptance") != "NOT RUN"
                or session.get("provider_sha256") != sha(provider)):
            raise ValueError(f"Session identity or provider digest mismatch: {profile}")
        expected_profile = "native-core-scenario" if profile.startswith("native-core-scenario-") else profile
        if (session.get("profile") != expected_profile
                or session.get("origin") != ORIGINS[expected_profile]):
            raise ValueError(f"Session profile mismatch: {profile}")
        record = json.loads(provider)
        if profile == "native-service" or expected_profile == "native-core-scenario":
            binary = read_bytes(root, prefix + expected_profile)
            if not DIGEST.fullmatch(record.get("binary_sha256", "")) or sha(binary) != record["binary_sha256"]:
                raise ValueError(f"Binary digest mismatch: {profile}")
        if expected_profile == "native-core-scenario":
            raw = read_bytes(root, prefix + "native.stdout.jsonl")
            if sha(raw) != record.get("stdout_sha256"):
                raise ValueError(f"Native capture digest mismatch: {profile}")
            frames = [json.loads(line) for line in raw.decode().strip().splitlines()]
            if frames != record.get("frames") or frames != session.get("observations", {}).get("frames"):
                raise ValueError(f"Native capture observations mismatch: {profile}")
        sessions.append({"profile": profile, "origin": session.get("origin"),
                         "provider_sha256": sha(provider)})
    return {"schema": "zarc.studio.native-evidence-audit/1", "verdict": "PASS",
            "studio_commit": studio, "zarc_commit": zarc, "sessions": sessions,
            "scope": "RETAINED_HOST_EVIDENCE_INTEGRITY",
            "producer_authentication": "NOT VERIFIED", "emulator_campaign": "NOT RUN",
            "physical_hardware": "NOT RUN", "acceptance": "NOT RUN"}


def classify(root, provision_outcome, execution_outcome, studio, zarc):
    if provision_outcome != "success":
        return {"verdict": "INFRASTRUCTURE_FAILURE", "reason": "Provisioning did not complete"}
    try:
        report = document(root, "report.json")
    except (OSError, ValueError):
        return {"verdict": "INFRASTRUCTURE_FAILURE", "reason": "No readable native run report"}
    if report.get("timed_out") is True:
        return {"verdict": "TIMED_OUT", "reason": "Native campaign exceeded its deadline"}
    if report.get("source_unchanged") is not True:
        return {"verdict": "INFRASTRUCTURE_FAILURE", "reason": "Source identity changed during execution"}
    if execution_outcome != "success" or report.get("native_host_verdict") != "PASS":
        return {"verdict": "EXECUTION_FAILURE", "reason": "Native campaign or test assertions failed"}
    try:
        return audit(root, studio, zarc)
    except (OSError, ValueError, KeyError, TypeError) as error:
        return {"verdict": "EVIDENCE_FAILURE", "reason": str(error)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--studio", required=True)
    parser.add_argument("--zarc", required=True)
    parser.add_argument("--provision-outcome", default="success")
    parser.add_argument("--execution-outcome", default="success")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = classify(args.root, args.provision_outcome, args.execution_outcome, args.studio, args.zarc)
    encoded = json.dumps(result, indent=2) + "\n"
    if args.output:
        args.output.write_text(encoded, encoding="utf-8")
    print(encoded, end="")
    sys.exit(0 if result["verdict"] == "PASS" else 1)
