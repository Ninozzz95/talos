import { useTalosSpeech } from '@/composables/useTalosSpeech'
import { talosMessaggioMostrato, talosRuoloMostrato } from '@/lib/chat/testoMostrato'
import { fraseDellaScheda as t, mega, nomePulito } from '@/lib/tools/azioniTalos/scheda'
import { elenco, errore, fatto, gia, manca, riportaTesto, type TalosAiutiSecondo, type TalosGruppo } from '@/lib/tools/azioniTalos/secondo/comune'
import {
    talosDeletePersonalVoiceProfile, talosPersonalVoiceProfiles, talosPersonalVoiceStatus, talosRenamePersonalVoiceProfile, talosVoiceModelInstallManifest,
} from '@/services/personalVoice'
import { talosInstallPersonalVoiceModel } from '@/services/voiceModelInstall'
import { useSettingsStore } from '@/stores/settings'

/** Quanto si aspetta per sapere se è partito davvero: un no arriva subito, il resto dura minuti. */
const PARTENZA_MS = 1_500
let scaricaLaVoce = false

const dopo = (ms: number) => new Promise<null>((avanti) => { setTimeout(() => { avanti(null) }, ms) })

/** Rete a consumo adesso: rete mobile, o risparmio dati acceso. Se il sistema non lo dice, la frase generale basta. */
function aConsumo(): boolean {
    const linea = (navigator as Navigator & { connection?: { type?: string, saveData?: boolean } }).connection
    return linea?.type === 'cellular' || linea?.saveData === true
}

/** L'ultima risposta GIÀ data: quella che si sta scrivendo, che contiene questa chiamata, viene dopo l'ultima domanda. */
function ultimaRisposta({ prestito }: TalosAiutiSecondo) {
    const messaggi = prestito.controllore.chat.messages
    const domanda = messaggi.map(({ role }) => role).lastIndexOf('user')
    return messaggi.slice(0, Math.max(domanda, 0)).filter((messaggio) => talosRuoloMostrato(messaggio) === 'assistant' && talosMessaggioMostrato(messaggio).trim()).pop()
}

export const preparaVoce: TalosGruppo = async ({ name, target, testo }, aiuti) => {
    if (name === 'voice.list') return {
        frase: '',
        async esegui() {
            const voci = await talosPersonalVoiceProfiles()
            const scelta = useSettingsStore().state.voice.personal_profile_id
            return riportaTesto(elenco(`${voci.length} personal voices.`, voci.map((voce) =>
                `- «${nomePulito(voce.name)}» · id ${voce.id}${voce.id === scelta ? ' · selected' : ''}${voce.compatible ? '' : ' · must be recorded again'}`)), voci.length)
        },
    }
    if (name === 'voice.rename' || name === 'voice.delete') {
        const voce = target ? (await talosPersonalVoiceProfiles()).find(({ id }) => id === target) : undefined
        if (!voce) return manca(name, target, 'voice.list')
        const segno = JSON.stringify([voce.id, voce.name])
        const adesso = async () => (await talosPersonalVoiceProfiles()).find(({ id }) => id === voce.id)
        if (name === 'voice.delete') return {
            frase: t('eliminaVoce', { title: voce.name }),
            segno,
            async esegui() {
                await talosDeletePersonalVoiceProfile(voce.id)
                return await adesso() ? errore(`The voice ${voce.id} is still there.`) : fatto(`The voice ${voce.id} was deleted.`, { id: voce.id })
            },
        }
        if (!testo) return { no: 'value is the new name' }
        return {
            frase: t('rinominaVoce', { from: voce.name, to: testo }),
            segno,
            async esegui() {
                if (voce.name === testo) return gia(`The voice ${voce.id} already has that name.`)
                await talosRenamePersonalVoiceProfile(voce.id, testo)
                return (await adesso())?.name === testo ? fatto(`The voice ${voce.id} was renamed.`, { id: voce.id }) : errore(`The voice ${voce.id} was not renamed.`)
            },
        }
    }
    if (name === 'voice.download') {
        const { supported, installed } = await talosPersonalVoiceStatus()
        if (!supported) return { no: 'personal voices do not work on this device' }
        if (installed) return { no: 'the model for personal voices is already on the device' }
        if (scaricaLaVoce) return { no: 'the model for personal voices is already downloading: download.list shows it' }
        const { engineBuild, artifacts } = await talosVoiceModelInstallManifest()
        const byte = artifacts.flatMap(({ files }) => files).reduce((somma, file) => somma + file.bytes, 0)
        if (!byte) return { no: 'there is no model for personal voices to download in this version' }
        return {
            frase: t('scaricaVoce', { size: mega(byte) }) + (aConsumo() ? ` ${t('adessoAConsumo')}` : ''),
            segno: JSON.stringify([engineBuild, byte]),
            async esegui() {
                scaricaLaVoce = true
                const corsa = talosInstallPersonalVoiceModel()
                    .catch((error: unknown) => ({ ok: false as const, reason: error instanceof Error ? error.message : 'unknown error' }))
                    .finally(() => { scaricaLaVoce = false })
                const presto = await Promise.race([corsa, dopo(PARTENZA_MS)])
                if (presto && !presto.ok) return errore(`The model for personal voices was not downloaded: ${presto.reason}.`)
                return fatto(presto
                    ? 'The model for personal voices is on the device.'
                    : 'The download started and is not finished. download.list shows how far it is; TALOS must stay open to finish the installation.')
            },
        }
    }
    if (name === 'voice.stop') return {
        frase: '',
        async esegui() {
            const lettura = useTalosSpeech()
            if (lettura.speakingId.value === null) return gia('Nothing is being read aloud.')
            await lettura.stop('talos_action')
            return fatto('The reading stopped.')
        },
    }
    if (name !== 'voice.read') return null
    if (!aiuti.aSchermo()) return { no: 'the user is looking at another chat' }
    const risposta = ultimaRisposta(aiuti)
    if (!risposta) return { no: 'there is no earlier answer in this chat to read' }
    return {
        frase: t('leggiRisposta'),
        async esegui() {
            const lettura = useTalosSpeech()
            // ⛔ Lo stesso comando, su un messaggio che si sta già leggendo, lo ferma.
            if (lettura.speakingId.value === risposta.id) return gia('That answer is already being read aloud. voice.stop stops it.')
            const guasto = await Promise.race([
                lettura.toggle(risposta.id, talosMessaggioMostrato(risposta)).then(() => null, (error: unknown) => error instanceof Error ? error.message : 'unknown error'),
                dopo(PARTENZA_MS),
            ])
            return guasto === null && lettura.speakingId.value === risposta.id
                ? fatto('The last answer is being read aloud. voice.stop stops it.')
                : errore(`The reading did not start${guasto ? `: ${guasto}` : ', or it ended at once'}. The voice is chosen in settings.voice.`)
        },
    }
}
