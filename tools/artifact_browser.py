#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Artifact browsing over the retained-artifact ledger (BLD-023).

The retained-artifact ledger is a JSON document listing artifacts with a
relative path, byte size, SHA-256 digest and provenance fields. This module
offers listing, digest presentation, provenance and bounded reads over that
ledger. Paths must stay inside the ledger root (no escape), files must be
regular and within their recorded size, and every read re-verifies the recorded
digest and refuses mismatches. Nothing here qualifies artifacts for acceptance.

Ledger schema: zarc-studio.artifact-ledger/1
"""
import hashlib
import json
from pathlib import Path
import re

SCHEMA = "zarc-studio.artifact-ledger/1"
MAX_LEDGER_BYTES = 1024 * 1024
MAX_ARTIFACTS = 512
MAX_READ_BYTES = 16 * 1024 * 1024
ARTIFACT_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
SHA = re.compile(r"^[a-f0-9]{64}$")


class LedgerError(RuntimeError):
    """Fail-closed ledger refusal carrying the stated reason."""


def digest(data):
    return hashlib.sha256(data).hexdigest()


def validate_ledger(document):
    if not isinstance(document, dict) or document.get("schema") != SCHEMA:
        raise LedgerError("Ledger schema is not supported")
    artifacts = document.get("artifacts")
    if not isinstance(artifacts, list) or not artifacts or len(artifacts) > MAX_ARTIFACTS:
        raise LedgerError("Ledger must list 1..%d artifacts" % MAX_ARTIFACTS)
    checked, seen = [], set()
    for item in artifacts:
        if not isinstance(item, dict):
            raise LedgerError("Ledger entry is not an object")
        ident = item.get("id")
        if not isinstance(ident, str) or not ARTIFACT_ID.match(ident):
            raise LedgerError("Ledger entry has an invalid artifact id %r" % (ident,))
        if ident in seen:
            raise LedgerError("Ledger repeats artifact id %r" % ident)
        seen.add(ident)
        name = item.get("path")
        if not isinstance(name, str) or not name or "\\" in name or "\0" in name:
            raise LedgerError("Artifact %r has an invalid path" % ident)
        probe = Path(name)
        if probe.is_absolute() or probe.drive or name.startswith("/") or ".." in probe.parts:
            raise LedgerError("Artifact path %r leaves the ledger root" % name)
        size = item.get("bytes")
        if not isinstance(size, int) or size < 0 or size > MAX_READ_BYTES:
            raise LedgerError("Artifact %r records an invalid byte size" % ident)
        pinned = item.get("sha256")
        if not isinstance(pinned, str) or not SHA.match(pinned):
            raise LedgerError("Artifact %r is not digest-pinned" % ident)
        provenance = item.get("provenance")
        if not isinstance(provenance, dict) or not provenance:
            raise LedgerError("Artifact %r has no provenance record" % ident)
        checked.append({"id": ident, "path": name, "bytes": size,
                        "sha256": pinned, "provenance": dict(provenance)})
    return {"schema": SCHEMA, "artifacts": checked}


def load_ledger(ledger_path):
    path = Path(ledger_path)
    if path.stat().st_size > MAX_LEDGER_BYTES:
        raise LedgerError("Ledger exceeds the bounded byte budget")
    return validate_ledger(json.loads(path.read_text(encoding="utf-8")))


class ArtifactBrowser:
    def __init__(self, root, ledger_path):
        self.root = Path(root)
        self.ledger = load_ledger(ledger_path)

    def listing(self):
        """List retained artifacts with digests, sizes and provenance."""
        return {"schema": SCHEMA + "-listing", "count": len(self.ledger["artifacts"]),
                "artifacts": [{"id": a["id"], "path": a["path"], "bytes": a["bytes"],
                               "sha256": a["sha256"], "provenance": a["provenance"]}
                              for a in self.ledger["artifacts"]],
                "acceptance": "NOT RUN"}

    def _resolve(self, artifact_id):
        for artifact in self.ledger["artifacts"]:
            if artifact["id"] == artifact_id:
                return artifact
        raise LedgerError("Unknown artifact id %r" % (artifact_id,))

    def read(self, artifact_id, limit=MAX_READ_BYTES):
        """Bounded read of one artifact; re-verifies the recorded digest."""
        if not isinstance(limit, int) or limit < 1 or limit > MAX_READ_BYTES:
            raise LedgerError("Read limit must be an integer in 1..%d" % MAX_READ_BYTES)
        artifact = self._resolve(artifact_id)
        target = self.root / artifact["path"]
        if not target.is_file():
            raise LedgerError("Retained artifact %r is not a regular file" % artifact_id)
        if target.stat().st_size > min(artifact["bytes"], limit):
            raise LedgerError("Retained artifact %r exceeds its recorded size or read limit"
                              % artifact_id)
        data = target.read_bytes()
        if len(data) > limit:
            raise LedgerError("Retained artifact %r exceeds the read limit" % artifact_id)
        if digest(data) != artifact["sha256"]:
            raise LedgerError("Retained artifact %r digest differs from the ledger pin"
                              % artifact_id)
        return data

    def verify(self):
        """Digest reconciliation of every retained artifact against the ledger."""
        matched, missing, mismatched = [], [], []
        for artifact in self.ledger["artifacts"]:
            target = self.root / artifact["path"]
            if not target.is_file():
                missing.append(artifact["id"])
                continue
            try:
                data = target.read_bytes()
            except OSError:
                missing.append(artifact["id"])
                continue
            if len(data) != artifact["bytes"] or digest(data) != artifact["sha256"]:
                mismatched.append(artifact["id"])
            else:
                matched.append(artifact["id"])
        return {"schema": SCHEMA + "-verification", "matched": matched,
                "missing": missing, "mismatched": mismatched,
                "status": "MATCHED" if not missing and not mismatched else "DIFFERS",
                "acceptance": "NOT RUN"}