// SPDX-License-Identifier: Apache-2.0
// Parsed semantic-library declarations; no original-byte or runtime admission.
import { OAIFValueError } from "./oaif-values.mjs";
import { matchOaifDeclarationStructure } from "./oaif-timing.mjs";

const numericPrimitives = new Set(["int8","int16","int32","int64","uint8","uint16",
  "uint32","uint64","float16","float32","float64"]);
const fail = code => { throw new OAIFValueError(code,"Semantic-library declaration refused"); };

function unique(values, code) {
  if (new Set(values).size !== values.length) fail(code);
}
function table(items) {
  unique(items.map(item => item.id),"SEM_DUPLICATE_ID");
  return new Map(items.map(item => [item.id,item]));
}
function lookup(items, id, code) {
  if (!items.has(id)) fail(code);
  return items.get(id);
}
function rational(value, positive) {
  const n = BigInt(value.numerator), d = BigInt(value.denominator);
  const u64 = 1n << 64n, i64 = 1n << 63n;
  if (d < 1n || d >= u64 || (positive ? n < 1n || n >= u64 : n < -i64 || n >= i64)) {
    fail("SEM_RATIONAL_BOUND");
  }
  let a = n < 0n ? -n : n, b = d;
  while (b !== 0n) [a,b] = [b,a%b];
  if (a !== 1n) fail("SEM_RATIONAL_REDUCED");
  return [n,d];
}
function sameDimension(a,b) { return a.length === b.length && a.every((v,i) => v === b[i]); }
function acyclic(graph, code) {
  const parents = new Map([...graph.keys()].map(id => [id,[]]));
  const degrees = new Map();
  for (const [id,deps] of graph) {
    degrees.set(id,deps.size);
    for (const dep of deps) parents.get(dep).push(id);
  }
  const queue = [...degrees].filter(([,count]) => count === 0).map(([id]) => id);
  for (let i=0;i<queue.length;i++) {
    for (const parent of parents.get(queue[i])) {
      const remaining = degrees.get(parent)-1;
      degrees.set(parent,remaining);
      if (remaining === 0) queue.push(parent);
    }
  }
  if (queue.length !== graph.size) fail(code);
}
export function admitSemanticLibrary(document,schema) {
  if (!matchOaifDeclarationStructure(document,schema)) return "SCHEMA";
  try {
    const [units,quantities,frames,types] = ["units","quantities","frames","types"].map(name => table(document[name]));
    for (const unit of units.values()) { rational(unit.scale,true); rational(unit.offset,false); }
    for (const q of quantities.values()) {
      const u = lookup(units,q.unit,"SEM_UNRESOLVED_UNIT");
      if (!sameDimension(u.dimension,q.dimension)) fail("SEM_QUANTITY_DIMENSION");
      const [sn,sd] = rational(u.scale,true), [on] = rational(u.offset,false);
      if (sn !== sd || on !== 0n) fail("SEM_CANONICAL_UNIT");
    }
    const frameGraph = new Map([...frames.keys()].map(id => [id,new Set()]));
    for (const [id,frame] of frames) {
      unique(frame.axes,"SEM_DUPLICATE_AXIS");
      if (Object.hasOwn(frame,"parent")) {
        lookup(frames,frame.parent,"SEM_UNRESOLVED_FRAME");
        frameGraph.get(id).add(frame.parent);
      }
    }
    acyclic(frameGraph,"SEM_FRAME_CYCLE");
    const graph = new Map([...types.keys()].map(id => [id,new Set()]));
    let fieldTypeFailure = false;
    function reference(owner,token) {
      if (token.startsWith("@")) {
        const target = token.slice(1);
        lookup(types,target,"SEM_UNRESOLVED_TYPE");
        graph.get(owner).add(target);
      }
    }
    function numeric(token) {
      return numericPrimitives.has(token) ||
        (token.startsWith("@") && lookup(types,token.slice(1),"SEM_UNRESOLVED_TYPE").kind === "fixed");
    }
    for (const [id,t] of types) {
      switch (t.kind) {
        case "enum": case "flags": {
          const values = t.symbols.map(symbol => BigInt(symbol.value));
          unique(values,"SEM_DUPLICATE_SYMBOL_VALUE");
          unique(t.symbols.map(symbol => symbol.name),"SEM_DUPLICATE_SYMBOL_NAME");
          for (const value of values) {
            if (value < 0n || value >= (1n << BigInt(t.bits))) fail("SEM_SYMBOL_BOUND");
            if (t.kind === "flags" && (value === 0n || (value & (value-1n)) !== 0n)) fail("SEM_FLAG_BIT");
          }
          break;
        }
        case "fixed":
          rational(t.scale,true); rational(t.offset,false); break;
        case "record":
          unique(t.fields.map(field => field.name),"SEM_DUPLICATE_FIELD");
          for (const f of t.fields) {
            reference(id,f.type);
            const quantity = Object.hasOwn(f,"quantity"), unit = Object.hasOwn(f,"unit");
            if (quantity !== unit) fail("SEM_FIELD_QUANTITY_PAIR");
            if (quantity) {
              const q = lookup(quantities,f.quantity,"SEM_UNRESOLVED_QUANTITY");
              const u = lookup(units,f.unit,"SEM_UNRESOLVED_UNIT");
              if (!sameDimension(q.dimension,u.dimension)) fail("SEM_FIELD_DIMENSION");
              if (!numeric(f.type)) fieldTypeFailure = true;
            }
            if (Object.hasOwn(f,"frame")) lookup(frames,f.frame,"SEM_UNRESOLVED_FRAME");
          }
          break;
        case "array": case "sequence": case "optional": case "tensor":
          reference(id,t.element);
          if (t.kind === "tensor") {
            if (!numeric(t.element)) fail("SEM_TENSOR_ELEMENT");
            if (t.shape.reduce((n,d) => n*BigInt(d),1n) > 1048576n) fail("SEM_TENSOR_SIZE");
          }
          break;
        case "variant":
          unique(t.alternatives.map(alt => alt.tag),"SEM_DUPLICATE_ALTERNATIVE");
          for (const alt of t.alternatives) reference(id,alt.type);
          break;
        case "map": reference(id,t.valueType); break;
      }
    }
    acyclic(graph,"SEM_TYPE_CYCLE");
    if (fieldTypeFailure) fail("SEM_FIELD_TYPE");
    return "ADMIT";
  } catch (error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
