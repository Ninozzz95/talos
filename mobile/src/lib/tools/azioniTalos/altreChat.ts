import { talosStripPromptEnvelope } from '@/lib/chat/promptEnvelope'
import type { TalosFontiAzioni } from '@/lib/tools/azioniTalos/azioni'
import { nomePulito, sullaScheda } from '@/lib/tools/azioniTalos/scheda'

const TITOLI_SULLA_CARTA = 8
/** La forma che la richiesta di consenso accetta per il suo id (`toolAuthorizationCheckpoint`). */
const ID_DELLA_CARTA = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/u

async function impronta(ids: readonly string[]): Promise<string> {
    const byte = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([...ids].sort())))
    return `chats-${[...new Uint8Array(byte)].map((voce) => voce.toString(16).padStart(2, '0')).join('')}`
}

/** I messaggi trovati nelle conversazioni dell'elenco: temporanee e Codice restano fuori anche dalla ricerca. */
export async function trovatiNelleChat(fonti: TalosFontiAzioni, testo: string) {
    const titoli = new Map(fonti.chat().map((chat) => [chat.id, chat.titolo]))
    return (await fonti.cercaNeiMessaggi(testo)).flatMap((voce) => {
        const titolo = titoli.get(voce.chat)
        return titolo === undefined ? [] : [{ ...voce, titolo }]
    })
}

/**
 * Le ALTRE chat che questa chiamata aprirebbe, per la carta «altra chat» che i file hanno già. `null` = nessuna.
 *
 * ⛔ L'id dice esattamente quali chat: se fra il sì e l'esecuzione l'elenco cambia, il sì vecchio non vale più.
 */
export async function altreChatDi(
    fonti: TalosFontiAzioni, name: string, target: string | undefined, value: string | undefined,
): Promise<{ fileId: string, fileName: string } | null> {
    const inCorso = fonti.chatInCorso()
    const altre = new Map<string, string>()
    if (name === 'chat.show') {
        const chat = fonti.chat().find((voce) => voce.id === target)
        if (chat) altre.set(chat.id, chat.titolo)
    } else if (name === 'chat.search') {
        const cercato = nomePulito(talosStripPromptEnvelope(value ?? ''))
        if (cercato) for (const voce of await trovatiNelleChat(fonti, cercato)) altre.set(voce.chat, voce.titolo)
    }
    altre.delete(inCorso)
    if (!altre.size) return null
    const ids = [...altre.keys()]
    const titoli = [...altre.values()]
    const mostrati = titoli.slice(0, TITOLI_SULLA_CARTA).map((titolo) => sullaScheda(titolo, titoli.length > 1 ? 50 : 120)).join(', ')
    return {
        fileId: ids.length === 1 && ID_DELLA_CARTA.test(ids[0]!) ? ids[0]! : await impronta(ids),
        fileName: titoli.length > TITOLI_SULLA_CARTA ? `${mostrati} +${titoli.length - TITOLI_SULLA_CARTA}` : mostrati,
    }
}
