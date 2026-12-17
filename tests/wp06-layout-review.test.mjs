// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createLayoutRecovery,CURRENT_LAYOUT_KEY} from '../studio/layout-recovery.mjs';
function fixture(){const values=new Map();const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};const validate=v=>{if(!['vehicle','architecture'].includes(v?.page))throw Error('Invalid layout');return {page:v.page};};return {values,r:createLayoutRecovery(storage,validate)};}
test('inspection leaves retention and stored bytes unchanged; exact reviewed bytes permit resume',()=>{const {r}=fixture();r.enable({page:'vehicle',secret:'not retained'});r.stop();const bytes=r.retained();assert.deepEqual(r.inspect(bytes),{page:'vehicle'});assert.equal(r.enabled(),false);assert.equal(r.retained(),bytes);assert.deepEqual(r.resume(bytes),{page:'vehicle'});assert.equal(r.enabled(),true);});
test('changed or invalid retained layouts are refused without overwrite',()=>{const {r,values}=fixture();r.enable({page:'vehicle'});r.stop();const before=r.retained();values.set(CURRENT_LAYOUT_KEY,JSON.stringify({version:1,layout:{page:'architecture'}}));const changed=r.retained();assert.throws(()=>r.inspect(before),/changed elsewhere/);assert.throws(()=>r.resume(before),/changed elsewhere/);assert.equal(r.enabled(),false);assert.equal(r.retained(),changed);values.set(CURRENT_LAYOUT_KEY,'{}');assert.throws(()=>r.inspect('{}'));assert.equal(r.retained(),'{}');});
