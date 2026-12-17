#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Bounded content-addressed build cache (BLD-018).

Cache key = SHA-256 over the names and digests of all build inputs (source
bytes, toolchain identity, flags). Entries are stored under
`<cache>/entries/<key[:2]>/<key>/` with an atomically written artifact and
metadata sidecar. The cache is bounded by entry count and total bytes; on put,
least-recently-used entries are evicted until both limits hold. An artifact
larger than the whole budget is refused rather than admitted.

A cache hit returns the stored artifact bytes without recomputation; correctness
is digest-keyed, so any changed input produces a different key (miss). Nothing
here qualifies a cached result for acceptance.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import time

SCHEMA = 1
MAX_ENTRIES = 256
MAX_BYTES = 256 * 1024 * 1024
MAX_ARTIFACT_BYTES = 64 * 1024 * 1024
KEY = re.compile(r"^[a-f0-9]{64}$")


def cache_key(inputs):
    """Order-stable digest over a mapping of input name -> bytes."""
    if not isinstance(inputs, dict) or not inputs:
        raise ValueError("Cache inputs must be a non-empty mapping")
    stream = hashlib.sha256()
    for name in sorted(inputs):
        content = inputs[name]
        if not isinstance(content, bytes):
            raise ValueError("Cache input %r is not bytes" % name)
        stream.update(name.encode("utf-8"))
        stream.update(b"\0")
        stream.update(hashlib.sha256(content).digest())
    return stream.hexdigest()


class BuildCache:
    def __init__(self, directory, max_entries=MAX_ENTRIES, max_bytes=MAX_BYTES):
        if not isinstance(max_entries, int) or max_entries < 1:
            raise ValueError("max_entries must be a positive integer")
        if not isinstance(max_bytes, int) or max_bytes < 1:
            raise ValueError("max_bytes must be a positive integer")
        if max_entries > MAX_ENTRIES or max_bytes > MAX_BYTES:
            raise ValueError("Cache limits exceed the bounded ceiling")
        self.directory = Path(directory)
        self.max_entries = max_entries
        self.max_bytes = max_bytes

    def _entry_dir(self, key):
        if not isinstance(key, str) or not KEY.match(key):
            raise ValueError("Cache key must be a 64 hex character digest")
        return self.directory / "entries" / key[:2] / key

    def _meta_path(self, key):
        return self._entry_dir(key) / "meta.json"

    def get(self, key):
        """Return {bytes, meta} on a hit, None on a miss. Touches LRU time."""
        entry = self._entry_dir(key)
        artifact, meta_path = entry / "artifact", self._meta_path(key)
        if not artifact.is_file() or not meta_path.is_file():
            return None
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            data = artifact.read_bytes()
        except (OSError, ValueError):
            return None
        if not isinstance(meta, dict) or meta.get("artifactSha256") != hashlib.sha256(data).hexdigest():
            # Corrupt entry: fail-closed removal rather than serving unknown bytes.
            self._remove(key)
            return None
        meta["lastUsed"] = time.time_ns()
        try:
            meta_path.write_text(json.dumps(meta, sort_keys=True), encoding="utf-8")
        except OSError:
            pass
        return {"bytes": data, "key": key,
                "meta": meta.get("meta") if isinstance(meta.get("meta"), dict) else {},
                "artifactSha256": meta.get("artifactSha256")}

    def put(self, key, artifact, meta=None):
        """Store an artifact under its content key, then evict to the limits."""
        if not isinstance(artifact, bytes) or not artifact:
            raise ValueError("Cache artifact must be non-empty bytes")
        if len(artifact) > self.max_bytes:
            raise ValueError("Artifact exceeds the whole cache budget; refused")
        if len(artifact) > MAX_ARTIFACT_BYTES:
            raise ValueError("Artifact exceeds the bounded artifact ceiling; refused")
        entry = self._entry_dir(key)
        entry.mkdir(parents=True, exist_ok=True)
        record = {"schema": SCHEMA, "key": key, "bytes": len(artifact),
                  "artifactSha256": hashlib.sha256(artifact).hexdigest(),
                  "meta": meta if isinstance(meta, dict) else {},
                  "storedAt": time.time_ns(), "lastUsed": time.time_ns()}
        with tempfile.NamedTemporaryFile(dir=entry, delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(artifact)
        os.replace(temporary, entry / "artifact")
        self._meta_path(key).write_text(json.dumps(record, sort_keys=True),
                                        encoding="utf-8")
        self._evict()
        return {"key": key, "bytes": len(artifact)}

    def _remove(self, key):
        entry = self._entry_dir(key)
        for name in ("artifact", "meta.json"):
            try:
                (entry / name).unlink()
            except OSError:
                pass

    def _evict(self):
        base = self.directory / "entries"
        if not base.is_dir():
            return
        entries = []
        for meta_path in base.glob("*/*/meta.json"):
            entry = meta_path.parent
            artifact = entry / "artifact"
            if not artifact.is_file():
                continue
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                meta = {}
            entries.append((meta.get("lastUsed", 0), artifact.stat().st_size, entry))
        entries.sort(key=lambda item: item[0])  # least recently used first
        total = sum(size for _, size, _ in entries)
        index = 0
        while index < len(entries) and (len(entries) - index > self.max_entries
                                        or total > self.max_bytes):
            _, size, entry = entries[index]
            self._remove(entry.name)
            total -= size
            index += 1

    def stats(self):
        base = self.directory / "entries"
        entries, total = 0, 0
        if base.is_dir():
            for artifact in base.glob("*/*/artifact"):
                if artifact.is_file():
                    entries += 1
                    total += artifact.stat().st_size
        return {"entries": entries, "bytes": total,
                "maxEntries": self.max_entries, "maxBytes": self.max_bytes}