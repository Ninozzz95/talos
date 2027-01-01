import type { TalosBackupRestoreRow, TalosChatRepository } from '@/repositories/chatRepository'
import type { TalosBackupSection } from '@/lib/backup/bundle'
import type { TalosBackupSources } from '@/services/backupExport'
import {
    talosLegamiDi,
    talosRigheRipristinabili,
    type TalosBackupRigheVagliate,
    type TalosBackupSinks,
} from '@/services/backupImport'
import { RIPRISTINO_INTERO, RIPRISTINO_PARTE } from '@/services/ripristinoInterrotto'
import { ID_APP_DEL_TELEFONO_R4 } from '@/lib/harness/r4/fornitoriR4'

/**
 * Dove il backup incontra l'app vera.
 *
 * ## Perché è un file a parte
 *
 * Perché `backupExport` e `backupImport` non devono conoscere né il repository
 * né il vault né il magazzino delle chiavi: sono le loro **prove** a dimostrarlo,
 * e girano senza un dispositivo. Qui invece si sa tutto, e non si prova niente
 * che non sia già provato altrove — questo file è un cablaggio, non una
 * decisione.
 *
 * ## ⛔ Cosa NON entra nel backup
 *
 * La **bozza del compositore** e la **sessione attiva**: sono stato di un
 * momento, non dati. Ripristinarli su un altro dispositivo significherebbe
 * riaprire una chat a metà con dentro un testo che nessuno stava più scrivendo.
 *
 * E le **attività dei tool** (`talos_chat_tool_activities`): contengono i
 * checkpoint di autorizzazione, cioè decisioni legate a **quel** dispositivo e a
 * **quella** installazione. Ripristinarle vorrebbe dire riportare in vita
 * un'autorizzazione data altrove — che è esattamente ciò che la regola «una
 * capacità aggiunta invalida la copertura» esiste per impedire.
 */

/**
 * I provider di cui si esportano le chiavi, se richiesto: i fornitori del telefono del registro di r4 (riga 281, owner v3058), tolti
 * il piano ChatGPT (un accesso, non una chiave) e il motore dell'app. Prima era un elenco a mano di 6.
 */
export const FORNITORI_CON_CHIAVE_DEL_BACKUP: readonly string[] = Object.freeze(
    ID_APP_DEL_TELEFONO_R4.filter((id) => id !== 'chatgpt' && id !== 'local'),
)

export interface TalosBackupWiringDeps {
    repository: TalosChatRepository
    readVaultBytes(fileId: string): Promise<Uint8Array | null>
    /**
     * ⛔ Rimette i BYTE di un file della Libreria dove la riga dice che stanno.
     *
     * ## Il difetto, con il conto sotto gli occhi
     *
     * MISURATO sul Pad il 2026-08-08: la Libreria elencava **quattro** immagini
     * e sul disco ce n'erano **tre**. La quarta era l'unica anteriore alla prova
     * export → `pm clear` → import del giorno prima.
     *
     * Il motivo sta nel contratto: `CreateVaultFileInput` porta `private_uri`,
     * cioè un PERCORSO, e nessun campo per il contenuto. Il ripristino
     * scriveva quindi la riga d'indice e non scriveva mai i byte — e dopo un
     * `pm clear` quel percorso non punta più a niente.
     *
     * ## Perché una riga senza file è peggio di un file mancante
     *
     * Un file che non c'è si vede: non compare, e la persona sa di averlo
     * perso. Una riga che c'è e non si apre è un file che la persona **crede
     * di avere** — e la scopre il giorno in cui le serve. È la differenza fra
     * un backup e la promessa di un backup.
     */
    writeVaultBytes(privateUri: string, base64: string): Promise<void>
    readSettings(): Promise<Record<string, unknown>>
    deviceModel(): Promise<string | null>
    appBuild: string
}

export function talosBackupSourcesFrom(deps: TalosBackupWiringDeps): TalosBackupSources {
    return {
        repository: deps.repository,
        readVaultBytes: deps.readVaultBytes,
        readSettings: deps.readSettings,
        deviceModel: deps.deviceModel,
        appBuild: deps.appBuild,
        now: () => new Date().toISOString(),
        async readProviderKeys() {
            const { getProviderKey } = await import('@/services/secureKeyStore')
            const chiavi: Record<string, string> = {}
            for (const provider of FORNITORI_CON_CHIAVE_DEL_BACKUP) {
                // una chiave che non si legge ferma il backup (backupExport.ts: nessuna sezione si salta in silenzio)
                const chiave = await getProviderKey(provider)
                if (chiave !== null) chiavi[provider] = chiave
            }
            return chiavi
        },
    }
}

/** Gli id già presenti, per sezione. Serve a contare le collisioni. */
async function idsEsistenti(
    repository: TalosChatRepository,
    section: TalosBackupSection,
): Promise<Set<string>> {
    switch (section) {
        case 'sessions':
            return new Set((await repository.listSessions()).map((riga) => riga.id))
        case 'messages': {
            const ids = new Set<string>()
            for (const sessione of await repository.listSessions()) {
                for (const messaggio of await repository.listMessages(sessione.id)) ids.add(messaggio.id)
            }
            return ids
        }
        case 'vaultFiles':
            return new Set((await repository.listVaultFiles()).map((riga) => riga.id))
        case 'notes':
            return new Set((await repository.listNotes()).map((riga) => riga.id))
        case 'tasks':
            return new Set((await repository.listTasks()).map((riga) => riga.id))
        case 'memories':
            return new Set((await repository.listMemories()).map((riga) => riga.id))
        case 'researchRuns':
            return new Set((await repository.listResearchRuns()).map((riga) => riga.id))
        default:
            // `attachments`, `settings` e `providerKeys` non hanno id di riga:
            // non collidono, e la strategia li tratta come sempre nuovi.
            return new Set()
    }
}

/** Un file della Libreria sta sempre e solo qui, e i nomi provvisori sono del ripristino. */
function percorsoDiLibreria(percorso: string): boolean {
    return /^talos-vault\/files\/[^/\\]+$/.test(percorso)
        && !percorso.includes('..')
        && !percorso.endsWith('/.')
        && !percorso.endsWith(RIPRISTINO_INTERO)
        && !percorso.endsWith(RIPRISTINO_PARTE)
}

/**
 * ⛔ La copia viene da fuori, e il percorso di un file lo dichiara lei. Una voce
 * con un id nuovo e il percorso di un file già presente ne sovrascriverebbe il
 * contenuto anche con «Unisci», che promette di non toccare niente.
 */
async function vagliaFile(repository: TalosChatRepository, voci: readonly unknown[]): Promise<TalosBackupRigheVagliate> {
    const conContenuto = talosRigheRipristinabili('vaultFiles', voci)
    const padroni = new Map((await repository.listVaultFileSummaries()).map((file) => [file.private_uri, file.id]))
    const righe = conContenuto.filter((riga) => {
        const { id, private_uri: percorso } = riga as { id: string, private_uri: string }
        if (!percorsoDiLibreria(percorso) || (padroni.get(percorso) ?? id) !== id) return false
        padroni.set(percorso, id)
        return true
    })
    return {
        righe,
        nonRiportate: voci.length - conContenuto.length,
        percorsoRifiutato: conContenuto.length - righe.length,
    }
}

/** I legami della copia che su questo dispositivo mancano: quelli già presenti non si perdono. */
async function legamiMancanti(repository: TalosChatRepository, righe: readonly unknown[]): Promise<number> {
    let mancanti = 0
    for (const riga of righe) {
        const legami = talosLegamiDi(riga)
        if (legami.length === 0) continue
        const presenti = new Set<unknown>(
            await repository.listSessionAttachmentFileIds(String((riga as { sessionId?: unknown }).sessionId)),
        )
        mancanti += legami.filter((id) => !presenti.has(id)).length
    }
    return mancanti
}

/** Una ricerca si legge dai suoi passaggi, che la copia non porta: senza, la voce non si vedrebbe da nessuna parte. */
async function vagliaRicerche(repository: TalosChatRepository, voci: readonly unknown[]): Promise<TalosBackupRigheVagliate> {
    const righe: unknown[] = []
    for (const voce of voci) {
        const id = (voce as { id?: unknown } | null)?.id
        if (typeof id === 'string' && (await repository.readResearchJournal(id)).length > 0) righe.push(voce)
    }
    return { righe, nonRiportate: voci.length - righe.length }
}

/** Dove stanno sul dispositivo i messaggi di queste chat. */
async function postiPresenti(repository: TalosChatRepository, righe: readonly unknown[]): Promise<Map<string, number>> {
    const posti = new Map<string, number>()
    for (const chat of new Set(righe.map((riga) => (riga as { session_id: string }).session_id))) {
        for (const messaggio of await repository.listMessages(chat)) posti.set(messaggio.id, messaggio.ordinal)
    }
    return posti
}

export function talosBackupSinksFrom(deps: TalosBackupWiringDeps): TalosBackupSinks {
    const repository = deps.repository
    return {
        async vaglia(section, voci) {
            if (section === 'vaultFiles') return vagliaFile(repository, voci)
            if (section === 'researchRuns') return vagliaRicerche(repository, voci)
            if (section === 'attachments') {
                return { righe: [], nonRiportate: await legamiMancanti(repository, voci) }
            }
            const righe = talosRigheRipristinabili(section, voci)
            return { righe, nonRiportate: voci.length - righe.length }
        },
        async countExisting(section) {
            return (await idsEsistenti(repository, section)).size
        },
        async findCollisions(section, ids) {
            if (section === 'providerKeys') {
                const { hasProviderKey } = await import('@/services/secureKeyStore')
                const presenti = await Promise.all(ids.map((id) => hasProviderKey(id)))
                return ids.filter((_, i) => presenti[i])
            }
            const presenti = await idsEsistenti(repository, section)
            return ids.filter((id) => presenti.has(id))
        },
        async write(section, rows, _strategy, tutte = rows) {
            /*
             * ⛔ Mai le create del repository: sono INSERT, e su una voce che c'è
             * già falliscono. «Sostituisci» si fermava alla prima chat presente.
             * Ogni voce è una transazione: entra intera, o resta quella di prima.
             */
            const ultimi = new Map<string, number>()
            const rimetti = async (riga: unknown): Promise<void> => {
                if (!repository.restoreBackupRow) throw new Error('TALOS_BACKUP_RESTORE_UNSUPPORTED')
                await repository.restoreBackupRow({ section, row: riga, ultimi } as TalosBackupRestoreRow)
            }
            switch (section) {
                case 'vaultFiles':
                    // Si rivaglia qui, un attimo prima di toccare il disco: chi scrive non si fida di chi chiama.
                    for (const riga of (await vagliaFile(repository, rows)).righe) {
                        const file = riga as { bytesBase64: string, private_uri: string }
                        /*
                         * ⛔ Un file esportato senza byte non si ricrea a vuoto.
                         *
                         * Una riga di Libreria che punta a un contenuto che non
                         * c'è è peggio della sua assenza: compare nell'elenco,
                         * si tocca, e non si apre. Meglio che manchi e si veda:
                         * il vaglio qui sopra l'ha già lasciato fuori.
                         *
                         * ⛔ PRIMA i byte, POI la riga — e l'ordine è la metà
                         * che conta.
                         *
                         * Se la scrittura del contenuto fallisce (spazio finito,
                         * permesso negato), la riga non deve nascere: meglio un
                         * file che manca e si vede, che una voce nell'elenco che
                         * non si apre. Invertendo i due passi si otterrebbe
                         * esattamente il difetto che stiamo togliendo.
                         */
                        await deps.writeVaultBytes(file.private_uri, file.bytesBase64)
                        await rimetti(riga)
                    }
                    return
                case 'messages': {
                    /*
                     * Un messaggio saltato perché c'è già tiene l'ordine degli
                     * altri: dopo un ripristino interrotto la domanda può essere
                     * finita in coda, e la risposta deve venirle dopo.
                     */
                    const daScrivere = new Set(rows)
                    const posti = tutte.length > rows.length ? await postiPresenti(repository, tutte) : null
                    for (const riga of tutte) {
                        if (daScrivere.has(riga)) {
                            await rimetti(riga)
                            continue
                        }
                        const { id, session_id: chat } = riga as { id: string, session_id: string }
                        const suo = posti?.get(id)
                        if (suo !== undefined) ultimi.set(chat, suo)
                    }
                    return
                }
                case 'sessions':
                case 'notes':
                case 'tasks':
                case 'memories':
                case 'researchRuns':
                    for (const riga of rows) await rimetti(riga)
                    return
                case 'providerKeys': {
                    const { setProviderKey } = await import('@/services/secureKeyStore')
                    for (const riga of rows) {
                        const voce = riga as { provider?: unknown, key?: unknown }
                        if (typeof voce.provider === 'string' && typeof voce.key === 'string') {
                            await setProviderKey(voce.provider, voce.key)
                        }
                    }
                    return
                }
                case 'attachments':
                case 'settings':
                    /*
                     * Non si scrivono da qui.
                     *
                     * Gli allegati sono un legame fra una sessione e file che
                     * sono già stati scritti dalla loro sezione; le impostazioni
                     * le possiede lo store, non il repository. Entrambe hanno il
                     * loro posto e lo avranno — ma **dichiarare che non si
                     * scrivono è meglio che scriverle a metà**: il piano le
                     * conta a zero e lo dice prima (talosRigheRipristinabili).
                     */
                    return
            }
        },
    }
}
