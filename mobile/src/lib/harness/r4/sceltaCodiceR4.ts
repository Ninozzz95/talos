/**
 * ⛔ K4-E (ledger `LEDGER-K4E-R4-NELLA-RELEASE-2026-10-17.md`; owner 17/10 «r4 al posto, il vecchio come ripiego»): la voce «Codice»
 * (`/harness`) apre il Codice su r4 quando l'APK lo porta. Se r4 non parte, `/codice-r4` torna al Codice vecchio con `ripiego=1`
 * (`ROTTA_RIPIEGO_R4`) e lì si resta: niente giro a vuoto fra le due schermate. Le sessioni del Codice vecchio non migrano: si
 * vedono solo dal ripiego.
 * ⛔ ELENCO-R4 (owner 18/10 «la lista delle sessioni … esattamente come sulla chat Legacy»): sul telefono `/harness` non rimanda più a
 * r4: è l'elenco delle sessioni di r4 (`HarnessScreen.vue`). Il rimando resta solo sul tablet, dove l'elenco sta nella colonna e il
 * centro apre l'ultima sessione (`apriCodiceSulTabletR4`).
 */
export const ROTTA_RIPIEGO_R4 = Object.freeze({ name: 'harness', query: Object.freeze({ ripiego: '1' }) })

/**
 * ⛔ D2 «contare, poi togliere» (riga 57, BRIEF-LETTORE-LINEA-PASSO-6-TELEFONO:24): il Codice vecchio di ripiego resta una versione,
 * e ogni volta che si apre si conta, col motivo, in un archivio locale e in una riga del registro. Se nella 0.1.51 il conto resta a
 * zero, nella versione dopo si toglie. Un archivio rotto o pieno non ferma mai l'apertura.
 */
export const CHIAVE_RIPIEGO_VECCHIO = 'talos.codice.ripiegoVecchio'
type ArchivioRipiego = Pick<Storage, 'getItem' | 'setItem'>
export function contaRipiegoVecchio(motivo: 'tablet' | 'elenco', archivio: ArchivioRipiego | undefined = globalThis.localStorage): number {
    let volte = 0
    try { volte = Number(JSON.parse(archivio?.getItem(CHIAVE_RIPIEGO_VECCHIO) ?? '{}').volte) || 0 } catch { volte = 0 }
    volte += 1
    try { archivio?.setItem(CHIAVE_RIPIEGO_VECCHIO, JSON.stringify({ volte, motivo, ultima: new Date().toISOString() })) } catch { /* resta il registro */ }
    console.info(`[talos] Codice vecchio di ripiego aperto (${motivo}): ${volte} volte`)
    return volte
}

interface RottaR4 { name?: unknown; query?: Record<string, unknown>; params?: Record<string, unknown> }
interface DestinazioneR4 { name: string; params?: Record<string, string>; query?: Record<string, string> }
interface RouterR4 { replace: (destinazione: DestinazioneR4) => unknown }
/** Riga 22 (COD-257): l'ultima sessione aperta col suo posto (`ultimaSessioneAperta.ts`). */
interface SessioneApertaR4 { id: string; dove: string }
/**
 * ⛔ Riga 22 sul Pad (09/12/2026, foto-0153-linea/19-23): senza r4 nell'APK si apre il Codice classico, e lì valeva sempre la più
 * recente. Ora la sessione classica ricordata (`leggiSessioneClassica`), se è ancora nell'elenco; altrimenti la più recente o la bozza.
 * L'elenco classico è locale: si guarda subito, niente controllo in sottofondo.
 */
async function sessioneClassica(sessioniVecchie: () => Promise<{ id: string }[]>, ultimaClassica?: () => Promise<string | null>): Promise<{ ricordata: string | null; piuRecente: string | null }> {
    const [righe, id] = await Promise.all([
        sessioniVecchie(), // un elenco che non si legge resta un guasto (il tablet offre «Riprova»), come prima
        (async () => { try { return (await ultimaClassica?.()) ?? null } catch { return null } })(),
    ])
    return { ricordata: id && righe.some((r) => r.id === id) ? id : null, piuRecente: righe[0]?.id ?? null }
}

/** Riga 22: dove ci si è spostati da soli perché la sessione ricordata non c'è più (la riga breve lo dice). */
export type EsitoSessioneSparita = 'ultima' | 'nuova' | 'elenco'

/** La rotta della sessione `id` (o della nuova) sul suo posto: il r4 del telefono o un PC. */
const rottaDi = (dove: string, id: string | null): DestinazioneR4 => (dove === 'qui'
    ? (id ? { name: 'codice-r4', params: { id } } : { name: 'codice-r4' })
    : { name: 'computer-codice', params: { pcId: dove, ...(id ? { id } : {}) } })

/**
 * ⛔ Riga 22 (decisione 241 dell'owner, 05/11; Desktop 14:45): la sessione ricordata si apre SUBITO e in sottofondo si chiede al suo
 * posto se c'è ancora. Solo un «no» chiaro sposta (l'elenco letto senza di lei); un posto muto (PC spento, r4 non pronto) lascia dove si
 * è: mai 60 secondi d'attesa all'avvio, mai fermi su «non trovata». Se nel frattempo la persona è andata altrove, non la si sposta.
 * Come Hermes, che da una sessione sparita passa in silenzio alla bozza e smette di riprovarla
 * (`apps/desktop/src/app/session/hooks/use-session-actions/index.ts:2429-2478`).
 */
function controllaInSottofondo({ rottaAttuale, router, aperta, elenco, altrove, suSessioneSparita }: {
    rottaAttuale: () => RottaR4
    router: RouterR4
    aperta: SessioneApertaR4
    elenco: () => Promise<{ id: string }[] | null>
    /** Dove andare se non c'è più: la più recente del posto o la nuova (tablet), l'elenco (telefono). */
    altrove: (righe: { id: string }[]) => { destinazione: DestinazioneR4; esito: EsitoSessioneSparita }
    suSessioneSparita?: (esito: EsitoSessioneSparita) => void
}): void {
    const { name, params } = rottaDi(aperta.dove, aperta.id)
    void (async () => {
        let righe: { id: string }[] | null = null
        try { righe = await elenco() } catch { righe = null }
        if (!righe || righe.some((r) => r.id === aperta.id)) return
        const ora = rottaAttuale()
        if (ora.name !== name || ora.params?.id !== aperta.id || (params?.pcId && ora.params?.pcId !== params.pcId)) return
        const { destinazione, esito } = altrove(righe)
        await router.replace(destinazione)
        suSessioneSparita?.(esito)
    })()
}

/** Il «Dove» chiesto dalla rotta (`?dove=`): un PC, «qui», o niente («tutte» è un filtro, non un posto). */
function doveDellaRotta(rotta: RottaR4): string | null {
    const dove = rotta.query?.dove
    return typeof dove === 'string' && dove && dove !== 'tutte' ? dove : null
}

/**
 * Sul tablet la pagina-elenco `/harness` non esiste (la barra laterale ha già l'elenco): l'app apriva l'ultima sessione del Codice
 * vecchio, in gara con `apriCodiceR4SeDisponibile` di `HarnessScreen`. Visto sul Pad (17/10): vinceva il Codice vecchio. Ora prima
 * r4, se c'è; altrimenti, come prima, la sessione vecchia più recente o la bozza.
 * ⛔ La rotta si RILEGGE (`rottaAttuale`) dopo ogni attesa: sul Pad, mentre si chiedeva al ponte, `HarnessScreen` aveva già mandato a
 * r4, e la rotta letta all'inizio diceva ancora `harness`: la sessione vecchia si apriva 57 ms dopo, sopra r4.
 * ⛔ Riga 22 (241, COD-257, R9 del Tester): si apre l'ultima sessione APERTA, sul suo posto, senza aspettare l'elenco; con `?dove=<pc>`
 * (Computer «Apri le sessioni nel Codice») una sessione di QUEL PC, mai una del telefono. Come Codex `resume --last`, che cerca
 * l'ultima nel posto di lavoro scelto e senza niente parte nuova (`codex-rs/tui/src/lib.rs:1766-1798`, `lib.rs:1059`).
 */
export async function apriCodiceSulTabletR4({ rottaAttuale, router, disponibile, sessioniVecchie, sessioniR4, archivio, ultimaAperta, sessioniDelPc, suSessioneSparita, ultimaClassica }: {
    rottaAttuale: () => RottaR4
    router: RouterR4
    disponibile: () => Promise<boolean>
    sessioniVecchie: () => Promise<{ id: string }[]>
    /** ELENCO-R4 (18/10): le sessioni r4 dalla più recente; come il classico, il tablet apre l'ultima. Un guasto apre la bozza. */
    sessioniR4: () => Promise<{ id: string }[]>
    /** Solo per le prove: dove si conta il ripiego (di serie `localStorage`). */
    archivio?: ArchivioRipiego
    /** Riga 22: l'ultima sessione APERTA col suo posto; senza, o `null`, la più recente come prima. */
    ultimaAperta?: () => Promise<SessioneApertaR4 | null>
    /** Riga 22: le sessioni di un PC, dalla più recente; `null` se il PC non si legge. */
    sessioniDelPc?: (pcId: string) => Promise<{ id: string }[] | null>
    /** Riga 22: la sessione ricordata non c'è più e ci si è spostati da soli. */
    suSessioneSparita?: (esito: EsitoSessioneSparita) => void
    /** Riga 22 sul Pad: l'ultima sessione aperta nel Codice classico (senza r4). */
    ultimaClassica?: () => Promise<string | null>
}): Promise<void> {
    const rotta = rottaAttuale()
    if (rotta.name !== 'harness') return
    // col ripiego (r4 non partito) si resta sul Codice vecchio, come prima: niente ricordo e niente PC
    const ripiego = rotta.query?.ripiego === '1'
    let aperta: SessioneApertaR4 | null = null
    if (!ripiego) {
        try { aperta = (await ultimaAperta?.()) ?? null } catch { aperta = null }
        if (rottaAttuale().name !== 'harness') return
    }
    const chiesto = ripiego ? null : doveDellaRotta(rotta)
    // il posto da aprire: quello chiesto dalla rotta, altrimenti quello dell'ultima aperta
    const posto = chiesto ?? aperta?.dove ?? 'qui'
    const ricordata = aperta?.dove === posto ? aperta : null
    // la più recente del posto (o la nuova) se la ricordata non c'è più
    const piuRecente = (righe: { id: string }[]) => ({ destinazione: rottaDi(posto, righe[0]?.id ?? null), esito: righe[0] ? 'ultima' as const : 'nuova' as const })
    const elencoDel = (dove: string) => (dove === 'qui' ? sessioniR4 : async () => (sessioniDelPc ? sessioniDelPc(dove) : null))
    if (posto !== 'qui') {
        let id = ricordata?.id ?? null
        if (!id) {
            try { id = (await sessioniDelPc?.(posto))?.[0]?.id ?? null } catch { id = null }
            if (rottaAttuale().name !== 'harness') return
        }
        await router.replace(rottaDi(posto, id))
        if (ricordata) controllaInSottofondo({ rottaAttuale, router, aperta: ricordata, elenco: elencoDel(posto), altrove: piuRecente, suSessioneSparita })
        return
    }
    const ultimaR4 = async (): Promise<string | null> => {
        // la ricordata subito, senza l'elenco; senza ricordo, la più recente
        if (ricordata) return ricordata.id
        try { return (await sessioniR4())[0]?.id ?? null } catch { return null }
    }
    if (await apriCodiceR4SeDisponibile({ rotta: rottaAttuale(), router, disponibile, ultimaSessione: ultimaR4, rottaAttuale })) {
        if (ricordata) controllaInSottofondo({ rottaAttuale, router, aperta: ricordata, elenco: sessioniR4, altrove: piuRecente, suSessioneSparita })
        return
    }
    if (rottaAttuale().name !== 'harness') return
    const { ricordata: classica, piuRecente: recenteClassica } = await sessioneClassica(sessioniVecchie, ultimaClassica)
    if (rottaAttuale().name !== 'harness') return
    contaRipiegoVecchio('tablet', archivio ?? globalThis.localStorage)
    await router.replace({ name: 'harness-session', params: { id: classica ?? recenteClassica ?? 'new' } })
}

/**
 * ⛔ Riga 22 (241, COD-257) sul telefono: riaprendo l'app sul Codice (la stazione ricordata, `App.vue`) si apre subito l'ultima sessione
 * aperta, sopra l'elenco: Indietro torna all'elenco. Come `claude --continue` e Codex `resume --last`. Se in sottofondo risulta che non
 * c'è più, si torna all'elenco del suo posto con una riga breve, senza la carta d'errore: Claude Code lo ha corretto
 * (`CHANGELOG.md:93`, «`--continue` exiting with no message when the previous conversation could not be loaded»). Niente ricordo, r4
 * assente, ripiego, un «Dove» chiesto o la persona già altrove: si resta sull'elenco.
 */
export async function riapriCodiceSulTelefono({ rottaAttuale, router, disponibile, sessioniR4, ultimaAperta, sessioniDelPc, suSessioneSparita, sessioniVecchie, ultimaClassica }: {
    rottaAttuale: () => RottaR4
    router: RouterR4 & { push: (destinazione: DestinazioneR4) => unknown }
    disponibile: () => Promise<boolean>
    sessioniR4: () => Promise<{ id: string }[]>
    ultimaAperta: () => Promise<SessioneApertaR4 | null>
    sessioniDelPc?: (pcId: string) => Promise<{ id: string }[] | null>
    suSessioneSparita?: (esito: EsitoSessioneSparita) => void
    /** Riga 22 sul Pad: senza r4, l'elenco del Codice classico e la sua ultima sessione aperta. */
    sessioniVecchie?: () => Promise<{ id: string }[]>
    ultimaClassica?: () => Promise<string | null>
}): Promise<void> {
    const sullElenco = () => {
        const r = rottaAttuale()
        return r.name === 'harness' && r.query?.ripiego !== '1' && !doveDellaRotta(r)
    }
    if (!sullElenco()) return
    let aperta: SessioneApertaR4 | null = null
    try { aperta = await ultimaAperta() } catch { aperta = null }
    if (!sullElenco()) return
    if (!aperta || aperta.dove === 'qui') {
        let c = false
        try { c = await disponibile() } catch { c = false }
        if (!sullElenco()) return
        if (!c) {
            // senza r4 il Codice del telefono è il classico: la sua ultima aperta, se c'è ancora; altrimenti si resta sull'elenco
            if (!sessioniVecchie || !ultimaClassica) return
            const { ricordata } = await sessioneClassica(sessioniVecchie, ultimaClassica)
            if (ricordata && sullElenco()) await router.push({ name: 'harness-session', params: { id: ricordata } })
            return
        }
        if (!aperta) return
    }
    const dove = aperta.dove
    await router.push(rottaDi(dove, aperta.id))
    controllaInSottofondo({
        rottaAttuale, router, aperta, suSessioneSparita,
        elenco: dove === 'qui' ? sessioniR4 : async () => (sessioniDelPc ? sessioniDelPc(dove) : null),
        altrove: () => ({ destinazione: dove === 'qui' ? { name: 'harness' } : { name: 'harness', query: { dove } }, esito: 'elenco' }),
    })
}

/** Vero se ha mandato a r4. Solo dalla pagina del Codice vecchio, senza ripiego; un guasto del ponte lascia dov'è. */
export async function apriCodiceR4SeDisponibile({ rotta, router, disponibile, ultimaSessione, rottaAttuale }: {
    rotta: RottaR4
    router: RouterR4
    disponibile: () => Promise<boolean>
    /** Facoltativa: la sessione r4 da aprire (il tablet apre l'ultima); senza, o `null`, si apre la bozza. */
    ultimaSessione?: () => Promise<string | null>
    /** Con `ultimaSessione`: la rotta riletta dopo l'attesa, perché nel frattempo la persona può essere andata altrove. */
    rottaAttuale?: () => RottaR4
}): Promise<boolean> {
    if (rotta.name !== 'harness' || rotta.query?.ripiego === '1') return false
    let c = false
    try { c = await disponibile() } catch { c = false }
    if (!c) return false
    const id = ultimaSessione ? await ultimaSessione() : null
    if (rottaAttuale && rottaAttuale().name !== 'harness') return true
    await router.replace(id ? { name: 'codice-r4', params: { id } } : { name: 'codice-r4' })
    return true
}
