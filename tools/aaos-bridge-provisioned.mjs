// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {AaosBridgeSession} from '../studio/aaos-bridge-session.mjs';
import {admitAaosTelemetry} from '../studio/mission.mjs';

// Operator starts the reference bridge against a provisioned AAOS emulator.
// No writes or emulator discovery are performed by this test.
test('provisioned AAOS bridge supplies fresh stable telemetry',async()=>{
  assert.ok(process.env.ZARC_AAOS_BRIDGE_DIR,'Provisioned AAOS bridge directory required');
  const root=process.env.ZARC_AAOS_BRIDGE_DIR;
  const dir={async getFileHandle(name){
    assert.equal(name,'telemetry.json');
    const file=join(root,name);
    return {async getFile(){const info=await stat(file);return {size:info.size,text:()=>readFile(file,'utf8')};}};
  }};
  const bridge=new AaosBridgeSession({admit:admitAaosTelemetry});
  try{
    await bridge.connect(dir);
    const first=bridge.frame;
    await delay(2500);await bridge.poll();
    assert.equal(bridge.frame.sessionId,first.sessionId);
    assert.equal(bridge.frame.serial,first.serial);
    assert.ok(bridge.frame.timestampMs>first.timestampMs,'Bridge stopped publishing');
    assert.equal(bridge.frame.source,'AAOS_REFERENCE_VHAL_DEBUG');
  }finally{bridge.disconnect();}
});
