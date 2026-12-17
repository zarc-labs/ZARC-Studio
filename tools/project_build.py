"""Trusted local bridge for exact stored-project per-ECU host builds."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import argparse
import json
import os
from pathlib import Path
import shutil
import re
import signal
import sys

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from runtime.bridge import Runner, checkout, file_hash, require, python_call, read_json, namespace_ready, ZEPHYR_PIN


def execute(args):
    cancelled = False
    def stop(*_):
        nonlocal cancelled
        cancelled = True
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    target = args.target_emulation
    runner = Runner(10800 if target else 900, lambda: cancelled)
    source = args.source.resolve(strict=True)
    job = args.job.resolve(strict=True)
    studio_revision = checkout(runner, STUDIO)
    checkout(runner, source, args.commit)
    require(source not in job.parents and STUDIO not in job.parents and
            job not in source.parents and job not in STUDIO.parents, "External build output required")
    project, topology = job / "project.json", job / "topology.json"
    require(file_hash(project) == args.project_sha256 and file_hash(topology) == args.topology_sha256,
            "Build input digest changed")
    environment = None
    extra = []
    tool_identity = {}
    if target:
        require(args.workspace and args.sdk and re.fullmatch(r"[a-f0-9]{64}", args.renode_sha256 or ""),
                "Trusted firmware workspace, SDK and Renode digest required")
        workspace, sdk = (Path(p).resolve(strict=True) for p in (args.workspace, args.sdk))
        require(all(p != job and p not in job.parents and job not in p.parents for p in (workspace, sdk)),
                "External toolchain output required")
        require((workspace / ".west").is_dir() and
                (sdk / "sdk_version").read_text(encoding="utf-8").strip() == "0.17.2",
                "Pinned Zephyr SDK/workspace required")
        checkout(runner, workspace / "zephyr", ZEPHYR_PIN)
        require(namespace_ready(runner, source), "Working PID/network namespace containment required")
        selected = {"renode": shutil.which("renode"), "renode-test": shutil.which("renode-test"),
                    "west": shutil.which("west"),
                    "arm-cc": sdk / "arm-zephyr-eabi/bin/arm-zephyr-eabi-gcc"}
        require(all(selected.values()), "Provisioned firmware tools required")
        selected = {k: Path(p).resolve(strict=True) for k, p in selected.items()}
        tool_identity = {k: file_hash(p) for k, p in selected.items()}
        require(tool_identity["renode"] == args.renode_sha256, "Renode executable identity mismatch")
        version = runner.run([str(selected["renode"]), "--version"], source).decode("utf-8", errors="replace")
        require(re.search(r"\b1\.17\.1\b", version), "Renode 1.17.1 required")
        environment = dict(os.environ, ZEPHYR_BASE=str(workspace / "zephyr"),
                           ZEPHYR_SDK_INSTALL_DIR=str(sdk), ZEPHYR_TOOLCHAIN_VARIANT="zephyr")
        extra = [workspace]
    else:
        require(not (args.workspace or args.sdk or args.renode_sha256), "Unexpected target configuration")
    result = python_call(runner, source,
        "from pathlib import Path; from engineering.simulation.distributed_topology_build import execute; "
        "r=execute(Path(sys.argv[1]),sys.argv[2],Path(sys.argv[3]),sys.argv[4],Path(sys.argv[5]),"
        "zephyr_workspace=Path(sys.argv[6]) if len(sys.argv)>6 else None,renode=len(sys.argv)>6); "
        "print(json.dumps(r,allow_nan=False))",
        args.commit, topology, args.topology_sha256, job / "build", *extra,
        contained=target, env=environment)
    if target:
        checkout(runner, workspace / "zephyr", ZEPHYR_PIN)
        require(tool_identity == {k: file_hash(p) for k, p in selected.items()} and
                all(result.get("tool_sha256", {}).get(k) == tool_identity[k] for k in ("renode", "renode-test", "west")),
                "Target tool identities changed or differ from native report")
    retained = job / "build/report.json"
    require(result == read_json(retained) and result["schema"] == "zarc.distributed-topology-build/1"
            and result["source_commit"] == args.commit and result["topology_sha256"] == args.topology_sha256
            and result["native_host_execution"] == "PASS_SCOPED"
            and result["deployment"] == result["network_execution"] == result["acceptance"] == "NOT RUN",
            "Unexpected native build evidence")
    planned = read_json(topology)
    require(sorted(n["id"] for n in result["nodes"]) == sorted(n["id"] for n in planned["nodes"]),
            "Native build node population differs")
    expected_firmware = "EMULATED_PASS_SCOPED" if target else "GENERATED_NOT_BUILT"
    require(result.get("target_emulation", "NOT RUN") == ("PASS_SCOPED" if target else "NOT RUN"),
            "Unexpected target execution result")
    for node in result["nodes"]:
        require(node["firmware"] == expected_firmware, "Unexpected firmware execution claim")
    checkout(runner, source, args.commit)
    checkout(runner, STUDIO, studio_revision)
    require(file_hash(project) == args.project_sha256 and file_hash(topology) == args.topology_sha256,
            "Build input changed")
    report = {"version": 1, "sourceRevision": args.commit, "studioRevision": studio_revision,
              "projectSha256": args.project_sha256, "topologySha256": args.topology_sha256,
              "reportSha256": file_hash(retained), "nodeCount": len(result["nodes"]),
              "ready": sum(n["observed"]["start"] == "READY" for n in result["nodes"]),
              "unavailable": sum(n["observed"]["start"] == "UNAVAILABLE" for n in result["nodes"]),
              "empty": sum(n["observed"]["start"] == "EMPTY" for n in result["nodes"]),
              "hostElapsedS": result["host_elapsed_s"], "nativeHostExecution": "PASS_SCOPED",
              "firmware": expected_firmware, "targetEmulation": "PASS_SCOPED" if target else "NOT RUN",
              "toolSha256": tool_identity, "deployment": "NOT RUN",
              "networkExecution": "NOT RUN", "acceptance": "NOT RUN"}
    if "progress_sha256" in result:
        progress_path = job / "build/build-progress.json"
        progress = read_json(progress_path)
        require(file_hash(progress_path) == result["progress_sha256"]
                and progress["source_commit"] == args.commit
                and progress["topology_sha256"] == args.topology_sha256
                and progress["phase"] == "VERIFYING"
                and progress["completed"] == [{"id": n["id"], "firmware": n["firmware"],
                                               "start": n["observed"]["start"]} for n in result["nodes"]],
                "Final checkpoint differs from native build evidence")
        report["progressSha256"] = result["progress_sha256"]
    with (job / "studio-build.json").open("x", encoding="utf-8") as stream:
        json.dump(report, stream, sort_keys=True, allow_nan=False)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--job", type=Path, required=True)
    parser.add_argument("--project-sha256", required=True)
    parser.add_argument("--topology-sha256", required=True)
    parser.add_argument("--target-emulation", action="store_true")
    parser.add_argument("--workspace", type=Path)
    parser.add_argument("--sdk", type=Path)
    parser.add_argument("--renode-sha256")
    args = parser.parse_args()
    try:
        require(all(re.fullmatch(r"[a-f0-9]{64}", s) for s in
                    (args.project_sha256, args.topology_sha256)), "Exact input digests required")
        print(json.dumps(execute(args), allow_nan=False))
        return 0
    except Exception as error:
        print(json.dumps({"error": str(error)[:1000], "acceptance": "NOT RUN"}))
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
