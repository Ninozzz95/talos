import { talosTTesto } from '@/i18n'
import { talosSerializeSchedule } from '@/lib/tasks/schedule'
import { fraseDellaScheda as t, nomePulito, quandoSullaScheda, sullaScheda } from '@/lib/tools/azioniTalos/scheda'
import { elenco, errore, fatto, manca, riportaTesto, type TalosAiutiSecondo, type TalosGruppo, type TalosPreparata } from '@/lib/tools/azioniTalos/secondo/comune'
import { talosWriteOriginFor } from '@/lib/tools/chainStore'
import { talosAutonomousTasksAreSupported, talosCancelAutonomousTask, talosScheduledAutonomousTasks } from '@/services/taskRuns'
import { talosTaskReadiness, type TalosTaskRefusal } from '@/services/taskSchedules'

/** Il compito sta INTERO sulla carta: la persona dice sì a tutto ciò che partirà senza di lei. */
const COMPITO_MASSIMO = 280
const TITOLO = 60
/** Con un nome più lungo la carta (512 caratteri) taglierebbe il compito. */
const NOME_MODELLO = 40
const VALORE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})\s*\|\s*(.+)$/u
/** Il modello non si dà permessi e non spegne il blocco: dice alla persona che cosa manca e apre il punto giusto. */
const PERCHE_NO: Readonly<Record<TalosTaskRefusal, string>> = {
    locked: 'the app lock is on, so nothing can start while the user is away. Only the user can turn it off: you can open settings.account',
    notifications: 'notifications are off for TALOS, so the user would never see the result. Only the user can allow them: you can open settings.privacy',
    model: 'a task that starts on its own needs a model on this device, and none is ready. You can open settings.models',
    unsupported: 'tasks cannot start on their own on this device',
    past: 'that time has already passed',
    refused: 'Android refused it',
}

/** Per il modello: l'ora che vede la persona, col fuso. In UTC direbbe «alle 7» di una partenza delle 8. */
function oraLocale(millis: number): string {
    const d = new Date(millis)
    const due = (numero: number) => String(numero).padStart(2, '0')
    return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())} ${due(d.getHours())}:${due(d.getMinutes())} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`
}

export const preparaAttivita: TalosGruppo = async ({ name, target, testo }, aiuti) => {
    if (!['task.scheduled', 'task.schedule', 'task.unschedule'].includes(name)) return null
    if (!talosAutonomousTasksAreSupported()) return { no: PERCHE_NO.unsupported }
    if (name === 'task.scheduled') return {
        frase: '',
        async esegui() {
            const voci = await talosScheduledAutonomousTasks()
            return riportaTesto(elenco(`${voci.length} tasks will start on their own.`, voci.map((voce) =>
                `- «${nomePulito(voce.title)}» · id ${voce.id} · starts ${oraLocale(voce.nextRunAtMillis)}`)), voci.length)
        },
    }
    if (name === 'task.schedule') return pianifica(target, testo, aiuti)

    const voce = target ? (await talosScheduledAutonomousTasks()).find(({ id }) => id === target) : undefined
    if (!voce) {
        return target ? { no: `no task with the id «${target.slice(0, 80)}» is waiting to start: it may have already started, or been cancelled. task.scheduled lists the ones still waiting` }
            : manca(name, target, 'task.scheduled')
    }
    return {
        frase: t('annullaPianificata', { title: voce.title, when: quandoSullaScheda(new Date(voce.nextRunAtMillis).toISOString()) }),
        segno: JSON.stringify([voce.id, voce.title, voce.nextRunAtMillis]),
        async esegui() {
            // La stessa strada della schermata: disdice e corregge la riga insieme. Senza riga resta solo il lavoro di Android.
            const { tasks } = aiuti.prestito.controllore
            if ((await tasks.list()).some(({ id }) => id === voce.id)) await tasks.update(voce.id, { schedule_json: null })
            else if (!(await talosCancelAutonomousTask(voce.id))) return errore('Not cancelled: it may still start. Try again.')
            if ((await talosScheduledAutonomousTasks()).some(({ id }) => id === voce.id)) return errore('Not cancelled: it will still start.')
            return fatto(`The task ${voce.id} will not start on its own any more.`, { id: voce.id })
        },
    }
}

async function pianifica(target: string | undefined, testo: string, aiuti: TalosAiutiSecondo): Promise<TalosPreparata> {
    const pezzi = VALORE.exec(testo)
    if (!pezzi) return { no: 'task.schedule needs value: "YYYY-MM-DD HH:MM | what to do", in the time of this device' }
    const [, anno, mese, giorno, ora, minuto, compito] = pezzi as unknown as [string, string, string, string, string, string, string]
    const quando = new Date(Number(anno), Number(mese) - 1, Number(giorno), Number(ora), Number(minuto))
    // Un 31 febbraio, o un'ora che il cambio di ora legale salta, diventerebbe un altro momento senza dirlo.
    if (quando.getMonth() !== Number(mese) - 1 || quando.getDate() !== Number(giorno) || quando.getHours() !== Number(ora) || quando.getMinutes() !== Number(minuto)) return { no: 'that date or time does not exist' }
    if (quando.getTime() <= Date.now()) return { no: 'that time has already passed' }
    if ([...compito].length > COMPITO_MASSIMO) return { no: `the task must be at most ${COMPITO_MASSIMO} characters, so the user can read all of it on the card` }
    const modelli = await aiuti.modelli()
    const modello = target ? modelli.find(({ id }) => id === target) : modelli.find(({ inUso }) => inUso) ?? (modelli.length === 1 ? modelli[0] : undefined)
    const { reason } = await talosTaskReadiness(modello?.path)
    if (reason && (reason !== 'model' || !modelli.length || modello)) return { no: PERCHE_NO[reason] }
    if (!modello) return { no: 'task.schedule needs target: the id of a downloaded model, from model.list' }

    return {
        frase: talosTTesto('azioniTalos.pianifica', {
            when: quandoSullaScheda(quando.toISOString()), model: sullaScheda(modello.nome, NOME_MODELLO), task: sullaScheda(compito, COMPITO_MASSIMO),
        }),
        segno: modello.path,
        async esegui() {
            const { controllore, deposito, sessione } = aiuti.prestito
            const title = [...compito].slice(0, TITOLO).join('')
            // `content_origin` lo accetta la facciata (`stationFacades.ts`); il tipo del controllore non lo elenca ancora.
            const nuova = {
                title, description: null, run_id: null, priority: 'normal' as const, instruction: compito,
                schedule_json: talosSerializeSchedule({ kind: 'once', date: `${anno}-${mese}-${giorno}`, at: `${ora}:${minuto}`, model: modello.path }),
                content_origin: await talosWriteOriginFor(sessione, deposito),
            }
            try {
                // ⛔ La facciata arma Android e scrive la riga insieme: se Android rifiuta, non resta niente che prometta una partenza.
                const riga = await controllore.tasks.create(nuova)
                const parte = oraLocale(quando.getTime())
                return fatto(`Scheduled once for ${parte}, with ${modello.id}. At that time the model on the device gets only this instruction: no web, no tools. Android decides the exact minute. Cancel it with task.unschedule.`, { id: riga.id, startsAt: parte })
            } catch (causa) {
                const motivo = (causa as { reason?: TalosTaskRefusal } | null)?.reason
                if (!motivo || !(motivo in PERCHE_NO)) throw causa
                return errore(`Not scheduled: ${PERCHE_NO[motivo]}.`)
            }
        },
    }
}
