import test from 'node:test';
import assert from 'node:assert/strict';
import {assessContract,evaluateSample,runSupplierDemo,SUPPLIERS} from '../studio/supplier-demo-model.mjs';
test('alternate maps kelvin without losing semantic identity',()=>{
 const r=runSupplierDemo('alternate');
 assert.equal(r.compatibility.status,'converted');
 assert.ok(Math.abs(r.result.value-45)<1e-9);
});
test('semantic mismatch is refused even for matching units',()=>{
 assert.equal(runSupplierDemo('incompatible').result.status,'rejected');
});
test('stale and missing data never yield a valid value',()=>{
 for(const fault of ['stale','missing'])assert.equal(runSupplierDemo('alternate',fault).result.value,null);
});
test('unknown types and units are refused',()=>{
 assert.equal(assessContract({...SUPPLIERS.reference,type:'string'}).status,'rejected');
 assert.equal(assessContract({...SUPPLIERS.reference,unit:'unknown'}).status,'rejected');
 assert.equal(evaluateSample(SUPPLIERS.reference,{value:NaN}).status,'unavailable');
 assert.throws(()=>runSupplierDemo('unknown'));
});
