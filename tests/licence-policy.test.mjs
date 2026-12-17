// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PERMITTED, APPROVED_EXCEPTIONS, LIMITS, BINARY_FIELDS, plannedBinaries, parseLicenceExpression, evaluateLicenceExpression, validateBinaryAdmission} from '../tools/licence-policy.mjs';

const DIGEST='a'.repeat(64);
const record=()=>({
 package:'electron',
 version:'45.7.0',
 platform:'win32',
 arch:'x64',
 sha256:DIGEST,
 source:'https://github.com/electron/electron/releases/download/v45.7.0/electron-v45.7.0-win32-x64.zip',
 notices:[{name:'LICENSE',sha256:'b'.repeat(64)},{name:'NOTICE',sha256:'c'.repeat(64)}]
});

test('the allowlist stays the admitted permissive set and approves no exception',()=>{
 for(const id of ['Apache-2.0','MIT','ISC','BSD-2-Clause','BSD-3-Clause','0BSD','Zlib','Unlicense','CC0-1.0'])assert.ok(PERMITTED.includes(id),id);
 for(const id of ['GPL-3.0-only','LGPL-2.1-only','AGPL-3.0-only','SSPL-1.0','BUSL-1.1','MPL-2.0','EPL-2.0'])assert.equal(PERMITTED.includes(id),false,id);
 assert.equal(APPROVED_EXCEPTIONS.length,0,'no licence-exception pair may be approved without an owner decision');
});

test('WITH binds tighter than AND and AND tighter than OR',()=>{
 const orAnd=evaluateLicenceExpression('MIT OR GPL-3.0-only AND AGPL-3.0-only');
 assert.equal(orAnd.verdict,'permitted');
 assert.deepEqual(orAnd.selected,['MIT']);
 const andOr=evaluateLicenceExpression('MIT AND GPL-3.0-only OR AGPL-3.0-only');
 assert.equal(andOr.verdict,'review');
 assert.equal(andOr.code,'not-admitted');
 const parsed=parseLicenceExpression('MIT OR GPL-3.0-only AND AGPL-3.0-only');
 assert.equal(parsed.ok,true);
 assert.equal(parsed.ast.type,'or');
 assert.equal(parsed.ast.operands.length,2);
 assert.equal(parsed.ast.operands[1].type,'and');
});

test('parentheses override precedence and are evaluated as a tree',()=>{
 const grouped=evaluateLicenceExpression('(MIT OR GPL-3.0-only) AND Apache-2.0');
 assert.equal(grouped.verdict,'permitted');
 assert.deepEqual(grouped.selected,['MIT','Apache-2.0']);
 const leftAnd=evaluateLicenceExpression('(MIT AND GPL-3.0-only) OR Apache-2.0');
 assert.equal(leftAnd.verdict,'permitted');
 assert.deepEqual(leftAnd.selected,['Apache-2.0'],'only the OR branch may be selected');
 const rightOr=evaluateLicenceExpression('MIT AND (GPL-3.0-only OR Apache-2.0)');
 assert.equal(rightOr.verdict,'permitted');
 assert.deepEqual(rightOr.selected,['MIT','Apache-2.0']);
});

test('AND requires every operand even when one operand is admitted',()=>{
 const mixed=evaluateLicenceExpression('MIT AND GPL-3.0-only');
 assert.equal(mixed.verdict,'review');
 assert.equal(mixed.code,'not-admitted');
 assert.deepEqual(mixed.selected,[]);
 assert.match(mixed.reason,/AND needs every operand/);
 assert.match(mixed.reason,/GPL-3\.0-only not admitted/);
 const regression=evaluateLicenceExpression('Apache-2.0 AND LGPL-2.1');
 assert.equal(regression.verdict,'review','an admitted token must not carry an unknown AND term');
 assert.equal(evaluateLicenceExpression('Apache-2.0 AND MIT').verdict,'permitted');
});

test('OR is admitted through one named alternative and never as a whole expression',()=>{
 const selected=evaluateLicenceExpression('MIT OR GPL-3.0-only');
 assert.equal(selected.verdict,'permitted');
 assert.deepEqual(selected.selected,['MIT']);
 assert.match(selected.reason,/OR via the selected alternative MIT/);
 assert.match(selected.reason,/GPL-3\.0-only not admitted/);
 assert.doesNotMatch(selected.reason,/permissive/,'an admitted disjunction must not be described as permissive');
 const none=evaluateLicenceExpression('GPL-3.0-only OR AGPL-3.0-only');
 assert.equal(none.verdict,'review');
 assert.equal(none.code,'not-admitted');
 assert.match(none.reason,/no OR alternative is admitted/);
 const both=evaluateLicenceExpression('MIT OR Apache-2.0');
 assert.equal(both.verdict,'permitted');
 assert.deepEqual(both.selected,['MIT','Apache-2.0']);
});

test('WITH needs an explicitly approved licence-exception pair',()=>{
 const refused=evaluateLicenceExpression('Apache-2.0 WITH LLVM-exception');
 assert.equal(refused.verdict,'review');
 assert.equal(refused.code,'not-admitted');
 assert.match(refused.reason,/no owner decision for the pair Apache-2\.0 WITH LLVM-exception/);
 const approved=evaluateLicenceExpression('Apache-2.0 WITH LLVM-exception',{approvedExceptions:[['Apache-2.0','LLVM-exception']]});
 assert.equal(approved.verdict,'permitted');
 assert.deepEqual(approved.selected,['Apache-2.0 WITH LLVM-exception']);
 const bypass=evaluateLicenceExpression('GPL-3.0-only WITH Classpath-exception-2.0',{approvedExceptions:[['GPL-3.0-only','Classpath-exception-2.0']]});
 assert.equal(bypass.verdict,'review','an approved exception may not admit a licence outside the allowlist');
 assert.equal(evaluateLicenceExpression('MIT WITH Foo').code,'not-admitted');
 assert.equal(evaluateLicenceExpression('(MIT OR Apache-2.0) WITH Foo').code,'invalid-with');
 assert.equal(evaluateLicenceExpression('MIT WITH').code,'unexpected-token');
 assert.equal(evaluateLicenceExpression('MIT WITH Foo WITH Bar').code,'unexpected-token');
});

test('lexical strictness rejects malformed and out-of-vocabulary input',()=>{
 const cases={
  'MIT AND':'unexpected-end',
  'AND MIT':'unexpected-token',
  '()':'unexpected-token',
  'MIT OR OR Apache-2.0':'unexpected-token',
  'MIT)':'unbalanced-parenthesis',
  '(MIT':'unbalanced-parenthesis',
  'SEE LICENSE IN LICENSE':'unexpected-token',
  'MIT+':'invalid-identifier',
  'LicenseRef-proprietary':'licence-reference',
  'DocumentRef-x:LicenseRef-y':'licence-reference',
  'MIT / Apache-2.0':'unexpected-token',
  'UNLICENSED':'not-admitted',
  'prototype':'not-admitted',
  'NONE':'not-admitted',
  'NOASSERTION':'not-admitted'
 };
 for(const [expression,code] of Object.entries(cases))assert.equal(evaluateLicenceExpression(expression).code,code,expression);
 assert.match(evaluateLicenceExpression('NONE').reason,/not a licence grant/);
});

test('identifiers are case sensitive and non-ASCII input is refused',()=>{
 const lower=evaluateLicenceExpression('mit');
 assert.equal(lower.verdict,'review');
 assert.match(lower.reason,/the admitted spelling is MIT/);
 const mixed=evaluateLicenceExpression('Mit OR Apache-2.0');
 assert.equal(mixed.verdict,'permitted');
 assert.deepEqual(mixed.selected,['Apache-2.0']);
 assert.equal(evaluateLicenceExpression('MIT\u000bOR Apache-2.0').code,'control-character');
 assert.equal(evaluateLicenceExpression('“MIT”').code,'non-ascii');
 assert.equal(evaluateLicenceExpression('MIT\u00a0OR\u00a0Apache-2.0').code,'non-ascii');
 assert.equal(evaluateLicenceExpression('MIT \u0410ND Apache-2.0').code,'non-ascii');
 assert.equal(evaluateLicenceExpression('mirror\u2122').code,'non-ascii');
 assert.equal(evaluateLicenceExpression('mit or apache-2.0').code,'unexpected-token','lower-case operators are not operators');
});

test('duplicate operands are refused instead of being silently collapsed',()=>{
 assert.equal(evaluateLicenceExpression('MIT AND MIT').code,'duplicate-operand');
 assert.equal(evaluateLicenceExpression('MIT OR (MIT)').code,'duplicate-operand');
 assert.equal(evaluateLicenceExpression('MIT AND (MIT OR Apache-2.0)').code,'duplicate-operand');
 assert.equal(evaluateLicenceExpression('Apache-2.0 WITH LLVM-exception AND Apache-2.0 WITH LLVM-exception',{approvedExceptions:[['Apache-2.0','LLVM-exception']]}).code,'duplicate-operand');
 assert.equal(evaluateLicenceExpression('MIT AND Apache-2.0').code,'admitted');
});

test('the parser is bounded by length, tokens and nesting depth',()=>{
 assert.equal(evaluateLicenceExpression('M'.repeat(LIMITS.length+1)).code,'expression-too-long');
 // 133 characters and 131 tokens: the tokenizer cap of 128 tokens fires while lexing, so this
 // fixture reaches the token bound without ever entering the parser's nesting-depth bound.
 const tokens='('.repeat(65)+'MIT'+')'.repeat(65);
 assert.equal(tokens.length,133,'the token fixture must stay inside the 512-character length bound');
 assert.equal(evaluateLicenceExpression(tokens).code,'too-many-tokens');
 const allowed='('.repeat(LIMITS.depth)+'MIT'+')'.repeat(LIMITS.depth);
 assert.equal(evaluateLicenceExpression(allowed).verdict,'permitted');
 const refused='('.repeat(LIMITS.depth+1)+'MIT'+')'.repeat(LIMITS.depth+1);
 assert.equal(evaluateLicenceExpression(refused).code,'too-deep');
 assert.equal(parseLicenceExpression('M'.repeat(600)).error.code,'expression-too-long');
});

test('missing and non-string licence values stay unknown rather than admitted',()=>{
 for(const value of [undefined,null,'','   ',42,['MIT'],{license:'MIT'}]){
  const result=evaluateLicenceExpression(value);
  assert.equal(result.expression,'UNKNOWN');
  assert.equal(result.verdict,'review');
  assert.equal(result.code,'missing');
  assert.deepEqual(result.selected,[]);
 }
});

test('real package metadata is classified by meaning, not by substring',()=>{
 for(const value of ['Apache-2.0','MIT','BSD-3-Clause','0BSD','Zlib','(MIT OR Apache-2.0)','Apache-2.0 AND MIT'])assert.equal(evaluateLicenceExpression(value).verdict,'permitted',value);
 for(const value of ['GPL-3.0-only','AGPL-3.0-only','SSPL-1.0','BUSL-1.1','SEE LICENSE IN LICENSE','(MIT AND GPL-3.0-only)'])assert.equal(evaluateLicenceExpression(value).verdict,'review',value);
 const selected=evaluateLicenceExpression('(MIT OR GPL-3.0-only)');
 assert.deepEqual(selected.selected,['MIT']);
 assert.match(selected.reason,/OR via the selected alternative/);
});

test('a binary admission record is checked field by field and denied by default',()=>{
 const valid=validateBinaryAdmission(record());
 assert.equal(valid.ok,true);
 assert.deepEqual(valid.problems,[]);
 assert.equal(validateBinaryAdmission({...record(),licence:'MIT'}).problems.includes('unknown field licence'),true);
 assert.equal(validateBinaryAdmission({...record(),notices:undefined}).problems.includes('missing field notices'),true);
 assert.equal(validateBinaryAdmission({...record(),sha256:'A'.repeat(64)}).ok,false,'an upper-case digest is not the pinned form');
 assert.equal(validateBinaryAdmission({...record(),sha256:'abc'}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),version:'^45.7.0'}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),version:'45.7'}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),platform:'freebsd'}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),arch:'ia32'}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),source:'http://github.com/electron/electron'}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),source:'https://user:pw@github.com/electron/electron'}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),source:'https://github.com'}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),source:'https://github.com/electron/electron?raw=1'}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),notices:[]}).ok,false);
 const duplicated=validateBinaryAdmission({...record(),notices:[{name:'NOTICE',sha256:DIGEST},{name:'NOTICE',sha256:'d'.repeat(64)}]});
 assert.equal(duplicated.ok,false);
 assert.ok(duplicated.problems.includes('duplicate notice NOTICE'));
 assert.equal(validateBinaryAdmission({...record(),notices:[{name:'../NOTICE',sha256:DIGEST}]}).ok,false);
 assert.equal(validateBinaryAdmission({...record(),notices:[{name:'NOTICE',sha256:DIGEST,url:'https://example.com'}]}).problems.includes('unknown notice field url'),true);
});

test('malformed and prototype-bearing records are refused',()=>{
 assert.equal(validateBinaryAdmission(null).ok,false);
 assert.equal(validateBinaryAdmission([]).ok,false);
 assert.equal(validateBinaryAdmission(record().sha256).ok,false);
 assert.match(validateBinaryAdmission([]).problems[0],/plain object/);
 const inherited=Object.create({package:'electron'});
 Object.assign(inherited,{version:'45.7.0',platform:'win32',arch:'x64',sha256:DIGEST,source:'https://github.com/electron/electron',notices:[{name:'LICENSE',sha256:DIGEST}]});
 assert.equal(validateBinaryAdmission(inherited).ok,false,'a non-plain record must be refused');
 const bare=Object.assign(Object.create(null),record());
 assert.equal(validateBinaryAdmission(bare).ok,true,'a null-prototype record with own fields is a plain record');
});

test('an admitted record is checked but never approved by the checker',()=>{
 const result=validateBinaryAdmission(record(),{approve:true});
 assert.deepEqual(Object.keys(result).sort(),['ok','problems'],'the checker must not mint an approval, a digest or a record');
 assert.equal(result.ok,true);
 assert.equal(BINARY_FIELDS.join(','),'package,version,platform,arch,sha256,source,notices');
});

test('planned desktop candidates are plan metadata and never admission records',()=>{
 assert.ok(plannedBinaries.length>=4);
 for(const candidate of plannedBinaries){
  assert.equal(candidate.state,'planned, not installed');
  assert.equal(Object.prototype.hasOwnProperty.call(candidate,'sha256'),false);
  assert.equal(validateBinaryAdmission({...candidate}).ok,false,'a plan candidate must not validate as an admission record');
 }
 assert.doesNotMatch(JSON.stringify(plannedBinaries),/[0-9a-f]{64}/,'no digest may be invented for a planned binary');
});
