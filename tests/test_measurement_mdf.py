# SPDX-License-Identifier: MIT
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


if __name__ == "__main__":
    unittest.main()
