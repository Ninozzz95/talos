/**
 * ⛔ Owner 30/12/2026 («Sì, salva e condividi»): un file del computer aperto dal telefono si salva o si condivide. Uno scarico solo per
 * le due azioni (la copia resta nella cache del nativo, che Android svuota da solo), con l'avanzamento e «Annulla». Ogni guasto diventa
 * una chiave di `chat.pcFile.errors` o di `computer.errors`, mai un codice; annullare non è un guasto.
 *
 * Confronto: t3code (`FilePreviewSession.tsx`) ha le stesse due azioni, ma non si annullano e hanno un errore generico solo.
 */
import { onBeforeUnmount, ref } from 'vue'
import type { FileScaricato, StatoFileRemoto } from '@/lib/remoto/fileRemoti'
import { fraseErroreRemoto } from '@/lib/remoto/frasiRemoto'
import { shareTalosRemoteFile } from '@/services/openVaultFile'
import { saveTalosRemoteFileToDevice } from '@/services/saveVaultFileToDevice'

export type ScaricaDalPc = (o: { segnale: AbortSignal; onStato: (s: StatoFileRemoto) => void }) => Promise<FileScaricato>
export type AzioneFileDelPc = 'salva' | 'condividi'

const FRASI: Readonly<Record<string, string>> = Object.freeze({
    FILE_CHANGED: 'chat.pcFile.errors.changed',
    FILE_ABSENT: 'chat.pcFile.errors.absent',
    FILE_AMBIGUOUS: 'chat.pcFile.errors.ambiguous',
    FILE_GONE: 'chat.pcFile.errors.gone',
    FOLDER_BLOCKED: 'chat.pcFile.errors.blocked',
    FOLDER_NOT_ALLOWED: 'chat.pcFile.errors.blocked',
    CONSENT_REQUIRED: 'chat.pcFile.errors.blocked',
    NO_SPACE: 'chat.pcFile.errors.noSpace',
    FILE_WRITE_FAILED: 'chat.pcFile.errors.deviceWrite',
    FILE_TOO_LARGE: 'chat.pcFile.errors.tooLarge',
    CHECKSUM_MISMATCH: 'chat.pcFile.errors.damaged',
    TRANSFER_STALLED: 'chat.pcFile.errors.stalled',
    TALOS_FILE_EXPORT_BUSY: 'chat.pcFile.errors.saveBusy',
})

/** Il codice di un guasto; il salvataggio di Android a volte lo porta solo nel messaggio. */
function codice(e: unknown): string {
    const { code, message } = (e ?? {}) as { code?: unknown; message?: unknown }
    if (typeof code === 'string' && code) return code
    return typeof message === 'string' ? message : ''
}

/** La frase di un guasto. `dove`: durante lo scarico, o in una delle due finestre di Android. */
function frase(e: unknown, dove: AzioneFileDelPc | 'scarico'): string {
    const c = codice(e)
    const sua = FRASI[c]
    // la copia locale appena scaricata e già sparita non è «il file non è più sul computer»
    if (sua && !(c === 'FILE_GONE' && dove !== 'scarico')) return sua
    if (dove === 'salva') return 'chat.pcFile.errors.saveFailed'
    if (dove === 'condividi') return 'chat.pcFile.errors.shareFailed'
    const delCanale = fraseErroreRemoto(c)
    return delCanale && delCanale !== 'computer.errors.generic' ? delCanale : 'chat.pcFile.errors.generic'
}

export function useFileDelPcSulDispositivo(scarica: ScaricaDalPc) {
    const azione = ref<AzioneFileDelPc | null>(null)
    const scarico = ref<{ percento: number; pausa: boolean } | null>(null)
    const avviso = ref<{ errore: boolean; chiave: string; nome: string } | null>(null)
    const eseguibile = ref(false)
    let copia: FileScaricato | null = null
    let comando: AbortController | null = null
    let chiuso = false

    async function prendi(): Promise<FileScaricato> {
        if (copia) return copia
        const mio = new AbortController()
        comando = mio
        scarico.value = { percento: 0, pausa: false }
        try {
            const f = await scarica({
                segnale: mio.signal,
                onStato: (s) => {
                    if (mio.signal.aborted || (s.stato !== 'in-scarico' && s.stato !== 'pausa')) return
                    scarico.value = { percento: s.totale > 0 ? Math.min(100, Math.floor((s.fatti / s.totale) * 100)) : 0, pausa: s.stato === 'pausa' }
                },
            })
            if (mio.signal.aborted) throw Object.assign(new Error('CANCELLED'), { code: 'CANCELLED' })
            copia = f
            return f
        } finally {
            scarico.value = null
            comando = null
        }
    }

    /** Apre la finestra di Android; torna ciò che si dice dopo, se c'è qualcosa da dire. */
    async function apri(quale: AzioneFileDelPc, f: FileScaricato): Promise<{ chiave: string; nome: string } | null> {
        if (quale === 'salva') {
            const r = await saveTalosRemoteFileToDevice(f)
            return r.status === 'cancelled' ? { chiave: 'chat.pcFile.notSaved', nome: '' } : { chiave: 'chat.pcFile.saved', nome: r.displayName }
        }
        await shareTalosRemoteFile(f)
        return null
    }

    async function esegui(quale: AzioneFileDelPc): Promise<void> {
        if (azione.value) return
        azione.value = quale
        avviso.value = null
        let dove: AzioneFileDelPc | 'scarico' = 'scarico'
        try {
            for (;;) {
                dove = 'scarico'
                const giaQui = copia !== null
                const f = await prendi()
                if (chiuso) return
                if (f.eseguibile) eseguibile.value = true
                if (f.eseguibile && quale === 'condividi') return // il componente dice che si può solo salvare
                dove = quale
                try {
                    const detto = await apri(quale, f)
                    if (detto) avviso.value = { errore: false, ...detto }
                    return
                } catch (e) {
                    if (codice(e) !== 'FILE_GONE') throw e
                    copia = null // Android ha svuotato la cache: si scarica di nuovo, una volta sola
                    if (!giaQui) throw e
                }
            }
        } catch (e) {
            avviso.value = codice(e) === 'CANCELLED'
                ? { errore: false, chiave: 'chat.pcFile.stopped', nome: '' }
                : { errore: true, chiave: frase(e, dove), nome: '' }
        } finally {
            azione.value = null
        }
    }

    const annulla = () => comando?.abort()
    onBeforeUnmount(() => { chiuso = true; annulla() })

    return { azione, scarico, avviso, eseguibile, esegui, annulla }
}
