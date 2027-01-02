// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareCrossDocumentSeries, compareCrossDocumentSeriesWithTolerance } from "../core/oaif-measurement-comparison.mjs";
import { compareCrossDocumentSeries as sdkCompare, compareCrossDocumentSeriesWithTolerance as sdkTolerance } from "../sdk/core/oaif-measurement-comparison.mjs";
import { OAIFValueError } from "../core/oaif-values.mjs";
import { OAIFValueError as SDKValueError } from "../sdk/core/oaif-values.mjs";
import { admitMeasurementDocument } from "../core/oaif-measurement-document.mjs";
import { SCHEMA_TEXT } from "../core/oaif-schema-bundle.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("./fixtures/oaif7/cross-document-series.example.json", import.meta.url), "utf8"));
const ratio = (numerator, denominator = "1") => ({ numerator, denominator });
const schemas = Object.fromEntries(["measurement-document", "semantic-library", "timing"]
  .map(name => [name, JSON.parse(SCHEMA_TEXT[name])]));
const comparisons = [[compareCrossDocumentSeries, OAIFValueError], [sdkCompare, SDKValueError]];
const run = (compare, d) => compare(d.referenceDocument, d.candidateDocument, d.referenceIds, d.candidateIds, d.mapping, schemas);

test("explicit affine alignment and normalization between admitted offline documents", () => {
  for (const [compare] of comparisons) {
    const data = fixture(), before = structuredClone(data);
    assert.equal(admitMeasurementDocument(data.referenceDocument, schemas), "ADMIT");
    assert.equal(admitMeasurementDocument(data.candidateDocument, schemas), "ADMIT");
    const result = run(compare, data);
    assert.equal(result.alignment, "caller-declared-affine-nominal-time");
    assert.deepEqual(result.mapping, before.mapping);
    assert.equal(result.referenceCanonicalUnit, "metre");
    assert.equal(result.candidateCanonicalUnit, "candidateUnit");
    const rows = result.rows;
    assert.deepEqual(rows.map(row => row.timeNs), [ratio("-3"), ratio("0"), ratio("3", "2"),
      ratio("3"), ratio("9", "2"), ratio("27670116110564327421", "2")]);
    const zero = rows[1];
    assert.equal(zero.candidate.localTicks, "-2");
    assert.deepEqual(zero.candidate.localTimeNs, ratio("-1"));
    assert.deepEqual(zero.candidate.canonicalValue, ratio("2"));
    assert.deepEqual(zero.candidate.comparisonValue, ratio("11", "10"));
    assert.deepEqual(zero.candidate.comparisonUncertainty, ratio("1", "20"));
    assert.deepEqual(zero.candidate.comparisonTimingUncertaintyNs, ratio("6"));
    assert.deepEqual(zero.delta, ratio("1", "10"));
    assert.deepEqual(zero.combinedUncertainty, ratio("3", "20"));
    assert.equal(zero.intervalsOverlap, true);
    assert.deepEqual(rows.at(-1).delta, ratio("1"));
    assert.equal(rows.at(-1).intervalsOverlap, false);
    assert.equal(rows[2].reference.state, "UNAVAILABLE");
    assert.equal(rows[4].candidate.state, "UNAVAILABLE");
    assert.deepEqual(rows[4].reference, { state: "ABSENT" });
    assert.equal(rows[4].delta, null);
    assert.deepEqual(result.counts, { rows: 6, compared: 2, overlapping: 1, disjoint: 1,
      referenceAbsent: 1, candidateAbsent: 2, referenceUnavailable: 1, candidateUnavailable: 1 });
    assert.deepEqual(data, before);
  }
});

test("explicit offset does not infer nearby matches", () => {
  for (const [compare] of comparisons) {
    const data = fixture();
    data.mapping.candidateToReferenceTime.offsetNs = ratio("31", "10");
    const result = run(compare, data);
    assert.equal(result.counts.compared, 0);
    assert.equal(result.counts.rows, 9);
    assert.ok(result.rows.every(row => row.delta === null));
  }
});

test("missing and incompatible mapping is refused", () => {
  for (const [compare, ErrorType] of comparisons) {
    for (const [mutate, code] of [
      [d => delete d.mapping.candidateToReferenceTime, "SERIES_MAPPING"],
      [d => d.mapping.candidate.clock = "unknown", "SERIES_MAPPING"],
      [d => d.mapping.candidateToReferenceTime.scale = ratio("0"), "SERIES_MAPPING"],
      [d => d.mapping.candidateToReferenceValue.scale = ratio("-1"), "SERIES_MAPPING"],
      [d => d.referenceIds.push("otherFrame"), "SERIES_CONTEXT"],
      [d => d.referenceIds.push("r0"), "SERIES_DUPLICATE_TICK"],
    ]) {
      const data = fixture();
      mutate(data);
      assert.throws(() => run(compare, data), e => e instanceof ErrorType && e.code === code);
    }
    const data = fixture(), library = data.candidateDocument.semanticLibrary;
    for (const item of [...library.units, ...library.quantities]) item.dimension = [0, 0, 1, 0, 0, 0, 0];
    assert.equal(admitMeasurementDocument(data.candidateDocument, schemas), "ADMIT");
    assert.throws(() => run(compare, data), e => e instanceof ErrorType && e.code === "SERIES_CONTEXT");
  }
});


test("explicit root frame pair and axis mismatch", () => {
  for (const [compare, ErrorType] of comparisons) {
    const data = fixture();
    for (const [side, frame] of [["reference", "referenceFrame"], ["candidate", "candidateFrame"]]) {
      const document = data[side + "Document"];
      document.semanticLibrary.frames.push({ id: frame, description: "Fictional root frame", axes: ["length"] });
      for (const row of document.measurements) {
        if (data[side + "Ids"].includes(row.id)) row.referenceFrame = frame;
      }
      data.mapping[side].referenceFrame = frame;
    }
    assert.equal(run(compare, data).counts.compared, 2);
    data.candidateDocument.semanticLibrary.frames.at(-1).axes = ["different"];
    assert.equal(admitMeasurementDocument(data.candidateDocument, schemas), "ADMIT");
    assert.throws(() => run(compare, data), e => e instanceof ErrorType && e.code === "SERIES_CONTEXT");
  }
});

test("cross-document tolerance uses reference units after explicit affine mapping", () => {
  for (const compare of [compareCrossDocumentSeriesWithTolerance, sdkTolerance]) {
    const data = fixture();
    const result = compare(data.referenceDocument, data.candidateDocument, data.referenceIds,
      data.candidateIds, data.mapping, ratio("1", "10"), schemas);
    assert.equal(result.toleranceEvaluation.canonicalUnit, "metre");
    assert.deepEqual(result.toleranceEvaluation.counts, { within: 1, outside: 1, notComparable: 4 });
    assert.equal(result.rows[1].toleranceOutcome, "WITHIN");
    data.mapping.candidateToReferenceTime.offsetNs = ratio("31", "10");
    const noMatches = compare(data.referenceDocument, data.candidateDocument, data.referenceIds,
      data.candidateIds, data.mapping, ratio("1"), schemas);
    assert.equal(noMatches.toleranceEvaluation.verdict, "INCOMPLETE");
    assert.equal(noMatches.toleranceEvaluation.counts.notComparable, 9);
  }
});
