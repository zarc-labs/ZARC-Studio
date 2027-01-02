// SPDX-License-Identifier: Apache-2.0
// Offline OAIF 7 measurement presentation adapter. Numerical operations remain in core.
import { OAIF_RELEASE } from '../../core/oaif-values.mjs';
import { SCHEMA_TEXT } from '../../core/oaif-schema-bundle.mjs';
import { importMeasurementDocument, exportMeasurementDocument, convertMeasurementDocumentUnit } from '../../core/oaif-measurement-document.mjs';
import { compareMeasurementSeries } from '../../core/oaif-measurement-comparison.mjs';

const schemas = Object.fromEntries(Object.entries(SCHEMA_TEXT).map(([key, text]) => [key, JSON.parse(text)]));
export const measurementRelease = OAIF_RELEASE.version;
export const PAGE_SIZE = 50;

export function loadMeasurements(input) { return importMeasurementDocument(input, schemas); }
export function exportMeasurements(document) { return exportMeasurementDocument(document, schemas); }
export function changeMeasurementUnit(document, id, unit) { return convertMeasurementDocumentUnit(document, id, unit, schemas); }
export function compareMeasurements(document, referenceIds, candidateIds) { return compareMeasurementSeries(document, referenceIds, candidateIds, schemas); }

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
