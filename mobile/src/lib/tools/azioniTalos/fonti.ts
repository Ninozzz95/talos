import { watch } from 'vue'
import { talosT } from '@/i18n'
import { isArchivedChatSession, orderChatSessions } from '@/lib/chatListGestures'
import { talosStripPromptEnvelope } from '@/lib/chat/promptEnvelope'
import { talosTogliTurnoConAnnulla } from '@/lib/chat/togliTurno'
import { talosLibrarySearchTerms } from '@/lib/librarySearchText'
import { talosOnlyModelFiles } from '@/lib/models/installedModels'
import { talosRinominaModelloLocale } from '@/lib/models/rinominaModelloLocale'
import { talosLmpCanPause, talosLmpCanResume, talosLmpPercent } from '@/components/talos/models/lmpTransfer'
import { talosFontiCodice } from '@/lib/tools/azioniTalos/codice'
import { talosModelTransfers, talosPauseManagedModelTransfer, talosRefreshModelTransfer, talosResumeManagedModelTransfer } from '@/stores/modelTransfers'
import { buildTalosMobileMarkdownExport } from '@/lib/chat/sessionExport'
import { talosLocalEngineDoctorRows } from '@/services/localEngineDoctor'
import { talosKernelDoctorRows } from '@/services/kernelDoctor'
import { talosDatabaseLockFailure, talosDatabaseLockState } from '@/services/databaseProtection'
import { talosLockDoctorRow, talosStorageDoctorRow, type TalosDoctorRow } from '@/lib/diagnostics/doctorSections'
import { talosWithTimeout } from '@/lib/talosDeviceLog'
import { talosEliminaModelloLocale } from '@/lib/models/eliminaModelloLocale'
import { talosAnnounceLocalCatalogueChange } from '@/lib/models/localCatalogueSignal'
import { talosImpostazioniDelTelefono, type TalosSceltaDelModello } from '@/lib/tools/azioniTalos/impostazioni'
import { creaSecondoBlocco } from '@/lib/tools/azioniTalos/secondoBlocco'
import type { TalosASchermo, TalosFontiAzioni, TalosLuogo } from '@/lib/tools/azioniTalos/azioni'
import { talosAskTemporaryExit, talosShellLocked } from '@/composables/useTalosTemporaryExit'
import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { talosDaIntitolare } from '@/stores/chat'
import { router } from '@/router'
import { deliverTalosSessionExport } from '@/services/sessionExportDelivery'
import { talosAggiornamenti, talosControllaOra } from '@/services/appUpdates'
import { talosLocalInstalledModels, type TalosLocalModelFile } from '@/services/localEngine'
import type { TalosChatRepository } from '@/repositories/chatRepository'
import type { ChatController } from '@/stores/chatController'
import { createMobileDefaultMotionPreferences, useSettingsStore } from '@/stores/settings'
import { useTalosMobileToasts } from '@/stores/toasts'
import { Capacitor } from '@capacitor/core'

/** Ciò che serve del controllore della chat: le funzioni dei bottoni e ciò che lo schermo mostra. */
export type TalosControlloreDellaChat = Pick<ChatController,
    | 'chat' | 'sessionLifecycle' | 'saveArtifactToLibrary' | 'setModelVisibility' | 'setModelDisplayName'
    | 'profiles' | 'selectedModelId' | 'selectedProfile' | 'effort' | 'effortLadder' | 'thinking'
    | 'selectModel' | 'selectEffort' | 'setThinking' | 'tasks'>

/** Ciò che il controllore della chat presta: sé stesso e i fatti della risposta in corso, non copie. */
export interface TalosPrestitoDellaChat {
    readonly sessione: string
    readonly controllore: TalosControlloreDellaChat
    readonly deposito: Pick<TalosChatRepository, 'searchMessages' | 'measureSession' | 'readSessionChain'>
    /** Il modello che sta rispondendo, se gira sul dispositivo. */
    modelloLocaleInUso(): string | null
    /** Reattivo: questa risposta aspetta ancora la persona su una carta. */
    sospesa(): boolean
}

const ATTESA_DIAGNOSI_MS = 8_000

const nomeDelFile = (path: string) => path.split(/[\\/]/u).filter(Boolean).pop() ?? path

/** Il nome del file quando basta a riconoscerlo: il percorso intero non serve al modello. */
const idDelModello = (file: TalosLocalModelFile, tutti: readonly TalosLocalModelFile[]) => {
    const nome = nomeDelFile(file.path)
    return tutti.filter((altro) => nomeDelFile(altro.path) === nome).length === 1 ? nome : file.path
}

async function apri(luogo: TalosLuogo): Promise<TalosASchermo> {
    // ⛔ Con TALOS dietro un'altra app la rotta cambia ma nessuno vede niente: non è «aperto».
    if (document.visibilityState !== 'visible') return 'no'
    // Una navigazione doppia (ci si era già) rende un «failure» innocuo: conta dove si è davvero, non l'esito.
    await router.push({ name: luogo.rotta, ...(luogo.scheda ? { query: { tab: luogo.scheda } } : {}) })
    const qui = router.currentRoute.value
    if (qui.name !== luogo.rotta || (luogo.scheda && qui.query.tab !== luogo.scheda)) return 'no'
    return talosShellLocked() ? 'dopo-sblocco' : 'visibile'
}

/** Il modello e il ragionamento sono della chat a schermo: da un'altra chat cambierebbero quella sbagliata. */
const DELLA_CHAT_A_SCHERMO: ReadonlySet<string> = new Set(['set.model', 'set.reasoning', 'set.extended_thinking'])

const LA_CHAT: TalosLuogo = { rotta: 'chat', descrizione: '', parole: '' }

/** «Compatta ora» non può partire con una risposta in corso: si aspetta la fine, poi lo stesso bottone e gli stessi avvisi. */
function compattaDopo(chat: ChatController['chat'], occupata: () => boolean, id: string): void {
    const parti = async () => {
        const esito = await chat.compattaOra(id).catch(() => null)
        if (esito?.ok && esito.compattato) return
        const chiave = !esito ? 'chat.compaction.failed'
            : !esito.ok ? (esito.motivo === 'occupato' ? 'chat.compaction.busy' : 'chat.compaction.failed')
                : esito.motivo === 'niente-da-compattare' ? 'chat.compaction.nothingToCompact'
                    : esito.motivo === 'niente-da-guadagnare' ? 'chat.compaction.nothingToGain' : 'chat.compaction.failed'
        useTalosMobileToasts().push({ message: talosT(chiave), durationMs: 6000 })
    }
    aRispostaFinita(occupata, () => { void parti() })
}

/** Subito se nessuna risposta è in corso, altrimenti appena finisce. Rende chi lo ferma prima. */
function aRispostaFinita(occupata: () => boolean, parti: () => void): () => void {
    if (!occupata()) { parti(); return () => undefined }
    const smetti = watch(occupata, (occupato) => {
        if (occupato) return
        smetti()
        parti()
    })
    return smetti
}

/** I turni che il modello ha chiesto di togliere e che aspettano la fine della risposta: messaggio → come fermarlo. */
const turniInAttesa = new Map<string, () => void>()

function togliTurnoDopo(chat: ChatController['chat'], occupata: () => boolean, id: string): void {
    if (turniInAttesa.has(id)) return
    turniInAttesa.set(id, () => undefined)
    const smetti = aRispostaFinita(occupata, () => {
        turniInAttesa.delete(id)
        if (!talosTogliTurnoConAnnulla(chat, id)) useTalosMobileToasts().push({ message: talosT('azioniTalos.turnoRimasto'), durationMs: 6000 })
    })
    if (turniInAttesa.has(id)) turniInAttesa.set(id, smetti)
}

async function diagnosi(chat: ChatController['chat']): Promise<{ nome: string, valore: string, ok: boolean }[]> {
    const righe: TalosDoctorRow[] = [
        talosStorageDoctorRow({
            native: Capacitor.isNativePlatform(), status: chat.state.persistenceStatus, error: chat.state.persistenceError,
        }),
        talosLockDoctorRow(talosDatabaseLockState(), talosDatabaseLockFailure()),
    ]
    const parti: [string, () => Promise<readonly { labelKey: string, value: string, ok: boolean }[]>][] = [
        ['Local engine', talosLocalEngineDoctorRows],
        ['Agent core', talosKernelDoctorRows],
    ]
    const uscita = righe.map((riga) => ({ nome: riga.label, valore: riga.value, ok: riga.ok }))
    for (const [nome, leggi] of parti) {
        try {
            for (const riga of await talosWithTimeout(leggi(), ATTESA_DIAGNOSI_MS, nome)) {
                uscita.push({ nome: talosT(riga.labelKey), valore: riga.value, ok: riga.ok })
            }
        } catch {
            uscita.push({ nome, valore: 'could not be read', ok: false })
        }
    }
    return uscita
}

/** Il modello e il ragionamento come li legge e li cambia il selettore della chat. */
const sceltaDelModello = (controllore: TalosControlloreDellaChat): TalosSceltaDelModello => ({
    profili: () => controllore.profiles.value,
    modello: () => controllore.selectedModelId.value,
    ragionamento: () => controllore.effort.value,
    scalini: () => controllore.effortLadder.value,
    esteso: () => controllore.thinking.value,
    estesoDisponibile: () => controllore.selectedProfile.value?.supports_thinking === true,
    scegliModello: (id) => controllore.selectModel(id),
    scegliRagionamento: (livello) => controllore.selectEffort(livello),
    scegliEsteso: (acceso) => controllore.setThinking(acceso),
})

export function creaFontiAzioni(prestito: TalosPrestitoDellaChat): TalosFontiAzioni {
    const { controllore } = prestito
    const { chat, sessionLifecycle: sessioni } = controllore
    const settings = useSettingsStore()
    const modello = sceltaDelModello(controllore)
    const impostazioni = talosImpostazioniDelTelefono(modello)
    // Lo stesso filtro delle schermate: i file della dettatura non sono modelli da mostrare né da eliminare.
    const installati = async () => {
        const { models, unreadable } = await talosLocalInstalledModels()
        return { unreadable, models: talosOnlyModelFiles(models) }
    }
    // ⛔ Una risposta ferma su una carta non «invia» più, ma non è finita: il suo turno sta ancora per scrivere.
    const occupata = () => chat.state.sending || prestito.sospesa()
    const fileDelModello = async (id: string) => {
        const { models } = await installati()
        return models.find((voce) => idDelModello(voce, models) === id)
    }
    const aSchermo = () => chat.activeSession.value?.id === prestito.sessione
    // ⛔ Lasciare una chat temporanea la distrugge: decide la persona, con la stessa domanda dei bottoni.
    const inTemporanea = () => talosIsEphemeralSessionId(chat.activeSession.value?.id ?? '')
    // Come l'elenco delle conversazioni: solo quelle della pagina Chat, senza le archiviate.
    const inElenco = () => orderChatSessions(chat.history.filter((sessione) => sessione.metadata?.codice !== true) as never)

    return {
        chatInCorso: () => prestito.sessione,
        // Le sessioni di Codice hanno la loro pagina e i loro attrezzi: come nell'elenco delle chat, qui non ci sono.
        chat: () => chat.sessions
            .filter((sessione) => sessione.metadata?.codice !== true && sessione.persistence_mode !== 'temporary')
            .filter((sessione) => sessione.id === prestito.sessione || chat.history.some((altra) => altra.id === sessione.id))
            .map((sessione) => ({
                id: sessione.id, titolo: sessione.title, archiviata: isArchivedChatSession(sessione), aggiornata: sessione.updated_at,
            })),
        async nuovaChat() {
            if (inTemporanea() && !await talosAskTemporaryExit({ kind: 'new' })) return 'rimasta'
            await sessioni.newSession()
            return apri(LA_CHAT)
        },
        async mostraChat(id) {
            if (inTemporanea() && chat.activeSession.value?.id !== id) {
                const title = chat.sessions.find((sessione) => sessione.id === id)?.title
                if (!await talosAskTemporaryExit({ kind: 'open', id, title: title && !talosDaIntitolare(title) ? title : talosT('chat.newChat') })) return 'rimasta'
            }
            await sessioni.selectSession(id)
            return chat.activeSession.value?.id === id ? apri(LA_CHAT) : 'no'
        },
        async rinomina(id, titolo) { await sessioni.renameSession(id, titolo) },
        async archivia(id, archiviata) { await chat.setSessionArchived(id, archiviata) },
        async elimina(id) { await sessioni.deleteSession(id) },
        async misuraChat(id) {
            const { messages, last_at } = await prestito.deposito.measureSession(id)
            return { messaggi: messages, ultimo: last_at }
        },
        async esporta(id) {
            const exported_at = new Date().toISOString()
            const file = buildTalosMobileMarkdownExport({ ...await chat.exportSnapshot(id), exported_at })
            try {
                return await deliverTalosSessionExport({
                    fileName: `talos-markdown-${exported_at.replace(/[:.]/g, '-')}.md`, content: file.content, contentType: file.content_type,
                })
            } catch (causa) {
                if (/cancel/iu.test(causa instanceof Error ? causa.message : String(causa))) return 'annullato'
                throw causa
            }
        },
        compattaDopo: (id) => compattaDopo(chat, occupata, id),
        async modelli() {
            const elenco = await installati()
            const inUso = prestito.modelloLocaleInUso()
            return {
                illeggibili: elenco.unreadable.length,
                modelli: elenco.models.map((file) => ({
                    id: idDelModello(file, elenco.models),
                    nome: settings.state.shell.local_model_aliases[file.path] || nomeDelFile(file.name || file.path),
                    bytes: file.bytes,
                    inUso: inUso !== null && (file.path === inUso || nomeDelFile(file.path) === nomeDelFile(inUso)),
                })),
            }
        },
        async eliminaModello(id) {
            const file = await fileDelModello(id)
            if (!file) return false
            const tolto = await talosEliminaModelloLocale(settings, file.path)
            talosAnnounceLocalCatalogueChange('deleted')
            return tolto
        },
        async aggiornamenti() {
            const esito = await talosControllaOra()
            return { esito, installata: talosAggiornamenti.installata, nuova: esito === 'trovata' ? talosAggiornamenti.versione : null }
        },
        diagnosi: () => diagnosi(chat),
        apri,
        impostazione: (id) => DELLA_CHAT_A_SCHERMO.has(id) && !aSchermo()
            ? { ...impostazioni[id], scrivi: async () => { throw new Error('the person is looking at another chat, and this setting belongs to the chat on screen') } }
            : impostazioni[id],
        async cercaNeiMessaggi(testo) {
            // La stessa ricerca della pagina Chat: una lettura per parola, e un messaggio conta una volta.
            const trovati = await Promise.all(talosLibrarySearchTerms(testo).map((termine) => prestito.deposito.searchMessages(termine)))
            return [...new Map(trovati.flat().map((voce) => [voce.messageId, { chat: voce.sessionId, brano: voce.excerpt }])).values()]
        },
        ordineChat: () => inElenco().map((sessione) => sessione.id),
        async riordinaChat(ordine) { await chat.setSessionOrder([...ordine]) },
        turni: () => aSchermo()
            ? chat.messages.filter((messaggio) => messaggio.role === 'user').slice(0, -1)
                .map((messaggio) => ({ id: messaggio.id, testo: talosStripPromptEnvelope(messaggio.content) }))
            : null,
        togliTurnoDopo: (id) => togliTurnoDopo(chat, occupata, id),
        lasciaTurno(id) {
            turniInAttesa.get(id)?.()
            return turniInAttesa.delete(id)
        },
        async artefatti() {
            const { activities } = await chat.exportSnapshot(prestito.sessione)
            return activities.filter((voce) => voce.status === 'succeeded' && typeof voce.evidence.id === 'string' && /artifact_create$/u.test(voce.operation))
                .map((voce) => ({ id: String(voce.evidence.id), titolo: String(voce.evidence.title ?? voce.evidence.id) }))
        },
        async salvaArtefatto(id, titolo) {
            // Il file nella Libreria si lega alla chat a schermo: da un'altra avrebbe la provenienza sbagliata.
            if (!aSchermo()) return { ok: false, reason: 'the person is looking at another chat' }
            return controllore.saveArtifactToLibrary(id, titolo)
        },
        selettore: () => modello.profili().map((profilo) => ({
            id: profilo.id, nome: profilo.display_name, visibile: profilo.show_in_composer, scelto: profilo.id === modello.modello(),
        })),
        async mostraNelSelettore(id, visibile) { await controllore.setModelVisibility(id, visibile) },
        async nomeNelSelettore(id, nome) { await controllore.setModelDisplayName(id, nome) },
        async rinominaModello(id, nome) {
            const file = await fileDelModello(id)
            if (file) await talosRinominaModelloLocale(settings, file.path, nome)
            return !!file
        },
        async animazioniDiSerie() {
            await settings.resetMotionPreferences()
            const adesso = settings.state.motion_v6 as unknown as Record<string, unknown>
            return Object.entries(createMobileDefaultMotionPreferences())
                .every(([nome, valore]) => JSON.stringify(adesso[nome]) === JSON.stringify(valore))
        },
        async scaricamenti() {
            await talosRefreshModelTransfer()
            return talosModelTransfers.items.map((voce) => ({
                id: voce.id, nome: voce.modelName ?? voce.paths[0] ?? voce.id, fase: voce.phase, percento: talosLmpPercent(voce),
                fermabile: talosLmpCanPause(voce), riprendibile: talosLmpCanResume(voce),
                mancano: voce.totalBytes > 0 ? Math.max(0, voce.totalBytes - voce.haveBytes) : null,
            }))
        },
        fermaScaricamento: (id) => talosPauseManagedModelTransfer(id),
        riprendiScaricamento: (id) => talosResumeManagedModelTransfer(id),
        codice: talosFontiCodice,
        preparaSecondo: creaSecondoBlocco({
            prestito,
            aSchermo,
            async modelli() {
                const { models } = await installati()
                const inUso = prestito.modelloLocaleInUso()
                return models.map((file) => ({
                    id: idDelModello(file, models),
                    nome: settings.state.shell.local_model_aliases[file.path] || nomeDelFile(file.name || file.path),
                    path: file.path,
                    inUso: inUso !== null && (file.path === inUso || nomeDelFile(file.path) === nomeDelFile(inUso)),
                }))
            },
        }),
    }
}
