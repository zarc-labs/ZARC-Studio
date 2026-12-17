# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Repeatable source-level stack assessment for ARC-003 and ARC-004.

This is a read-only development check, not a platform benchmark or release gate
that grants binary admission. Keep the existing licence and architecture gates.
"""
import argparse
import copy
import hashlib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
INPUTS = (
    "architecture/platform-stack.json",
    "package.json",
    "package-lock.json",
    ".github/workflows/verify.yml",
    "tools/verify-offline-install.sh",
    "desktop/main.mjs",
    "index.html",
    "lab/renderer.mjs",
    "tools/licence-policy.mjs",
)
PIN = re.compile(r"^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$")
EXPECTED_QUALIFICATION = {
    "nativeFramework": "NOT_QUALIFIED",
    "installer": "NOT_QUALIFIED",
    "hostMatrix": "NOT_QUALIFIED",
    "performanceComparison": "NOT_RUN",
    "productAcceptance": "NOT_RUN",
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def object_value(value, name):
    require(isinstance(value, dict), name + " must be an object")
    return value


def workflow_value(workflow, field):
    matches = re.findall(
        r"^\s*" + re.escape(field) + r":\s*['\"]?([A-Za-z0-9.-]+)['\"]?\s*$",
        workflow, flags=re.MULTILINE,
    )
    require(len(matches) == 1, "expected one workflow field: " + field)
    return matches[0]


def assess(review, package, lock, workflow, available, installer):
    for value, name in ((review, "review"), (package, "package"), (lock, "lock")):
        object_value(value, name)
    require(review.get("schema") == 1 and review.get("tasks") == ["ARC-003", "ARC-004"],
            "unrecognized stack review")
    require(review.get("selection") == "browser-node-loopback",
            "framework selection requires a new reviewed implementation")
    candidates = review.get("candidates")
    require(isinstance(candidates, list) and all(isinstance(x, dict) for x in candidates),
            "invalid candidate list")
    states = {"browser-node-loopback": "retain-current", "electron": "deferred-candidate",
              "tauri": "deferred-candidate"}
    require(len(candidates) == len(states) and
            {x.get("id"): x.get("state") for x in candidates} == states,
            "incomplete or inconsistent candidate comparison")
    for candidate in candidates:
        require(all(isinstance(candidate.get(k), str) and candidate[k].strip()
                    for k in ("integration", "tradeoff")), "missing comparison rationale")
    require(review.get("qualification") == EXPECTED_QUALIFICATION,
            "source review cannot confer qualification")
    require(package.get("type") == "module", "reviewed ES-module stack changed")
    for field in ("devDependencies", "optionalDependencies", "peerDependencies"):
        require(not package.get(field), "unreviewed dependency scope: " + field)
    dependencies = object_value(package.get("dependencies"), "runtime dependencies")
    require(dependencies == review.get("runtimeDependencies") and dependencies,
            "runtime dependency inventory changed; review required")
    require(all(isinstance(v, str) and PIN.fullmatch(v) for v in dependencies.values()),
            "dependency versions must be exact pins")
    require(lock.get("lockfileVersion") == 3, "unexpected lockfile schema")
    require(all(lock.get(k) == package.get(k) for k in ("name", "version")),
            "package/lock identity mismatch")
    packages = object_value(lock.get("packages"), "locked packages")
    root = object_value(packages.get(""), "locked root package")
    require(all(root.get(k) == package.get(k) for k in ("name", "version")),
            "locked root identity mismatch")
    require(root.get("dependencies") == dependencies, "locked root dependencies mismatch")
    for field in ("devDependencies", "optionalDependencies", "peerDependencies"):
        require(not root.get(field), "unreviewed locked dependency scope: " + field)
    recorded = object_value(review.get("reviewedLockEntries"), "reviewed lock entries")
    require(set(packages) - {""} == set(recorded), "locked dependency inventory changed")
    for path, expected in recorded.items():
        entry = object_value(packages[path], "locked entry " + path)
        object_value(expected, "reviewed entry " + path)
        actual = {k: entry.get(k) for k in ("version", "integrity", "resolved")}
        require(actual == expected, "locked dependency pin or integrity changed: " + path)
        require(isinstance(actual["version"], str) and PIN.fullmatch(actual["version"]),
                "invalid locked version: " + path)
        require(isinstance(actual["integrity"], str) and
                re.fullmatch(r"sha512-[A-Za-z0-9+/]{86}==", actual["integrity"]),
                "invalid locked integrity: " + path)
        require(isinstance(actual["resolved"], str) and actual["resolved"].startswith("https://"),
                "invalid locked source: " + path)
    for name, version in dependencies.items():
        require(recorded.get("node_modules/" + name, {}).get("version") == version,
                "direct dependency pin mismatch: " + name)
    launch = {
        "script": "node desktop/main.mjs", "host": "desktop/main.mjs",
        "workspace": "index.html", "renderer": "lab/renderer.mjs",
    }
    require(review.get("launch") == launch, "reviewed entry points changed")
    require(object_value(package.get("scripts"), "scripts").get("start:workspace") == launch["script"],
            "workspace launch command changed")
    require(all(launch[k] in available for k in ("host", "workspace", "renderer")),
            "workspace entry point missing")
    toolchain = {"node": workflow_value(workflow, "node-version"),
                 "python": workflow_value(workflow, "python-version"),
                 "runner": workflow_value(workflow, "runs-on")}
    require(toolchain == review.get("toolchain"), "CI toolchain changed; review required")
    require("bash tools/verify-offline-install.sh" in workflow,
            "reviewed dependency install step is not invoked by the workflow")
    require("npm ci --ignore-scripts" in installer, "reviewed dependency install command missing")
    return {
        "schema": 1,
        "selection": review["selection"],
        "candidates": candidates,
        "frontend": review["frontend"],
        "scope": review["scope"],
        "runtimeDependencies": dependencies,
        "lockedPackages": len(recorded),
        "toolchain": toolchain,
        "launch": launch,
        "qualification": dict(EXPECTED_QUALIFICATION),
        "limitations": [
            "CI runtime major/minor versions and ubuntu-latest are not immutable host image pins.",
            "Lock integrity describes admitted npm bytes, not a qualified binary runtime.",
            "No comparative CPU/GPU, startup, memory or native-window measurement was executed.",
        ],
    }


def load_inputs(root):
    data = {path: (root / path).read_bytes() for path in INPUTS}
    review, package, lock = (json.loads(data[path]) for path in INPUTS[:3])
    return data, (review, package, lock, data[INPUTS[3]].decode("utf-8"), set(data),
                  data[INPUTS[4]].decode("utf-8"))


def self_test(arguments):
    mutations = (
        (lambda a: a[0].update(schema=2), "unrecognized stack review"),
        (lambda a: a[0].update(selection="electron"), "framework selection"),
        (lambda a: a[0]["candidates"].pop(), "candidate comparison"),
        (lambda a: a[0]["qualification"].update(hostMatrix="QUALIFIED"), "cannot confer qualification"),
        (lambda a: a[1]["dependencies"].update(babylonjs="^7.54.3"), "runtime dependency inventory"),
        (lambda a: a[1].update(devDependencies={"unreviewed": "1.0.0"}), "unreviewed dependency scope"),
        (lambda a: a[2]["packages"].update({"node_modules/unreviewed": {}}), "locked dependency inventory"),
        (lambda a: a[2]["packages"]["node_modules/babylonjs"].update(integrity="sha512-invalid"),
         "locked dependency pin or integrity"),
        (lambda a: a[1]["scripts"].update({"start:workspace": "node other.mjs"}), "workspace launch command"),
        (lambda a: a[4].remove("index.html"), "workspace entry point missing"),
        (lambda a: a.__setitem__(3, a[3].replace("node-version: '22'", "node-version: '23'")),
         "CI toolchain changed"),
        (lambda a: a.__setitem__(5, a[5].replace("npm ci --ignore-scripts", "npm install")),
         "reviewed dependency install command missing"),
        (lambda a: a.__setitem__(3, a[3].replace("bash tools/verify-offline-install.sh", "bash tools/other.sh")),
         "not invoked by the workflow"),
    )
    for mutate, expected in mutations:
        candidate = copy.deepcopy(list(arguments))
        mutate(candidate)
        try:
            assess(*candidate)
        except ValueError as error:
            require(expected in str(error), "unexpected refusal: " + str(error))
        else:
            raise ValueError("invalid stack accepted: " + expected)
    print(f"{len(mutations)} negative platform stack cases rejected")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    data, arguments = load_inputs(ROOT)
    result = assess(*arguments)
    if args.self_test:
        self_test(arguments)
    else:
        result["inputSha256"] = {
            path: hashlib.sha256(content).hexdigest() for path, content in data.items()
        }
        print(json.dumps(result, sort_keys=True, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as error:
        print("platform stack: " + str(error), file=sys.stderr)
        sys.exit(1)
