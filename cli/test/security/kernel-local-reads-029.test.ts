import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createV2EventBridge } from '../../src/protocol/v2/events.ts'
import { permissionActionFromApproval } from '../../src/security/from-approval.ts'
import { createPermissionEngine } from '../../src/security/permission-engine.ts'

const kernel = await import(new URL('../../../harness-ui/src/kernel/talosHarness.mjs', import.meta.url).href)
/* The kernel answers a read on its own only when the project folder is spelled as the disk spells it (its realpath): any other
   spelling is asked about. A Windows CI runner's temporary folder is a short 8.3 name (RUNNER~1), so the test takes the real one. */
const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-cli-78-')))
test.after(() => rmSync(folder, { recursive: true, force: true }))

async function run(command:string, effect?:'ask'|'deny', untrusted=false) {
    const rules = { allow:[], deny:effect==='deny'?['Bash(*)']:[], ask:effect==='ask'?['Bash(*)']:[] }
    const engine = createPermissionEngine({ projectRoot:folder, mode:'default', rules, askEverything:untrusted })
    const decisions:string[] = [], executed:string[] = []
    let turn = 0
    await kernel.talosLavora({
        cartella:folder, livelloAccesso:'su-richiesta', accessoPienoDellOspite:()=>false,
        ...(process.platform==='win32'?{ambienteComandiFn:()=>({dove:'windows',revisione:0})}:{}),
        modello:'x', chiave:'y', task:{consegna:'Read the project'},
        fetchDiRete:async()=>{
            const message = turn++===0 ? { role:'assistant', content:null, tool_calls:[{id:'one',function:{name:'shell',arguments:JSON.stringify({comando:command})}}] }
                : { role:'assistant',content:'Done',tool_calls:[] }
            return {ok:true,status:200,json:async()=>({choices:[{message}],usage:{prompt_tokens:10,completion_tokens:5}})}
        },
        chiediApprovazioneFn:async(azione:Record<string,unknown>)=>{
            const v2 = createV2EventBridge('s-1',()=> '2026-12-15T10:00:00.000Z')
                .translate({type:'ApprovalRequested',_sequenza:1,requestId:'q1',azione:structuredClone(azione)} as any)
            for(const data of [{azione}, v2!.data]) {
                const action = permissionActionFromApproval(data as Record<string,unknown>)
                const decision = await engine.decide(action,{mode:'default',interactive:true})
                decisions.push(decision.kind)
            }
            return decisions.every(d=>d==='allow')
        },
        eseguiComandoSandboxatoFn:async(line:string)=>{ executed.push(line);return {codice:0,testo:'ok',enforcement:'none'} },
    })
    return {decisions,executed}
}

test('R78-15 a kernel read still obeys CLI deny, ask and project trust',async()=>{
    for(const effect of ['deny','ask'] as const) {
        const {decisions,executed} = await run('ls',effect)
        assert.deepEqual(decisions,[effect,effect])
        assert.equal(executed.length,0)
    }
    assert.deepEqual((await run('pwd',undefined,true)).decisions,['ask','ask'])
})

test('R78-16 raw and v2 approvals use the same local read decision, including new verbs and composition',async()=>{
    for(const command of ['git branch --list','Get-ChildItem','where git','ls']) {
        const {decisions,executed} = await run(command)
        assert.deepEqual(decisions,['allow','allow'],command)
        assert.equal(executed.length,1,command)
        assert.notEqual(executed[0],command)
    }
    for(const command of ['ls && pwd','ls -R','git diff --output=x','cat ../outside']) {
        const {decisions,executed} = await run(command)
        assert.equal(decisions.length,2,command)
        assert.ok(decisions.every(d=>d==='ask'||d==='deny'),command)
        assert.equal(executed.length,0,command)
    }
})
