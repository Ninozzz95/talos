/**
 * Riga 316, N1f-P4 (owner: «Sì, come sul PC»): «Messaggi mentre TALOS lavora», cioè quando TALOS legge un messaggio mandato a lavoro in
 * corso. La scelta è del PC: il telefono la legge e la cambia, senza copia sua. `null` vuol dire che il PC non la dice (è di prima, o
 * non può leggerla ora): il gruppo non si mostra e la nota della striscia dice «alla fine del lavoro».
 */
import { shallowRef } from 'vue'
import type { TalosR4ClientePonte } from './clienteR4'

export type QuandoLeggeR4 = 'subito' | 'fine'
/** `lasciata`: nessuna richiesta (è già quella, o un'altra è in corso). */
export type EsitoQuandoLeggeR4 = 'salvata' | 'non-salvata' | 'lasciata'

const LETTURA = '/api/v1/message-during-run-settings'
const SCRITTURA = '/api/v1/app-settings/apply'
const CHIAVE = 'chat.messageDuringRun'
/** I nomi pubblici delle impostazioni del PC (`servizio-impostazioni.mjs`). */
const SUL_PC: Record<QuandoLeggeR4, string> = { subito: 'stepEnd', fine: 'workEnd' }

const oggetto = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {})
/** `data` di una risposta riuscita; di ogni altra, niente. */
function dati(risposta: { stato: number; corpo: string }): Record<string, unknown> | null {
    if (risposta.stato < 200 || risposta.stato >= 300) return null
    try {
        const json = oggetto(JSON.parse(risposta.corpo))
        return json.ok === true ? oggetto(json.data) : null
    } catch {
        return null
    }
}
/** Il valore che la risposta di `apply` dice salvato; `null` se non lo dice. */
function salvatoSulPc(data: Record<string, unknown> | null, chiesto: QuandoLeggeR4): QuandoLeggeR4 | null {
    const cambi = Array.isArray(data?.cambi) ? data.cambi.map(oggetto) : []
    const cambio = cambi.find((c) => c.chiave === CHIAVE)
    if (cambio) return cambio.dopo === SUL_PC.subito ? 'subito' : cambio.dopo === SUL_PC.fine ? 'fine' : null
    return Array.isArray(data?.gia) && data.gia.includes(CHIAVE) ? chiesto : null
}

export type MessaggiDuranteIlLavoroR4 = ReturnType<typeof creaMessaggiDuranteIlLavoroR4>

/** `cliente` è quello di adesso (il PC, col ponte remoto): si legge a ogni richiesta. */
export function creaMessaggiDuranteIlLavoroR4(cliente: () => TalosR4ClientePonte) {
    const scelta = shallowRef<QuandoLeggeR4 | null>(null)
    const inCorso = shallowRef(false)
    /** Vale solo l'ultima richiesta: una lettura partita prima di una scelta non la riporta indietro. */
    let ultima = 0

    /** `null`: il PC ha risposto e non la dice. `undefined`: non ha risposto. */
    async function chiedi(): Promise<QuandoLeggeR4 | null | undefined> {
        try {
            const risposta = await cliente().richiesta({ metodo: 'GET', percorso: LETTURA })
            const valore = dati(risposta)?.messageDuringRun
            return valore === 'subito' || valore === 'fine' ? valore : null
        } catch {
            return undefined
        }
    }

    async function leggi(): Promise<void> {
        if (inCorso.value) return
        const mia = ++ultima
        const letta = await chiedi()
        if (letta !== undefined && mia === ultima) scelta.value = letta
    }

    async function scegli(valore: QuandoLeggeR4): Promise<EsitoQuandoLeggeR4> {
        if (inCorso.value || valore === scelta.value) return 'lasciata'
        inCorso.value = true
        ultima += 1
        try {
            const corpo = JSON.stringify({ changes: [{ key: CHIAVE, value: SUL_PC[valore] }] })
            const risposta = await cliente().richiesta({ metodo: 'POST', percorso: SCRITTURA, corpo }).catch(() => null)
            // una risposta persa o che non dice il valore non prova niente: lo dice il PC, riletto
            const adesso = salvatoSulPc(risposta && dati(risposta), valore) ?? await chiedi()
            if (adesso) scelta.value = adesso
            return adesso === valore ? 'salvata' : 'non-salvata'
        } finally {
            inCorso.value = false
        }
    }

    return { scelta, inCorso, leggi, scegli }
}
