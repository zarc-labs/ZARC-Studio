# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Validate and publish the reviewed component reuse inventory (ARC-002)."""
import argparse
import copy
import json
import sys
import architecture

CATALOG = "architecture/reuse-catalog.json"
DECISIONS = {"reuse", "adapter", "retain-only"}
EXCLUDED = {"test", "tooling"}


def validate_catalog(document, owner):
    if document.get("schema") != 1 or document.get("task") != "ARC-002":
        raise ValueError("unexpected catalog schema or task")
    if not isinstance(document.get("scope"), str) or not document["scope"].strip():
        raise ValueError("missing catalog scope")
    components = document.get("components")
    if not isinstance(components, list) or not components:
        raise ValueError("missing components")
    expected = {path for path, layer in owner.items() if layer not in EXCLUDED}
    seen, ids = set(), set()
    for entry in components:
        ident = entry.get("id")
        if not isinstance(ident, str) or not ident.strip() or ident in ids:
            raise ValueError("invalid or duplicate component ID")
        ids.add(ident)
        decision = entry.get("decision")
        if decision not in DECISIONS:
            raise ValueError(f"{ident}: unknown reuse decision")
        if not isinstance(entry.get("rationale"), str) or not entry["rationale"].strip():
            raise ValueError(f"{ident}: missing rationale")
        paths, tests = entry.get("paths"), entry.get("tests")
        if not isinstance(paths, list) or not paths or not isinstance(tests, list) or not tests:
            raise ValueError(f"{ident}: missing paths or review tests")
        for path in paths:
            if path not in expected or owner[path] != entry.get("layer"):
                raise ValueError(f"{ident}: unclassified or wrong-layer path {path}")
            if path in seen:
                raise ValueError(f"duplicate component path {path}")
            seen.add(path)
            # No "legacy" layer exists in architecture/boundaries.json, so a
            # legacy retain-only guard would be dead code; layer correctness
            # is already enforced by the owner[path] check above.
        if len(set(tests)) != len(tests) or any(owner.get(path) != "test" for path in tests):
            raise ValueError(f"{ident}: unknown or duplicate review test")
    if seen != expected:
        raise ValueError("missing component paths: " + ", ".join(sorted(expected - seen)))
    return {"components": len(ids), "classified_modules": len(seen)}


def load():
    manifest = architecture.load()
    sources = architecture.read_sources(architecture.files_on_disk(manifest))
    problems, _, owner, _ = architecture.check_document(manifest, sources)
    if problems:
        raise ValueError("invalid architecture: " + "; ".join(problems))
    document = json.loads((architecture.ROOT / CATALOG).read_text(encoding="utf-8"))
    return document, owner


def self_test(document, owner):
    cases = [
        (lambda d: d["components"].pop(), "missing component paths"),
        (lambda d: d["components"].append(copy.deepcopy(d["components"][0])), "duplicate component ID"),
        (lambda d: d["components"][0]["paths"].append(d["components"][0]["paths"][0]), "duplicate component path"),
        (lambda d: d["components"][0].update(layer="legacy"), "wrong-layer path"),
        (lambda d: d["components"][0].update(tests=["tests/nonexistent.mjs"]), "unknown or duplicate review test"),
        (lambda d: d["components"][-1].update(tests=[]), "missing paths or review tests"),
        (lambda d: d["components"][0].update(rationale=""), "missing rationale"),
        (lambda d: d["components"][0].update(decision="unknown"), "unknown reuse decision"),
    ]
    for mutate, expected in cases:
        candidate = copy.deepcopy(document)
        mutate(candidate)
        try:
            validate_catalog(candidate, owner)
        except ValueError as error:
            if expected not in str(error):
                raise ValueError(f"expected {expected!r}, received {error}") from error
        else:
            raise ValueError(f"invalid catalog accepted: {expected}")
    print(f"{len(cases)} negative catalog cases rejected")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    document, owner = load()
    result = validate_catalog(document, owner)
    if args.self_test:
        self_test(document, owner)
    else:
        print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, TypeError, KeyError) as error:
        print(f"reuse catalog: {error}", file=sys.stderr)
        sys.exit(1)
