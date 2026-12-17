// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Strict, single-use dialog decisions for synthetic browser journeys only.
import assert from 'node:assert/strict';
export function createDialogPlan() {
  const records = [], failures = [];
  let pending = null;
  function expect({type, contains, decision}) {
    assert.equal(pending, null, 'previous dialog expectation not consumed');
    assert.ok(['confirm','prompt','alert','beforeunload'].includes(type), 'invalid dialog type');
    assert.ok(typeof contains === 'string' && contains.length > 0, 'dialog message fragment required');
    assert.ok(['accept','dismiss'].includes(decision), 'invalid dialog decision');
    pending = {type, contains, decision};
  }
  async function handle(dialog) {
    const expected = pending;
    pending = null;
    const type = dialog.type(), message = dialog.message();
    const matched = expected !== null && type === expected.type && message.includes(expected.contains);
    const decision = matched ? expected.decision : 'dismiss';
    records.push({type, message, decision, explicit: matched});
    if (!matched) failures.push('Unexpected or mismatched dialog: ' + type + ': ' + message);
    try { await dialog[decision](); }
    catch (error) { failures.push('Dialog handling failed: ' + String(error)); }
  }
  function verify() {
    assert.equal(pending, null, 'expected dialog did not occur');
    assert.deepEqual(failures, [], 'unexpected dialog or handling failure');
  }
  return {expect, handle, verify, records, failures};
}
