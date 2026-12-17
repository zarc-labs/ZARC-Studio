/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded USDA reader tests — closure wave W7, item S40-07 ("USD where
// feasible"). Synthetic USDA fixtures only; no OpenUSD distribution is present
// or fetched. The reader module under test (lab/de-usda-reader.mjs) is
// dependency-free and from-scratch.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseUsdaText,USDA_LIMITS} from '../lab/de-usda-reader.mjs';

const FIXTURE=[
 '# synthetic USDA layer — bounded subset fixture',
 '(def Xform "/World"',
 '  (xformOpOrder[token] = ("translate", "rotate"))',
 '  (customData = "line1\\nline2\\t\\"quoted\\" \\\\ \\u0041")',
 ')',
 '(def Mesh "/World/Road"',
 '  (points = ((0.0, 0.0, 0.0), (1.0, 2.5, 0.5), (3.0, -1.0, 0.25)))',
 '  (faceVertexCounts = (3, 3, 4))',
 '  (interior:seal[bool] = true)',
 '  (radius[double] = 2.5e0)',
 '  (empty = ())',
 ')',
 '(over Camera "/World/Road" (focalLength[double] = 24.0) (active[bool] = false))',
 ''
].join('\n');

test('bounded USDA reader decodes the declared subset fixture',()=>{
 const r=parseUsdaText(FIXTURE);
 assert.equal(r.schema,'zarc-studio.format-usda-ingest/1');
 assert.equal(r.basis,'simulated');
 assert.equal(r.isolation,'VIRTUAL-ONLY');
 assert.equal(r.specCount,3);
 assert.equal(r.specs[0].kind,'def');
 assert.equal(r.specs[0].type,'Xform');
 assert.equal(r.specs[0].path,'/World');
 assert.equal(r.specs[0].properties.length,2);
 const order=r.specs[0].properties[0];
 assert.equal(order.name,'xformOpOrder');
 assert.equal(order.valueType,'token');
 assert.deepEqual(order.value.elements.map(e=>e.value),['translate','rotate']);
 const custom=r.specs[0].properties[1];
 assert.equal(custom.value.value,'line1\nline2\t"quoted" \\ A');
 const mesh=r.specs[1];
 assert.equal(mesh.type,'Mesh');
 assert.equal(mesh.path,'/World/Road');
 const points=mesh.properties.find(p=>p.name==='points');
 assert.equal(points.value.kind,'array');
 assert.equal(points.value.elements.length,3);
 assert.deepEqual(points.value.elements[1].elements.map(e=>e.value),[1,2.5,0.5]);
 const seal=mesh.properties.find(p=>p.name==='interior:seal');
 assert.equal(seal.valueType,'bool');
 assert.equal(seal.value.value,true);
 const radius=mesh.properties.find(p=>p.name==='radius');
 assert.equal(radius.valueType,'double');
 assert.equal(radius.value.value,2.5);
 const empty=mesh.properties.find(p=>p.name==='empty');
 assert.deepEqual(empty.value,{kind:'array',elements:[]});
 const over=r.specs[2];
 assert.equal(over.kind,'over');
 assert.equal(over.type,'Camera');
 // composition is recorded, never merged: the over block stays separate
 assert.equal(r.specs.filter(s=>s.kind==='over').length,1);
 assert.equal(r.arrayElementCount>=10,true);
});

test('bounded USDA reader refuses composition arcs and non-subset blocks',()=>{
 assert.throws(()=>parseUsdaText('(def Xform "/A")\n(subLayer "other.usda")\n'),/composition arc/);
 assert.throws(()=>parseUsdaText('(def Xform "/A")\n(references = @/B@)\n'),/composition arc/);
 assert.throws(()=>parseUsdaText('(def Xform "/A")\n(payload = @/B@)\n'),/composition arc/);
 assert.throws(()=>parseUsdaText('(def Xform "/A")\n(variantSet "x")\n'),/composition arc/);
 assert.throws(()=>parseUsdaText('(def Xform "/A")\n($usdofSessionLayer)\n'),/session-layer/);
 assert.throws(()=>parseUsdaText('(def Xform "/A")\n(! Inherit = true)\n'),/outside the admitted subset/);
});

test('bounded USDA reader refuses types, paths and malformed tokens fail-closed',()=>{
 assert.throws(()=>parseUsdaText('(def Cube "/A")\n'),/outside the admitted subset/);
 assert.throws(()=>parseUsdaText('(def Xform "World")\n'),/absolute/);
 assert.throws(()=>parseUsdaText('(def Xform "/bad segment")\n'),/invalid path segment/);
 assert.throws(()=>parseUsdaText('(def Xform "/A" (points[float3] = (1)))\n'),/annotation/);
 assert.throws(()=>parseUsdaText('(def Xform "/A" (points = (1, )))\n'),/unsupported scalar/);
 assert.throws(()=>parseUsdaText('(def Xform "/A" (name = "unterminated)\n'),/unterminated string/);
 assert.throws(()=>parseUsdaText('(def Xform "/A" (name = "bad \\q escape"))\n'),/unsupported escape/);
 assert.throws(()=>parseUsdaText('(def Xform "/A" (name = "bad \\u00"))\n'),/malformed/);
 assert.throws(()=>parseUsdaText(''),/empty document/);
 assert.throws(()=>parseUsdaText(42),/must be a string/);
 assert.throws(()=>parseUsdaText('# only a comment\n'),/no def\/over blocks/);
});

test('bounded USDA reader honours declared budgets',()=>{
 const many=Array.from({length:5},(_,i)=>'(def Xform "/S'+i+'")\n').join('');
 assert.throws(()=>parseUsdaText(many,{maxSpecs:2}),/spec budget/);
 assert.throws(()=>parseUsdaText('(def Mesh "/A" (points = ((1,2,3),(4,5,6))))\n',{maxArrayElements:3}),/array element budget/);
 const deep='(def Mesh "/A" (points = ('+'('.repeat(6)+'1'+')'.repeat(6)+')))';
 assert.throws(()=>parseUsdaText(deep),/nesting/);
 assert.equal(USDA_LIMITS.bytes>0,true);
});