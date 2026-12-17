// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// C06 track: semantic rename correctness hardening (rename safety and
// cross-file consistency for the explicitly confirmed clangd rename preview).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {applySemanticRename} from '../core/semantic-rename.mjs';

const digest = async text => createHash('sha256').update(text).digest('hex');

// Multi-ECU shaped imported copies: the same identifier renamed across two
// ECUs and a shared header must stay consistent, and nothing else may move.
const ecuDocs = () => [
  {name:'main.c',text:'int counter;\r\ncounter = counter + 1;\r\nint counters = counter;'},
  {name:'util.c',text:'int helper(void) { return counter; }'},
  {name:'types.h',text:'extern int counter; /* keep counters untouched */'}
];
const ecuPreview = async docs => {
  const edits = [];
  const add = async (document, line, character, endCharacter) => edits.push(
    {document, sourceSha256: await digest(docs.find(d => d.name === document.split('/').pop()).text),
     line, character, endLine: line, endCharacter, newText: 'total'});
  await add('src/runtime/core/src/main.c', 0, 4, 11);
  await add('src/runtime/core/src/main.c', 1, 0, 7);
  await add('src/runtime/core/src/main.c', 1, 10, 17);
  await add('src/runtime/core/src/util.c', 0, 26, 33);
  await add('src/runtime/core/include/zarc/types.h', 0, 11, 18);
  return {action:'rename-preview', state:'COMPLETED', acceptance:'NOT RUN', applied:false,
    totalEdits: edits.length, renamePreview: edits};
};

test('rename applies consistently across ECUs and preserves CRLF and unrelated names', async () => {
  const docs = ecuDocs();
  const result = await applySemanticRename(docs, await ecuPreview(docs), 'total', digest);
  assert.deepEqual(result, [
    {name:'main.c', text:'int total;\r\ntotal = total + 1;\r\nint counters = counter;'},
    {name:'util.c', text:'int helper(void) { return total; }'},
    {name:'types.h', text:'extern int total; /* keep counters untouched */'}
  ]);
  // The imported copies themselves are never mutated in place.
  assert.equal(docs[0].text, ecuDocs()[0].text);
});

test('invalid target identifiers refuse before any edit', async () => {
  const docs = ecuDocs();
  for (const identifier of ['', '9total', 'to-tal', 'to tal', 'tötal', 'x'.repeat(65)])
    await assert.rejects(applySemanticRename(docs, await ecuPreview(docs), identifier, digest));
  // The 64-character boundary is admitted, exactly as the query gate allows.
  const boundary = 'y'.repeat(64);
  const preview = await ecuPreview(docs);
  for (const edit of preview.renamePreview) edit.newText = boundary;
  preview.totalEdits = preview.renamePreview.length;
  const result = await applySemanticRename(docs, preview, boundary, digest);
  assert.ok(result[0].text.includes('int ' + boundary + ';'));
});

test('malformed or unconfirmed reports refuse', async () => {
  const docs = ecuDocs();
  const base = await ecuPreview(docs);
  const mutants = [
    {...base, action:'references'}, {...base, state:'FAILED'}, {...base, acceptance:'PASS'},
    {...base, applied:true}, {...base, renamePreview:[]}, {...base, totalEdits: base.totalEdits + 1},
    {...base, renamePreview: base.renamePreview.slice(0, 1)},
    {...base, renamePreview: Array.from({length:61}, (_, i) => base.renamePreview[i % base.renamePreview.length])}
  ];
  for (const report of mutants) await assert.rejects(applySemanticRename(docs, report, 'total', digest));
  await assert.rejects(applySemanticRename(docs, base, 'total', 'not-a-function'));
  await assert.rejects(applySemanticRename('not-an-array', base, 'total', digest));
});

test('stale content, ambiguity and identity changes refuse the whole operation', async () => {
  const docs = ecuDocs();
  const preview = await ecuPreview(docs);
  const touched = ecuDocs();
  touched[1].text = 'int helper(void) { return 0; }';
  await assert.rejects(applySemanticRename(touched, preview, 'total', digest));
  const ambiguous = [{name:'main.c', text:'int counter;'}, {name:'main.c', text:'int counter;'}];
  const ambiguousPreview = {action:'rename-preview', state:'COMPLETED', acceptance:'NOT RUN', applied:false,
    totalEdits:1, renamePreview:[{document:'src/runtime/core/src/main.c', sourceSha256: await digest('int counter;'),
      line:0, character:4, endLine:0, endCharacter:11, newText:'total'}]};
  await assert.rejects(applySemanticRename(ambiguous, ambiguousPreview, 'total', digest));
  const duplicatePath = structuredClone(preview);
  duplicatePath.renamePreview[1].document = 'other/runtime/core/src/main.c';
  await assert.rejects(applySemanticRename(docs, duplicatePath, 'total', digest));
  assert.equal(docs[0].text, ecuDocs()[0].text);
});

test('positions outside the document, reversed spans and surrogate splits refuse', async () => {
  const docs = [{name:'a.c', text:'int old;\r\nold = old;'}];
  const mk = async patch => ({action:'rename-preview', state:'COMPLETED', acceptance:'NOT RUN', applied:false,
    totalEdits:1, renamePreview:[{document:'src/runtime/core/src/a.c', sourceSha256: await digest(docs[0].text),
      line:0, character:4, endLine:0, endCharacter:7, newText:'long_name', ...patch}]});
  for (const patch of [{line:-1}, {character:-1}, {line:1.5}, {character:99}, {endLine:9},
                       {endCharacter:2}, {line:null}])
    await assert.rejects(applySemanticRename(docs, await mk(patch), 'long_name', digest));
  // UTF-16 surrogate pairs are single editor positions; a split refuses.
  const emoji = [{name:'a.c', text:'x\u{1F697}old;'}];
  const split = {action:'rename-preview', state:'COMPLETED', acceptance:'NOT RUN', applied:false, totalEdits:1,
    renamePreview:[{document:'src/runtime/core/src/a.c', sourceSha256: await digest(emoji[0].text),
      line:0, character:2, endLine:0, endCharacter:5, newText:'long_name'}]};
  await assert.rejects(applySemanticRename(emoji, split, 'long_name', digest));
  const whole = structuredClone(split);
  whole.renamePreview[0].character = 3; whole.renamePreview[0].endCharacter = 6;
  assert.deepEqual(await applySemanticRename(emoji, whole, 'long_name', digest), [{name:'a.c', text:'x\u{1F697}long_name;'}]);
  assert.equal(emoji[0].text, 'x\u{1F697}old;');
});

test('partial identifier spans and newText drift refuse without touching source', async () => {
  const docs = [{name:'a.c', text:'int counters = counter;'}];
  const base = {action:'rename-preview', state:'COMPLETED', acceptance:'NOT RUN', applied:false, totalEdits:1};
  const span = async (character, endCharacter, newText) => {
    const report = structuredClone(base);
    report.renamePreview = [{document:'src/runtime/core/src/a.c', sourceSha256: await digest(docs[0].text),
      line:0, character, endLine:0, endCharacter, newText}];
    return report;
  };
  // 'counter' inside 'counters' is a substring, never a complete identifier.
  await assert.rejects(applySemanticRename(docs, await span(4, 11, 'total'), 'total', digest));
  // An edit whose newText disagrees with the confirmed identifier refuses.
  await assert.rejects(applySemanticRename(docs, await span(15, 22, 'sums'), 'total', digest));
  assert.equal(docs[0].text, 'int counters = counter;');
});