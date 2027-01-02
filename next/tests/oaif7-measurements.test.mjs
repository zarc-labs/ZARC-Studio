// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { measurementRelease, loadMeasurements, exportMeasurements, changeMeasurementUnit, compareMeasurements, exactDisplay, compatibleMeasurementUnits, measurementPage, exactRatio, selectionContext, compareMappedMeasurements } from '../src/oaif7-measurements.mjs';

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

const crossFixture = () => JSON.parse(readFileSync(new URL('../../tests/fixtures/oaif7/cross-document-series.example.json', import.meta.url), 'utf8'));
const crossInputs = {timeScale:'3',timeOffset:'3',valueScale:'1/2',valueOffset:'1/10'};
test('cross-document UI adapter preserves the caller-declared mapping and exact output', () => {
  const data = crossFixture(), before = structuredClone(data);
  const report = compareMappedMeasurements(data.referenceDocument,data.candidateDocument,data.referenceIds,data.candidateIds,crossInputs);
  assert.deepEqual(report.mapping,data.mapping);
  assert.equal(report.alignment,'caller-declared-affine-nominal-time');
  assert.equal(report.counts.compared,2);
  assert.deepEqual(report.rows.at(-1).timeNs,{numerator:'27670116110564327421',denominator:'2'});
  assert.deepEqual(report.rows[1].delta,{numerator:'1',denominator:'10'});
  assert.deepEqual(data,before);
});
test('cross-document comparison does not imply a clock relation or approximate matches', () => {
  const data = crossFixture();
  const run = inputs => compareMappedMeasurements(data.referenceDocument,data.candidateDocument,data.referenceIds,data.candidateIds,inputs);
  assert.throws(()=>run({...crossInputs,timeScale:''}),/exact integer or fraction/);
  assert.throws(()=>run({...crossInputs,valueScale:'0'}));
  const shifted = run({...crossInputs,timeOffset:'31/10'});
  assert.equal(shifted.counts.compared,0);
  assert.ok(shifted.rows.every(row=>row.delta===null));
});
test('selection context is derived from the selected rows without changing them', () => {
  const data = crossFixture();
  assert.deepEqual(selectionContext(data.referenceDocument,data.referenceIds),data.mapping.reference);
  assert.throws(()=>selectionContext(data.referenceDocument,['unknown']),/existing measurement/);
  assert.equal(selectionContext(data.referenceDocument,[]),null);
  assert.deepEqual(exactRatio('-18446744073709551615/2'),{numerator:'-18446744073709551615',denominator:'2'});
  for(const input of ['1.5','2/0','1e3','1/02',''])assert.throws(()=>exactRatio(input));
});
