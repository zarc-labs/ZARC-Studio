// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { admitMeasurementDocument } from "../../core/oaif-measurement-document.mjs";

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
