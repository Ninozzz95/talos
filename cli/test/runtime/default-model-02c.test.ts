/*
 * Queue job 02c (29/11/2026, judge v2897-v2898): OpenAI retires gpt-5, gpt-5-mini and gpt-5-pro on 11/12/2026
 * (developers.openai.com/api/docs/deprecations, notice date Jun 11, 2026). The owner's choice: the CLI's built-in model,
 * openai:gpt-5-mini until now, becomes openai:gpt-6.1-sol, in every fallback and in the help text that names an example.
 * Row 289 (02/12/2026): the built-in model moved again, to openai:gpt-6.2-sol (default-model-289.test.ts); the checks below follow it.
 */
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {remoteHostModel} from '../../src/commands/remote-cli.ts';
import {resolveCliPaths} from '../../src/paths.ts';
import {t} from '../../src/i18n/index.ts';

const SRC=fileURLToPath(new URL('../../src/',import.meta.url));
const sources=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?sources(join(dir,e.name)):/\.tsx?$/u.test(e.name)?[join(dir,e.name)]:[]);

test('DEFAULT-02C-01 a device session with nothing configured runs on the built-in model (openai:gpt-6.2-sol since row 289)',async()=>{
  const base=mkdtempSync(join(tmpdir(),'talos-default-02c-'));
  try{
    for(const d of ['r','l','u','proj'])mkdirSync(join(base,d),{recursive:true});
    const paths=resolveCliPaths({APPDATA:join(base,'r'),LOCALAPPDATA:join(base,'l'),USERPROFILE:join(base,'u'),HOME:join(base,'u')},'win32',join(base,'u'));
    assert.equal(await remoteHostModel({paths,projectRoot:join(base,'proj'),invocation:{}} as any),'openai:gpt-6.2-sol');
  }finally{rmSync(base,{recursive:true,force:true});}
});

test('DEFAULT-02C-02 every built-in model fallback in the CLI sources is the built-in model, none is a retired gpt-5',()=>{
  const fallbacks:string[]=[];
  for(const file of sources(SRC)){
    const text=readFileSync(file,'utf8');
    for(const m of text.matchAll(/\?\?\s*'(openai:[^']+)'/gu))fallbacks.push(`${file.slice(SRC.length)} ${m[1]}`);
    assert.ok(!/'openai:gpt-5(?:-mini|-pro)?'/u.test(text),`a retired built-in model in ${file.slice(SRC.length)}`);
  }
  assert.ok(fallbacks.length>=13,`fallbacks found: ${fallbacks.length}`);
  assert.deepEqual(fallbacks.filter(f=>!f.endsWith(' openai:gpt-6.2-sol')),[]);
});

test('DEFAULT-02C-03 the help for a bad model id gives the new default as its example',()=>{
  const text=t('error.code.MODEL_INVALID.todo');
  assert.match(text,/openai:gpt-6\.2-sol/u);
  assert.doesNotMatch(text,/gpt-5/u);
});
