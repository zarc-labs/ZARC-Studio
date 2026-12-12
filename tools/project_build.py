"""Trusted local bridge for exact stored-project per-ECU host builds."""
# SPDX-License-Identifier: MIT
import argparse
import json
from pathlib import Path
import re
import signal
import sys

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from runtime.bridge import Runner, checkout, file_hash, require, python_call, read_json


def execute(args):
    cancelled = False
    def stop(*_):
        nonlocal cancelled
        cancelled = True
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    runner = Runner(900, lambda: cancelled)
    source = args.source.resolve(strict=True)
    job = args.job.resolve(strict=True)
    studio_revision = checkout(runner, STUDIO)
    checkout(runner, source, args.commit)
    require(source not in job.parents and STUDIO not in job.parents and
            job not in source.parents and job not in STUDIO.parents, "External build output required")
    project, topology = job / "project.json", job / "topology.json"
    require(file_hash(project) == args.project_sha256 and file_hash(topology) == args.topology_sha256,
            "Build input digest changed")
    result = python_call(runner, source,
        "from pathlib import Path; from engineering.simulation.distributed_topology_build import execute; "
        "r=execute(Path(sys.argv[1]),sys.argv[2],Path(sys.argv[3]),sys.argv[4],Path(sys.argv[5])); "
        "print(json.dumps(r,allow_nan=False))",
        args.commit, topology, args.topology_sha256, job / "build")
    retained = job / "build/report.json"
    require(result == read_json(retained) and result["schema"] == "zarc.distributed-topology-build/1"
            and result["source_commit"] == args.commit and result["topology_sha256"] == args.topology_sha256
            and result["native_host_execution"] == "PASS_SCOPED"
            and result["deployment"] == result["network_execution"] == result["acceptance"] == "NOT RUN",
            "Unexpected native build evidence")
    planned = read_json(topology)
    require(sorted(n["id"] for n in result["nodes"]) == sorted(n["id"] for n in planned["nodes"]),
            "Native build node population differs")
    for node in result["nodes"]:
        require(node["firmware"] == "GENERATED_NOT_BUILT", "Unexpected firmware execution claim")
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
              "firmware": "GENERATED_NOT_BUILT", "deployment": "NOT RUN",
              "networkExecution": "NOT RUN", "acceptance": "NOT RUN"}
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
