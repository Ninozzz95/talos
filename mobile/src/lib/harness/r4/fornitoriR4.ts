/**
 * ⛔ Riga 281 (owner v3058, giudice v3059): i fornitori che il telefono offre nel Codice vengono dal registro del nucleo r4
 * (`harness-ui/src/provider-registry.mjs`, il segno `telefono` di ogni record), non da un elenco a mano. L'estratto
 * `testi/fornitori-r4.json` lo scrive `testi-server-r4.mjs --area fornitori` (dal commit, con l'impronta); TSR4-06/07 lo tengono
 * uguale al registro.
 * Lo stato vivo (chiave già in r4, indirizzo) resta di `GET /api/v1/providers`, letto quando r4 è acceso (`sincronizzaFornitoreR4`).
 */
import type { TalosMobileModelProfileView, TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { talosMobileProviderById, talosMobileProviderLabel } from '@/lib/mobileProviders'
import estratto from './testi/fornitori-r4.json'

export interface ModelloDiRiservaR4 {
    id: string
    nome: string
}

export interface FornitoreDelTelefonoR4 {
    /** L'id nel registro di r4 (`locale-ospite` per il motore dell'app). */
    id: string
    /** L'id nell'app (`local` per il motore dell'app; per gli altri uguale). */
    app: string
    nome: { en: string; it: string }
    /** Serve una chiave per parlarci. */
    chiave: boolean
    /** Motore sul proprio computer o in rete: si sceglie l'indirizzo. */
    indirizzo: boolean
    paginaChiavi: string | null
    modelli: readonly ModelloDiRiservaR4[]
}

export const FORNITORI_DEL_TELEFONO_R4: readonly FornitoreDelTelefonoR4[] = Object.freeze(estratto.telefono as FornitoreDelTelefonoR4[])

/** Gli id nell'app dei 26, nell'ordine del registro. */
export const ID_APP_DEL_TELEFONO_R4: readonly string[] = Object.freeze(FORNITORI_DEL_TELEFONO_R4.map((f) => f.app))

/** Le fonti che r4 riconosce davanti ai due punti (`ID_DESTINAZIONE_CHAT`): anche quelle che il telefono non offre. */
export const FONTI_R4: readonly string[] = Object.freeze([...estratto.fonti])

/**
 * The engine inside this app can answer the chat (`/api/v1/chat-turns`). The engine travels in the app, so this is known when the
 * app is built: without it the chat offers what it always did, and nothing on screen promises more.
 */
export const NUCLEO_CON_LA_CHAT: boolean = estratto.chatTurns

const PER_APP = new Map(FORNITORI_DEL_TELEFONO_R4.map((f) => [f.app, f]))

/** Il fornitore del telefono per un id dell'app; `null` per chi non è dei 26. */
export function fornitoreDelTelefonoR4(app: string): FornitoreDelTelefonoR4 | null {
    return PER_APP.get(app) ?? null
}

/** Il nome da mostrare, nella lingua dell'app (inglese per ogni lingua che non è l'italiano). */
export function nomeDelFornitoreR4(app: string, lingua: string): string | null {
    const f = fornitoreDelTelefonoR4(app)
    if (!f) return null
    return lingua.toLowerCase().startsWith('it') ? f.nome.it : f.nome.en
}

/**
 * Il nome a schermo di un fornitore: quello dell'app per chi l'app disegna da sé (`talosMobileProviderLabel`), quello del registro di
 * r4 per gli altri (Groq, Z.AI porta Anthropic…), invece di «Fornitore sconosciuto». Sta qui e non in `mobileProviders.ts` perché
 * quello lo carica l'avvio e l'estratto non deve entrarci (AVVIO-03).
 */
export function nomeAScermoDelFornitore(id: string | null | undefined, t: (chiave: string) => string, lingua: string): string {
    const delRegistro = id && talosMobileProviderById(id).id === 'unknown' ? nomeDelFornitoreR4(id, lingua) : null
    return delRegistro ?? talosMobileProviderLabel(id, t)
}

/**
 * I profili del Codice per i fornitori che la chat non ha (Groq, Mistral, xAI…): un profilo per ogni modello di riserva del registro,
 * solo se l'app ha la chiave (un modello che non può rispondere non va nel foglio). L'id è `r4:<fonte>:<modello>` come i profili
 * che `profiloDelModelloR4` costruisce; `modelloR4DelProfilo` lo riporta a `<fonte>:<modello>`.
 */
export function profiliDelNucleoR4({ conChiave, giaNellaChat }: { conChiave: ReadonlySet<string>; giaNellaChat: ReadonlySet<string> }): TalosMobileModelProfileView[] {
    return FORNITORI_DEL_TELEFONO_R4
        .filter((f) => !giaNellaChat.has(f.app) && (!f.chiave || conChiave.has(f.app)))
        .flatMap((f) => f.modelli.map((m): TalosMobileModelProfileView => ({
            id: `r4:${f.app}:${m.id}`, provider: f.app as TalosMobileProviderId, model: m.id, display_name: m.nome, status: 'untested',
            has_secret: conChiave.has(f.app), effort_levels: [], supports_thinking: false, show_in_composer: true, capabilities: null, probe_ok: null,
        })))
}

/** I fornitori del registro che vogliono una chiave e che la chat del telefono non ha: le righe della scheda «Altri fornitori». */
export function fornitoriSoloDelCodiceR4(giaNellaChat: ReadonlySet<string>): FornitoreDelTelefonoR4[] {
    return FORNITORI_DEL_TELEFONO_R4.filter((f) => f.chiave && !giaNellaChat.has(f.app))
}

/** I fornitori nuovi (che la chat non ha) di cui l'app ha la chiave. Un archivio che non risponde vale «nessuna chiave». */
export async function fornitoriConChiaveR4(haChiave: (id: string) => Promise<boolean>, giaNellaChat: ReadonlySet<string>): Promise<Set<string>> {
    const daChiedere = fornitoriSoloDelCodiceR4(giaNellaChat).map((f) => f.app)
    const risposte = await Promise.all(daChiedere.map((id) => Promise.resolve().then(() => haChiave(id)).catch(() => false)))
    return new Set(daChiedere.filter((_, i) => risposte[i]))
}
