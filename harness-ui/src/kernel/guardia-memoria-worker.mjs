/*
 * CW-07 (0.2.10) — il tetto della memoria del worker del cancello vale SEMPRE.
 *
 * `resourceLimits.maxOldGenerationSizeMb` non basta: un `--max-old-space-size` nel processo (NODE_OPTIONS o riga di comando) è un
 *   flag di V8 GLOBALE e scavalca il tetto del Worker (provato il 19/12: tetto chiesto 8 MB, `heap_size_limit` del worker 8384 MB; un
 *   `execArgv` filtrato non cambia nulla, il flag vive nel processo). Allora il filo principale guarda la memoria del worker con
 *   `worker.getHeapStatistics()`, che risponde anche mentre il worker è dentro un lavoro sincrono, e oltre il tetto lo termina: la
 *   richiesta torna sulla strada di prima come per una caduta vera (ERR_WORKER_OUT_OF_MEMORY).
 *
 * La guardia lavora solo se serve: se il primo sguardo mostra un `heap_size_limit` vicino al tetto chiesto, V8 lo fa già rispettare
 *   e la guardia si spegne. Il timer è `unref`: non tiene mai vivo il processo.
 */
export const OGNI_MS_GUARDIA = 10
/* senza il flag globale `heap_size_limit` = tetto + 192 MB di generazione giovane (misurato il 19/12 con 4, 256 e 2048 MB) */
const MARGINE_GIOVANE = 256 * 2 ** 20

/** Guarda `worker`; oltre `limiteMb` chiama `supera(usatiMb)` una volta sola. Torna la funzione che ferma la guardia. */
export function guardaMemoriaDelWorker(worker, limiteMb, supera, { ogniMs = OGNI_MS_GUARDIA } = {}) {
    const tetto = limiteMb * 2 ** 20
    let fermo = false
    let timer = null
    const ferma = () => { fermo = true; if (timer) clearTimeout(timer) }
    const giro = async () => {
        if (fermo) return
        let h = null
        try { h = await worker.getHeapStatistics() } catch { h = null } // non ancora partito o già chiuso: si riprova al giro dopo
        if (fermo) return
        if (h && h.heap_size_limit <= tetto + MARGINE_GIOVANE) return ferma() // V8 rispetta già il tetto: la guardia non serve
        if (h && h.used_heap_size > tetto) { ferma(); return supera(Math.round(h.used_heap_size / 2 ** 20)) }
        timer = setTimeout(giro, ogniMs)
        timer.unref?.()
    }
    void giro()
    worker.once('exit', ferma)
    return ferma
}
