// SPDX-License-Identifier: Apache-2.0
// Exact arithmetic on already-admitted OAIF timing declarations.
// This module provides no device timing or synchronization functionality.
import { OAIFValueError } from "./oaif-values.mjs";

function fail(code, message) { throw new OAIFValueError(code, message); }
function number(value, signed = false, positive = false) {
  if (typeof value !== "string" || !/^(?:0|-?[1-9][0-9]*)(?![\s\S])/.test(value)) {
    fail("TIME_BOUND", "Expected canonical decimal integer");
  }
  const n = BigInt(value);
  const low = signed ? -(1n << 63n) : positive ? 1n : 0n;
  const high = (1n << (signed ? 63n : 64n)) - 1n;
  if (n < low || n > high) fail("TIME_BOUND", "Timing integer outside declared domain");
  return n;
}
function fraction(n, d = 1n) {
  if (d < 0n) { n = -n; d = -d; }
  let a = n < 0n ? -n : n, b = d;
  while (b !== 0n) [a, b] = [b, a % b];
  return [n / a, d / a];
}
function readRatio(value, signed = false) {
  const n = number(value.numerator, signed, !signed), d = number(value.denominator, false, true);
  const result = fraction(n, d);
  if (result[0] !== n || result[1] !== d) fail("TIME_RATIONAL", "Expected reduced rational");
  return result;
}
const add = ([a, b], [c, d]) => fraction(a*d+c*b,b*d);
const subtract = ([a, b], [c,d]) => fraction(a*d-c*b,b*d);
const multiply = ([a,b],[c,d]) => fraction(a*c,b*d);
const divide = ([a,b],[c,d]) => fraction(a*d,b*c);
const wire = ([n,d]) => ({ numerator:n.toString(), denominator:d.toString() });

function resolve(document, table, id, code = "TIME_CLOCK") {
  const matches = (document[table] ?? []).filter(item => item.id === id);
  if (matches.length !== 1) fail(code, "Expected unique declared identity");
  return matches[0];
}
function clock(document, observation) { return resolve(document,"clocks",observation.clock); }
function epoch(document, observation) {
  return multiply([number(observation.ticks,true),1n],readRatio(clock(document,observation).tickNs));
}
function elapsed(document,start,finish) {
  clock(document,start); clock(document,finish);
  if (start.clock !== finish.clock) fail("TIME_CROSS_CLOCK","Elapsed time requires the same declared clock");
  return subtract(epoch(document,finish),epoch(document,start));
}

export function evaluateTimingValueCase(document, testCase) {
  try {
    const kind = testCase.kind;
    if (kind === "time-from-epoch") return wire(epoch(document,resolve(document,"observations",testCase.observation)));
    if (kind === "elapsed" || kind === "freshness") {
      const start = resolve(document,"observations",testCase.from);
      const finish = resolve(document,"observations",testCase.to);
      const duration = elapsed(document,start,finish);
      if (kind === "elapsed") return wire(duration);
      const budget = resolve(document,"budgets",testCase.budget);
      resolve(document,"clocks",budget.clock);
      if (budget.clock !== start.clock) fail("TIME_CROSS_CLOCK","Freshness requires a common clock");
      if (duration[0] < 0n) fail("TIME_NEGATIVE_AGE","Freshness cannot use negative age");
      const limit = number(testCase.freshnessNs ?? budget.freshnessNs,false,true);
      const [n,d] = add(duration,[number(start.uncertaintyNs)+number(finish.uncertaintyNs),1n]);
      return n <= limit*d ? "ADMIT" : "TIME_STALE";
    }
    if (kind === "correspondence") {
      const alignment = resolve(document,"correspondences",testCase.correspondence,"TIME_CORRESPONDENCE");
      const observation = resolve(document,"observations",testCase.observation);
      const source = resolve(document,"clocks",alignment.sourceClock);
      const target = resolve(document,"clocks",alignment.targetClock);
      if (observation.clock !== source.id) fail("TIME_CROSS_CLOCK","Observation must use correspondence source");
      const ticks = number(observation.ticks,true);
      if (ticks < number(alignment.minimumSourceTick,true) || ticks > number(alignment.maximumSourceTick,true)) {
        fail("TIME_INTERVAL","Observation outside declared interval");
      }
      const rate = readRatio(alignment.rate);
      const offset = readRatio(alignment.offsetNs,true);
      const targetTicks = divide(add(multiply(multiply([ticks,1n],readRatio(source.tickNs)),rate),offset),readRatio(target.tickNs));
      const uncertainty = add(multiply([number(observation.uncertaintyNs),1n],rate),[number(alignment.uncertaintyNs),1n]);
      return { targetTicks:wire(targetTicks), uncertaintyNs:wire(uncertainty) };
    }
    return "UNSUPPORTED_CASE";
  } catch (error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}


// Structural subset used by the frozen timing and semantic-library schemas. Unknown keywords are
// configuration failures, not silently ignored validation rules.
const timingSchemaKeywords = new Set([
  "$schema", "$id", "title", "$defs", "$ref", "type", "const", "enum",
  "pattern", "properties", "required", "additionalProperties",
  "items", "minItems", "maxItems", "oneOf", "minimum", "maximum", "minLength", "maxLength",
  "allOf", "anyOf", "if", "then", "else", "not", "uniqueItems", "contains",
]);
const own = (value, key) => Object.hasOwn(value, key);
const objectValue = value => value !== null && typeof value === "object" && !Array.isArray(value);
function timingStructure(value, rule, root, schemas) {
  for (const key of Object.keys(rule)) {
    if (!timingSchemaKeywords.has(key)) throw new TypeError("Unsupported timing schema keyword: " + key);
  }
  if (own(rule,"$ref")) {
    const [identifier,fragment] = rule.$ref.split("#",2);
    const targetRoot = identifier ? schemas.get(identifier) : root;
    if (!targetRoot) throw new TypeError("Unresolved declared schema reference");
    let targetRule = targetRoot;
    if (fragment) {
      if (!fragment.startsWith("/")) throw new TypeError("Expected schema JSON pointer");
      for (const part of fragment.slice(1).split("/")) {
        const key=part.replace(/~1/g,"/").replace(/~0/g,"~");
        if (!targetRule || !own(targetRule,key)) throw new TypeError("Unresolved declared schema pointer");
        targetRule=targetRule[key];
      }
    }
    if (!timingStructure(value,targetRule,targetRoot,schemas)) return false;
  }
  if (own(rule,"type")) {
    switch (rule.type) {
      case "object": if (!objectValue(value)) return false; break;
      case "array": if (!Array.isArray(value)) return false; break;
      case "string": if (typeof value !== "string") return false; break;
      case "integer": if (!Number.isInteger(value)) return false; break;
      case "boolean": if (typeof value !== "boolean") return false; break;
      case "null": if (value !== null) return false; break;
      default: throw new TypeError("Unsupported timing schema type");
    }
  }
  if (own(rule,"oneOf") && rule.oneOf.filter(choice => timingStructure(value,choice,root,schemas)).length !== 1) return false;
  if (own(rule,"allOf") && !rule.allOf.every(choice => timingStructure(value,choice,root,schemas))) return false;
  if (own(rule,"anyOf") && !rule.anyOf.some(choice => timingStructure(value,choice,root,schemas))) return false;
  if (own(rule,"not") && timingStructure(value,rule.not,root,schemas)) return false;
  if (own(rule,"if")) {
    const branch = timingStructure(value,rule.if,root,schemas) ? rule.then : rule.else;
    if (branch && !timingStructure(value,branch,root,schemas)) return false;
  }
  if (typeof value === "number") {
    if (own(rule,"minimum") && value < rule.minimum) return false;
    if (own(rule,"maximum") && value > rule.maximum) return false;
  }
  if (typeof value === "string") {
    const length = Array.from(value).length;
    if (own(rule,"minLength") && length < rule.minLength) return false;
    if (own(rule,"maxLength") && length > rule.maxLength) return false;
  }
  if (own(rule,"const") && value !== rule.const) return false;
  if (own(rule,"enum") && !rule.enum.includes(value)) return false;
  if (own(rule,"pattern") && (typeof value !== "string" || !new RegExp(rule.pattern,"u").test(value))) return false;
  if (objectValue(value)) {
    const properties = rule.properties ?? {};
    if ((rule.required ?? []).some(key => !own(value,key))) return false;
    for (const key of Object.keys(value)) {
      if (own(properties,key)) {
        if (!timingStructure(value[key],properties[key],root,schemas)) return false;
      } else if (rule.additionalProperties === false) return false;
    }
  }
  if (Array.isArray(value)) {
    if (own(rule,"minItems") && value.length < rule.minItems) return false;
    if (own(rule,"maxItems") && value.length > rule.maxItems) return false;
    if (rule.uniqueItems === true && new Set(value.map(item => JSON.stringify(item))).size !== value.length) return false;
    if (rule.items && !value.every(item => timingStructure(item,rule.items,root,schemas))) return false;
    if (rule.contains && !value.some(item => timingStructure(item,rule.contains,root,schemas))) return false;
  }
  return true;
}

export function matchOaifDeclarationStructure(document,schema,dependencies=[]) {
  const schemas = new Map(dependencies.map(item => [item.$id,item]));
  return timingStructure(document,schema,schema,schemas);
}

function unique(items) {
  const ids = new Set(items.map(item => item.id));
  if (ids.size !== items.length) fail("TIME_DUPLICATE","Repeated identifier within a declaration table");
  return ids;
}

/** Interpret the frozen timing schema subset before semantic declaration checks.
 * The caller supplies the pinned release schema; original-byte admission is separate.
 */
export function admitTimingDocument(document,schema) {
  if (!matchOaifDeclarationStructure(document,schema)) return "SCHEMA";
  try {
    const clocks = unique(document.clocks);
    unique(document.observations);
    unique(document.budgets);
    unique(document.correspondences ?? []);
    const clockExists = id => {
      if (!clocks.has(id)) fail("TIME_CLOCK","Unresolved declared clock");
    };
    for (const clock of document.clocks) readRatio(clock.tickNs);
    for (const observation of document.observations) {
      clockExists(observation.clock);
      number(observation.ticks,true);
      number(observation.uncertaintyNs);
    }
    for (const budget of document.budgets) {
      clockExists(budget.clock);
      unique(budget.stages);
      const deadline = number(budget.deadlineNs,false,true);
      number(budget.freshnessNs,false,true);
      const total = budget.stages.reduce((sum,stage) => sum + number(stage.durationNs),number(budget.uncertaintyNs));
      if (total > deadline) fail("TIME_DEADLINE","Exact budget duration exceeds deadline");
    }
    for (const correspondence of document.correspondences ?? []) {
      clockExists(correspondence.sourceClock);
      clockExists(correspondence.targetClock);
      if (correspondence.sourceClock === correspondence.targetClock) fail("TIME_CORRESPONDENCE","Source and target clocks must differ");
      readRatio(correspondence.rate);
      readRatio(correspondence.offsetNs,true);
      const first = number(correspondence.minimumSourceTick,true);
      const last = number(correspondence.maximumSourceTick,true);
      number(correspondence.uncertaintyNs);
      if (first > last) fail("TIME_INTERVAL","Inverted correspondence interval");
    }
    return "ADMIT";
  } catch (error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
