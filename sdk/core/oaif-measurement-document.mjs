// SPDX-License-Identifier: Apache-2.0
// Numerical declaration admission, not physical measurement or calibration.
import { OAIFValueError, convertMeasurementWire } from "./oaif-values.mjs";
import { decodeOaifDocument } from "./oaif-encoding.mjs";
import { admitSemanticLibrary } from "./oaif-semantics.mjs";
import { admitTimingDocument, matchOaifDeclarationStructure } from "./oaif-timing.mjs";

const fail=code=>{throw new OAIFValueError(code,"Measurement declaration refused");};
const pair=value=>[BigInt(value.numerator),BigInt(value.denominator)];
function ratio(value,unsigned=false) {
  const [n,d]=pair(value),u64=1n<<64n,i64=1n<<63n;
  if (d<1n||d>=u64||(unsigned?n<0n||n>=u64:n< -i64||n>=i64)) fail("MEAS_BOUND");
  let a=n<0n?-n:n,b=d;
  while (b!==0n) [a,b]=[b,a%b];
  if (a!==1n) fail("MEAS_RATIONAL");
  return [n,d];
}
const multiply=([a,b],[c,d])=>[a*c,b*d];
const add=([a,b],[c,d])=>[a*d+c*b,b*d];
const equal=([a,b],[c,d])=>a*d===c*b;
const table=items=>new Map(items.map(item=>[item.id,item]));
function lookup(items,id,code) {
  if (!items.has(id)) fail(code);
  return items.get(id);
}
export function admitMeasurementDocument(document,schemas) {
  if (!matchOaifDeclarationStructure(document,schemas["measurement-document"],
    [schemas["semantic-library"],schemas.timing])) return "SCHEMA";
  let outcome=admitSemanticLibrary(document.semanticLibrary,schemas["semantic-library"]);
  if (outcome!=="ADMIT") return outcome;
  outcome=admitTimingDocument(document.timing,schemas.timing);
  if (outcome!=="ADMIT") return outcome;
  const units=table(document.semanticLibrary.units), quantities=table(document.semanticLibrary.quantities);
  const frames=table(document.semanticLibrary.frames), observations=table(document.timing.observations);
  if (new Set(document.measurements.map(item=>item.id)).size!==document.measurements.length) return "MEAS_DUPLICATE";
  try {
    for (const item of document.measurements) {
      const q=lookup(quantities,item.quantity,"MEAS_QUANTITY"), u=lookup(units,item.unit,"MEAS_UNIT");
      if (q.dimension.length!==u.dimension.length||q.dimension.some((v,i)=>v!==u.dimension[i])) fail("MEAS_DIMENSION");
      if (item.referenceFrame!==null&&!frames.has(item.referenceFrame)) fail("MEAS_FRAME");
      if (!observations.has(item.observation)) fail("MEAS_OBSERVATION");
      if (item.quality==="unavailable") continue;
      const value=ratio(item.value), uncertainty=ratio(item.absoluteUncertainty,true);
      const canonical=ratio(item.canonicalValue), canonicalUncertainty=ratio(item.canonicalUncertainty,true);
      const scale=pair(u.scale),offset=pair(u.offset);
      if (!equal(add(multiply(value,scale),offset),canonical)) fail("MEAS_CANONICAL_VALUE");
      if (!equal(multiply(uncertainty,scale),canonicalUncertainty)) fail("MEAS_CANONICAL_UNCERTAINTY");
    }
    return "ADMIT";
  } catch(error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}


/** Return a new admitted parsed document with one measurement unit edited.
 * Both input and result are validated. Canonical values, quality, source,
 * frame, time and unavailable reason are preserved. No unavailable sample
 * or frame transformation is inferred. MEAS_EDIT_ID is an edit-selection error.
 */
export function convertMeasurementDocumentUnit(document, measurementId, targetUnit, schemas) {
  let outcome = admitMeasurementDocument(document, schemas);
  if (outcome !== "ADMIT") fail(outcome);
  const library = document.semanticLibrary;
  const item = lookup(table(document.measurements), measurementId, "MEAS_EDIT_ID");
  const unit = lookup(table(library.units), targetUnit, "MEAS_UNIT");
  const quantity = lookup(table(library.quantities), item.quantity, "MEAS_QUANTITY");
  if (quantity.dimension.length !== unit.dimension.length ||
      quantity.dimension.some((value, index) => value !== unit.dimension[index])) fail("MEAS_DIMENSION");

  const result = structuredClone(document);
  const edited = result.measurements.find(row => row.id === measurementId);
  if (item.quality !== "unavailable") {
    Object.assign(edited, convertMeasurementWire(item.value, item.absoluteUncertainty,
      library, item.quantity, item.unit, targetUnit,
      { fromFrame: item.referenceFrame, toFrame: item.referenceFrame }));
  }
  edited.unit = targetUnit;
  outcome = admitMeasurementDocument(result, schemas);
  if (outcome !== "ADMIT") fail(outcome);
  return result;
}


function jsonMeasurementValue(value) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) fail("SCHEMA");
    return value;
  }
  if (Array.isArray(value)) return Array.from(value, jsonMeasurementValue);
  if (value && typeof value === "object" &&
      (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, jsonMeasurementValue(item)]));
  }
  fail("SCHEMA");
}

function admittedDocument(document, schemas) {
  const outcome = admitMeasurementDocument(document, schemas);
  if (outcome !== "ADMIT") fail(outcome);
  return document;
}

/** Assemble an admitted document, deriving only missing canonical fields. */
export function createMeasurementDocument(library, timing, measurements, schemas) {
  const document = jsonMeasurementValue({ format: "oaif.measurement-document/1",
    semanticLibrary: library, timing, measurements });
  const semanticLibrary = document.semanticLibrary;
  for (const outcome of [admitSemanticLibrary(semanticLibrary, schemas["semantic-library"]),
    admitTimingDocument(document.timing, schemas.timing)]) {
    if (outcome !== "ADMIT") fail(outcome);
  }
  if (!Array.isArray(document.measurements)) fail("SCHEMA");
  const quantities = table(semanticLibrary.quantities);
  for (const item of document.measurements) {
    if (!item || typeof item !== "object" || Array.isArray(item)) fail("SCHEMA");
    if (item.quality !== "measured" && item.quality !== "estimated") continue;
    if (Object.hasOwn(item, "canonicalValue") && Object.hasOwn(item, "canonicalUncertainty")) continue;
    if (!["quantity", "unit", "referenceFrame", "value", "absoluteUncertainty"].every(key => Object.hasOwn(item, key))) fail("SCHEMA");
    if (typeof item.quantity !== "string" || typeof item.unit !== "string") fail("SCHEMA");
    const quantity = lookup(quantities, item.quantity, "MEAS_QUANTITY");
    const converted = convertMeasurementWire(item.value, item.absoluteUncertainty, semanticLibrary,
      item.quantity, item.unit, quantity.unit,
      { fromFrame: item.referenceFrame, toFrame: item.referenceFrame });
    if (!Object.hasOwn(item, "canonicalValue")) item.canonicalValue = converted.value;
    if (!Object.hasOwn(item, "canonicalUncertainty")) item.canonicalUncertainty = converted.absoluteUncertainty;
  }
  return admittedDocument(document, schemas);
}

// Every JSON-number field in the measurement, semantic-library and timing
// schemas is a bounded integer. Interpret its original decimal token exactly
// rather than trusting a host Number rounded from a fractional token.
function exactDeclarationInteger(raw) {
  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/.exec(raw);
  if (!match) fail("SCHEMA");
  const fraction = match[3] ?? "";
  let digits = (match[2] + fraction).replace(/^0+/, "");
  if (!digits) return 0;
  const shift = BigInt(match[4] ?? "0") - BigInt(fraction.length);
  if (shift < 0n) {
    const drop = -shift;
    if (drop >= BigInt(digits.length)) fail("SCHEMA");
    const at = digits.length - Number(drop);
    if (!/^0+$/.test(digits.slice(at))) fail("SCHEMA");
    digits = digits.slice(0, at);
  } else {
    if (shift > 16n || BigInt(digits.length) + shift > 16n) fail("SCHEMA");
    digits += "0".repeat(Number(shift));
  }
  if (digits.length > 16) fail("SCHEMA");
  const number = Number(BigInt(match[1] + digits));
  if (!Number.isSafeInteger(number)) fail("SCHEMA");
  return number;
}

/** Decode an offline JSON artifact and admit the complete measurement document. */
export function importMeasurementDocument(input, schemas) {
  let raw;
  try {
    raw = typeof input === "string" ? input : new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(input);
    decodeOaifDocument(raw);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) fail("PARSE_REFUSE");
    throw error;
  }
  const document = JSON.parse(raw, (_key, value, context) =>
    typeof value === "number" ? exactDeclarationInteger(context.source) : value);
  return admittedDocument(document, schemas);
}

/** Return UTF-8 JSON bytes after admission; no canonical byte identity asserted. */
export function exportMeasurementDocument(document, schemas) {
  const admitted = admittedDocument(jsonMeasurementValue(document), schemas);
  const bytes = new TextEncoder().encode(JSON.stringify(admitted, null, 2) + "\n");
  importMeasurementDocument(bytes, schemas);
  return bytes;
}
