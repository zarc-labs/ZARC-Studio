import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessGate,selfTest} from '../tools/qa-release-gate.mjs';

test('QA manifest gate synthetic regression cases',()=>{
 const result=selfTest();
 assert.equal(result.passed,19);
 assert.equal(result.failed,0);
});
test('QA gate cannot assert acceptance even for malformed input',()=>{
 const result=assessGate(null,null);
 assert.equal(result.status,'BLOCKED');
 assert.equal(result.acceptance,'NOT_RUN');
});
