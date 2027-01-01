import { fraseDellaScheda as t, nomePulito } from '@/lib/tools/azioniTalos/scheda'
import { elenco, errore, fatto, gia, manca, riportaTesto, type TalosGruppo } from '@/lib/tools/azioniTalos/secondo/comune'
import { talosMarkNotificationsSeen, talosNotifications } from '@/stores/notificationCentre'

/** ⛔ Il testo di un avviso può venire da un computer, da una pagina o da un modello: l'elenco esce sempre marcato come testo di altri. */
export const preparaAvvisi: TalosGruppo = async ({ name, target }) => {
    if (name === 'notification.list') return {
        frase: '',
        async esegui() {
            const voci = [...talosNotifications.entries].sort((a, b) => b.at - a.at)
            const nuovi = voci.filter((voce) => !voce.read).length
            return riportaTesto(elenco(`${voci.length} notifications, ${nuovi} not seen yet. Newest first.`, voci.map((voce) =>
                `- ${new Date(voce.at).toISOString()} · ${voce.read ? 'seen' : 'new'} · id ${voce.key} · «${nomePulito(voce.title).slice(0, 120)}»${voce.body ? `: ${nomePulito(voce.body).slice(0, 200)}` : ''}`)), voci.length)
        },
    }
    if (name !== 'notification.seen') return null
    if (target !== undefined && !talosNotifications.entries.some((voce) => voce.key === target)) return manca(name, target, 'notification.list')
    const daVedere = () => talosNotifications.entries.filter((voce) => !voce.read && (target === undefined || voce.key === target)).length
    return {
        frase: t(target === undefined ? 'avvisiVisti' : 'avvisoVisto'),
        async esegui() {
            const prima = daVedere()
            if (!prima) return gia('Nothing was waiting to be seen.')
            talosMarkNotificationsSeen(target)
            return daVedere() ? errore('The notifications are still marked as new.') : fatto(`Marked as seen: ${prima}.`)
        },
    }
}
