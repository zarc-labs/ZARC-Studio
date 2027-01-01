// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { admitMeasurementDocument, convertMeasurementDocumentUnit } from "../core/oaif-measurement-document.mjs";
import { admitMeasurementDocument as sdkAdmit, convertMeasurementDocumentUnit as sdkEdit } from "../sdk/core/oaif-measurement-document.mjs";
import { OAIFValueError } from "../core/oaif-values.mjs";
import { OAIFValueError as SDKValueError } from "../sdk/core/oaif-values.mjs";
import { SCHEMA_TEXT } from "../core/oaif-schema-bundle.mjs";

test("exact measurement affine offset applies only to value",()=>{
  const shape=(name,required)=>({$id:"urn:test:"+name,type:"object",required});
  const schemas={
    "measurement-document":shape("measurement",["semanticLibrary","timing","measurements"]),
    "semantic-library":shape("library",["units","quantities","frames","types"]),
    timing:shape("timing",["clocks","observations","budgets"]),
  };
  const ratio=(n,d=1)=>({numerator:String(n),denominator:String(d)});
  const dimension=[1,0,0,0,0,0,0];
  const document={semanticLibrary:{
    units:[{id:"base",dimension,scale:ratio(1),offset:ratio(0)},
      {id:"alt",dimension,scale:ratio(2),offset:ratio(3)}],
    quantities:[{id:"q",dimension,unit:"base"}],frames:[],types:[]},
    timing:{clocks:[{id:"clock",tickNs:ratio(1)}],
      observations:[{id:"o",clock:"clock",ticks:"0",uncertaintyNs:"0"}],budgets:[]},
    measurements:[{id:"m",quantity:"q",unit:"alt",referenceFrame:null,
      observation:"o",quality:"estimated",value:ratio(4),
      absoluteUncertainty:ratio(1,2),canonicalValue:ratio(11),canonicalUncertainty:ratio(1)}]};
  assert.equal(admitMeasurementDocument(document,schemas),"ADMIT");
  document.measurements[0].canonicalUncertainty=ratio(4);
  assert.equal(admitMeasurementDocument(document,schemas),"MEAS_CANONICAL_UNCERTAINTY");
});

// Exact fictional source: OAIF frozen 7.0.0, contract/measurement-document.example.json.
const example = () => JSON.parse(readFileSync(new URL("./fixtures/oaif7/measurement-document.example.json", import.meta.url), "utf8"));
const schemas = Object.fromEntries(["measurement-document", "semantic-library", "timing"]
  .map(name => [name, JSON.parse(SCHEMA_TEXT[name])]));
const editors = [[admitMeasurementDocument, convertMeasurementDocumentUnit, OAIFValueError],
  [sdkAdmit, sdkEdit, SDKValueError]];
const r = (numerator, denominator = "1") => ({ numerator, denominator });

test("exact unit edits on the frozen fictional reference document round trip without mutation", () => {
  for (const [admit, edit] of editors) {
    const source = example(), original = structuredClone(source);
    assert.equal(admit(source, schemas), "ADMIT");
    const result = edit(source, "Speed", "metresPerSecond", schemas);
    const expected = structuredClone(original);
    Object.assign(expected.measurements[0], { unit: "metresPerSecond", value: r("10"), absoluteUncertainty: r("1", "2") });
    assert.deepEqual(result, expected);
    assert.deepEqual(source, original);
    assert.equal(admit(JSON.parse(JSON.stringify(result)), schemas), "ADMIT");
    assert.deepEqual(edit(result, "Speed", "kilometresPerHour", schemas), original);
    const temperature = edit(source, "Temperature", "kelvin", schemas);
    assert.deepEqual(temperature.measurements[1].value, r("5863", "20"));
    assert.deepEqual(temperature.measurements[1].absoluteUncertainty, r("2"));
    assert.deepEqual(edit(temperature, "Temperature", "celsius", schemas), original);
  }
});

test("unavailable observation stays unavailable after unit edit", () => {
  for (const [admit, edit] of editors) {
    const source = example(), original = structuredClone(source);
    const result = edit(source, "MissingSpeed", "kilometresPerHour", schemas);
    const expected = structuredClone(original);
    expected.measurements[2].unit = "kilometresPerHour";
    assert.deepEqual(result, expected);
    assert.deepEqual(source, original);
    assert.equal(admit(result, schemas), "ADMIT");
  }
});

test("invalid and unrepresentable edits refuse without mutating input", () => {
  for (const [admit, edit, ErrorType] of editors) {
    const source = example(), invalid = structuredClone(source), overflow = structuredClone(source);
    invalid.measurements[0].canonicalUncertainty = r("0");
    const sample = overflow.measurements[0];
    Object.assign(sample, { unit: "metresPerSecond", value: r("9223372036854775807"),
      canonicalValue: r("9223372036854775807"), absoluteUncertainty: sample.canonicalUncertainty });
    assert.equal(admit(overflow, schemas), "ADMIT");
    for (const [document, identifier, unit, code] of [
      [source, "missing-id", "metresPerSecond", "MEAS_EDIT_ID"],
      [source, "Speed", "unknown-unit", "MEAS_UNIT"],
      [source, "Speed", "kelvin", "MEAS_DIMENSION"],
      [source, "MissingSpeed", "kelvin", "MEAS_DIMENSION"],
      [invalid, "Speed", "metresPerSecond", "MEAS_CANONICAL_UNCERTAINTY"],
      [overflow, "Speed", "kilometresPerHour", "VALUE_OVERFLOW"],
    ]) {
      const before = structuredClone(document);
      assert.throws(() => edit(document, identifier, unit, schemas), e => e instanceof ErrorType && e.code === code);
      assert.deepEqual(document, before);
    }
  }
});
