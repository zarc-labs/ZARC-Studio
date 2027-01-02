// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareMeasurementSeries, compareMeasurementSeriesWithTolerance } from "../core/oaif-measurement-comparison.mjs";
import { compareMeasurementSeries as sdkCompare, compareMeasurementSeriesWithTolerance as sdkTolerance } from "../sdk/core/oaif-measurement-comparison.mjs";
import { OAIFValueError } from "../core/oaif-values.mjs";
import { OAIFValueError as SDKValueError } from "../sdk/core/oaif-values.mjs";
import { admitMeasurementDocument } from "../core/oaif-measurement-document.mjs";
import { SCHEMA_TEXT } from "../core/oaif-schema-bundle.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("./fixtures/oaif7/measurement-series.example.json", import.meta.url), "utf8"));
const schemas = Object.fromEntries(["measurement-document", "semantic-library", "timing"]
  .map(name => [name, JSON.parse(SCHEMA_TEXT[name])]));
const ratio = (numerator, denominator = "1") => ({ numerator, denominator });
const comparisons = [[compareMeasurementSeries, OAIFValueError], [sdkCompare, SDKValueError]];

test("exact alignment and explicit absent/unavailable statuses", () => {
  for (const [compare] of comparisons) {
    const { document, referenceIds, candidateIds } = fixture(), before = structuredClone(document);
    assert.equal(admitMeasurementDocument(document, schemas), "ADMIT");
    const result = compare(document, referenceIds, candidateIds, schemas);
    assert.equal(result.alignment, "same-document-nominal-ticks");
    assert.equal(result.quantity, "sampleLength");
    assert.equal(result.canonicalUnit, "metre");
    assert.equal(result.referenceFrame, null);
    assert.equal(result.clock, "logical");
    const rows = result.rows;
    assert.deepEqual(rows.map(row => row.ticks), ["-2", "0", "1", "2", "3", "9223372036854775807"]);
    assert.deepEqual(rows[0].timeNs, ratio("-3"));
    assert.deepEqual(rows[2].timeNs, ratio("3", "2"));
    assert.deepEqual(rows.at(-1).timeNs, ratio("27670116110564327421", "2"));
    assert.deepEqual(rows[1].reference.canonicalValue, ratio("1"));
    assert.deepEqual(rows[1].candidate.canonicalValue, ratio("11", "10"));
    assert.deepEqual(rows[1].delta, ratio("1", "10"));
    assert.deepEqual(rows[1].combinedUncertainty, ratio("3", "20"));
    assert.equal(rows[1].intervalsOverlap, true);
    assert.equal(rows[1].reference.timingUncertaintyNs, "2");
    assert.deepEqual(rows.at(-1).delta, ratio("1"));
    assert.deepEqual(rows.at(-1).combinedUncertainty, ratio("1", "5"));
    assert.equal(rows.at(-1).intervalsOverlap, false);
    assert.equal(rows[2].reference.state, "UNAVAILABLE");
    assert.equal(rows[2].reference.unavailableReason, "No sample recorded");
    assert.equal(Object.hasOwn(rows[2].reference, "canonicalValue"), false);
    assert.deepEqual(rows[0].candidate, { state: "ABSENT" });
    assert.deepEqual(rows[4].reference, { state: "ABSENT" });
    assert.equal(rows[4].candidate.state, "UNAVAILABLE");
    for (const index of [0, 2, 3, 4]) {
      assert.equal(rows[index].delta, null);
      assert.equal(rows[index].combinedUncertainty, null);
      assert.equal(rows[index].intervalsOverlap, null);
    }
    assert.deepEqual(result.counts, { rows: 6, compared: 2, overlapping: 1, disjoint: 1,
      referenceAbsent: 1, candidateAbsent: 2, referenceUnavailable: 1, candidateUnavailable: 1 });
    assert.deepEqual(document, before);
    assert.deepEqual(compare(document, [...referenceIds].reverse(), [...candidateIds].reverse(), schemas), result);
  }
});

test("empty side and incompatible selections", () => {
  for (const [compare, ErrorType] of comparisons) {
    const { document, referenceIds, candidateIds } = fixture();
    const empty = compare(document, [], ["c0"], schemas);
    assert.deepEqual(empty.rows[0].reference, { state: "ABSENT" });
    assert.equal(empty.counts.compared, 0);
    for (const [reference, candidate, code] of [
      [[], [], "SERIES_EMPTY"],
      [["r0"], ["missing"], "SERIES_SELECTION"],
      [["r0", "c0"], [], "SERIES_DUPLICATE_TICK"],
      [["r0"], ["otherQuantity"], "SERIES_CONTEXT"],
      [["r0"], ["otherFrame"], "SERIES_CONTEXT"],
      [["r0"], ["otherClock"], "SERIES_CONTEXT"],
    ]) {
      assert.throws(() => compare(document, reference, candidate, schemas),
        e => e instanceof ErrorType && e.code === code);
    }
    const invalid = structuredClone(document);
    invalid.measurements[0].canonicalValue = ratio("0");
    assert.throws(() => compare(invalid, referenceIds, candidateIds, schemas),
      e => e instanceof ErrorType && e.code === "MEAS_CANONICAL_VALUE");
  }
});


test("signed delta, inclusive interval overlap and two unavailable samples", () => {
  for (const [compare] of comparisons) {
    const { document } = fixture();
    const swapped = compare(document, ["c0"], ["r0"], schemas).rows[0];
    assert.deepEqual(swapped.delta, ratio("-1", "10"));
    assert.equal(swapped.intervalsOverlap, true);
    const boundary = structuredClone(document);
    const row = boundary.measurements.find(item => item.id === "c0");
    row.value = row.canonicalValue = ratio("23", "20");
    const overlap = compare(boundary, ["r0"], ["c0"], schemas).rows[0];
    assert.deepEqual(overlap.delta, overlap.combinedUncertainty);
    assert.equal(overlap.intervalsOverlap, true);
    const both = compare(document, ["rMissing"], ["rMissing"], schemas);
    assert.equal(both.counts.referenceUnavailable, 1);
    assert.equal(both.counts.candidateUnavailable, 1);
    assert.equal(both.counts.compared, 0);
    assert.equal(both.rows[0].intervalsOverlap, null);
  }
});

test("explicit tolerance preserves signed exact deltas and incomplete samples", () => {
  for (const compare of [compareMeasurementSeriesWithTolerance, sdkTolerance]) {
    const { document, referenceIds, candidateIds } = fixture();
    const before = structuredClone(document);
    const report = compare(document, referenceIds, candidateIds, ratio("1", "10"), schemas);
    assert.deepEqual(report.toleranceEvaluation, {
      absoluteTolerance: ratio("1", "10"), canonicalUnit: "metre",
      counts: { within: 1, outside: 1, notComparable: 4 },
      complete: false, verdict: "OUTSIDE_TOLERANCE"
    });
    assert.equal(report.rows[1].toleranceOutcome, "WITHIN");
    assert.equal(report.rows[2].toleranceOutcome, "NOT_COMPARED");
    assert.equal(compare(document, ["c0"], ["r0"], ratio("1", "10"), schemas).toleranceEvaluation.verdict, "WITHIN_TOLERANCE");
    assert.equal(compare(document, [], ["c0"], ratio("0"), schemas).toleranceEvaluation.verdict, "INCOMPLETE");
    assert.equal(compare(document, referenceIds, candidateIds, ratio("1"), schemas).toleranceEvaluation.verdict, "INCOMPLETE");
    for (const tolerance of [ratio("-1"), ratio("1", "0"), ratio("2", "2")]) {
      assert.throws(() => compare(document, ["r0"], ["c0"], tolerance, schemas), e => e.code === "SERIES_TOLERANCE");
    }
    assert.deepEqual(document, before);
  }
});
