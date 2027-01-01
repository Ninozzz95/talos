import { fraseDellaScheda as t } from '@/lib/tools/azioniTalos/scheda'
import { errore, fatto, gia, type TalosGruppo } from '@/lib/tools/azioniTalos/secondo/comune'
import {
    talosAggiornamenti, talosAlProssimoAvvio, talosAnnullaSalto, talosRileggiAggiornamenti, talosRimandaADomani, talosSaltaVersione, talosVersioneDiSicurezza,
} from '@/services/appUpdates'

const MIE = ['updates.postpone', 'updates.skip', 'updates.unskip', 'updates.next_start']

/** ⛔ Il ponte di Android non dice quando una scelta non è andata: dopo ogni scrittura si guarda lo stato, mai la promessa. */
export const preparaAggiornamenti: TalosGruppo = async ({ name }) => {
    if (!MIE.includes(name)) return null
    await talosRileggiAggiornamenti()
    const { versione, installata, saltata, fase, allUscita, permessoConcesso } = talosAggiornamenti

    if (name === 'updates.unskip') {
        if (!saltata) return { no: 'no version is being skipped' }
        return {
            frase: t('annullaSalto', { version: saltata }),
            async esegui() {
                await talosAnnullaSalto()
                return talosAggiornamenti.saltata ? errore(`Version ${saltata} is still skipped.`) : fatto(`TALOS will offer version ${saltata} again.`)
            },
        }
    }
    if (!versione || versione === installata) return { no: 'there is no new version waiting. updates.check looks for one' }
    if (name === 'updates.postpone') return {
        frase: t('rimandaAggiornamento', { version: versione }),
        async esegui() {
            await talosRimandaADomani()
            return (talosAggiornamenti.rimandataFino ?? 0) > Date.now()
                ? fatto(`TALOS will not bring up version ${versione} again until tomorrow.`)
                : errore('It was not postponed.')
        },
    }
    if (name === 'updates.skip') {
        if (talosVersioneDiSicurezza()) return { no: `version ${versione} fixes a security problem, so it cannot be skipped; updates.postpone puts it off until tomorrow` }
        return {
            frase: t('saltaAggiornamento', { version: versione }),
            segno: versione,
            async esegui() {
                if (saltata === versione) return gia(`Version ${versione} is already skipped.`)
                await talosSaltaVersione()
                return talosAggiornamenti.saltata === versione
                    ? fatto(`Version ${versione} is skipped. Undo with updates.unskip.`)
                    : errore(`Version ${versione} was not skipped.`)
            },
        }
    }
    if (fase !== 'PRONTA') return { no: `version ${versione} is not downloaded yet, so it cannot be installed` }
    if (!permessoConcesso) return { no: 'Android has not allowed TALOS to install its updates: only the user can allow it. Open settings.updates' }
    return {
        frase: t('prossimoAvvio', { version: versione }),
        segno: versione,
        async esegui() {
            if (allUscita) return gia(`Version ${versione} is already set to install when the user leaves TALOS.`)
            await talosAlProssimoAvvio()
            return talosAggiornamenti.allUscita
                ? fatto(`Version ${versione} installs when the user leaves TALOS, and is there at the next start.`)
                : errore('It was not set.')
        },
    }
}
