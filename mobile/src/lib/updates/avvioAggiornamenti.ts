import { ref, watch, type WatchStopHandle } from 'vue'
import { App } from '@capacitor/app'
import type { PluginListenerHandle } from '@capacitor/core'
import {
    talosAggiornamenti,
    talosAggiornamentoDaMostrare,
    talosAvviaAggiornamenti,
    talosRileggiAggiornamenti,
    talosUscitaPerAggiornamento,
    talosVersioneSaltata,
} from '@/services/appUpdates'
import { talosModelTransfers } from '@/stores/modelTransfers'
import { talosVoceInCorso } from '@/lib/voce/voceInCorso'
import { talosSegnaleAggiornamento } from './segnaleAggiornamento'

/**
 * Il cablaggio dell'aggiornamento nell'app, caricato DOPO l'avvio da `App.vue`.
 *
 * Owner 02/12/2026 (giudice v3053, variante B): il cassetto sale dal basso su QUALUNQUE schermata, anche dentro Codice, ma aspetta
 * SEMPRE la fine di: turno (chat o Codice), carta dei permessi aperta, voce, trasferimento di un modello. Una volta sola per ogni
 * cosa da dire; chiuso, resta il segnale. «Domani» lo tiene giù 24 ore; una versione saltata non lo fa salire (se non è di sicurezza).
 * Owner 22/10 (3): «Al prossimo avvio» = s'installa quando la persona esce da TALOS e niente lavora.
 */
export interface TalosOccupazioneApp {
    /** La chat sta scrivendo una risposta. */
    chatAlLavoro(): boolean
    /** Una carta aspetta la persona (permesso di uno strumento, piano, consenso a un'immagine), anche a turno finito. */
    cartaAperta(): boolean
}

const CHIAVE_MOSTRATO = 'talos.aggiornamento.cassetto-mostrato.v1'

/** Quante attività «Riavvia ora» interromperebbe. */
export function talosLavoriInCorso(occupazione: TalosOccupazioneApp): number {
    return (occupazione.chatAlLavoro() ? 1 : 0)
        + (talosSegnaleAggiornamento.codiceAlLavoro ? 1 : 0)
        + (occupazione.cartaAperta() ? 1 : 0)
        + (talosVoceInCorso() ? 1 : 0)
        + (talosModelTransfers.active ? 1 : 0)
}

export function talosMomentoCalmo(occupazione: TalosOccupazioneApp, visibile = true): boolean {
    return visibile && talosLavoriInCorso(occupazione) === 0
}

/**
 * Cosa c'è da dire adesso, come chiave: il cassetto sale da solo una volta sola per ciascuna. Una versione (trovata o pronta)
 * saltata o rimandata non ha niente da dire; scaduto il rinvio la chiave cambia, così il cassetto risale una volta.
 */
function daDire(adesso: number): string | null {
    const { appenaAggiornata, fase, versione, motivo, rimandataFino } = talosAggiornamenti
    if (appenaAggiornata) return `aggiornata:${appenaAggiornata}`
    if (fase === 'FALLITA') return `fallita:${versione}:${motivo}`
    const cosa = fase === 'PRONTA' ? 'pronta' : fase === 'IN_SCARICAMENTO' && versione !== null ? 'trovata' : null
    if (cosa === null || talosVersioneSaltata(talosAggiornamenti)) return null
    if (rimandataFino === null) return `${cosa}:${versione}`
    return rimandataFino > adesso ? null : `${cosa}:${versione}:dopo:${rimandataFino}`
}

function giaMostrato(chiave: string): boolean {
    try { return localStorage.getItem(CHIAVE_MOSTRATO) === chiave } catch { return false }
}

function segnaMostrato(chiave: string): void {
    try { localStorage.setItem(CHIAVE_MOSTRATO, chiave) } catch { /* resta il segnale: al peggio il cassetto risale */ }
}

export async function talosAvviaCablaggioAggiornamenti(occupazione: TalosOccupazioneApp): Promise<() => void> {
    await talosAvviaAggiornamenti()
    // la visibilità non è reattiva: la si copia in un ref, così il cassetto può salire anche al ritorno nell'app
    const leggiVisibile = () => typeof document === 'undefined' || document.visibilityState === 'visible'
    const visibile = ref(leggiVisibile())
    // l'ora non è reattiva: si rilegge alla scadenza del rinvio e al ritorno nell'app (un telefono addormentato ritarda i timer)
    const adesso = ref(Date.now())
    let sveglia: ReturnType<typeof setTimeout> | null = null
    const suVisibilita = () => {
        visibile.value = leggiVisibile()
        adesso.value = Date.now()
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', suVisibilita)

    const fermaRinvio: WatchStopHandle = watch(
        () => talosAggiornamenti.rimandataFino,
        (fino) => {
            if (sveglia !== null) clearTimeout(sveglia)
            sveglia = null
            adesso.value = Date.now()
            if (fino === null || fino <= adesso.value) return
            // un timer oltre i 24,8 giorni scatterebbe subito: si aspetta al massimo così, poi si ricontrolla
            sveglia = setTimeout(() => { sveglia = null; adesso.value = Date.now() }, Math.min(fino - adesso.value + 1, 2 ** 31 - 1))
        },
        { immediate: true },
    )

    const fermaSegnale: WatchStopHandle = watch(
        () => {
            const daMostrare = talosAggiornamentoDaMostrare(talosAggiornamenti)
            return [daMostrare, talosAggiornamenti.fase === 'FALLITA', daMostrare && talosAggiornamenti.fase === 'IN_SCARICAMENTO'] as const
        },
        ([daMostrare, fallita, nuova]) => {
            talosSegnaleAggiornamento.visibile = daMostrare
            talosSegnaleAggiornamento.fallita = fallita
            talosSegnaleAggiornamento.nuova = nuova
        },
        { immediate: true },
    )

    const fermaCassetto: WatchStopHandle = watch(
        () => [daDire(adesso.value), talosMomentoCalmo(occupazione, visibile.value)] as const,
        ([chiave, calmo]) => {
            if (!chiave || giaMostrato(chiave)) return
            // già su (la persona l'ha aperto, o è passato da «trovata» a «pronta» davanti a lei): l'ha visto, non risale dopo
            if (talosSegnaleAggiornamento.aperto) { segnaMostrato(chiave); return }
            if (!calmo) return
            segnaMostrato(chiave)
            talosSegnaleAggiornamento.aperto = true
        },
        { immediate: true },
    )

    let pausa: PluginListenerHandle | null = null
    let ripresa: PluginListenerHandle | null = null
    try {
        pausa = await App.addListener('pause', () => {
            if (talosLavoriInCorso(occupazione) === 0) void talosUscitaPerAggiornamento()
        })
        ripresa = await App.addListener('resume', () => {
            adesso.value = Date.now()
            void talosRileggiAggiornamenti()
        })
    } catch {
        // senza l'ascolto della pausa «Al prossimo avvio» aspetta la prossima uscita
    }

    return () => {
        fermaRinvio()
        fermaSegnale()
        fermaCassetto()
        if (sveglia !== null) clearTimeout(sveglia)
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', suVisibilita)
        void pausa?.remove()
        void ripresa?.remove()
    }
}
