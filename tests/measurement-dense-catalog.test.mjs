/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSignalCatalog} from '../lab/measurement.mjs';

test('signal catalog validates every slot and rejects duplicate signal identity',()=>{
 const d={namespace:'zarc',schemaVersion:1,localId:'a',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'V',min:0,max:10,staleAfterMs:10};
 assert.deepEqual(createSignalCatalog([d]),[d]);
 assert.deepEqual(createSignalCatalog([]),[]);
 const sparse=Array(2);sparse[0]=d;
 for(const invalid of [Array(1),sparse,[null],[d,undefined]])assert.throws(()=>createSignalCatalog(invalid),/Invalid signal definition/);
 assert.throws(()=>createSignalCatalog([d,d]),/Duplicate signal identity/);
});
