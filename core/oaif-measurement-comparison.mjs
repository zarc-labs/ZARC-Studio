// SPDX-License-Identifier: Apache-2.0
// Exact offline comparison on one admitted measurement document's clock.
import { admitMeasurementDocument } from "./oaif-measurement-document.mjs";
import { OAIFValueError } from "./oaif-values.mjs";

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
