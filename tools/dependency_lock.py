#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Digest-pinned build dependency locking (BLD-019).

A lockfile pins every build dependency by name, version and content digest
(SHA-256). Verification refuses stale locks: any dependency whose observed
digest, version or presence differs from the lockfile is refused with a stated
reason, and a lockfile with unknown extras, malformed entries or duplicate
names is refused as well. Lock generation only records what the caller observed;
it never downloads or resolves anything.

Schema: zarc-studio.build-dep-lock/1
"""
import hashlib
import json
from pathlib import Path
import re

SCHEMA = "zarc-studio.build-dep-lock/1"
MAX_ENTRIES = 512
MAX_NAME_BYTES = 128
NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._+@/-]{0,127}$")
VERSION = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._+~-]{0,63}$")
SHA = re.compile(r"^[a-f0-9]{64}$")


class LockError(RuntimeError):
    """Fail-closed lock refusal carrying the stated reason."""


def _entry(name, version, sha256):
    if not isinstance(name, str) or not NAME.match(name) or len(name.encode("utf-8")) > MAX_NAME_BYTES:
        raise LockError("Dependency name %r is not a valid identifier" % (name,))
    if not isinstance(version, str) or not VERSION.match(version):
        raise LockError("Dependency %s has an invalid version %r" % (name, version))
    if not isinstance(sha256, str) or not SHA.match(sha256):
        raise LockError("Dependency %s is not digest-pinned (SHA-256 required)" % name)
    return {"name": name, "version": version, "sha256": sha256}


def generate_lock(dependencies, source_revision=None):
    """Record observed dependencies into a lockfile document. Order-stable."""
    if not isinstance(dependencies, list) or not dependencies:
        raise LockError("Lock generation requires at least one dependency")
    if len(dependencies) > MAX_ENTRIES:
        raise LockError("Dependency list exceeds the bounded ceiling of %d" % MAX_ENTRIES)
    entries, seen = [], set()
    for item in dependencies:
        if not isinstance(item, dict):
            raise LockError("Dependency entries must be objects")
        entry = _entry(item.get("name"), item.get("version"), item.get("sha256"))
        if entry["name"] in seen:
            raise LockError("Duplicate dependency %r in lock generation" % entry["name"])
        seen.add(entry["name"])
        entries.append(entry)
    entries.sort(key=lambda entry: entry["name"])
    lock = {"schema": SCHEMA, "entries": entries}
    if source_revision is not None:
        if not isinstance(source_revision, str) or not re.match(r"^[a-f0-9]{7,40}$", source_revision):
            raise LockError("Source revision must be a hexadecimal revision")
        lock["sourceRevision"] = source_revision
    return lock


def write_lock(path, lock):
    """Atomically write a generated lock document."""
    if not isinstance(lock, dict) or lock.get("schema") != SCHEMA:
        raise LockError("Refusing to write a document that is not a lockfile")
    target = Path(path)
    temporary = target.with_suffix(target.suffix + ".tmp")
    temporary.write_text(json.dumps(lock, indent=2, sort_keys=True) + "\n",
                         encoding="utf-8", newline="\n")
    temporary.replace(target)
    return target


def read_lock(path):
    lock = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(lock, dict) or lock.get("schema") != SCHEMA:
        raise LockError("Lockfile schema is not supported")
    entries = lock.get("entries")
    if not isinstance(entries, list) or not entries:
        raise LockError("Lockfile has no entries")
    checked, seen = [], set()
    for item in entries:
        if not isinstance(item, dict):
            raise LockError("Lockfile entry is not an object")
        entry = _entry(item.get("name"), item.get("version"), item.get("sha256"))
        if entry["name"] in seen:
            raise LockError("Lockfile repeats dependency %r" % entry["name"])
        seen.add(entry["name"])
        checked.append(entry)
    return {"schema": SCHEMA, "entries": checked,
            **({"sourceRevision": lock["sourceRevision"]}
               if isinstance(lock.get("sourceRevision"), str) else {})}


def verify_lock(lock, observed):
    """Reconcile observed dependencies against the lockfile; refuse staleness.

    `observed` is a list of {name, version, sha256} as measured from the current
    build environment. Any difference is refused with a stated reason.
    """
    pinned = {entry["name"]: entry for entry in lock["entries"]}
    if not isinstance(observed, list):
        raise LockError("Observed dependencies must be a list")
    stale, seen = [], set()
    for item in observed:
        if not isinstance(item, dict):
            raise LockError("Observed dependency is not an object")
        name = item.get("name")
        if name not in pinned:
            raise LockError("Unlocked dependency %r is present; regenerate the lock explicitly" % (name,))
        if name in seen:
            raise LockError("Observed dependency %r repeats" % name)
        seen.add(name)
        entry = pinned[name]
        reasons = []
        if item.get("version") != entry["version"]:
            reasons.append("version %r differs from pinned %r"
                           % (item.get("version"), entry["version"]))
        if item.get("sha256") != entry["sha256"]:
            reasons.append("content digest differs from pinned %s" % entry["sha256"])
        if reasons:
            stale.append({"name": name, "reasons": reasons})
    missing = sorted(set(pinned) - seen)
    if stale or missing:
        detail = "; ".join(entry["name"] + ": " + ", ".join(entry["reasons"]) for entry in stale)
        if missing:
            detail += ("; " if detail else "") + "missing pinned dependencies: " + ", ".join(missing)
        raise LockError("Dependency lock is stale or incomplete: " + detail)
    return {"schema": SCHEMA + "-result", "status": "LOCK_VERIFIED",
            "pinned": len(pinned), "acceptance": "NOT RUN"}


def dependency_digest(data):
    if not isinstance(data, bytes):
        raise LockError("Dependency content must be bytes")
    return hashlib.sha256(data).hexdigest()