/*
 * CodeMode — il motore degli script (owner 30/10/2026 «passo 0, poi prototipo e prova»; decisione 265 del 05/11/2026: «si rifà sulla
 * candidata e si valuta»). Rifatto sulla linea della 0.2.6 dal ramo prototipo `perf/codemode-r4` (0909118f3), letto e non unito.
 *
 * Il modello scrive un JavaScript corto che chiama gli attrezzi di TALOS come funzioni (`await tools.leggi({...})`); al modello torna SOLO
 * ciò che lo script stampa. Come Hermes `execute_code` (`tools/code_execution_tool.py:43-49`: attrezzi ammessi, tetto di 50 chiamate) e
 * Codex `exec` (`codex-rs/code-mode-protocol/src/description.rs:26`: gli attrezzi sull'oggetto globale `tools`).
 *
 * Motore: QuickJS in WebAssembly (`quickjs-emscripten` 0.31.0, variante release-sync, già dipendenza per il recinto dei workflow): niente
 * file, processi, rete, timer, `import`, se non ciò che diamo noi. Variante SYNC, senza asyncify: le chiamate dello script vanno IN FILA
 * (lo stato «di questa chiamata» del kernel vive fuori dal ciclo, e due chiamate insieme se lo pesterebbero); `Promise.all` resta valido.
 *
 * ⛔ MEMORIA (come `src/workflow/recinto-lavoratore.mjs`, MEMORY): sotto Emscripten QuickJS conta 0 byte per ogni allocazione, quindi
 *   `setMemoryLimit` ferma solo le allocazioni grandi e singole. Ogni script ha la SUA memoria WebAssembly col massimo dichiarato: oltre,
 *   la crescita è rifiutata, malloc torna NULL e QuickJS lancia «out of memory». Il modulo si istanzia per ogni script (pochi ms).
 *
 * Contratto col kernel: `chiama(nome, argomenti)` → testo (o eccezione). Mai un'eccezione verso fuori: un errore dello script torna come
 * `errore` (testo), così il kernel lo dà al modello come esito e non come errore del giro.
 */
import { RELEASE_SYNC, newQuickJSWASMModule, newVariant } from 'quickjs-emscripten'

export const TETTO_MEMORIA_DI_SERIE = 16 * 1024 * 1024
export const TETTO_CALCOLO_MS_DI_SERIE = 5_000 // tempo di CALCOLO fra un'attesa e l'altra (le attese degli attrezzi non contano)
export const TETTO_USCITA_DI_SERIE = 64_000 // caratteri di ciò che lo script stampa
export const CHIAMATE_MASSIME_DI_SERIE = 50

const PAGINA = 64 * 1024
const PAGINE_INIZIALI = 256 // 16 MB, quanto chiede il modulo release-sync (emscripten-module.mjs: INITIAL_MEMORY 16777216)

/** Un ambiente QuickJS nuovo, con la sua memoria e il suo tetto. Esportato per le prove. */
export async function moduloQuickJS(tettoMemoria = TETTO_MEMORIA_DI_SERIE) {
    const memoria = new WebAssembly.Memory({ initial: PAGINE_INIZIALI, maximum: PAGINE_INIZIALI + Math.ceil(tettoMemoria / PAGINA) })
    const stato = { rifiutata: false }
    const cresci = WebAssembly.Memory.prototype.grow
    Object.defineProperty(memoria, 'grow', { value: (pagine) => { try { return cresci.call(memoria, pagine) } catch (e) { stato.rifiutata = true; throw e } } })
    const modulo = await newQuickJSWASMModule(newVariant(RELEASE_SYNC, { wasmMemory: memoria }))
    return { modulo, memoria, stato }
}

const testoDi = (v) => (typeof v === 'string' ? v : (() => { try { return JSON.stringify(v) } catch { return String(v) } })())
const erroreDi = (v) => testoDi(v?.message ? `${v.name ?? 'Error'}: ${v.message}` : v) // «SyntaxError: …»: il modello capisce che è il SUO codice

/**
 * Esegue uno script. Torna sempre un oggetto, mai un'eccezione:
 * `{ ok, uscita, uscitaTagliata, errore, chiamate, fermato, ms }`.
 */
export async function eseguiScript(codice, {
    attrezzi = [],
    chiama,
    segnale = null,
    tettoMemoria = TETTO_MEMORIA_DI_SERIE,
    tettoCalcoloMs = TETTO_CALCOLO_MS_DI_SERIE,
    tettoUscita = TETTO_USCITA_DI_SERIE,
    chiamateMassime = CHIAMATE_MASSIME_DI_SERIE,
} = {}) {
    const t0 = Date.now()
    const esito = { ok: false, uscita: '', uscitaTagliata: false, errore: null, chiamate: 0, fermato: false, ms: 0 }
    if (typeof codice !== 'string' || !codice.trim()) return { ...esito, errore: 'The script is empty.' }
    if (typeof chiama !== 'function') return { ...esito, errore: 'No tool host.' }
    let ambiente
    try { ambiente = await moduloQuickJS(tettoMemoria) } catch (e) { return { ...esito, errore: `The script engine could not start: ${String(e?.message ?? e)}`, ms: Date.now() - t0 } }
    const runtime = ambiente.modulo.newRuntime()
    runtime.setMaxStackSize(512 * 1024)
    let scadenza = Date.now() + tettoCalcoloMs
    let chiuso = false // script finito: le chiamate rimaste in coda (un Promise.all interrotto da un errore) non partono più
    const fermato = () => esito.fermato || segnale?.aborted === true
    runtime.setInterruptHandler(() => fermato() || Date.now() > scadenza)
    const ctx = runtime.newContext()
    const daButtare = []
    let coda = Promise.resolve()
    const pompa = () => {
        if (!ctx.alive) return
        scadenza = Date.now() + tettoCalcoloMs // il tetto vale per il calcolo, non per l'attesa degli attrezzi
        const r = runtime.executePendingJobs()
        if (r.error) r.error.dispose()
    }
    const dellaMemoria = (testo) => (ambiente.stato.rifiutata || /out of memory/iu.test(testo)
        ? `The script ran out of memory (limit ${Math.round(tettoMemoria / 1048576)} MB): ${testo}` : testo)
    try {
        /* console.log / print: l'unica cosa che torna al modello */
        const stampa = ctx.newFunction('log', (...argomenti) => {
            const riga = `${argomenti.map((h) => { const v = ctx.dump(h); return typeof v === 'string' ? v : testoDi(v) }).join(' ')}\n`
            if (esito.uscita.length + riga.length > tettoUscita) {
                esito.uscita += riga.slice(0, Math.max(0, tettoUscita - esito.uscita.length))
                esito.uscitaTagliata = true
            } else esito.uscita += riga
        })
        const console_ = ctx.newObject()
        ctx.setProp(console_, 'log', stampa)
        ctx.setProp(ctx.global, 'console', console_)
        ctx.setProp(ctx.global, 'print', stampa)
        daButtare.push(console_, stampa)

        const tools = ctx.newObject()
        for (const nome of attrezzi) {
            const fn = ctx.newFunction(nome, (argHandle) => {
                const argomenti = argHandle ? ctx.dump(argHandle) : {}
                const promessa = ctx.newPromise()
                /* IN FILA: la chiamata dopo parte solo quando la precedente è finita */
                coda = coda.then(async () => {
                    if (fermato()) throw new Error('Stopped: the person stopped the run.')
                    if (chiuso) throw new Error('The script already ended.')
                    if (esito.chiamate >= chiamateMassime) throw new Error(`Too many tool calls in one script (max ${chiamateMassime}).`)
                    esito.chiamate += 1
                    return testoDi(await chiama(nome, argomenti ?? {}))
                }).then((testo) => {
                    if (!ctx.alive) return
                    const h = ctx.newString(testo); promessa.resolve(h); h.dispose()
                }, (e) => {
                    if (!ctx.alive) return
                    const h = ctx.newError(String(e?.message ?? e)); promessa.reject(h); h.dispose()
                }).finally(() => { if (ctx.alive) { promessa.dispose(); pompa() } })
                return promessa.handle
            })
            ctx.setProp(tools, nome, fn)
            fn.dispose()
        }
        ctx.setProp(ctx.global, 'tools', tools)
        daButtare.push(tools)

        const fermatoPrima = () => { esito.fermato = true; esito.errore = 'Stopped: the person stopped the run.'; return esito }
        if (fermato()) return fermatoPrima() // lo stop è arrivato mentre il motore partiva: lo script non comincia
        const valutato = ctx.evalCode(`(async () => {\n${codice}\n})()`, 'script.js')
        if (valutato.error && fermato()) { valutato.error.dispose(); return fermatoPrima() }
        if (valutato.error) {
            esito.errore = dellaMemoria(erroreDi(ctx.dump(valutato.error)))
            valutato.error.dispose()
            return esito
        }
        const promessaScript = valutato.value
        daButtare.push(promessaScript)
        const fine = ctx.resolvePromise(promessaScript)
        pompa()
        /* lo stop arriva anche mentre lo script aspetta un attrezzo */
        const stop = new Promise((ok) => { if (segnale) segnale.addEventListener('abort', () => ok('stop'), { once: true }) })
        const vinto = await Promise.race([fine, stop])
        if (vinto === 'stop' || fermato()) {
            esito.fermato = true
            esito.errore = 'Stopped: the person stopped the run.'
            await coda.catch(() => {}) // la chiamata in corso finisce (è già partita); le successive non partono
            return esito
        }
        if (vinto.error) {
            esito.errore = dellaMemoria(erroreDi(ctx.dump(vinto.error)))
            vinto.error.dispose()
            if (/interrupted/iu.test(esito.errore) && !fermato()) esito.errore = `The script ran out of compute time (${tettoCalcoloMs} ms without waiting for a tool): ${esito.errore}`
            return esito
        }
        vinto.value.dispose()
        esito.ok = true
        return esito
    } catch (e) {
        esito.errore = dellaMemoria(String(e?.message ?? e))
        return esito
    } finally {
        /* prima di buttare l'ambiente: niente chiamate nuove, e quella eventualmente in corso finisce (è già partita) */
        chiuso = true
        await coda.catch(() => {})
        esito.ms = Date.now() - t0
        for (const h of daButtare) { try { if (h.alive) h.dispose() } catch { /* già libero */ } }
        try { ctx.dispose() } catch { /* handle rimasti: il runtime si butta lo stesso */ }
        try { runtime.dispose() } catch { /* idem */ }
    }
}
