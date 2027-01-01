import { talosT } from '@/i18n'
import { annunciaCambioSessioneR4 } from '@/lib/harness/r4/avvisiSessioniR4'
import { talosClienteR4 } from '@/lib/harness/r4/clienteR4'
import { eliminaSessioneR4, fissaSessioneR4, leggiSessioniR4, rinominaSessioneR4, type TalosRigaSessioneR4 } from '@/lib/harness/r4/elencoSessioniR4'
import { talosR4Disponibile, talosR4Pronto } from '@/lib/harness/terminalePonte'
import { useComputerRemoti } from '@/lib/remoto/computerRemoti'
import { consensoRichiesto } from '@/lib/remoto/consensoDelPc'
import { fraseErroreRemoto } from '@/lib/remoto/frasiRemoto'
import { nomeECodice } from '@/lib/remoto/ricordiDelPc'
import type { TalosFontiCodice, TalosPostoCodice, TalosSessioneCodiceVista } from '@/lib/tools/azioniTalos/azioni'

/**
 * Le sessioni Codice per `talos_action`: gli stessi servizi dei bottoni dell'elenco del Codice, sul dispositivo (r4) e sui computer
 * collegati (il ponte remoto, con le sue regole: chi è collegato, quali cartelle sono permesse).
 */
const DISPOSITIVO = ''
/** Premessa, scheda ed esecuzione leggono la stessa cosa: una lettura vale un minuto, così il canale del computer si apre una volta. */
const VALE_MS = 60_000
const letti = new Map<string, { alle: number, posto: Promise<TalosPostoCodice> }>()

function dividi(id: string): { pcId: string, sessione: string } {
    const taglio = id.indexOf('/')
    return taglio < 0 ? { pcId: DISPOSITIVO, sessione: id } : { pcId: id.slice(0, taglio), sessione: id.slice(taglio + 1) }
}

const vista = (pcId: string) => (riga: TalosRigaSessioneR4): TalosSessioneCodiceVista => ({
    id: pcId === DISPOSITIVO ? riga.id : `${pcId}/${riga.id}`,
    titolo: riga.title, aggiornata: riga.updated_at, stato: String(riga.stato), fissata: riga.fissata === true,
})

const frase = (code: string) => {
    const chiave = fraseErroreRemoto(code)
    return chiave ? talosT(chiave) : code
}

async function leggiDispositivo(): Promise<TalosPostoCodice> {
    if (!await talosR4Disponibile()) return { luogo: null, guasto: 'Code is not available in this installation' }
    if (!await talosR4Pronto()) return { luogo: null, guasto: 'the Code engine of this device did not start' }
    return { luogo: null, righe: (await leggiSessioniR4(talosClienteR4())).map(vista(DISPOSITIVO)) }
}

async function leggiComputer(pcId: string): Promise<TalosPostoCodice> {
    const remoti = useComputerRemoti()
    if (remoti && !remoti.elenco.value.some((pc) => pc.pcId === pcId)) await remoti.aggiorna()
    const pc = remoti?.elenco.value.find((voce) => voce.pcId === pcId)
    if (!remoti || !pc) return { luogo: null, guasto: `there is no linked computer «${pcId}»` }
    const luogo = nomeECodice(pc, talosT('computer.unnamed'))
    const esito = await remoti.riepilogo(pcId)
    return esito.inLinea ? { luogo, righe: esito.righe.map(vista(pcId)) } : { luogo, guasto: frase(esito.code) }
}

function leggi(pcId: string): Promise<TalosPostoCodice> {
    const posto = (pcId === DISPOSITIVO ? leggiDispositivo() : leggiComputer(pcId)).catch((causa: unknown): TalosPostoCodice => ({
        luogo: null, guasto: causa instanceof Error && causa.message ? causa.message.slice(0, 200) : 'the sessions could not be read',
    }))
    const voce = { alle: Date.now(), posto }
    letti.set(pcId, voce)
    // Un guasto non si tiene: la rete che torna deve bastare a riprovare.
    void posto.then((esito) => { if ('guasto' in esito && letti.get(pcId) === voce) letti.delete(pcId) })
    return posto
}

/** Fermata prima di partire: di sicuro non è cambiato niente. */
class NonPartita extends Error {}

/** Esegue sul posto giusto; dopo, ciò che si era letto non vale più. */
async function su(
    id: string,
    qui: (sessione: string) => Promise<unknown>,
    sulComputer: (remoti: NonNullable<ReturnType<typeof useComputerRemoti>>, pcId: string, sessione: string) => Promise<unknown>,
): Promise<string> {
    const { pcId, sessione } = dividi(id)
    try {
        if (pcId === DISPOSITIVO) {
            if (!await talosR4Pronto()) throw new NonPartita('the Code engine of this device did not start')
            await qui(sessione)
        } else {
            const remoti = useComputerRemoti()
            if (!remoti) throw new NonPartita('linked computers are not available here')
            await sulComputer(remoti, pcId, sessione)
        }
    } catch (causa) {
        const { code } = (causa ?? {}) as { code?: unknown }
        if (consensoRichiesto(causa as never)) {
            throw new NonPartita('that computer has not allowed this folder yet. Open code and ask the computer from there', { cause: causa })
        }
        if (pcId !== DISPOSITIVO && typeof code === 'string' && code) throw new Error(`${frase(code)} (${code})`, { cause: causa })
        throw causa
    } finally {
        letti.delete(pcId)
    }
    return sessione
}

export const talosFontiCodice: TalosFontiCodice = {
    async elenco() {
        const remoti = useComputerRemoti()
        await remoti?.aggiorna().catch(() => undefined)
        return Promise.all([DISPOSITIVO, ...(remoti?.elenco.value ?? []).map((pc) => pc.pcId)].map(leggi))
    },
    async posto(id) {
        const { pcId } = dividi(id)
        const gia = letti.get(pcId)
        return gia && Date.now() - gia.alle < VALE_MS ? gia.posto : leggi(pcId)
    },
    async rinomina(id, titolo) {
        const sessione = await su(id, (qui) => rinominaSessioneR4(talosClienteR4(), qui, titolo), (remoti, pcId, sua) => remoti.rinominaSessione(pcId, sua, titolo))
        annunciaCambioSessioneR4({ id: sessione, nome: titolo })
    },
    async fissa(id, fissata) {
        await su(id, (qui) => fissaSessioneR4(talosClienteR4(), qui, fissata), (remoti, pcId, sua) => remoti.fissaSessione(pcId, sua, fissata))
    },
    async elimina(id) {
        const { pcId: dove, sessione } = dividi(id)
        try {
            await su(id, (qui) => eliminaSessioneR4(talosClienteR4(), qui), (remoti, pcId, sua) => remoti.eliminaSessione(pcId, sua))
        } catch (causa) {
            if (causa instanceof NonPartita) throw causa
            // ⛔ La rete può cadere DOPO che il computer ha eliminato: prima di dire com'è andata si rilegge l'elenco.
            const posto = await leggi(dove)
            if ('guasto' in posto) return 'non si sa'
            if (posto.righe.some((riga) => riga.id === id)) throw causa
        }
        annunciaCambioSessioneR4({ id: sessione, eliminata: true })
        // Come il bottone: la bozza rimasta di una sessione che non c'è più.
        void import('@/composables/useBozzaCodiceR4').then((modulo) => modulo.dimenticaBozzaCodice(sessione, dove || null)).catch(() => undefined)
        return 'eliminata'
    },
}
