/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Issue #463 naming disposition for Python paths. architecture/python-naming-exceptions.json
   records which hyphenated scripts are kept and why; this suite is what makes that register
   stop being prose: an unregistered hyphenated file, a stale entry, or a reference that no
   longer cites the path all fail here, in node_test_suite, on every main push. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const REGISTER_PATH='architecture/python-naming-exceptions.json';
const SKIP=new Set(['.git','node_modules','build','dist','coverage','__pycache__','.venv','venv']);

function walk(directory,found){
  for(const entry of readdirSync(join(root,directory),{withFileTypes:true})){
    const relative=directory?directory+'/'+entry.name:entry.name;
    if(entry.isDirectory()){
      if(!SKIP.has(entry.name)) walk(relative,found);
    } else if(entry.name.endsWith('.py')) found.push(relative);
  }
  return found;
}

const pythonFiles=walk('',[]);
const hyphenated=pythonFiles.filter(path=>path.slice(path.lastIndexOf('/')+1).includes('-')).sort();
const register=JSON.parse(readFileSync(join(root,REGISTER_PATH),'utf8'));
const declared=register.exceptions.map(entry=>entry.path).sort();
const text=relative=>readFileSync(join(root,relative),'utf8');

test('the register declares the convention it adjudicates against',()=>{
  assert.equal(register.schema,'studio.python-naming-exceptions/1');
  assert.equal(register.issue,'zarc-labs/ZARC-Studio#463');
  assert.match(register.measured_at_utc,/^\d{4}-\d{2}-\d{2}$/);
  assert.match(register.basis_revision,/^[a-f0-9]{40}$/);
  assert.match(register.convention.python_importable_module,/snake_case/);
  assert.match(register.convention.python_script_entrypoint,/hyphen/);
  assert.match(register.convention.python_script_entrypoint,/import/i);
  assert.ok(register.decision_rule.includes('hyphenated'),'the decision rule states what an addition costs');
  assert.ok(Array.isArray(register.non_claims)&&register.non_claims.length>=2,'the register states what it does not certify');
  assert.ok(register.enforced_by.includes('tests/python-naming-exceptions.test.mjs'),'the enforcement route is named');
});

test('every hyphenated Python path in the tree is registered, and no registered path is stale',()=>{
  for(const entry of register.exceptions){
    assert.ok(existsSync(join(root,entry.path)),`registered file is gone: ${entry.path}`);
  }
  assert.deepEqual(hyphenated,declared,'hyphenated Python files and register entries must be the same set');
  assert.ok(hyphenated.length===register.exceptions.length&&hyphenated.length>0);
});

test('each exception is a by-path script, not a module wearing a filename',()=>{
  for(const entry of register.exceptions){
    const source=text(entry.path);
    assert.ok(source.includes('__name__')&&source.includes('__main__'),`${entry.path} must have a main guard to be executed by path`);
    assert.equal(entry.main_guard,true,`${entry.path} claims a main guard`);
    assert.equal(entry.importable_as_module,false,`${entry.path} is not importable under its own name`);
    assert.equal(entry.disposition,'KEEP');
    assert.ok(['generator','validator','builder','cli','browser-fixture'].includes(entry.kind),`unknown kind ${entry.kind}`);
    assert.ok(entry.justification.length>=120,`${entry.path} justification is too thin to adjudicate`);
  }
});

test('every cited reference exists and still cites the registered path',()=>{
  for(const entry of register.exceptions){
    const basename=entry.path.slice(entry.path.lastIndexOf('/')+1);
    assert.ok(entry.live_references.length>0,`${entry.path} has no live reference: an orphan script is a deletion candidate, not an exception`);
    assert.deepEqual(entry.live_references.slice().sort(),entry.live_references,`${entry.path} references must be sorted`);
    for(const reference of entry.live_references){
      assert.notEqual(reference,entry.path,`${entry.path} cannot cite itself`);
      assert.ok(existsSync(join(root,reference)),`${entry.path} cites a missing reference: ${reference}`);
      assert.ok(text(reference).includes(basename),`${reference} no longer names ${basename}`);
    }
  }
});

test('no Python source imports a hyphenated module name',()=>{
  const offenders=[];
  for(const path of pythonFiles){
    const source=text(path);
    for(const match of source.matchAll(/^\s*(?:from|import)\s+([A-Za-z_][A-Za-z0-9_.\-]*)/gm)){
      if(match[1].includes('-')||match[1].split('.').some(part=>part.includes('-'))) offenders.push(path+': '+match[1]);
    }
  }
  assert.deepEqual(offenders,[],'hyphenated names cannot be imported; such a statement is a defect, not an exception');
});

test('the register is deterministic and hand-reviewable',()=>{
  const rendered=JSON.stringify(register,null,2)+'\n';
  assert.equal(text(REGISTER_PATH).replace(/\r\n/g,'\n'),rendered,'the committed register is the serialized document');
  assert.equal(declared.slice().sort().length,declared.length,'no duplicate path');
});
