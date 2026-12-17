# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("measurement_mdf", ROOT / "tools/measurement_mdf.py")
mdf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mdf)
FIXTURE = ROOT / "examples/measurement-mdf-fixture.json"


class ProjectionTests(unittest.TestCase):
    def setUp(self):
        self.raw, self.record = mdf.validated_record(FIXTURE)
        self.groups = mdf.project(self.record)
        self.by_prefix = {g["prefix"]: g for g in self.groups}

    def values(self, group, suffix):
        return next(c["values"] for c in self.by_prefix[group]["channels"] if c["name"] == group + "_" + suffix)

    def test_loss_quality_string_integer_and_clock_domains(self):
        self.assertEqual(self.values("s000", "quality"), [0, 2, 7])
        self.assertEqual(self.values("s000", "present"), [1, 0, 1])
        self.assertEqual(self.values("s000v", "value"), [2.25, 4.5])
        self.assertEqual(self.values("s000v", "sequence"), [2, 9])
        self.assertEqual(self.values("s001v", "value"), [9007199254740991])
        self.assertEqual(self.values("s002v", "value"), [1])
        self.assertNotIn("s003v", self.by_prefix)
        self.assertEqual(self.record["events"][4]["payload"]["value"], "Fictional µ")
        self.assertEqual(self.by_prefix["s004"]["originMs"], 50)
        self.assertEqual(self.by_prefix["s000"]["originMs"], 100)
        self.assertEqual(self.by_prefix["s004"]["time"], [0, .025])
        self.assertEqual(self.values("e000", "sequence"), [8])
        meta = mdf.manifest(self.record, self.raw, b"MDF     4.10 fake-test", self.groups)
        self.assertEqual(meta["retention"], {"capacity": 9, "retained": 9, "dropped": 2, "droppedSignals": 1})
        self.assertFalse(meta["qualificationAsserted"])
        self.assertEqual(meta["provenance"], self.record["provenance"])

    def test_rejects_empty_and_long_domain(self):
        empty = copy.deepcopy(self.record)
        empty["events"] = []
        with self.assertRaises(ValueError):
            mdf.project(empty)
        long = copy.deepcopy(self.record)
        long["events"][-1]["timestamp"]["timeMs"] = mdf.MAX_SPAN_MS + 51
        with self.assertRaises(ValueError):
            mdf.project(long)

    def test_existing_destination_and_bad_record_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(ValueError):
                mdf.export_bundle(FIXTURE, Path(directory))
            bad = Path(directory) / "bad.json"
            record = copy.deepcopy(self.record)
            record["events"][0]["identity"]["sessionId"] = "wrong"
            bad.write_text(json.dumps(record), encoding="utf-8")
            with self.assertRaises(ValueError):
                mdf.validated_record(bad)

    def test_manifest_binds_full_canonical_json_and_mdf(self):
        with tempfile.TemporaryDirectory() as directory:
            d = Path(directory)
            fake = b"MDF     4.10 fake-test"
            (d / "recording.json").write_bytes(self.raw)
            (d / "measurement.mf4").write_bytes(fake)
            (d / "manifest.json").write_bytes(mdf.encoded(mdf.manifest(self.record, self.raw, fake, self.groups)))
            mdf.inspect_bundle(d)
            (d / "measurement.mf4").write_bytes(fake + b"tampered")
            with self.assertRaises(ValueError):
                mdf.inspect_bundle(d)


class CheckModeTests(unittest.TestCase):
    """The dependency-free projection preflight must never claim a written MDF."""

    def setUp(self):
        self.raw, self.record = mdf.validated_record(FIXTURE)
        self.groups = mdf.project(self.record)

    def test_check_reports_exact_projection_without_writing_mdf(self):
        result = mdf.check_projection(FIXTURE)
        self.assertEqual(result["schema"], "zarc-studio.mdf-exchange-check/1")
        self.assertFalse(result["mf4Written"])
        self.assertEqual(result["writerDependency"], "NOT RUN")
        self.assertFalse(result["qualificationAsserted"])
        self.assertEqual(result["recordingSha256"], mdf.digest(self.raw))
        self.assertEqual(result["identity"], self.record["identity"])
        self.assertEqual(result["provenance"], self.record["provenance"])
        self.assertEqual(result["retention"], {"capacity": self.record["capacity"],
                                               "retained": len(self.record["events"]),
                                               "dropped": self.record["dropped"],
                                               "droppedSignals": self.record["droppedSignals"]})
        self.assertEqual([g["prefix"] for g in result["groups"]], [g["prefix"] for g in self.groups])
        self.assertEqual(result["channelCount"], sum(len(g["channels"]) for g in self.groups))
        for summary, group in zip(result["groups"], self.groups):
            self.assertEqual(summary["count"], len(group["time"]))
            self.assertEqual([c["name"] for c in summary["channels"]], [c["name"] for c in group["channels"]])
            for cell, channel in zip(summary["channels"], group["channels"]):
                self.assertEqual(cell["sampleCount"], len(channel["values"]))
                self.assertEqual(cell["dtype"], channel["dtype"])

    def test_check_refuses_invalid_recording_and_non_files(self):
        with tempfile.TemporaryDirectory() as directory:
            bad = Path(directory) / "bad.json"
            bad.write_text('{"schema": "zarc-studio.measurement-recording/1"}', encoding="utf-8")
            with self.assertRaises(ValueError):
                mdf.check_projection(bad)
            wrong = Path(directory) / "recording.txt"
            wrong.write_text("not a recording", encoding="utf-8")
            with self.assertRaises(ValueError):
                mdf.check_projection(wrong)


if __name__ == "__main__":
    unittest.main()
