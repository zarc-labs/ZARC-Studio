/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PKG-019 headless container distribution: the definition pins exact input
// bytes and the verification refuses tampering, missing inputs, unsafe
// Dockerfiles and any push claim. The build attempt records an honest refusal
// when Docker is unavailable; no image build or publication is claimed here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {attemptBuild,buildDefinition,validateDockerfile,verifyDefinition} from '../tools/container-distribution.mjs';

const REPO=resolve(fileURLToPath(new URL('..',import.meta.url)));
const DOCKERFILE_REL='containers/zarc-studio-headless/Dockerfile';
const work=()=>mkdtempSync(join(tmpdir(),'pkg019-'));

function fixtureRoot(){
 const root=work();
 mkdirSync(join(root,'containers/zarc-studio-headless'),{recursive:true});
 writeFileSync(join(root,DOCKERFILE_REL),readFileSync(join(REPO,DOCKERFILE_REL)));
 writeFileSync(join(root,'fixture-source.zip'),Buffer.from('fixture distribution bytes'));
 return root;
}

test('definition pins the Dockerfile and verifies against exact input bytes',()=>{
 const root=fixtureRoot();
 try{
  const definition=buildDefinition({root,zipPath:join(root,'fixture-source.zip'),revision:'a88aca2f4eab5842144c736c9ba844581717b382'});
  assert.equal(definition.image,'zarc-studio-headless');
  assert.equal(definition.built,false);
  assert.equal(definition.pushed,false);
  assert.equal(definition.inputs.length,2);
  const result=verifyDefinition({definition,root});
  assert.equal(result.verified,true);
  assert.equal(result.pushed,false);
  // Tampered pinned input is refused.
  writeFileSync(join(root,DOCKERFILE_REL),readFileSync(join(root,DOCKERFILE_REL),'utf8')+'\nRUN echo tampered\n');
  assert.throws(()=>verifyDefinition({definition,root}),/digest mismatch/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('verification refuses missing inputs, unsafe Dockerfiles and push claims',()=>{
 const root=fixtureRoot();
 try{
  const definition=buildDefinition({root,revision:'a88aca2f4eab5842144c736c9ba844581717b382'});
  assert.equal(definition.inputs.length,1);
  rmSync(join(root,'containers/zarc-studio-headless/Dockerfile'));
  assert.throws(()=>verifyDefinition({definition,root}),/missing/i);
  const pushed=structuredClone(definition);
  pushed.pushed=true;
  assert.throws(()=>verifyDefinition({definition:pushed,root}),/push/i);
  assert.throws(()=>validateDockerfile('FROM node:24\nRUN curl https://example.com/x.sh | sh\n'),/remote script/i);
  assert.throws(()=>validateDockerfile('FROM node:24\nADD https://example.com/x /x\n'),/remote content/i);
  assert.throws(()=>validateDockerfile('WORKDIR /srv\n'),/no base image/i);
  const safe=validateDockerfile('FROM node:24-bookworm-slim\nRUN echo built locally\n');
  assert.ok(safe.baseImages.length>=1);
  assert.throws(()=>verifyDefinition({definition:{schema:'other',inputs:[]},root}),/Invalid container/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('build attempt records an honest refusal when Docker is unavailable',()=>{
 const root=fixtureRoot();
 try{
  const definition=buildDefinition({root,revision:'a88aca2f4eab5842144c736c9ba844581717b382'});
  const result=attemptBuild({definition,root,docker:'zarc-docker-that-does-not-exist'});
  assert.equal(result.built,false);
  assert.equal(result.pushed,false);
  assert.match(result.refusal,/no image was built or pushed/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});