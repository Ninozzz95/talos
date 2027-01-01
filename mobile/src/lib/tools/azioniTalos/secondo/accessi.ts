import { fraseDellaScheda as t } from '@/lib/tools/azioniTalos/scheda'
import { errore, fatto, type TalosGruppo } from '@/lib/tools/azioniTalos/secondo/comune'
import { talosEsciDaChatgpt } from '@/services/accessoUscita'
import { talosChatgpt } from '@/services/chatgptAccesso'
import { talosConsumiChatgpt } from '@/services/chatgptConsumi'
import { useLauncherIconController } from '@/services/launcherIcon'
import { talosCancelOpenRouterLogin } from '@/services/openRouterLogin'

export const preparaAccessi: TalosGruppo = async ({ name }) => {
    if (name === 'chatgpt.status') return {
        frase: '',
        async esegui() {
            // ⛔ Solo questi tre fatti: indirizzo, scadenze e gettoni non escono mai.
            const { collegato, pianoAbilitato, accessoInCorso } = await talosChatgpt().stato()
            return fatto([
                collegato ? 'ChatGPT is connected.' : 'ChatGPT is not connected.',
                ...(collegato && pianoAbilitato === false ? ['The plan of this account does not allow using it here.'] : []),
                ...(accessoInCorso ? ['A sign-in is waiting for the user to finish it.'] : []),
            ].join(' '))
        },
    }
    if (name === 'chatgpt.cancel_sign_in') {
        if (!(await talosChatgpt().stato()).accessoInCorso) return { no: 'no ChatGPT sign-in is waiting' }
        return {
            frase: t('annullaAccessoChatgpt'),
            async esegui() {
                await talosChatgpt().annulla()
                return (await talosChatgpt().stato()).accessoInCorso ? errore('The sign-in is still waiting.') : fatto('The ChatGPT sign-in was cancelled.')
            },
        }
    }
    if (name === 'chatgpt.sign_out') {
        const { collegato, email } = await talosChatgpt().stato()
        if (!collegato) return { no: 'ChatGPT is not connected' }
        return {
            frase: t('esciChatgpt'),
            // L'indirizzo serve solo al confronto fra la carta e l'esecuzione: non esce né sulla carta né verso il modello.
            segno: JSON.stringify(email),
            async esegui() {
                const { revocaConfermata } = await talosEsciDaChatgpt(talosChatgpt(), talosConsumiChatgpt())
                if ((await talosChatgpt().stato()).collegato) return errore('ChatGPT is still connected.')
                return fatto(revocaConfermata
                    ? 'ChatGPT was disconnected.'
                    : 'ChatGPT was disconnected on this device. OpenAI did not confirm: the user can also remove TALOS from their OpenAI account.')
            },
        }
    }
    if (name === 'openrouter.cancel_sign_in') return {
        frase: t('annullaAccessoOpenrouter'),
        async esegui() {
            // Il servizio non dice se ce n'era uno: non si racconta di più.
            await talosCancelOpenRouterLogin()
            return fatto('No OpenRouter sign-in is waiting any more.')
        },
    }
    if (name !== 'icon.later' && name !== 'icon.keep') return null
    const icona = useLauncherIconController()
    if (!icona.state.pending) return { no: 'there is no icon change to decide' }
    return {
        frase: t(name === 'icon.later' ? 'iconaDopo' : 'iconaTieni'),
        async esegui() {
            if (name === 'icon.keep') icona.dismiss()
            else icona.later()
            return fatto(name === 'icon.keep' ? 'The app icon stays as it is.' : 'The app icon changes when the user leaves TALOS.')
        },
    }
}
