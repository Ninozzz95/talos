/**
 * ⛔ K3-TERM T3 (ledger `LEDGER-K3-TERMINALE-2026-10-16.md`): le schede del Terminale di una sessione su r4 e il loro collegamento al
 * ponte nativo (`TalosR4Cliente.apriTerminale`, T2). Come il desktop (`legacy/app.js` `caricaSchedeTerminale`, `nuovaSchedaTerminale`,
 * `chiudiSchedaTerminale` @ `2161afb32`): l'id lo sceglie r4 (`POST /:id/terminals` con corpo vuoto), la chiusura chiude anche la
 * shell (`POST …/close`), e all'aggancio r4 rigioca il backlog — per questo `agganciato` azzera lo schermo prima dei dati.
 * Staccarsi (cambiare sessione, chiudere la schermata) NON chiude le shell: r4 le tiene per chi torna.
 */
import { ref } from 'vue'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import { SCHEDE_MASSIME_R4, controlloTerminaleR4, vociTerminaliR4, type ControlloTerminaleR4, type VoceTerminaleR4 } from '@/lib/harness/r4/terminaleR4'

export type ClienteTerminaleR4 = Pick<TalosR4ClientePonte,
    'richiesta' | 'apriTerminale' | 'scriviTerminale' | 'ridimensionaTerminale' | 'chiudiTerminale' | 'addListener'>

export type StatoSchedaR4 = 'attesa' | 'connessione' | 'connesso' | 'terminato' | 'disconnesso'

export interface SchedaTerminaleR4 extends VoceTerminaleR4 {
    stato: StatoSchedaR4
    ripreso: boolean
    shell: string | null
    comando: string | null
    codiceUscita: number | null
    erroreAvvio: Extract<ControlloTerminaleR4, { tipo: 'errore' }> | null
}

export interface SchermoTerminaleR4 {
    scrivi(testo: string): void
    azzera(): void
}

/** `troppe` = al tetto di r4; altrimenti il codice dell'errore di r4 o del ponte. */
export type ErroreTerminaleR4 = 'troppe' | string

const idPonte = (terminalId: string) => `term-${terminalId}`

/**
 * The closes still under way when their screen went away, by their full route: outside the composable, because it is the next screen of
 * that session that sends them once more. Then the outcome is shown, never a loop.
 */
const chiusureInSospeso = new Set<string>()

export function useTerminaleR4({ sessioneId, cliente }: { sessioneId: () => string | null; cliente: ClienteTerminaleR4 }) {
    const schede = ref<SchedaTerminaleR4[]>([])
    const attiva = ref<string | null>(null)
    const errore = ref<ErroreTerminaleR4 | null>(null)
    /** J3: l'errore attuale viene dal ponte che non si è aperto (si toglie al primo collegamento riuscito). */
    let erroreDalPonte = false
    const schermi = new Map<string, SchermoTerminaleR4>()
    const collegate = new Set<string>()
    let ascolti: Array<{ remove(): Promise<void> }> | null = null
    const chiusureInCorso = new Set<string>()
    let distrutto = false

    const rotta = () => {
        const id = sessioneId()
        return id ? `/api/v1/sessions/${encodeURIComponent(id)}/terminals` : null
    }
    const scheda = (terminalId: string) => schede.value.find((s) => s.terminalId === terminalId)
    const daIdPonte = (id: unknown) => (typeof id === 'string' && id.startsWith('term-') ? id.slice(5) : null)

    function aggiorna(terminalId: string, cambi: Partial<SchedaTerminaleR4>) {
        schede.value = schede.value.map((s) => (s.terminalId === terminalId ? { ...s, ...cambi } : s))
    }

    async function ascolta() {
        if (ascolti) return
        ascolti = [
            await cliente.addListener('r4TermDati', (e) => {
                const id = daIdPonte(e.id)
                if (id && typeof e.testo === 'string') schermi.get(id)?.scrivi(e.testo)
            }),
            await cliente.addListener('r4TermControllo', (e) => {
                const id = daIdPonte(e.id)
                const c = id && typeof e.json === 'string' ? controlloTerminaleR4(e.json) : null
                if (!id || !c) return
                if (c.tipo === 'agganciato') {
                    schermi.get(id)?.azzera()
                    aggiorna(id, { stato: 'connesso', ripreso: c.ripreso, shell: c.shell, comando: c.comando, codiceUscita: null, erroreAvvio: null })
                } else if (c.tipo === 'uscita') aggiorna(id, { stato: 'terminato', codiceUscita: c.codice })
                else aggiorna(id, { stato: 'terminato', erroreAvvio: c })
            }),
            await cliente.addListener('r4TermChiuso', (e) => staccata(daIdPonte(e.id))),
            await cliente.addListener('r4TermErrore', (e) => staccata(daIdPonte(e.id))),
        ]
    }

    /** Il ponte ha chiuso: una shell uscita o mai partita resta «terminata»; il resto è «disconnessa» (si può ricollegare). */
    function staccata(id: string | null) {
        if (!id) return
        collegate.delete(id)
        const s = scheda(id)
        if (s && s.stato !== 'terminato') aggiorna(id, { stato: 'disconnesso' })
    }

    function daVoci(voci: VoceTerminaleR4[]): SchedaTerminaleR4[] {
        return voci.map((v) => {
            const prima = scheda(v.terminalId)
            return prima ? { ...prima, ...v } : { ...v, stato: 'attesa', ripreso: false, shell: null, comando: null, codiceUscita: null, erroreAvvio: null }
        })
    }

    /** `true` when the shell is gone: closed now, or no longer there. */
    async function chiudiShell(rottaDiChiusura: string): Promise<boolean> {
        const stato = await cliente.richiesta({ metodo: 'POST', percorso: rottaDiChiusura, corpo: '{}' }).then((r) => r.stato, () => 0)
        return stato === 200 || stato === 404
    }

    async function riprendiChiusure(percorso: string): Promise<void> {
        for (const rottaDiChiusura of [...chiusureInSospeso].filter((c) => c.startsWith(`${percorso}/`))) {
            chiusureInSospeso.delete(rottaDiChiusura)
            if (!await chiudiShell(rottaDiChiusura)) { errore.value = 'TERMINAL_CLOSE_FAILED'; erroreDalPonte = false }
        }
    }

    async function carica(): Promise<void> {
        const percorso = rotta()
        if (!percorso) { schede.value = []; attiva.value = null; return }
        await riprendiChiusure(percorso)
        const r = await cliente.richiesta({ metodo: 'GET', percorso })
        let corpo: unknown = null
        try { corpo = JSON.parse(r.corpo) } catch { /* risposta storta: elenco vuoto */ }
        schede.value = daVoci(vociTerminaliR4(corpo))
        if (!attiva.value || !scheda(attiva.value)) attiva.value = schede.value[0]?.terminalId ?? null
    }

    async function nuova(): Promise<string | null> {
        const percorso = rotta()
        if (!percorso) return null
        if (schede.value.length >= SCHEDE_MASSIME_R4) { errore.value = 'troppe'; erroreDalPonte = false; return null }
        errore.value = null; erroreDalPonte = false
        const r = await cliente.richiesta({ metodo: 'POST', percorso, corpo: '{}' })
        let corpo: { ok?: boolean; data?: { terminalId?: unknown }; error?: { code?: unknown } } | null = null
        try { corpo = JSON.parse(r.corpo) } catch { /* sotto */ }
        const id = corpo?.ok && typeof corpo.data?.terminalId === 'string' ? corpo.data.terminalId : null
        if (!id) { errore.value = typeof corpo?.error?.code === 'string' ? corpo.error.code : 'TERMINAL_TAB_NOT_OPENED'; erroreDalPonte = false; return null }
        await carica()
        attiva.value = id
        return id
    }

    async function collega(terminalId: string, schermo: SchermoTerminaleR4): Promise<void> {
        await ascolta()
        schermi.set(terminalId, schermo)
        aggiorna(terminalId, { stato: 'connessione' })
        collegate.add(terminalId)
        try {
            await cliente.apriTerminale({ id: idPonte(terminalId), terminalId })
            // J3: il piede mostra l'errore; un collegamento riuscito (anche da «Ricollega») toglie quello del ponte rimasto indietro
            if (erroreDalPonte) { erroreDalPonte = false; errore.value = null }
        } catch (e) {
            collegate.delete(terminalId)
            aggiorna(terminalId, { stato: 'disconnesso' })
            errore.value = (e as { code?: string })?.code ?? 'TALOS_R4_IRRAGGIUNGIBILE'
            erroreDalPonte = true
        }
    }

    async function scrivi(testo: string): Promise<void> {
        if (!attiva.value || !collegate.has(attiva.value)) return
        await cliente.scriviTerminale({ id: idPonte(attiva.value), testo }).catch(() => staccata(attiva.value))
    }

    async function ridimensiona(cols: number, rows: number): Promise<void> {
        if (!attiva.value || !collegate.has(attiva.value)) return
        await cliente.ridimensionaTerminale({ id: idPonte(attiva.value), cols, rows }).catch(() => {})
    }

    /** Chiude la scheda (il ponte e la shell su r4) e passa a quella a destra, altrimenti a sinistra (come il desktop). */
    async function chiudi(terminalId: string): Promise<boolean> {
        const percorso = rotta()
        if (!percorso) return false
        const posizione = schede.value.findIndex((s) => s.terminalId === terminalId)
        const rottaDiChiusura = `${percorso}/${encodeURIComponent(terminalId)}/close`
        chiusureInCorso.add(rottaDiChiusura)
        await cliente.chiudiTerminale({ id: idPonte(terminalId) }).catch(() => {})
        collegate.delete(terminalId)
        schermi.delete(terminalId)
        const chiusa = await chiudiShell(rottaDiChiusura)
        chiusureInCorso.delete(rottaDiChiusura)
        // Nobody is left to read the notice: the close stays pending for the next screen of this session
        if (!chiusa && distrutto) return false
        chiusureInSospeso.delete(rottaDiChiusura)
        if (!chiusa) {
            // Il collegamento è già smontato e il ponte può non dirlo: la scheda deve offrire «Ricollega», che riuscito toglie l'avviso
            staccata(terminalId)
            errore.value = 'TERMINAL_CLOSE_FAILED'; erroreDalPonte = true
            return false
        }
        if (errore.value === 'TERMINAL_CLOSE_FAILED') { errore.value = null; erroreDalPonte = false }
        schede.value = schede.value.filter((s) => s.terminalId !== terminalId)
        if (attiva.value === terminalId) attiva.value = (schede.value[posizione] ?? schede.value[posizione - 1])?.terminalId ?? null
        return true
    }

    /** Si stacca da tutto (ponte e ascoltatori) senza chiudere le shell: r4 le tiene per chi torna. */
    async function distruggi(): Promise<void> {
        distrutto = true
        for (const rottaDiChiusura of chiusureInCorso) chiusureInSospeso.add(rottaDiChiusura)
        for (const id of [...collegate]) await cliente.chiudiTerminale({ id: idPonte(id) }).catch(() => {})
        collegate.clear()
        schermi.clear()
        const da = ascolti ?? []
        ascolti = null
        for (const a of da) await a.remove()
    }

    return { schede, attiva, errore, carica, nuova, collega, scrivi, ridimensiona, chiudi, distruggi }
}
