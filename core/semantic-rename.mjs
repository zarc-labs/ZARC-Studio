/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Apply an explicitly confirmed clangd rename to imported copies only.
export async function applySemanticRename(documents, report, identifier, digest) {
  const fail = () => { throw Error('Invalid, incomplete or stale semantic rename'); };
  if (!Array.isArray(documents) || typeof digest !== 'function' ||
      !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(identifier) ||
      report?.action !== 'rename-preview' || report.state !== 'COMPLETED' ||
      report.acceptance !== 'NOT RUN' || report.applied !== false ||
      !Array.isArray(report.renamePreview) || report.renamePreview.length < 1 ||
      report.renamePreview.length > 60 || report.totalEdits !== report.renamePreview.length) fail();
  const groups = new Map(), paths = new Map();
  const position = (text, line, character) => {
    if (!Number.isSafeInteger(line) || line < 0 || !Number.isSafeInteger(character) || character < 0) fail();
    const lines = text.split('\n');
    if (line >= lines.length || character > lines[line].replace(/\r$/, '').length) fail();
    const offset = lines.slice(0, line).reduce((n, value) => n + value.length + 1, 0) + character;
    if (offset > 0 && /[\uD800-\uDBFF]/.test(text[offset-1]) && /[\uDC00-\uDFFF]/.test(text[offset] ?? '')) fail();
    return offset;
  };
  // Capture copies before awaiting hashes. The caller must also reject a changed live workspace.
  const snapshot = documents.map(d => ({...d}));
  for (const edit of report.renamePreview) {
    if (!edit || typeof edit.document !== 'string' || !/^[a-f0-9]{64}$/.test(edit.sourceSha256) ||
        edit.newText !== identifier) fail();
    const name = edit.document.split('/').pop();
    const matches = snapshot.map((d,i) => d.name === name ? i : -1).filter(i => i >= 0);
    if (matches.length !== 1) fail();
    const i = matches[0], doc = snapshot[i];
    if (typeof doc.text !== 'string' || (paths.has(i) && paths.get(i) !== edit.document)) fail();
    paths.set(i, edit.document);
    if (!groups.has(i)) groups.set(i, {pin: edit.sourceSha256, edits: []});
    const group = groups.get(i);
    if (group.pin !== edit.sourceSha256) fail();
    const start = position(doc.text, edit.line, edit.character), end = position(doc.text, edit.endLine, edit.endCharacter);
    // A rename preview must cover a complete ASCII identifier, not a substring.
    const identifierChar = /[A-Za-z0-9_]/;
    if (start >= end || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(doc.text.slice(start,end)) ||
        identifierChar.test(doc.text[start-1] ?? '') || identifierChar.test(doc.text[end] ?? '')) fail();
    group.edits.push({start,end});
  }
  for (const [i, group] of groups) {
    const doc = snapshot[i];
    if (await digest(doc.text) !== group.pin) fail();
    const edits = group.edits.sort((a,b) => b.start-a.start);
    let next = doc.text, boundary = next.length;
    for (const {start,end} of edits) {
      if (end > boundary) fail();
      next = next.slice(0,start) + identifier + next.slice(end);
      boundary = start;
    }
    doc.text = next;
  }
  return snapshot;
}
