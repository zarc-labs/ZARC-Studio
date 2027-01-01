// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
// Native exact-value operations for the Studio candidate workbench.
// Scope: already-admitted semantic-library declarations, not document admission.
export const OAIF_RELEASE = Object.freeze({
  repository: "zarc-labs/OAIF",
  version: "7.0.0",
  commit: "1afe750752a7501aa4808703b4e66c90703f5c52",
  tree: "07983564aec0d049e909a1e5623234d87ad20be1",
  get tag() { return "v" + this.version; },
});

export class OAIFValueError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "OAIFValueError";
    this.code = code;
  }
}

function refuse(code, message) {
  throw new OAIFValueError(code, message);
}

const I64_MIN = -(1n << 63n);
const I64_MAX = (1n << 63n) - 1n;
const U64_MAX = (1n << 64n) - 1n;
const INTEGER_TYPES = new Map([
  ["int8", [8n, true]], ["int16", [16n, true]], ["int32", [32n, true]], ["int64", [64n, true]],
  ["uint8", [8n, false]], ["uint16", [16n, false]], ["uint32", [32n, false]], ["uint64", [64n, false]],
]);

function decimal(value, code) {
  if (typeof value !== "string" || !/^(?:0|-?[1-9][0-9]*)(?![\s\S])/.test(value)) {
    refuse(code, "Expected a canonical decimal integer string");
  }
  return BigInt(value);
}

function bounds(type) {
  const shape = INTEGER_TYPES.get(type);
  if (!shape) refuse("VALUE_TYPE", "Unsupported integer storage type: " + type);
  const [bits, signed] = shape;
  return signed
    ? [-(1n << (bits - 1n)), (1n << (bits - 1n)) - 1n]
    : [0n, (1n << bits) - 1n];
}

// VD-R02: integers and fixed storage remain exact, including beyond 2^53.
export function interpretInteger(type, value) {
  const n = decimal(value, "VALUE_INTEGER");
  const [lo, hi] = bounds(type);
  if (n < lo || n > hi) refuse("VALUE_INTEGER", "Integer outside declared storage bounds");
  return n;
}

function gcd(a, b) {
  if (a < 0n) a = -a;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function reduce(n, d) {
  if (d < 0n) { n = -n; d = -d; }
  const divisor = gcd(n, d);
  return [n / divisor, d / divisor];
}

function readRatio(value, positive = false, unsigned = false) {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 2 ||
      !Object.hasOwn(value, "numerator") || !Object.hasOwn(value, "denominator")) {
    refuse("VALUE_RATIONAL", "Expected numerator and denominator");
  }
  const n = decimal(value.numerator, "VALUE_RATIONAL");
  const d = decimal(value.denominator, "VALUE_RATIONAL");
  const lo = positive ? 1n : unsigned ? 0n : I64_MIN;
  const hi = positive || unsigned ? U64_MAX : I64_MAX;
  if (n < lo || n > hi || d < 1n || d > U64_MAX || gcd(n, d) !== 1n) {
    refuse("VALUE_RATIONAL", "Expected a reduced rational within the declared integer bounds");
  }
  return [n, d];
}

function wire([n, d]) {
  return { numerator: n.toString(), denominator: d.toString() };
}

export function readExactRational(value) {
  return wire(readRatio(value));
}

const plus = ([a, b], [c, d]) => reduce(a * d + c * b, b * d);
const minus = ([a, b], [c, d]) => reduce(a * d - c * b, b * d);
const times = ([a, b], [c, d]) => reduce(a * c, b * d);
const divide = ([a, b], [c, d]) => reduce(a * d, b * c);

function sameDimension(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === 7 &&
    b.length === 7 && a.every((exponent, index) => exponent === b[index]);
}

function findUnique(items, id) {
  const matches = Array.isArray(items) ? items.filter(item => item.id === id) : [];
  if (matches.length !== 1) refuse("VALUE_TYPE", "Local declaration must resolve exactly once: " + id);
  return matches[0];
}

// SL-R09. One local library and explicit quantity identity; no inference
// across libraries, frames, or quantities. The caller must admit the library.
function quantityUnits(library, quantityId, fromId, toId, { fromFrame, toFrame } = {}) {
  const quantity = findUnique(library.quantities, quantityId);
  const from = findUnique(library.units, fromId);
  const to = findUnique(library.units, toId);
  const canonical = findUnique(library.units, quantity.unit);
  if (![from, to, canonical].every(unit => sameDimension(quantity.dimension, unit.dimension))) {
    refuse("VALUE_DIMENSION", "Unit dimension must match the identified quantity");
  }
  // JSON null and omitted frame options both represent no reference frame.
  const sourceFrame = fromFrame ?? null;
  const targetFrame = toFrame ?? null;
  if (sourceFrame !== targetFrame) refuse("VALUE_DIMENSION", "A conversion cannot infer a frame transformation");
  if (sourceFrame !== null) findUnique(library.frames, sourceFrame);
  const [csn, csd] = readRatio(canonical.scale, true);
  const [con] = readRatio(canonical.offset);
  if (csn !== csd || con !== 0n) refuse("VALUE_DIMENSION", "Canonical unit must have scale one and offset zero");
  return { sourceScale: readRatio(from.scale, true), sourceOffset: readRatio(from.offset),
    targetScale: readRatio(to.scale, true), targetOffset: readRatio(to.offset) };
}

function convertedValue(value, units) {
  return divide(minus(plus(times(value, units.sourceScale), units.sourceOffset),
    units.targetOffset), units.targetScale);
}

export function convertQuantity(value, library, quantityId, fromId, toId, options = {}) {
  const units = quantityUnits(library, quantityId, fromId, toId, options);
  return wire(convertedValue(readRatio(value), units));
}

/** Convert the declared exact measurement and its absolute uncertainty.
 * Inputs are reduced signed and unsigned 64-bit rational objects respectively.
 * Offsets affect only the value. Uncertainty scales by the positive ratio of
 * unit scales. Results are unbounded exact rational objects for offline
 * computation, not necessarily admissible wire measurements.
 * No frame transformation, calibration or missing observation is inferred.
 */
export function convertMeasurement(value, absoluteUncertainty, library, quantityId, fromId, toId, options = {}) {
  const units = quantityUnits(library, quantityId, fromId, toId, options);
  return {
    value: wire(convertedValue(readRatio(value), units)),
    absoluteUncertainty: wire(divide(times(readRatio(absoluteUncertainty, false, true),
      units.sourceScale), units.targetScale)),
  };
}

/** Convert exactly and require both result fields to fit OAIF rational bounds.
 * No rounding or saturation. This pair is not admission of a complete
 * measurement document.
 */
export function convertMeasurementWire(value, absoluteUncertainty, library, quantityId, fromId, toId, options = {}) {
  const result = convertMeasurement(value, absoluteUncertainty, library, quantityId, fromId, toId, options);
  try {
    readRatio(result.value);
    readRatio(result.absoluteUncertainty, false, true);
  } catch (error) {
    if (!(error instanceof OAIFValueError) || error.code !== "VALUE_RATIONAL") throw error;
    refuse("VALUE_OVERFLOW", "Exact measurement result exceeds wire rational bounds");
  }
  return result;
}

// SL-R09: exact value = raw * scale + offset.
function interpretFixedRatio(raw, declaration) {
  if (declaration.kind !== "fixed") refuse("VALUE_TYPE", "Expected a fixed-point declaration");
  return plus(times([interpretInteger(declaration.storage, raw), 1n],
    readRatio(declaration.scale, true)), readRatio(declaration.offset));
}

export function interpretFixed(raw, declaration) {
  return wire(interpretFixedRatio(raw, declaration));
}

// Apply the declared rounding only at the storage boundary.
function round([n, d], mode) {
  if (!["nearest-even", "floor", "reject"].includes(mode)) {
    refuse("VALUE_TYPE", "Unsupported rounding declaration");
  }
  const quotient = n / d;
  const remainder = n % d;
  if (remainder === 0n) return quotient;
  if (mode === "reject") refuse("VALUE_FRACTION", "Fixed storage cannot represent an exact fractional result");
  if (mode === "floor") return quotient - (remainder < 0n ? 1n : 0n);
  const twice = 2n * (remainder < 0n ? -remainder : remainder);
  if (twice < d || (twice === d && quotient % 2n === 0n)) return quotient;
  return quotient + (remainder < 0n ? -1n : 1n);
}

function encodeFixedRatio(value, declaration) {
  if (declaration.kind !== "fixed") refuse("VALUE_TYPE", "Expected a fixed-point declaration");
  const raw = divide(minus(value, readRatio(declaration.offset)),
    readRatio(declaration.scale, true));
  const result = round(raw, declaration.rounding);
  const [lo, hi] = bounds(declaration.storage);
  if (result < lo || result > hi) refuse("VALUE_OVERFLOW", "Rounded raw value exceeds storage bounds");
  return result.toString();
}

export function encodeFixed(value, declaration) {
  if (declaration.kind !== "fixed") refuse("VALUE_TYPE", "Expected a fixed-point declaration");
  return encodeFixedRatio(readRatio(value), declaration);
}

/** Re-express raw fixed storage without a bounded wire-rational intermediate.
 * Both declarations must already be admitted for the same numerical quantity
 * and frame. No unit or frame transformation is inferred. SL-R09.
 */
export function reencodeFixed(raw, source, target) {
  return encodeFixedRatio(interpretFixedRatio(raw, source), target);
}

// SL-R08 and VD-R06: preserve Unicode scalar and octet value semantics.
export function boundedText(value, maxUtf8Bytes) {
  if (typeof value !== "string" || !Number.isSafeInteger(maxUtf8Bytes) || maxUtf8Bytes < 1) {
    refuse("VALUE_TYPE", "Expected a text value and a positive declared byte bound");
  }
  let bytes = 0;
  for (const scalar of value) {
    const point = scalar.codePointAt(0);
    if (point >= 0xd800 && point <= 0xdfff) refuse("VALUE_TYPE", "Expected Unicode scalar values");
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
  }
  if (bytes > maxUtf8Bytes) refuse("VALUE_LENGTH", "UTF-8 byte limit exceeded");
  return value;
}

export function boundedBytes(value, maxBytes) {
  if (!Array.isArray(value) || !Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    refuse("VALUE_TYPE", "Expected an octet array and a positive declared byte bound");
  }
  for (const octet of value) {
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
      refuse("VALUE_TYPE", "Expected integer octets");
    }
  }
  if (value.length > maxBytes) refuse("VALUE_LENGTH", "Octet limit exceeded");
  return Uint8Array.from(value);
}

// Portable exact-value adapter. This evaluates only the supported case kinds;
// it never consults the expected outcome or amends the library.
export function evaluateSemanticValueCase(library, testCase) {
  switch (testCase.kind) {
    case "unit":
    case "fixed-decode":
    case "fixed-encode":
    case "boundedText":
    case "boundedBytes":
      break;
    default:
      refuse("UNSUPPORTED_VALUE_KIND", "No native exact arithmetic for case kind: " + testCase.kind);
  }
  try {
    if (testCase.kind === "unit") {
      return convertQuantity(testCase.input, library, testCase.quantity, testCase.from, testCase.to);
    }
    const declaration = findUnique(library.types, testCase.type);
    if (testCase.kind === "boundedText" || testCase.kind === "boundedBytes") {
      if (declaration.kind !== testCase.kind) refuse("VALUE_TYPE", "Case kind differs from declaration");
      if (testCase.kind === "boundedText") boundedText(testCase.input, testCase.maxUtf8Bytes ?? declaration.maxUtf8Bytes);
      else boundedBytes(testCase.octets, testCase.maxBytes ?? declaration.maxBytes);
      return "ADMIT";
    }
    if (testCase.kind === "fixed-decode") return interpretFixed(testCase.raw, declaration);
    return encodeFixed(testCase.input, { ...declaration, rounding: testCase.rounding ?? declaration.rounding });
  } catch (error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
