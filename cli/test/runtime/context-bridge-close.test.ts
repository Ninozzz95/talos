/*
 * Row 126 (22/12/2026): closing the CLI's context bridge leaves no SQLite open behind it. `status()`, `hooks()` and the others wait for
 * the session's model BEFORE they open the engine: a `close()` in that wait found nothing to close, and the request then opened a
 * database nobody closed. The real bridge, engine and SQLite store, in a temporary folder; only the wait is held by the test.
 */
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {configureModelProfiles,resetModelProfiles} from '../../src/runtime/model-profile.ts';
import {removeTemp,withCleanup} from '../support/remove-temp.ts';

const ROOT=new URL('../../../',import.meta.url);

/** The bridge as p12-archive-prefix.test.ts makes it: a Z.ai model the registry documents turns the engine on with no network. */
async function withBridge(prepareProfile:(()=>Promise<void>)|undefined,run:(b:{bridge:any;dir:string;database:string})=>Promise<void>,repoRoot=fileURLToPath(ROOT)){
  const dir=mkdtempSync(join(tmpdir(),'talos-bridge-close-')),database=join(dir,'context','context.sqlite');
  await withCleanup(async()=>{
    const [{createCliContextBridge},{REGISTRO_FORNITORI:registry}]=await Promise.all([import('../../src/runtime/talos-composition.ts'),import(new URL('harness-ui/src/provider-registry.mjs',ROOT).href)]);
    resetModelProfiles();
    configureModelProfiles({registry,rowsFor:(provider:string)=>({runtime:[],registry:[...(registry[provider]?.modelliNoti??[]),...(registry[provider]?.modelliDiRiserva??[])]})});
    const session={sessionId:'s1',provider:'zai',modello:'zai/glm-5.3-flash'};
    const bridge:any=createCliContextBridge({
      repoRoot,paths:{dataRoot:dir},
      registry:{leggiSessioneContesto:()=>session,pubblicaEventoContesto:()=>{}},
      providerRegistry:{},providerStore:{},ownerRuntime:{},chatImageStore:null,
      separaFonteModello:()=>({fonte:'zai',modelloRemoto:'glm-5.3-flash'}),
      prepareProfile,
    } as any);
    await run({bridge,dir,database});
  },()=>{resetModelProfiles();return removeTemp(dir);}); // Windows refuses it while a SQLite is open in there
}
const outcome=(asked:Promise<any>)=>asked.then(()=>'answered',(error:any)=>error?.code??String(error));

test('row 126: a status still waiting for its model when the bridge closes opens no database afterwards',async()=>{
  let release=()=>{};const held=new Promise<void>(done=>{release=done;});let waiting=0;
  await withBridge(()=>{waiting++;return held;},async({bridge,database})=>{
    const asked=outcome(bridge.status('s1'));
    assert.equal(waiting,1,'the status is in its wait');
    await bridge.close();
    release();
    assert.equal(await asked,'CTX_STORE_CLOSED','it is told the bridge is closed');
    assert.equal(existsSync(database),false,'no database was opened after the close');
    await bridge.close();
  });
});

test('row 126: a close while the engine is being composed waits for it and leaves nothing open',async()=>{
  await withBridge(undefined,async({bridge,dir})=>{
    const asked=outcome(bridge.status('s1'));
    await new Promise(done=>setImmediate(done));
    await bridge.close();
    assert.match(await asked,/^(answered|CTX_STORE_CLOSED)$/u);
    await removeTemp(dir);
  });
});

test('row 126: an archive that cannot be read is said to who asked, and the close still succeeds',async()=>{
  await withBridge(undefined,async({bridge,dir,database})=>{
    mkdirSync(join(dir,'context'));writeFileSync(database,'not a database, only text. '.repeat(400));
    assert.equal(await outcome(bridge.status('s1')),'CTX_WORKER_FAILED');
    await bridge.close();
    await removeTemp(dir);
  });
});

/* The real store and an engine that throws: a folder that stands for the repository, whose modules hand over the real ones. */
test('row 126: an engine that fails to compose closes the store it had opened',async()=>{
  const made=mkdtempSync(join(tmpdir(),'talos-bridge-repo-'));
  await withCleanup(async()=>{
    for(const file of ['context-engine/src/node/sqlite-store.mjs','harness-ui/src/context-provider-adapter.mjs','harness-ui/src/context-desktop-service.mjs','harness-ui/src/context-token-counters.mjs','harness-ui/src/context-runtime.mjs','harness-ui/src/kernel/compattazione-desktop.mjs']){
      mkdirSync(dirname(join(made,file)),{recursive:true});writeFileSync(join(made,file),`export * from ${JSON.stringify(new URL(file,ROOT).href)};\n`);
    }
    writeFileSync(join(made,'context-engine','src','engine.mjs'),"export const createContextEngine=()=>{throw Object.assign(new Error('made by the test'),{code:'NO_ENGINE'});};\n");
    await withBridge(undefined,async({bridge,dir,database})=>{
      assert.equal(await outcome(bridge.status('s1')),'NO_ENGINE');
      assert.equal(existsSync(database),true,'the store had been opened');
      await removeTemp(dir);
      await bridge.close();
    },made);
  },()=>removeTemp(made));
});
