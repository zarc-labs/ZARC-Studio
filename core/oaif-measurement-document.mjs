// SPDX-License-Identifier: Apache-2.0
// Numerical declaration admission, not physical measurement or calibration.
import { OAIFValueError, convertMeasurementWire } from "./oaif-values.mjs";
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
