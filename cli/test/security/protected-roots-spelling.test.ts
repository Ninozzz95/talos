/*
 * Judge's verification of lot 2 (17/12/2026, VERIFICA.md section 2, HIGH and old): in Accept edits, Write/Edit of the project's
 * protected folders compared the first segment as written, so `.GIT/hooks/pre-commit`, `.git./hooks/pre-commit` (Win32 drops the
 * trailing dot of a middle segment, measured with cmd on 17/12) or `.GITHUB/workflows/x.yml` were allowed with no card, while
 * `.git/hooks/pre-commit` asked. A hook written that way runs at the person's next commit. The cure folds the first segment the way
 * `protectedFirstSegment` already does for shell file commands (trailing dots and spaces dropped, capitals folded).
 * Sources: Hermes agent/file_safety.py:86-89 (the deny side compares folded paths), the desktop twin harness-ui/src/path-policy.mjs
 * `confrontoPer` (same trailing dot and space strip on win32).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';

const SPELLINGS=['.GIT/hooks/pre-commit','.Git/hooks/pre-commit','.git./hooks/pre-commit','.GIT./hooks/pre-commit','.git /hooks/pre-commit',
  '.git.../hooks/pre-commit','.git. /hooks/pre-commit','.GIT/CONFIG','.git./config','.git /config','.GITHUB/workflows/x.yml',
  '.VSCode/settings.json','.TALOS-CLI/x','.HUSKY/pre-commit','.IDEA/workspace.xml'];

function project(t:any){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'protected-roots-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const d of ['.git/hooks','.github/workflows','.vscode','.talos-cli','.husky','.idea','src'])fs.mkdirSync(path.join(root,d),{recursive:true});
  return root;
}
const decide=(root:string,tool:'Write'|'Edit',resource:string)=>createPermissionEngine({projectRoot:root,rules:{allow:[],ask:[],deny:[]}} as any)
  .decide({tool,resource} as any,{interactive:true,mode:'acceptEdits'} as any);

test('Accept edits: every spelling of a protected folder gets the same answer as its plain spelling, never a silent write',async t=>{
  const root=project(t);
  const plain=(await decide(root,'Write','.git/hooks/pre-commit')).kind;
  assert.notEqual(plain,'allow','the plain spelling is protected');
  for(const r of [...SPELLINGS,path.join(root,'.GIT','config')]){
    for(const tool of ['Write','Edit'] as const){
      const d=await decide(root,tool,r);
      assert.notEqual(d.kind,'allow',`${tool} ${r} must not be written without the person`);
      assert.equal(d.kind,plain,`${tool} ${r} answers like the plain spelling`);
    }
  }
});

test('Accept edits: names that only look like a protected folder stay ordinary project files',async t=>{
  const root=project(t);
  for(const r of ['.gitx/a','.git.x/a','x.git./a','.githubx/a','src/x.ts']){
    assert.equal((await decide(root,'Write',r)).kind,'allow',r);
  }
});
