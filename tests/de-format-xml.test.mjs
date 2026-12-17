/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded XML ingestion (closure wave W7, item S29-12): elements, attributes,
// text and the five predefined entities; comments/CDATA/DOCTYPE refused.
// Simulated basis only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseXmlText} from '../lab/comm-compatibility.mjs';

test('XML ingestion builds a bounded element tree with entities decoded',()=>{
  const text=`<?xml version="1.0" encoding="UTF-8"?>
<root basis="simulated">
  <signal name="speed" unit="km/h">2500</signal>
  <note a="1" b="2">&amp;&lt;&gt;&quot;&apos;</note>
  <empty/>
</root>
`;
  const result=parseXmlText(text);
  assert.equal(result.schema,'zarc-studio.format-xml-ingest/1');
  assert.equal(result.root.name,'root');
  assert.equal(result.root.attributes.basis,'simulated');
  assert.equal(result.root.children.length,3);
  const[signal,note,empty]=result.root.children;
  assert.equal(signal.name,'signal');
  assert.equal(signal.attributes.unit,'km/h');
  assert.equal(signal.text,'2500');
  assert.equal(note.text,'&<>"\'');
  assert.equal(empty.name,'empty');
  assert.deepEqual(empty.children,[]);
  assert.equal(result.nodeCount,4);
  assert.equal(result.basis,'simulated');
});

test('XML ingestion refuses unsupported markup and structure',()=>{
  assert.throws(()=>parseXmlText(''),/string|budget/i);
  assert.throws(()=>parseXmlText('<a>'),/never closed/);
  assert.throws(()=>parseXmlText('<a></b>'),/does not match/);
  assert.throws(()=>parseXmlText('<a></a><b></b>'),/content follows the root/);
  assert.throws(()=>parseXmlText('<!-- c --><a></a>'),/comments/);
  assert.throws(()=>parseXmlText('<!DOCTYPE a><a></a>'),/DOCTYPE|markup/);
  assert.throws(()=>parseXmlText('<a><![CDATA[x]]></a>'),/CDATA|comments|markup/);
  assert.throws(()=>parseXmlText('<?xml version="1.0"?><?xml version="1.0"?><a></a>'),/declaration/i);
  assert.throws(()=>parseXmlText('<a x=1></a>'),/quoted/);
  assert.throws(()=>parseXmlText('<a x="1" x="2"></a>'),/duplicate/i);
  const deep='<a>'.repeat(20)+'</a>'.repeat(20);
  assert.throws(()=>parseXmlText(deep),/depth/i);
});