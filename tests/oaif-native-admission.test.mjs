// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync,writeFileSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPinnedSchemas } from "../tools/oaif-admission.mjs";

test("substituted OAIF schema refused",()=>{
  const root=mkdtempSync(join(tmpdir(),"oaif-schema-"));
  try {
    writeFileSync(join(root,"semantic-library.schema.json"),"{}");
    assert.throws(()=>loadPinnedSchemas(root),/Frozen schema bytes differ/);
  } finally { rmSync(root,{recursive:true,force:true}); }
});

import { inspectPinnedInput, contractView } from "../studio/oaif-review-panel.mjs";
import { digestBytes } from "../core/oaif-browser-admission.mjs";
test("production browser panel admits native frozen declarations and refuses a changed source", async()=>{
  const example = {"format":"oaif.semantic-library/1","library":"org.example.vehicleMeasurements","version":"1.0.0","units":[{"id":"metresPerSecond","symbol":"m/s","dimension":[1,0,-1,0,0,0,0],"scale":{"numerator":"1","denominator":"1"},"offset":{"numerator":"0","denominator":"1"}},{"id":"kilometresPerHour","symbol":"km/h","dimension":[1,0,-1,0,0,0,0],"scale":{"numerator":"5","denominator":"18"},"offset":{"numerator":"0","denominator":"1"}},{"id":"kelvin","symbol":"K","dimension":[0,0,0,0,1,0,0],"scale":{"numerator":"1","denominator":"1"},"offset":{"numerator":"0","denominator":"1"}},{"id":"celsius","symbol":"\u00b0C","dimension":[0,0,0,0,1,0,0],"scale":{"numerator":"1","denominator":"1"},"offset":{"numerator":"5463","denominator":"20"}}],"quantities":[{"id":"longitudinalSpeed","meaning":"Vehicle longitudinal speed relative to its local vehicle frame","dimension":[1,0,-1,0,0,0,0],"unit":"metresPerSecond"},{"id":"cabinTemperature","meaning":"Thermodynamic cabin air temperature","dimension":[0,0,0,0,1,0,0],"unit":"kelvin"}],"frames":[{"id":"vehicleBody","description":"Fictional reference frame: +X forward, +Y left, +Z up","axes":["forward","left","up"]}],"types":[{"id":"ObservationClass","kind":"enum","bits":64,"symbols":[{"name":"nominal","value":"0"},{"name":"extendedCode","value":"18446744073709551615"}]},{"id":"ObservationFlags","kind":"flags","bits":64,"symbols":[{"name":"estimated","value":"1"},{"name":"highBit","value":"9223372036854775808"}]},{"id":"TemperatureFixed","kind":"fixed","storage":"int16","scale":{"numerator":"1","denominator":"10"},"offset":{"numerator":"-1","denominator":"2"},"rounding":"nearest-even"},{"id":"VehicleObservation","kind":"record","fields":[{"name":"speed","type":"float64","optional":false,"quantity":"longitudinalSpeed","unit":"kilometresPerHour","frame":"vehicleBody"},{"name":"temperature","type":"@TemperatureFixed","optional":true,"quantity":"cabinTemperature","unit":"celsius"},{"name":"flags","type":"@ObservationFlags","optional":false}]},{"id":"Label","kind":"boundedText","maxUtf8Bytes":128},{"id":"OpaqueSample","kind":"boundedBytes","maxBytes":1024},{"id":"LabelMap","kind":"map","valueType":"@Label","maxEntries":2,"maxKeyUtf8Bytes":8},{"id":"VectorGrid","kind":"tensor","element":"int16","shape":[2,3]},{"id":"ExactRatio","kind":"rational"}]};
  const raw = new TextEncoder().encode(JSON.stringify(example));
  const pin = await digestBytes(raw);
  const model = await inspectPinnedInput(raw,pin);
  assert.equal(model.kind,"NORMATIVE_CONTRACT");
  assert.equal(model.format,example.format);
  assert.ok(contractView(model).count>0);
  await assert.rejects(inspectPinnedInput(raw,"0".repeat(64)),/SHA-256 mismatch/);
  const composition = {format:"oaif.typed-composition/1",id:"org.example.observationComposition",version:"1.0.0",
    library:{id:example.library,version:example.version},groups:[{id:"vehicle"}],
    components:[{id:"Sensor",version:"1.0.0",ports:[{id:"speed",direction:"out",type:"float64",quantity:"longitudinalSpeed",unit:"metresPerSecond",frame:"vehicleBody"}]}],
    instances:[{id:"sensor",component:"Sensor",version:"1.0.0",group:"vehicle"}],links:[]};
  const compositionBytes = new TextEncoder().encode(JSON.stringify(composition));
  const compositionPin = await digestBytes(compositionBytes);
  await assert.rejects(inspectPinnedInput(compositionBytes,compositionPin),/CONTEXT_REQUIRED/);
  const admitted = await inspectPinnedInput(compositionBytes,compositionPin,{libraryBytes:raw});
  assert.equal(admitted.release,"7.0.0");
  assert.deepEqual(admitted.document,composition);
  const fields = contractView(admitted,"float64");
  assert.deepEqual(fields.rows,[["components[0]",JSON.stringify(composition.components[0])]]);
  const wrongLibrary = new TextEncoder().encode(JSON.stringify({...example,library:"org.example.otherLibrary"}));
  await assert.rejects(inspectPinnedInput(compositionBytes,compositionPin,{libraryBytes:wrongLibrary}),/CMP_LIBRARY/);
  await assert.rejects(inspectPinnedInput(compositionBytes,"0".repeat(64),{libraryBytes:raw}),/SHA-256 mismatch/);
});
