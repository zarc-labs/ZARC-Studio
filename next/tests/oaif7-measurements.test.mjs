// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { measurementRelease, loadMeasurements, exportMeasurements, changeMeasurementUnit, compareMeasurements, exactDisplay, compatibleMeasurementUnits, measurementPage } from '../src/oaif7-measurements.mjs';

const fixture = () => JSON.parse(readFileSync(new URL('../../tests/fixtures/oaif7/measurement-series.example.json', import.meta.url), 'utf8'));
const admitted = () => loadMeasurements(JSON.stringify(fixture().document));
test('OAIF 7 measurement artifact exchange preserves the admitted document', () => {
  const doc = admitted();
  assert.equal(measurementRelease, '7.0.0');
  assert.deepEqual(loadMeasurements(exportMeasurements(doc)), doc);
});
test('exact fractions and unavailable observations display without approximation', () => {
  assert.equal(exactDisplay({numerator:'18446744073709551615',denominator:'1'}),'18446744073709551615');
  assert.equal(exactDisplay({numerator:'-1',denominator:'3'}),'-1/3');
  const rows = measurementPage(admitted(), 0, 'unavailable').rows;
  assert.ok(rows.length);
  assert.ok(rows.every(row => row.quality === 'unavailable' && row.value === '—'));
});
test('measurement filtering and pagination preserve source rows', () => {
  const doc = admitted(), before = structuredClone(doc);
  const id = doc.measurements[0].id;
  const page = measurementPage(doc, 99, id);
  assert.equal(page.page, 0);
  assert.ok(page.rows.some(row => row.id === id));
  assert.deepEqual(doc, before);
});
test('compatible-unit edit uses core exact semantics and leaves the input intact', () => {
  const doc = admitted(), before = structuredClone(doc), row = doc.measurements[0];
  const alternative = compatibleMeasurementUnits(doc,row.id).find(unit => unit.id !== row.unit);
  assert.ok(alternative);
  const changed = changeMeasurementUnit(doc,row.id,alternative.id);
  assert.equal(changed.measurements[0].unit,alternative.id);
  assert.deepEqual(changed.measurements[0].canonicalValue,row.canonicalValue);
  assert.deepEqual(doc,before);
});
test('series comparison delegates exact nominal alignment to OAIF core', () => {
  const {referenceIds,candidateIds}=fixture();
  const report=compareMeasurements(admitted(),referenceIds,candidateIds);
  assert.equal(report.alignment,'same-document-nominal-ticks');
  assert.ok(report.counts.compared > 0);
  assert.ok(report.counts.candidateAbsent + report.counts.referenceAbsent > 0);
});
