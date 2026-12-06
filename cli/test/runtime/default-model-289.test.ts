/*
 * Row 289 (judge v3092, 02/12/2026): OpenAI's deprecations page, read again on 02/12/2026, names gpt-6.2-sol as the
 * replacement of gpt-5, gpt-5-pro, o3 and o3-pro. The CLI's built-in OpenAI model follows it: openai:gpt-6.1-sol until
 * now, openai:gpt-6.2-sol from here, in every fallback and in the help text that names an example. gpt-6.1-sol is NOT
 * retired: a person who picks it keeps it, on the wire as typed.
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
// @ts-ignore the shared core is plain JavaScript
import {MODELLI_RITIRATI,modelloSulFilo} from '../../../harness-ui/src/modelli-ritirati.mjs';

const SRC=fileURLToPath(new URL('../../src/',import.meta.url));
const sources=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?sources(join(dir,e.name)):/\.tsx?$/u.test(e.name)?[join(dir,e.name)]:[]);

test('DEFAULT-289-01 a device session with nothing configured runs on openai:gpt-6.2-sol',async()=>{
  const base=mkdtempSync(join(tmpdir(),'talos-default-289-'));
  try{
    for(const d of ['r','l','u','proj'])mkdirSync(join(base,d),{recursive:true});
    const paths=resolveCliPaths({APPDATA:join(base,'r'),LOCALAPPDATA:join(base,'l'),USERPROFILE:join(base,'u'),HOME:join(base,'u')},'win32',join(base,'u'));
    assert.equal(await remoteHostModel({paths,projectRoot:join(base,'proj'),invocation:{}} as any),'openai:gpt-6.2-sol');
  }finally{rmSync(base,{recursive:true,force:true});}
});

test('DEFAULT-289-02 every built-in OpenAI fallback in the CLI sources is openai:gpt-6.2-sol, none is gpt-6.1-sol',()=>{
  const fallbacks:string[]=[];
  for(const file of sources(SRC)){
    const text=readFileSync(file,'utf8');
    for(const m of text.matchAll(/(?:\?\?\s*|return\s+)'(openai:[^']+)'/gu))fallbacks.push(`${file.slice(SRC.length)} ${m[1]}`);
    assert.ok(!/'openai:gpt-6\.1-sol'/u.test(text),`the old built-in model in ${file.slice(SRC.length)}`);
  }
  assert.ok(fallbacks.length>=14,`fallbacks found: ${fallbacks.length}`);
  assert.deepEqual(fallbacks.filter(f=>!f.endsWith(' openai:gpt-6.2-sol')),[]);
});

test('DEFAULT-289-03 the help for a bad model id gives the new default as its example',()=>{
  const text=t('error.code.MODEL_INVALID.todo');
  assert.match(text,/openai:gpt-6\.2-sol/u);
  assert.doesNotMatch(text,/gpt-6\.1-sol|gpt-5/u);
});

test('DEFAULT-289-04 gpt-6.1-sol stays selectable: not in the retired table, on the wire as typed',()=>{
  assert.ok(!Object.hasOwn(MODELLI_RITIRATI.openai,'gpt-6.1-sol'));
  assert.ok(!Object.hasOwn(MODELLI_RITIRATI.openrouter,'openai/gpt-6.1-sol'));
  assert.equal(modelloSulFilo('openai:gpt-6.1-sol'),'openai:gpt-6.1-sol');
  assert.equal(modelloSulFilo('chatgpt:gpt-6.1-sol'),'chatgpt:gpt-6.1-sol');
  assert.equal(modelloSulFilo('openai/gpt-6.1-sol'),'openai/gpt-6.1-sol');
});
