// W2-CLOSURE §5 (S05-17): the analytic sky shader's bounded multiple-scattering approximation
// term. The GLSL is pinned; the term is an authored approximation and is never described as a
// multiple-scattering integration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;

const {SKY_SHADERS,registerProceduralSkyShaders,createProceduralSky}=await import('../lab/render-features.mjs');

test('the sky shader carries single-scattering AND the bounded multiple-scattering term',()=>{
 const glsl=SKY_SHADERS.fragment;
 // Single-scattering terms (pre-existing, still pinned).
 assert.match(glsl,/rayleighPhase=3\.0\/\(16\.0\*PI\)/,'Rayleigh phase term');
 assert.match(glsl,/miePhase=/,'Henyey-Greenstein Mie phase term');
 assert.match(glsl,/smoothstep\(0\.99965,0\.99985,sunCos\)/,'bounded sun disc');
 // W2-CLOSURE (S05-17): the multiple-scattering approximation term.
 assert.match(glsl,/uniform float multiScatterStrength;/);
 assert.match(glsl,/float multiScatter=density\*density\*\(0\.3\+0\.7\*pow\(sunCos,2\.0\)\);/);
 assert.match(glsl,/sky\+=zenithColor\*rayleighCoefficient\*multiScatterStrength\*multiScatter;/);
 assert.match(glsl,/authored approximation of multiply scattering, never an integration/,'honest labelling travels with the shader');
 assert.deepEqual([...registerProceduralSkyShaders(B)],['zarcSky']);
});

test('the sky factory validates and applies the multi-scatter parameter',()=>{
 const sky=createProceduralSky(B,new B.Scene(new B.NullEngine()),{multiScatterStrength:.5});
 assert.ok(sky.mesh);
 assert.throws(()=>createProceduralSky(B,new B.Scene(new B.NullEngine()),{multiScatterStrength:-1}),/Invalid sky parameter multiScatterStrength/);
 assert.throws(()=>sky.setParameter('bogus',1),/Unknown sky parameter/);
 sky.setParameter('multiScatterStrength',.2);
 assert.throws(()=>sky.setParameter('multiScatterStrength',99),/Invalid sky parameter value/);
 sky.dispose();
});