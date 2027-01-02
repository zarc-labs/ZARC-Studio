// SPDX-License-Identifier: Apache-2.0
// Exact offline comparison on one admitted measurement document's clock.
import { admitMeasurementDocument } from "./oaif-measurement-document.mjs";
import { OAIFValueError, readExactRational } from "./oaif-values.mjs";

function fail(code) { throw new OAIFValueError(code, "Measurement series comparison refused"); }
const pair = value => [BigInt(value.numerator), BigInt(value.denominator)];
const abs = value => value < 0n ? -value : value;
function wire([n, d]) {
  let a = abs(n), b = d;
  while (b !== 0n) [a, b] = [b, a % b];
  return { numerator: String(n / a), denominator: String(d / a) };
}
const add = ([a, b], [c, d]) => [a * d + c * b, b * d];
const subtract = ([a, b], [c, d]) => [a * d - c * b, b * d];
const table = items => new Map(items.map(item => [item.id, item]));

function sample(item, observation) {
  const result = { measurementId: item.id, quality: item.quality, source: item.source,
    observation: observation.id, timingUncertaintyNs: observation.uncertaintyNs };
  if (item.quality === "unavailable") {
    return { ...result, state: "UNAVAILABLE", unavailableReason: item.unavailableReason };
  }
  return { ...result, state: "PRESENT", canonicalValue: { ...item.canonicalValue },
    canonicalUncertainty: { ...item.canonicalUncertainty } };
}

/** Align selected samples at exact nominal ticks within one admitted document.
 * Only one quantity identity, local frame and local clock are allowed.
 * No cross-document clock equivalence or interpolation is inferred.
 * Derived rational results are exact and may exceed OAIF wire bounds.
 * Interval overlap is descriptive, not statistical or acceptance evidence.
 * Timing uncertainty is reported separately.
 */
export function compareMeasurementSeries(document, referenceIds, candidateIds, schemas) {
  const outcome = admitMeasurementDocument(document, schemas);
  if (outcome !== "ADMIT") fail(outcome);
  if (!Array.isArray(referenceIds) || !Array.isArray(candidateIds)) fail("SERIES_SELECTION");
  if (!referenceIds.length && !candidateIds.length) fail("SERIES_EMPTY");
  const measurements = table(document.measurements), observations = table(document.timing.observations);
  const clocks = table(document.timing.clocks), quantities = table(document.semanticLibrary.quantities);
  let context = null;

  function select(ids) {
    const series = new Map();
    for (const identifier of ids) {
      if (typeof identifier !== "string" || !measurements.has(identifier)) fail("SERIES_SELECTION");
      const item = measurements.get(identifier), observation = observations.get(item.observation);
      const selected = [item.quantity, item.referenceFrame, observation.clock];
      if (context === null) context = selected;
      else if (context.some((value, i) => value !== selected[i])) fail("SERIES_CONTEXT");
      const tick = BigInt(observation.ticks);
      if (series.has(tick)) fail("SERIES_DUPLICATE_TICK");
      series.set(tick, sample(item, observation));
    }
    return series;
  }

  const reference = select(referenceIds), candidate = select(candidateIds);
  const [quantity, frame, clock] = context, [scaleN, scaleD] = pair(clocks.get(clock).tickNs);
  const counts = { rows: 0, compared: 0, overlapping: 0, disjoint: 0,
    referenceAbsent: 0, candidateAbsent: 0, referenceUnavailable: 0, candidateUnavailable: 0 };
  const ticks = [...new Set([...reference.keys(), ...candidate.keys()])]
    .sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const rows = ticks.map(tick => {
    const left = reference.get(tick) ?? { state: "ABSENT" };
    const right = candidate.get(tick) ?? { state: "ABSENT" };
    const row = { ticks: String(tick), timeNs: wire([tick * scaleN, scaleD]),
      reference: left, candidate: right, delta: null, combinedUncertainty: null, intervalsOverlap: null };
    for (const [prefix, value] of [["reference", left], ["candidate", right]]) {
      if (value.state !== "PRESENT") counts[prefix + (value.state === "ABSENT" ? "Absent" : "Unavailable")]++;
    }
    if (left.state === "PRESENT" && right.state === "PRESENT") {
      const delta = subtract(pair(right.canonicalValue), pair(left.canonicalValue));
      const combined = add(pair(left.canonicalUncertainty), pair(right.canonicalUncertainty));
      const overlap = abs(delta[0]) * combined[1] <= combined[0] * delta[1];
      Object.assign(row, { delta: wire(delta), combinedUncertainty: wire(combined), intervalsOverlap: overlap });
      counts.compared++;
      counts[overlap ? "overlapping" : "disjoint"]++;
    }
    return row;
  });
  counts.rows = rows.length;
  return { format: "zarc.measurement-comparison/1", alignment: "same-document-nominal-ticks",
    quantity, canonicalUnit: quantities.get(quantity).unit, referenceFrame: frame, clock, rows, counts };
}


function mappingFields(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) fail("SERIES_MAPPING");
  return value;
}
function mappingRatio(value, positive = false) {
  let result;
  try { result = pair(readExactRational(value)); }
  catch (error) {
    if (error instanceof OAIFValueError) fail("SERIES_MAPPING");
    throw error;
  }
  if (positive && result[0] <= 0n) fail("SERIES_MAPPING");
  return result;
}
function declaredContext(document, selection) {
  mappingFields(selection, ["quantity", "referenceFrame", "clock"]);
  const { quantity, referenceFrame, clock } = selection;
  if (typeof quantity !== "string" || typeof clock !== "string" ||
      (referenceFrame !== null && typeof referenceFrame !== "string")) fail("SERIES_MAPPING");
  const quantities = table(document.semanticLibrary.quantities), frames = table(document.semanticLibrary.frames);
  const clocks = table(document.timing.clocks);
  if (!quantities.has(quantity) || !clocks.has(clock) ||
      (referenceFrame !== null && !frames.has(referenceFrame))) fail("SERIES_MAPPING");
  return [quantities.get(quantity), referenceFrame === null ? null : frames.get(referenceFrame), clocks.get(clock)];
}
const multiply = ([a, b], [c, d]) => [a * c, b * d];
const timeKey = value => { const r = wire(value); return r.numerator + "/" + r.denominator; };
const compareRational = ([a, b], [c, d]) => a * d < c * b ? -1 : a * d > c * b ? 1 : 0;
const sameList = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

function mappedSeries(document, ids, selection, clock, timeScale, timeOffset, valueScale, valueOffset) {
  const measurements = table(document.measurements), observations = table(document.timing.observations);
  const tickNs = pair(clock.tickNs), result = new Map();
  for (const identifier of ids) {
    if (typeof identifier !== "string" || !measurements.has(identifier)) fail("SERIES_SELECTION");
    const item = measurements.get(identifier), observation = observations.get(item.observation);
    if (item.quantity !== selection.quantity || item.referenceFrame !== selection.referenceFrame ||
        observation.clock !== selection.clock) fail("SERIES_CONTEXT");
    const localTime = multiply([BigInt(observation.ticks), 1n], tickNs);
    const mappedTime = add(multiply(localTime, timeScale), timeOffset);
    const key = timeKey(mappedTime);
    if (result.has(key)) fail("SERIES_DUPLICATE_TICK");
    const value = sample(item, observation);
    Object.assign(value, { localTicks: observation.ticks, localTimeNs: wire(localTime),
      comparisonTimingUncertaintyNs: wire(multiply([BigInt(observation.uncertaintyNs), 1n], timeScale)) });
    if (value.state === "PRESENT") {
      value.comparisonValue = wire(add(multiply(pair(value.canonicalValue), valueScale), valueOffset));
      value.comparisonUncertainty = wire(multiply(pair(value.canonicalUncertainty), valueScale));
    }
    result.set(key, { time: pair(wire(mappedTime)), value });
  }
  return result;
}

/** Compare two admitted offline documents using a caller-declared mapping.
 * Selected quantity dimensions must match; frames must both be absent or
 * both be roots with identical axis order. Positive affine time/value scales
 * and signed offsets use signed OAIF rational input bounds. This mapping is
 * an offline comparison assumption, not OAIF clock correspondence,
 * calibration, physical equivalence or acceptance evidence. Exact matches
 * only; no interpolation or implied cross-document clock relation.
 */
export function compareCrossDocumentSeries(referenceDocument, candidateDocument,
    referenceIds, candidateIds, mapping, schemas) {
  for (const document of [referenceDocument, candidateDocument]) {
    const outcome = admitMeasurementDocument(document, schemas);
    if (outcome !== "ADMIT") fail(outcome);
  }
  if (!Array.isArray(referenceIds) || !Array.isArray(candidateIds)) fail("SERIES_SELECTION");
  if (!referenceIds.length && !candidateIds.length) fail("SERIES_EMPTY");
  mappingFields(mapping, ["reference", "candidate", "candidateToReferenceTime", "candidateToReferenceValue"]);
  const [rq, rf, rc] = declaredContext(referenceDocument, mapping.reference);
  const [cq, cf, cc] = declaredContext(candidateDocument, mapping.candidate);
  if (!sameList(rq.dimension, cq.dimension) || (rf === null) !== (cf === null)) fail("SERIES_CONTEXT");
  if (rf !== null && (Object.hasOwn(rf, "parent") || Object.hasOwn(cf, "parent") ||
      !sameList(rf.axes, cf.axes))) fail("SERIES_CONTEXT");
  const time = mappingFields(mapping.candidateToReferenceTime, ["scale", "offsetNs"]);
  const value = mappingFields(mapping.candidateToReferenceValue, ["scale", "offset"]);
  const timeScale = mappingRatio(time.scale, true), timeOffset = mappingRatio(time.offsetNs);
  const valueScale = mappingRatio(value.scale, true), valueOffset = mappingRatio(value.offset);
  const one = [1n, 1n], zero = [0n, 1n];
  const reference = mappedSeries(referenceDocument, referenceIds, mapping.reference, rc, one, zero, one, zero);
  const candidate = mappedSeries(candidateDocument, candidateIds, mapping.candidate, cc,
    timeScale, timeOffset, valueScale, valueOffset);
  const counts = { rows: 0, compared: 0, overlapping: 0, disjoint: 0,
    referenceAbsent: 0, candidateAbsent: 0, referenceUnavailable: 0, candidateUnavailable: 0 };
  const timeFor = key => (reference.get(key) ?? candidate.get(key)).time;
  const keys = [...new Set([...reference.keys(), ...candidate.keys()])]
    .sort((a, b) => compareRational(timeFor(a), timeFor(b)));
  const rows = keys.map(key => {
    const left = reference.get(key)?.value ?? { state: "ABSENT" };
    const right = candidate.get(key)?.value ?? { state: "ABSENT" };
    const row = { timeNs: wire(timeFor(key)), reference: left, candidate: right, delta: null,
      combinedUncertainty: null, intervalsOverlap: null };
    for (const [prefix, value] of [["reference", left], ["candidate", right]]) {
      if (value.state !== "PRESENT") counts[prefix + (value.state === "ABSENT" ? "Absent" : "Unavailable")]++;
    }
    if (left.state === "PRESENT" && right.state === "PRESENT") {
      const delta = subtract(pair(right.comparisonValue), pair(left.comparisonValue));
      const combined = add(pair(left.comparisonUncertainty), pair(right.comparisonUncertainty));
      const overlap = abs(delta[0]) * combined[1] <= combined[0] * delta[1];
      Object.assign(row, { delta: wire(delta), combinedUncertainty: wire(combined), intervalsOverlap: overlap });
      counts.compared++;
      counts[overlap ? "overlapping" : "disjoint"]++;
    }
    return row;
  });
  counts.rows = rows.length;
  return { format: "zarc.cross-document-measurement-comparison/1",
    alignment: "caller-declared-affine-nominal-time", mapping: structuredClone(mapping),
    referenceCanonicalUnit: rq.unit, candidateCanonicalUnit: cq.unit, rows, counts };
}

/** Evaluate nominal absolute error against an explicit nonnegative tolerance in
 * the reference canonical unit. Missing/unavailable pairs are not compared.
 * This is a derived offline experiment verdict, not a normative OAIF document,
 * statistical confidence statement, or production/physical acceptance.
 */
function withAbsoluteTolerance(report, tolerance) {
  let limit;
  try { limit = pair(readExactRational(tolerance)); }
  catch (error) { if (error instanceof OAIFValueError) fail("SERIES_TOLERANCE"); throw error; }
  if (limit[0] < 0n) fail("SERIES_TOLERANCE");
  const counts = { within: 0, outside: 0, notComparable: 0 };
  const rows = report.rows.map(row => {
    const delta = row.delta === null ? null : pair(row.delta);
    const toleranceOutcome = delta === null ? "NOT_COMPARED"
      : abs(delta[0]) * limit[1] <= limit[0] * delta[1] ? "WITHIN" : "OUTSIDE";
    counts[toleranceOutcome === "WITHIN" ? "within"
      : toleranceOutcome === "OUTSIDE" ? "outside" : "notComparable"]++;
    return { ...row, toleranceOutcome };
  });
  return { ...report, rows, toleranceEvaluation: {
    absoluteTolerance: wire(limit),
    canonicalUnit: report.canonicalUnit ?? report.referenceCanonicalUnit,
    counts, complete: counts.notComparable === 0,
    verdict: counts.outside ? "OUTSIDE_TOLERANCE"
      : counts.notComparable ? "INCOMPLETE" : "WITHIN_TOLERANCE"
  }};
}

export function compareMeasurementSeriesWithTolerance(document, referenceIds, candidateIds, tolerance, schemas) {
  return withAbsoluteTolerance(compareMeasurementSeries(document, referenceIds, candidateIds, schemas), tolerance);
}

export function compareCrossDocumentSeriesWithTolerance(referenceDocument, candidateDocument,
    referenceIds, candidateIds, mapping, tolerance, schemas) {
  return withAbsoluteTolerance(compareCrossDocumentSeries(referenceDocument, candidateDocument,
    referenceIds, candidateIds, mapping, schemas), tolerance);
}
