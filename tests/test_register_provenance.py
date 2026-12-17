"""Synthetic positive and refusal cases for the exact Studio register validator."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import copy
import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("studio_register", ROOT / "tools/register.py")
register = importlib.util.module_from_spec(spec)
spec.loader.exec_module(register)


class ProvenanceTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = pathlib.Path(directory.name)
        patcher = patch.object(register, "ROOT", root)
        patcher.start()
        self.addCleanup(patcher.stop)
        (root / "fixture.txt").write_bytes(b"fixture")
        self.item = dict(id="STU-FIXTURE", domain="Fixture", statement="Example",
                         acceptance="Check expected observation", verification_id="V-FIXTURE",
                         method="test", status="TESTED", evidence="INTERNAL TEST")
        files = {"fixture.txt": register.digest("fixture.txt")}
        self.record = dict(verification_id="V-FIXTURE", kind="internal-test", state="TESTED",
                           source={"files": files, "tree": register.tree_digest(files)},
                           environment="fixture", input="fixture", expected="1", actual="1",
                           limitations="Synthetic only", reviewer="fixture",
                           timestamp="2000-01-01T00:00:00Z")

    def bound(self, item, record):
        result = dict(record, criterion_sha256=register.criterion_digest(item))
        result["record_sha256"] = register.evidence_record_digest(result)
        return result

    def validate(self, item, record, schema):
        reqs = register.check_register({"requirements": [item]})
        return register.check_evidence(reqs, {"schema": schema, "records": [record]})

    def test_existing_v1_tested_and_new_v2_tested(self):
        for schema, record in ((register.EVIDENCE_V1, self.record),
                               (register.EVIDENCE_V2, self.bound(self.item, self.record))):
            with self.subTest(schema=schema):
                result = self.validate(self.item, record, schema)
                self.assertEqual(register.check_acceptance([self.item], result,
                                                           {"owner_approval": None}), 0)

    def test_missing_duplicate_and_dangling_ids(self):
        missing = dict(self.item)
        del missing["id"]
        with self.assertRaisesRegex(register.RegisterError, "missing id"):
            register.check_register({"requirements": [missing]})
        with self.assertRaisesRegex(register.RegisterError, "Duplicate requirement IDs"):
            register.check_register({"requirements": [self.item, dict(self.item, verification_id="V-SECOND")]})
        with self.assertRaisesRegex(register.RegisterError, "Duplicate verification IDs"):
            register.check_register({"requirements": [self.item, dict(self.item, id="STU-SECOND")]})
        with self.assertRaisesRegex(register.RegisterError, "Trace drift"):
            register.check_trace([self.item], {"records": [{"requirement_id": "STU-GHOST"}]})
        with self.assertRaisesRegex(register.RegisterError, "Dangling evidence record"):
            self.validate(self.item, dict(self.record, verification_id="V-GHOST"), register.EVIDENCE_V1)

    def test_bound_record_rejects_changed_criterion_record_and_source(self):
        record = self.bound(self.item, self.record)
        with self.assertRaisesRegex(register.RegisterError, "criterion revision"):
            self.validate(dict(self.item, acceptance="Changed"), record, register.EVIDENCE_V2)
        with self.assertRaisesRegex(register.RegisterError, "record digest"):
            self.validate(self.item, dict(record, actual="Changed"), register.EVIDENCE_V2)
        (register.ROOT / "fixture.txt").write_bytes(b"changed")
        with self.assertRaisesRegex(register.RegisterError, "stale"):
            self.validate(self.item, record, register.EVIDENCE_V2)

    def test_approval_scope_required_and_exact(self):
        item = dict(self.item, status="ACCEPTED")
        old = dict(self.record, state="ACCEPTED")
        with self.assertRaisesRegex(register.RegisterError, "Legacy evidence"):
            self.validate(item, old, register.EVIDENCE_V1)
        record = self.bound(item, old)
        by_vid = self.validate(item, record, register.EVIDENCE_V2)
        with self.assertRaisesRegex(register.RegisterError, "named owner approval"):
            register.check_acceptance([item], by_vid, {"owner_approval": None})
        scope = register.approval_scope([item], by_vid)
        approval = dict(schema=register.APPROVAL_V2, authority="synthetic fixture",
                        timestamp="2000-01-01T00:00:00Z", requirements=[item["id"]],
                        scope=scope, manifest_sha256=register.canonical_digest(register.APPROVAL_V2, scope))
        self.assertEqual(register.check_acceptance([item], by_vid, {"owner_approval": approval}), 1)
        changed = copy.deepcopy(approval)
        changed["scope"][0]["record_sha256"] = "0" * 64
        with self.assertRaisesRegex(register.RegisterError, "approval scope"):
            register.check_acceptance([item], by_vid, {"owner_approval": changed})

    def test_evidence_kind_and_draft_separation(self):
        with self.assertRaisesRegex(register.RegisterError, "kind"):
            self.validate(self.item, dict(self.record, kind="physical"), register.EVIDENCE_V1)
        draft = dict(self.item, status="DRAFT", evidence="NOT RUN")
        with self.assertRaisesRegex(register.RegisterError, "DRAFT but has an evidence record"):
            self.validate(draft, self.record, register.EVIDENCE_V1)


if __name__ == "__main__":
    unittest.main()
