/**
 * ⛔ Riga 22 del registro (241, COD-257; reperto R9 del Tester, Pad vc374, 05/11/2026): l'ultima sessione del Codice APERTA, col suo
 * posto (`qui` = il r4 del telefono, altrimenti l'id del PC). Alla riapertura dell'app il Codice la riapre subito (`sceltaCodiceR4.ts`),
 * come il PC (decisione 42 dell'owner, `harness-ui/frontend/src/services/workspace-preferences.ts:49-66` `rememberOpenSession`/
 * `sessionToRestore`) e Hermes (`apps/desktop/src/store/session.ts:154-163`, una per profilo e collegamento). Sul dispositivo, nelle
 * Preferences di Capacitor: un ricordo che non si legge o non si scrive non ferma mai l'apertura.
 */
export interface SessioneAperta {
    id: string
    /** `qui` per il telefono, altrimenti l'id del PC accoppiato. Mai `tutte`, che è un filtro e non un posto. */
    dove: string
}

export interface DepositoSessioneAperta {
    leggi: () => Promise<string | null>
    scrivi: (valore: string) => Promise<void>
    togli: () => Promise<void>
}

const CHIAVE = 'talos.codice.ultima-aperta.v1'
/**
 * ⛔ Riga 22 sul Pad (09/12/2026, foto-0153-linea/19-23): senza r4 nell'APK il Codice è quello classico (`HarnessSessionScreen.vue`,
 * server del telefono sulla 4174), con ID suoi. Il suo ricordo sta in una chiave sua: un ID classico non è un ID di r4.
 */
export const CHIAVE_SESSIONE_CLASSICA = 'talos.codice.ultima-aperta-classica.v1'

/**
 * Le Preferences di Capacitor, importate solo al primo uso (il pezzo iniziale di App.vue ha pochi byte di margine).
 * ⛔ Si attende il MODULO, mai il plugin: il plugin di Capacitor è un proxy che risponde anche a `then`, e una promessa che lo
 * restituisce chiama `Preferences.then()` («not implemented on web», un rifiuto che scappa: visto nella vitest completa, 08/12).
 */
export function depositoPreferenze(chiave: string = CHIAVE): DepositoSessioneAperta {
    const modulo = () => import('@capacitor/preferences')
    return {
        leggi: async () => (await (await modulo()).Preferences.get({ key: chiave })).value ?? null,
        scrivi: async (valore) => { await (await modulo()).Preferences.set({ key: chiave, value: valore }) },
        togli: async () => { await (await modulo()).Preferences.remove({ key: chiave }) },
    }
}

function valida(grezzo: unknown): SessioneAperta | null {
    if (!grezzo || typeof grezzo !== 'object' || Array.isArray(grezzo)) return null
    const { id, dove } = grezzo as Record<string, unknown>
    if (typeof id !== 'string' || !id || typeof dove !== 'string' || !dove || dove === 'tutte') return null
    return { id, dove }
}

export async function ricordaSessioneAperta(sessione: SessioneAperta, deposito: DepositoSessioneAperta = depositoPreferenze()): Promise<void> {
    const buona = valida(sessione)
    if (!buona) return
    try { await deposito.scrivi(JSON.stringify(buona)) } catch { /* memoria piena o negata: al prossimo avvio vale la più recente */ }
}

export async function leggiSessioneAperta(deposito: DepositoSessioneAperta = depositoPreferenze()): Promise<SessioneAperta | null> {
    try {
        const testo = await deposito.leggi()
        return testo ? valida(JSON.parse(testo)) : null
    } catch {
        return null
    }
}

/**
 * La sessione ricordata non c'è più (o il suo PC non è più accoppiato): la si dimentica, così la riapertura dopo non ci riprova.
 * Hermes fa lo stesso con l'id che non si riprende più (`apps/desktop/src/app/contrib/hooks/use-desktop-integrations.ts:330`).
 */
export async function dimenticaSessioneAperta(deposito: DepositoSessioneAperta = depositoPreferenze()): Promise<void> {
    try { await deposito.togli() } catch { /* resta il controllo in sottofondo della volta dopo */ }
}

/** Riga 22, Codice classico: la sessione che la schermata mostra (mai la bozza `new`). Un ricordo che non si scrive non ferma niente. */
export async function ricordaSessioneClassica(id: string, deposito: DepositoSessioneAperta = depositoPreferenze(CHIAVE_SESSIONE_CLASSICA)): Promise<void> {
    if (!id || id === 'new') return
    try { await deposito.scrivi(JSON.stringify({ id })) } catch { /* al prossimo avvio vale la più recente */ }
}

export async function leggiSessioneClassica(deposito: DepositoSessioneAperta = depositoPreferenze(CHIAVE_SESSIONE_CLASSICA)): Promise<string | null> {
    try {
        const testo = await deposito.leggi()
        const id: unknown = testo ? (JSON.parse(testo) as { id?: unknown } | null)?.id : null
        return typeof id === 'string' && id && id !== 'new' ? id : null
    } catch {
        return null
    }
}
