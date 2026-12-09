import type { EsitoSessioneSparita } from '@/lib/harness/r4/sceltaCodiceR4'

/*
 * ⛔ Riga 22 (241, COD-257b; vc375 del 05/11 si era fermata al cancello d'avvio, «TALOS_INITIAL_CHUNK_BUDGET_EXCEEDED: 669236 bytes
 * exceeds 669000»): il collegamento del Codice predefinito (ricordo dell'ultima aperta, sessioni del PC, riga «la sessione non c'è più»)
 * sta qui, in un modulo che `App.vue` carica solo quando serve aprire il Codice, e non in `App.vue`, che è nel pezzo iniziale.
 * Il tablet lo chiama ogni volta che la rotta-elenco `harness` va lasciata; il telefono solo quando l'app si riapre sul Codice.
 */

const CHIAVI: Record<EsitoSessioneSparita, string> = {
    ultima: 'harness.sessionGoneOpenedLatest',
    nuova: 'harness.sessionGoneOpenedNew',
    elenco: 'harness.sessionGoneShowingList',
}

interface DestinazioneR4 { name: string; params?: Record<string, string>; query?: Record<string, string> }

export async function apriCodicePredefinitoR4({ router, toasts, t, telefono = false }: {
    router: {
        currentRoute: { value: { name?: unknown; query?: Record<string, unknown>; params?: Record<string, unknown> } }
        replace: (destinazione: DestinazioneR4) => unknown
        push: (destinazione: DestinazioneR4) => unknown
    }
    toasts: { push: (avviso: { message: string; durationMs: number }) => unknown }
    t: (chiave: string) => string
    /** Vero quando l'app si riapre sul Codice del telefono (la pagina-elenco esiste: la sessione si apre sopra). */
    telefono?: boolean
}): Promise<void> {
    // K4-E (owner 17/10 «r4 al posto, il vecchio come ripiego»; visto sul Pad: vinceva la sessione vecchia): prima r4, se l'APK lo porta
    const [{ listCodiceSessions }, { talosR4Disponibile, talosR4Pronto }, { apriCodiceSulTabletR4, riapriCodiceSulTelefono }, { leggiSessioniR4 }, { talosClienteR4 }, { leggiSessioneAperta, dimenticaSessioneAperta, leggiSessioneClassica }, { useComputerRemoti }] = await Promise.all([
        import('@/lib/harness/codiceSessions'), import('@/lib/harness/terminalePonte'), import('@/lib/harness/r4/sceltaCodiceR4'),
        import('@/lib/harness/r4/elencoSessioniR4'), import('@/lib/harness/r4/clienteR4'), import('@/lib/harness/r4/ultimaSessioneAperta'),
        import('@/lib/remoto/computerRemoti'),
    ])
    const comune = {
        rottaAttuale: () => router.currentRoute.value,
        disponibile: talosR4Disponibile,
        // ⛔ Riga 22 sul Pad (09/12): senza r4 nell'APK il Codice è il classico, che ha il suo elenco e il suo ricordo
        sessioniVecchie: listCodiceSessions,
        ultimaClassica: () => leggiSessioneClassica(),
        // ELENCO-R4 (18/10): r4 si accende qui se serve (idempotente), come fa l'elenco. ⛔ Riga 22: r4 non pronto non è «nessuna
        // sessione» (un elenco vuoto direbbe «sparita» a una sessione che c'è): è un guasto, e un guasto non sposta niente
        sessioniR4: async () => {
            if (!(await talosR4Pronto())) throw new Error('R4_NOT_READY')
            return leggiSessioniR4(talosClienteR4())
        },
        // ⛔ Riga 22: l'ultima APERTA col suo posto; un PC non più accoppiato non è un posto (il ricordo si dimentica), un elenco dei PC
        // che non si legge non decide niente
        ultimaAperta: async () => {
            const aperta = await leggiSessioneAperta()
            if (!aperta || aperta.dove === 'qui') return aperta
            const remoti = useComputerRemoti()
            let accoppiato = true
            try {
                await remoti?.aggiorna()
                accoppiato = !!remoti?.elenco.value.some((pc) => pc.pcId === aperta.dove)
            } catch { accoppiato = true }
            if (accoppiato) return aperta
            await dimenticaSessioneAperta()
            return null
        },
        sessioniDelPc: async (pcId: string) => {
            const esito = await useComputerRemoti()?.sessioni(pcId)
            return esito?.ok ? esito.righe : null
        },
        // la sessione ricordata non c'è più: ci si è spostati da soli, la riga breve lo dice e il ricordo se ne va
        suSessioneSparita: (esito: EsitoSessioneSparita) => {
            void dimenticaSessioneAperta()
            toasts.push({ message: t(CHIAVI[esito]), durationMs: 6000 })
        },
    }
    if (telefono) await riapriCodiceSulTelefono({ ...comune, router })
    else await apriCodiceSulTabletR4({ ...comune, router })
}
