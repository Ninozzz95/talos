/**
 * Le revoche dei piani approvati, sul disco che l'app e la barra (`TalosBarraActivity`) hanno in comune.
 *
 * Stessa regola di `settingsSync.ts`: la verità è il disco, riletto nel momento in cui si decide, e mai un avviso fra pagine, che
 * a una pagina sospesa può non arrivare. Qui però non c'è niente da fondere: ogni revoca scrive un segno NUOVO e casuale sulla
 * sua chiave (una per «tutto», una per strumento), senza leggere prima. Due pagine che revocano insieme non si cancellano a
 * vicenda, e si può revocare anche quando il disco non si legge. Un piano vale se i segni sono quelli di quando è stato approvato:
 * niente ore di sistema, e niente contatori da leggere e aumentare.
 */
import { Preferences } from '@capacitor/preferences'
import { newTalosMobileId } from '@/lib/mobileIds'
import { talosBridgeCall } from '@/lib/talosBridge'

const CHIAVE = 'talos.planRevocations.v1'
const chiaveDi = (tool: string) => `${CHIAVE}.${tool}`

/** Una lettura più lenta di così non è più «adesso»: la pagina può essersi fermata, e l'altra aver revocato intanto. */
const LETTURA_FRESCA_MS = 1_000

export interface SegniDiRevoca {
    tutti: string | null
    strumenti: ReadonlyMap<string, string | null>
}

async function segno(key: string): Promise<string | null> {
    const { value } = await talosBridgeCall('TALOS_PLAN_REVOCATIONS_READ', () => Preferences.get({ key }))
    return value ?? null
}

async function leggi(strumenti: readonly string[]): Promise<SegniDiRevoca> {
    const [tutti, ...singoli] = await Promise.all([CHIAVE, ...strumenti.map(chiaveDi)].map(segno))
    return { tutti: tutti ?? null, strumenti: new Map(strumenti.map((tool, i) => [tool, singoli[i] ?? null])) }
}

/**
 * I segni com'erano PRIMA che la domanda si vedesse: chi la mostra aspetta questa lettura. Così una revoca arrivata fra la domanda
 * e il sì chiude il piano, e una lettura lenta non toglie niente a chi ha appena detto sì. `null` = disco illeggibile: niente piano.
 */
export function segniPrimaDellaDomanda(strumenti: readonly string[]): Promise<SegniDiRevoca | null> {
    return leggi([...new Set(strumenti)]).catch(() => null)
}

/** I segni di adesso. `null` = disco guasto, o nessuna lettura abbastanza svelta in due tentativi. */
export async function segniDiAdesso(strumenti: readonly string[]): Promise<SegniDiRevoca | null> {
    for (let giro = 0; giro < 2; giro += 1) {
        const inizio = performance.now()
        const segni = await leggi(strumenti).catch(() => null)
        if (!segni || performance.now() - inizio < LETTURA_FRESCA_MS) return segni
    }
    return null
}

/** Chiude in tutte le pagine i piani approvati finora, o solo i loro passi con `tool`. */
export async function segnaRevocaPiani(tool?: string): Promise<void> {
    const key = tool === undefined ? CHIAVE : chiaveDi(tool)
    await talosBridgeCall('TALOS_PLAN_REVOCATIONS_WRITE', () => Preferences.set({ key, value: newTalosMobileId() }))
}
