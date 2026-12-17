// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importVendorCapture} from '../lab/vendor.mjs';

const m=JSON.parse(readFileSync(new URL('../examples/lab-vendor.json',import.meta.url)));
const fixture=()=>JSON.parse(readFileSync(new URL('../examples/lab-vendor-recording.json',import.meta.url)));

test('vendor recording preserves namespace, unit, original identity, clock and unavailable samples',()=>{
 const r=importVendorCapture([m],fixture());
 assert.equal(r.at(1)[0].id,'fictional.supplier/v1/wheelSpeed');
 assert.equal(r.at(1)[0].originalId,'wheelSpeed');
 assert.equal(r.at(1)[0].value,4.2);
 assert.equal(r.at(1)[0].clockDomain,'fictional.bench');
 assert.equal(r.at(1)[0].sourceKind,'recorded');
 assert.equal(r.at(2)[0].quality,'unavailable');
});

test('unknown vendor, mismatched versions, unknown signals and out of order data rejected',()=>{
 assert.throws(()=>importVendorCapture([],fixture()));
 const wrong=fixture();
 wrong.packageVersion='2.0.0';
 assert.throws(()=>importVendorCapture([m],wrong));
 const unknown=fixture();
 unknown.frames[0].values.unknown=2;
 assert.throws(()=>importVendorCapture([m],unknown));
 const order=fixture();
 order.frames[2].timestampMs=90;
 assert.throws(()=>importVendorCapture([m],order));
});
