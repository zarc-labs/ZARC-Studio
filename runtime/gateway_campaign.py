#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Provisioned two-ECU Zephyr/Renode CAN FD to SOME/IP/UDP gateway campaign."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

PIN = "b356850dbd48285c9e229c83fdf6923b47c06d6c"
ZEPHYR = "413b789deb391d3a37d06b463288a5fe765ee57e"
CASE = "ZARC native CAN to SOMEIP gateway"
EVENTS = (("CAN_SEND", "SOMEIP_RECEIVE"), ("CAN_RECEIVE", "SOMEIP_SEND"))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def parse_uart(text, index, value):
    require(index in (0, 1) and type(value) is int and 0 <= value <= 100, "Invalid stimulus")
    require("ZARC-GW FAILED" not in text and
            re.findall(r"ZARC-GW READY (\d+)", text) == [str(index)] and
            re.findall(r"ZARC-GW COMPLETE (\d+)", text) == [str(index)], "Incomplete ECU")
    rows = [(a, int(v)) for a, v in re.findall(
        r"ZARC-GW (CAN_SEND|CAN_RECEIVE|SOMEIP_SEND|SOMEIP_RECEIVE) (\d+)", text)]
    require(rows == [(event, value) for event in EVENTS[index]], "Gateway evidence mismatch")
    return rows


def sha(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def git(path, *args):
    return subprocess.check_output(["git", "-C", str(path), *args], text=True).strip()


def execute(source, workspace, output, value):
    require(type(value) is int and 0 <= value <= 100, "Value must be 0..100")
    source, workspace = Path(source).resolve(strict=True), Path(workspace).resolve(strict=True)
    output = Path(output).resolve()
    require(not output.exists() and output.parent.is_dir() and source != output and
            source not in output.parents and output not in source.parents, "New output outside source required")
    require(all(re.fullmatch(r"/[A-Za-z0-9/._-]+", str(p)) for p in (source, workspace, output)),
            "Simple absolute Linux paths required")
    require(git(source, "rev-parse", "HEAD") == PIN and not git(source, "status", "--porcelain", "--untracked-files=no"),
            "Pinned clean ZARC checkout required")
    require(git(workspace / "zephyr", "rev-parse", "HEAD") == ZEPHYR and
            not git(workspace / "zephyr", "status", "--porcelain", "--untracked-files=no"),
            "Pinned clean Zephyr checkout required")
    tools = {name: shutil.which(name) for name in ("west", "renode-test", "readelf")}
    require(all(tools.values()), "Provision west, renode-test and readelf")
    # Reuse the pinned upstream board setup and Renode topology generator.
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(source))
    sys.path.insert(0, str(source / "src"))
    sys.path.insert(0, str(source / "simulation/virtual-communication"))
    try:
        from target_communication import app_files, defined_functions
        from bus_campaign import robot
        from engineering.simulation.lockstep_native_campaign import robot_pass
    finally:
        del sys.path[:3]
    output.mkdir()
    images = []
    for index in range(2):
        directory = output / f"ecu-{index}"
        directory.mkdir()
        app = directory / "app"
        names = ["a", "b"]
        local = {n: [{"id": n, "requires": []}] for n in names}
        app_files(app, source, index, names, local, {("a","b"): ["a","b"], ("b","a"): ["b","a"]})
        shutil.copyfile(Path(__file__).parent / "fixtures/gateway_zephyr.c", app / "main.c")
        with (app / "target_config.h").open("a", encoding="ascii") as f:
            f.write(f"\n#define GW_VALUE {value}u\n")
        with (app / "prj.conf").open("a", encoding="ascii") as f:
            f.write("CONFIG_CAN=y\nCONFIG_CAN_FD_MODE=y\n")
        build = directory / "build"
        with (directory / "build.log").open("xb") as log:
            subprocess.run([tools["west"], "build", "-p", "always", "-b", "nucleo_h743zi", str(app),
                            "-d", str(build), "--", "-DZARC_SOURCE=" + str(source),
                            "-DDTC_OVERLAY_FILE=" + str(app / "app.overlay")],
                           cwd=workspace, stdout=log, stderr=subprocess.STDOUT, check=True, timeout=600)
        elf = build / "zephyr/zephyr.elf"
        symbols = defined_functions(subprocess.check_output([tools["readelf"], "-Ws", str(elf)], text=True, timeout=30))
        require({"zarc_encode", "zarc_decode", "zarc_admit"} <= symbols, "Missing ZARC codec")
        images.append({"ecu": index, "elf_sha256": sha(elf)})
    robot_path = output / "gateway.robot"
    robot_path.write_text(robot(source, output).replace("ZARC-BUS COMPLETE", "ZARC-GW COMPLETE")
                          .replace("ZARC virtual ECU communication on four transports", CASE), encoding="utf-8")
    with (output / "renode.log").open("xb") as log:
        subprocess.run([tools["renode-test"], "--results-dir", str(output / "results"), str(robot_path)],
                       cwd=output, stdout=log, stderr=subprocess.STDOUT, check=True, timeout=600)
    # The upstream validator imports simulation modules lazily.
    sys.path.insert(0, str(source))
    try:
        robot_pass(output / "robot_output.xml", CASE)
    finally:
        sys.path.pop(0)
    for index, image in enumerate(images):
        uart = output / f"ecu-{index}.uart"
        image["events"] = parse_uart(uart.read_text(encoding="utf-8", errors="replace"), index, value)
        image["uart_sha256"] = sha(uart)
        require(sha(output / f"ecu-{index}/build/zephyr/zephyr.elf") == image["elf_sha256"], "Firmware changed")
    require(git(source, "rev-parse", "HEAD") == PIN and not git(source, "status", "--porcelain", "--untracked-files=no"),
            "Source changed")
    report = {"schema": "zarc.studio.gateway-campaign/1", "source_commit": PIN, "zephyr_commit": ZEPHYR,
              "scope": "ZEPHYR_RENODE_CANFD_TO_SOMEIP_UDP", "stimulus": value, "images": images,
              "result": "PASS_SCOPED", "physical_hardware": "NOT RUN", "acceptance": "NOT RUN"}
    (output / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("source", "workspace", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--value", type=int, default=17)
    args = parser.parse_args()
    try:
        print(json.dumps({"result": execute(args.source, args.workspace, args.output, args.value)["result"]}))
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, "Gateway campaign failed: " + str(error) + "\n")
