// SPDX-License-Identifier: Apache-2.0
// Offline OAIF 7 measurement presentation adapter. Numerical operations remain in core.
import { OAIF_RELEASE } from '../../core/oaif-values.mjs';
import { SCHEMA_TEXT } from '../../core/oaif-schema-bundle.mjs';
import { importMeasurementDocument, exportMeasurementDocument, convertMeasurementDocumentUnit } from '../../core/oaif-measurement-document.mjs';
import { compareMeasurementSeries, compareCrossDocumentSeries } from '../../core/oaif-measurement-comparison.mjs';

const schemas = Object.fromEntries(Object.entries(SCHEMA_TEXT).map(([key, text]) => [key, JSON.parse(text)]));
export const measurementRelease = OAIF_RELEASE.version;
export const PAGE_SIZE = 50;

export function loadMeasurements(input) { return importMeasurementDocument(input, schemas); }
export function exportMeasurements(document) { return exportMeasurementDocument(document, schemas); }
export function changeMeasurementUnit(document, id, unit) { return convertMeasurementDocumentUnit(document, id, unit, schemas); }
export function compareMeasurements(document, referenceIds, candidateIds) { return compareMeasurementSeries(document, referenceIds, candidateIds, schemas); }

export function selectionContext(document, ids) {
  if (!ids.length) return null;
  const rows = new Map(document.measurements.map(row => [row.id, row]));
  const observations = new Map(document.timing.observations.map(row => [row.id, row]));
  let context = null;
  for (const id of ids) {
    const row = rows.get(id), clock = row && observations.get(row.observation)?.clock;
    if (!row || !clock) throw new Error('Select existing measurement samples.');
    const current = { quantity: row.quantity, referenceFrame: row.referenceFrame, clock };
    if (context && (context.quantity !== current.quantity || context.referenceFrame !== current.referenceFrame || context.clock !== current.clock)) throw new Error('Each series must have a single declared quantity, frame and clock.');
    context = current;
  }
  return context;
}

export function exactRatio(text) {
  const match = /^(-?(?:0|[1-9][0-9]*))(?:\/([1-9][0-9]*))?$/.exec(String(text).trim());
  if (!match) throw new Error('Enter an exact integer or fraction such as -3/2.');
  return { numerator: match[1], denominator: match[2] ?? '1' };
}

export function compareMappedMeasurements(referenceDocument, candidateDocument, referenceIds, candidateIds, offsets) {
  const reference = selectionContext(referenceDocument, referenceIds), candidate = selectionContext(candidateDocument, candidateIds);
  if (!reference || !candidate) throw new Error('Select samples in both documents.');
  const mapping = { reference, candidate,
    candidateToReferenceTime: { scale: exactRatio(offsets.timeScale), offsetNs: exactRatio(offsets.timeOffset) },
    candidateToReferenceValue: { scale: exactRatio(offsets.valueScale), offset: exactRatio(offsets.valueOffset) } };
  return compareCrossDocumentSeries(referenceDocument, candidateDocument, referenceIds, candidateIds, mapping, schemas);
}

export function exactDisplay(value) {
  if (!value) return '—';
  return value.denominator === '1' ? value.numerator : `${value.numerator}/${value.denominator}`;
}

export function compatibleMeasurementUnits(document, id) {
  const measurement = document.measurements.find(item => item.id === id);
  if (!measurement) return [];
  const quantity = document.semanticLibrary.quantities.find(item => item.id === measurement.quantity);
  return document.semanticLibrary.units.filter(unit => unit.dimension.length === quantity.dimension.length && unit.dimension.every((power, index) => power === quantity.dimension[index]));
}

export function measurementPage(document, requestedPage = 0, query = '') {
  const search = String(query).trim().toLowerCase();
  const observations = new Map(document.timing.observations.map(item => [item.id, item]));
  const rows = document.measurements.filter(item => [item.id, item.quantity, item.source, item.quality, item.unit].some(field => String(field).toLowerCase().includes(search)));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.max(0, Math.min(pages - 1, Number.isInteger(requestedPage) ? requestedPage : 0));
  return { page, pages, total: rows.length, rows: rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(item => ({
    id: item.id, quantity: item.quantity, quality: item.quality, unit: item.unit, source: item.source,
    clock: observations.get(item.observation)?.clock, ticks: observations.get(item.observation)?.ticks,
    value: exactDisplay(item.value), uncertainty: exactDisplay(item.absoluteUncertainty), canonical: exactDisplay(item.canonicalValue),
  })) };
}
