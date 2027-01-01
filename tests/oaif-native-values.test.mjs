// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {
  OAIF_RELEASE, OAIFValueError, readExactRational, interpretInteger,
  convertQuantity, convertMeasurement, convertMeasurementWire, interpretFixed, encodeFixed, reencodeFixed, boundedText, boundedBytes, evaluateSemanticValueCase,
} from "../core/oaif-values.mjs";

const ratio = (numerator, denominator = "1") => ({ numerator, denominator });
const speed = [1, 0, -1, 0, 0, 0, 0];
const temperature = [0, 0, 0, 0, 1, 0, 0];
const fixed = { id: "TemperatureFixed", kind: "fixed", storage: "int16", scale: ratio("1", "10"), offset: ratio("-1", "2"), rounding: "nearest-even" };
const library = {
  quantities: [
    { id: "longitudinalSpeed", dimension: speed, unit: "metresPerSecond" },
    { id: "cabinTemperature", dimension: temperature, unit: "kelvin" },
  ],
  units: [
    { id: "metresPerSecond", dimension: speed, scale: ratio("1"), offset: ratio("0") },
    { id: "kilometresPerHour", dimension: speed, scale: ratio("5", "18"), offset: ratio("0") },
    { id: "kelvin", dimension: temperature, scale: ratio("1"), offset: ratio("0") },
    { id: "celsius", dimension: temperature, scale: ratio("1"), offset: ratio("5463", "20") },
  ],
  frames: [{ id: "referenceA" }, { id: "referenceB" }],
  types: [fixed, { id: "Label", kind: "boundedText", maxUtf8Bytes: 16 }, { id: "OpaqueSample", kind: "boundedBytes", maxBytes: 16 }],
};
const codeIs = code => error => error instanceof OAIFValueError && error.code === code;

test("OAIF exact-value authority is pinned and independent of declaration format", () => {
  assert.equal(OAIF_RELEASE.repository, "zarc-labs/OAIF");
  assert.equal(OAIF_RELEASE.tag, "v" + OAIF_RELEASE.version);
  assert.match(OAIF_RELEASE.commit, /^[a-f0-9]{40}$/);
  assert.match(OAIF_RELEASE.tree, /^[a-f0-9]{40}$/);
  assert.equal(Object.isFrozen(OAIF_RELEASE), true);
});

test("integer and rational inputs preserve signed and unsigned 64-bit precision", () => {
  assert.equal(interpretInteger("uint64", "18446744073709551615"), (1n << 64n) - 1n);
  assert.equal(interpretInteger("int64", "-9223372036854775808"), -(1n << 63n));
  assert.deepEqual(readExactRational(ratio("-9223372036854775808", "18446744073709551615")),
    ratio("-9223372036854775808", "18446744073709551615"));
  assert.throws(() => interpretInteger("int16", "32768"), codeIs("VALUE_INTEGER"));
  assert.throws(() => readExactRational(ratio("2", "4")), codeIs("VALUE_RATIONAL"));
});

test("unit conversion uses exact affine arithmetic and refuses mismatched dimensions or frames", () => {
  assert.deepEqual(convertQuantity(ratio("90"), library, "longitudinalSpeed", "kilometresPerHour", "metresPerSecond"), ratio("25"));
  assert.deepEqual(convertQuantity(ratio("0"), library, "cabinTemperature", "celsius", "kelvin"), ratio("5463", "20"));
  assert.deepEqual(convertQuantity(ratio("5463", "20"), library, "cabinTemperature", "kelvin", "celsius"), ratio("0"));
  assert.throws(() => convertQuantity(ratio("90"), library, "longitudinalSpeed", "kilometresPerHour", "kelvin"), codeIs("VALUE_DIMENSION"));
  assert.throws(() => convertQuantity(ratio("90"), library, "longitudinalSpeed", "kilometresPerHour", "metresPerSecond", { fromFrame: "referenceA", toFrame: "referenceB" }), codeIs("VALUE_DIMENSION"));
});

test("fixed-point arithmetic rounds at the boundary, including negative ties and overflow", () => {
  assert.deepEqual(interpretFixed("15", fixed), ratio("1"));
  assert.equal(encodeFixed(ratio("1", "20"), fixed), "6");
  assert.equal(encodeFixed(ratio("-13", "20"), fixed), "-2");
  assert.equal(encodeFixed(ratio("-13", "20"), { ...fixed, rounding: "floor" }), "-2");
  assert.equal(encodeFixed(ratio("-11", "20"), fixed), "0");
  assert.equal(encodeFixed(ratio("-11", "20"), { ...fixed, rounding: "floor" }), "-1");
  assert.throws(() => encodeFixed(ratio("1", "20"), { ...fixed, rounding: "reject" }), codeIs("VALUE_FRACTION"));
  assert.throws(() => encodeFixed(ratio("4000"), fixed), codeIs("VALUE_OVERFLOW"));
});

test("fixed storage reencoding keeps exact intermediate results and rounds only at target", () => {
  const wide = {...fixed, storage:"uint64", scale:ratio("1"), offset:ratio("0")};
  const half = {...wide, scale:ratio("1","2")};
  const maximum = "18446744073709551615";
  assert.equal(reencodeFixed(maximum,wide,wide),maximum);
  assert.equal(reencodeFixed(maximum,half,wide),"9223372036854775808");
  const signed = {...half,storage:"int64"}, target = {...wide,storage:"int64"};
  assert.equal(reencodeFixed("-3",signed,target),"-2");
  assert.equal(reencodeFixed("-1",signed,target),"0");
  assert.equal(reencodeFixed("-1",signed,{...target,rounding:"floor"}),"-1");
  assert.throws(()=>reencodeFixed("1",half,{...wide,rounding:"reject"}),codeIs("VALUE_FRACTION"));
  assert.throws(()=>reencodeFixed(maximum,wide,target),codeIs("VALUE_OVERFLOW"));
  assert.throws(()=>reencodeFixed("18446744073709551616",wide,wide),codeIs("VALUE_INTEGER"));
});

test("portable adapter computes results without consulting expected outcomes or changing declarations", () => {
  const before = structuredClone(library);
  assert.deepEqual(evaluateSemanticValueCase(library, { kind: "unit", quantity: "longitudinalSpeed", from: "kilometresPerHour", to: "metresPerSecond", input: ratio("90"), expect: "unused" }), ratio("25"));
  assert.equal(evaluateSemanticValueCase(library, { kind: "fixed-encode", type: "TemperatureFixed", input: ratio("1", "20"), rounding: "reject" }), "VALUE_FRACTION");
  assert.equal(evaluateSemanticValueCase(library, { kind: "fixed-encode", type: "TemperatureFixed", input: ratio("4000"), rounding: "nearest-even" }), "VALUE_OVERFLOW");
  assert.deepEqual(library, before);
  assert.throws(() => evaluateSemanticValueCase(library, { kind: "unsupported" }), codeIs("UNSUPPORTED_VALUE_KIND"));
});

test("bounded text counts UTF-8 bytes and bounded octets preserve exact values", () => {
  assert.equal(boundedText("é", 2), "é");
  assert.equal(boundedText("😀", 4), "😀");
  assert.throws(() => boundedText("é", 1), codeIs("VALUE_LENGTH"));
  assert.throws(() => boundedText("\ud800", 4), codeIs("VALUE_TYPE"));
  assert.deepEqual(boundedBytes([0, 1, 255], 3), Uint8Array.of(0, 1, 255));
  assert.throws(() => boundedBytes([0, 1, 255], 2), codeIs("VALUE_LENGTH"));
  assert.throws(() => boundedBytes([256], 1), codeIs("VALUE_TYPE"));
  assert.equal(evaluateSemanticValueCase(library, { kind: "boundedText", type: "Label", input: "é", maxUtf8Bytes: 1 }), "VALUE_LENGTH");
  assert.equal(evaluateSemanticValueCase(library, { kind: "boundedText", type: "Label", input: "é", maxUtf8Bytes: 2 }), "ADMIT");
  assert.equal(evaluateSemanticValueCase(library, { kind: "boundedBytes", type: "OpaqueSample", octets: [0, 1, 255], maxBytes: 2 }), "VALUE_LENGTH");
  assert.equal(evaluateSemanticValueCase(library, { kind: "boundedBytes", type: "OpaqueSample", octets: [0, 1, 255], maxBytes: 3 }), "ADMIT");
});

import { convertQuantity as sdkConvertQuantity, convertMeasurement as sdkConvertMeasurement, convertMeasurementWire as sdkConvertMeasurementWire, OAIFValueError as SDKValueError } from "../sdk/core/oaif-values.mjs";
test("absent frame representation agrees with JSON null and omitted options", () => {
  for (const [convert, ErrorType] of [[convertQuantity, OAIFValueError], [sdkConvertQuantity, SDKValueError]]) {
    const hasCode = code => error => error instanceof ErrorType && error.code === code;
    const run = options => convert(ratio("90"), library, "longitudinalSpeed", "kilometresPerHour", "metresPerSecond", options);
    for (const options of [undefined, {}, { fromFrame: null, toFrame: null }, { fromFrame: null }, { toFrame: null }]) {
      assert.deepEqual(run(options), ratio("25"));
    }
    assert.deepEqual(run({ fromFrame: "referenceA", toFrame: "referenceA" }), ratio("25"));
    assert.throws(() => run({ fromFrame: null, toFrame: "referenceA" }), hasCode("VALUE_DIMENSION"));
    assert.throws(() => run({ fromFrame: "referenceA", toFrame: null }), hasCode("VALUE_DIMENSION"));
    assert.throws(() => run({ fromFrame: "missing", toFrame: "missing" }), hasCode("VALUE_TYPE"));
  }
});

test("measurement conversion applies affine offsets only to values, not absolute uncertainty", () => {
  for (const [convert, ErrorType] of [[convertMeasurement, OAIFValueError], [sdkConvertMeasurement, SDKValueError]]) {
    const hasCode = code => error => error instanceof ErrorType && error.code === code;
    const cases = [
      [ratio("0"), ratio("1", "5"), "cabinTemperature", "celsius", "kelvin", ratio("5463", "20"), ratio("1", "5")],
      [ratio("90"), ratio("9", "5"), "longitudinalSpeed", "kilometresPerHour", "metresPerSecond", ratio("25"), ratio("1", "2")],
      [ratio("25"), ratio("1", "2"), "longitudinalSpeed", "metresPerSecond", "kilometresPerHour", ratio("90"), ratio("9", "5")],
      [ratio("0"), ratio("0"), "cabinTemperature", "celsius", "kelvin", ratio("5463", "20"), ratio("0")],
      [ratio("0"), ratio("18446744073709551615"), "longitudinalSpeed", "metresPerSecond", "kilometresPerHour", ratio("0"), ratio("66408278665354385814")],
    ];
    for (const [value, uncertainty, quantity, source, target, expected, expectedUncertainty] of cases) {
      assert.deepEqual(convert(value, uncertainty, library, quantity, source, target),
        { value: expected, absoluteUncertainty: expectedUncertainty });
    }
    for (const bad of [ratio("-1"), ratio("0", "2"), ratio("18446744073709551616"), ratio("1", "0")]) {
      assert.throws(() => convert(ratio("0"), bad, library, "cabinTemperature", "celsius", "kelvin"), hasCode("VALUE_RATIONAL"));
    }
    assert.throws(() => convert(ratio("90"), ratio("1"), library, "longitudinalSpeed", "kilometresPerHour", "kelvin"), hasCode("VALUE_DIMENSION"));
    assert.throws(() => convert(ratio("90"), ratio("1"), library, "longitudinalSpeed", "kilometresPerHour", "metresPerSecond",
      { fromFrame: "referenceA", toFrame: "referenceB" }), hasCode("VALUE_DIMENSION"));
  }
});

test("measurement wire bounds reject unrepresentable exact results without rounding", () => {
  for (const [exact, convert, ErrorType] of [[convertMeasurement, convertMeasurementWire, OAIFValueError],
    [sdkConvertMeasurement, sdkConvertMeasurementWire, SDKValueError]]) {
    const hasCode = code => error => error instanceof ErrorType && error.code === code;
    const maximum = "18446744073709551615";
    for (const [value, uncertainty] of [[ratio("-9223372036854775808"), ratio(maximum)],
      [ratio("9223372036854775807", maximum), ratio("1", maximum)], [ratio("0"), ratio("0")]]) {
      assert.deepEqual(convert(value, uncertainty, library, "longitudinalSpeed", "metresPerSecond", "metresPerSecond"),
        { value, absoluteUncertainty: uncertainty });
    }
    assert.deepEqual(convert(ratio("0"), ratio("1", "5"), library, "cabinTemperature", "celsius", "kelvin"),
      { value: ratio("5463", "20"), absoluteUncertainty: ratio("1", "5") });
    for (const [value, uncertainty, source, target] of [
      [ratio("9223372036854775807"), ratio("0"), "metresPerSecond", "kilometresPerHour"],
      [ratio("-9223372036854775808"), ratio("0"), "metresPerSecond", "kilometresPerHour"],
      [ratio("0"), ratio(maximum), "metresPerSecond", "kilometresPerHour"],
      [ratio("1", maximum), ratio("0"), "kilometresPerHour", "metresPerSecond"],
      [ratio("0"), ratio("1", maximum), "kilometresPerHour", "metresPerSecond"],
    ]) {
      assert.equal(typeof exact(value, uncertainty, library, "longitudinalSpeed", source, target), "object");
      assert.throws(() => convert(value, uncertainty, library, "longitudinalSpeed", source, target), hasCode("VALUE_OVERFLOW"));
    }
    assert.throws(() => convert(ratio("9223372036854775808"), ratio("0"), library,
      "longitudinalSpeed", "metresPerSecond", "kilometresPerHour"), hasCode("VALUE_RATIONAL"));
    assert.throws(() => convert(ratio("1"), ratio("0"), library,
      "longitudinalSpeed", "metresPerSecond", "kelvin"), hasCode("VALUE_DIMENSION"));
  }
});
