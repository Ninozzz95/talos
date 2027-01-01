import { z } from 'zod'
import { talosT } from '@/i18n'
import { preparaAltra, riportaTesto, type TalosPreparata } from '@/lib/tools/azioniTalos/altreAzioni'
import {
    TALOS_AZIONI,
    TALOS_BERSAGLI,
    TALOS_IMPOSTAZIONI,
    TALOS_LUOGHI,
    talosAzione,
    talosLuogo,
    type TalosASchermo,
    type TalosFontiAzioni,
    type TalosImpostazione,
    type TalosImpostazioneId,
} from '@/lib/tools/azioniTalos/azioni'
import type { TalosPrestitoDellaChat } from '@/lib/tools/azioniTalos/fonti'
import { altreChatDi } from '@/lib/tools/azioniTalos/altreChat'
import { fraseDellaScheda, mega, nomePulito, quandoSullaScheda, valoreSullaScheda } from '@/lib/tools/azioniTalos/scheda'
import { talosStripPromptEnvelope } from '@/lib/chat/promptEnvelope'
import { talosWithTimeout } from '@/lib/talosDeviceLog'
import { defineTalosTool, type TalosToolDefinition, type TalosToolResult } from '@/lib/tools/registry'

const INGRESSO = z.object({
    op: z.enum(['search', 'run', 'open']),
    name: z.string().min(1).max(200).describe('search: a few words. run: an action. open: a screen.'),
    target: z.string().max(400).optional().describe('Id the action works on.'),
    value: z.string().max(400).optional().describe('New title or setting value.'),
})
type Ingresso = z.infer<typeof INGRESSO>

const VOCI_PER_RICERCA = 8
const VALORI_IN_ELENCO = 40
const CHAT_IN_ELENCO = 50
/** Sotto i 5 s che l'esecutore concede alla carta: meglio una carta senza il conto che nessuna carta. */
const ATTESA_DEL_CONTO_MS = 3_000

const eImpostazione = (nome: string): nome is TalosImpostazioneId => Object.hasOwn(TALOS_IMPOSTAZIONI, nome)
const chiedeOgniVolta = (nome: string) => {
    const azione = talosAzione(nome)
    return azione?.elimina === true || azione?.chiedeSempre === true
}
const errore = (content: string, code: string): TalosToolResult => ({ ok: false, content, code })
const parole = (testo: string) => testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((parola) => parola.length > 1)

/** AAAA-MM-GG nell'ora del dispositivo: «di ieri» è ieri per la persona, non per Greenwich. */
const giorno = (data: Date) => data.toLocaleDateString('sv-SE')

const NON_ESISTE = (nome: string) => `there is no action «${nome}» in TALOS. Use op "search" with a few words`

const CONTINUA_QUI = 'This answer goes on in the conversation it started from.'

/** «Fatto» solo per ciò che la persona vede adesso: sotto il PIN lo vedrà dopo, e da una chat temporanea può non essersi mossa. */
function aSchermo(esito: TalosASchermo | 'rimasta', visto: string, mancato: string): TalosToolResult {
    if (esito === 'visibile') return { ok: true, content: visto }
    if (esito === 'dopo-sblocco') return { ok: true, content: `${visto} TALOS is locked with its PIN right now: tell the user it is seen only after unlocking.` }
    if (esito === 'rimasta') return errore('Not done: the user is in a temporary chat, which is lost when they leave it, and they did not leave it. Nothing changed. Do not try again unless they ask.', 'TALOS_ACTION_CANCELLED')
    return errore(mancato, 'TALOS_ACTION_NOT_SHOWN')
}

/** Il valore come lo vuole l'app, o perché non va: lo stesso conto per la conferma, la scheda e l'esecuzione. */
function valoreAmmesso(id: TalosImpostazioneId, voce: TalosImpostazione, value: string | undefined): { readonly no: string } | { readonly valore: string } {
    const ammessi = voce.valori()
    const chiesto = (value ?? '').trim()
    if ('min' in ammessi) {
        const numero = Number(chiesto)
        if (!chiesto || !Number.isFinite(numero) || numero < ammessi.min || numero > ammessi.max) {
            return { no: `${id} needs a number from ${ammessi.min} to ${ammessi.max}` }
        }
        return { valore: String(ammessi.intero ? Math.round(numero) : numero) }
    }
    const trovato = ammessi.find((ammesso) => ammesso === chiesto) ?? ammessi.find((ammesso) => ammesso.toLowerCase() === chiesto.toLowerCase())
    if (!trovato) {
        return { no: `${id} accepts one of: ${ammessi.slice(0, VALORI_IN_ELENCO).join(', ') || 'nothing right now'}${ammessi.length > VALORI_IN_ELENCO ? ', …; search it with a part of the name to see more' : ''}` }
    }
    return { valore: trovato }
}

async function preparaImpostazione(fonti: TalosFontiAzioni, id: TalosImpostazioneId, value: string | undefined): Promise<TalosPreparata> {
    const voce = fonti.impostazione(id)
    await voce.prepara?.()
    const ammesso = valoreAmmesso(id, voce, value)
    if ('no' in ammesso) return ammesso
    const { valore } = ammesso
    const ammessi = voce.valori()
    const prima = voce.leggi()
    return {
        frase: voce.frase?.(valore) ?? fraseDellaScheda('imposta', { name: talosT(`azioniTalos.nomi.${id.slice(4)}`), from: valoreSullaScheda(prima), to: valoreSullaScheda(valore) }),
        async esegui() {
            if (prima === valore) return { ok: true, content: `${id} is already ${valore}. Nothing changed.`, senzaEffetto: true }
            await voce.scrivi(valore)
            // ⛔ Gli store scartano in silenzio ciò che non accettano: conta solo ciò che si rilegge.
            const dopo = voce.leggi()
            if (dopo !== valore && !(dopo !== null && 'min' in ammessi && Math.abs(Number(dopo) - Number(valore)) < 0.5 && Number(dopo) !== Number(prima))) {
                return errore(`Not changed: ${id} is still ${dopo ?? 'unset'}. The app did not accept ${valore}.`, 'TALOS_ACTION_NOT_APPLIED')
            }
            return { ok: true, content: `${id} is now ${dopo} (it was ${prima ?? 'unset'}; to undo, set it back).`, evidence: { id, before: prima, after: dopo } }
        },
    }
}

/** L'esito cita il titolo di un'altra chat, di una sessione Codice o di un artefatto. Il titolo di questa chat è già qui. */
function nominaTestoAltrui({ name, target }: Ingresso, inCorso: string): boolean {
    const bersaglio = eImpostazione(name) ? undefined : talosAzione(name)?.bersaglio
    return bersaglio === 'codice' || bersaglio === 'artefatto' || (bersaglio === 'chat' && target !== undefined && target !== inCorso)
}

/**
 * Che cosa c'era quando è uscita la carta. ⛔ Un sì vale solo per la cosa che la carta nominava: se fra la carta e
 * l'esecuzione è cambiata, si rifiuta e si chiede di nuovo. Senza carta (accesso completo) non c'è niente da confrontare.
 */
const segni = new Map<string, string>()
const SEGNI_TENUTI = 50
/** Legato alla chiamata e non solo all'azione: due richieste uguali nello stesso giro hanno due carte, e ognuna vale per sé. */
const chiaveDelSegno = (sessione: string, { name, target, value }: Ingresso, chiamata?: string) => JSON.stringify([sessione, chiamata ?? '', name, target, value])

/** Prepara senza toccare niente: la usano la premessa, la scheda e l'esecuzione, così dicono la stessa cosa. */
async function prepara(fonti: TalosFontiAzioni, { name, target, value }: Ingresso, consentita?: string): Promise<TalosPreparata> {
    if (eImpostazione(name)) return preparaImpostazione(fonti, name, value)
    const azione = talosAzione(name)
    if (!azione) return { no: NON_ESISTE(name) }
    const altra = await preparaAltra(fonti, name, target, value, consentita)
    if (altra) return altra
    const inCorso = fonti.chatInCorso()

    if (azione.bersaglio === 'chat') {
        const id = target === undefined && !azione.elimina ? inCorso : target
        const chat = fonti.chat().find((voce) => voce.id === id)
        if (!chat) return { no: id ? `there is no conversation with the id «${id}». Take the id from chat.list` : `${name} needs target: the id from chat.list` }
        const frase = (chiave: string, altro: Record<string, string> = {}) => fraseDellaScheda(chiave, { title: chat.titolo, ...altro })
        switch (name) {
            case 'chat.show': return {
                frase: frase('mostraChat'),
                async esegui() {
                    if (chat.id !== inCorso && (await altreChatDi(fonti, name, target, value))?.fileId !== consentita) {
                        return errore('Not shown: the user has not allowed opening another conversation for this request.', 'TALOS_ACTION_NOT_POSSIBLE')
                    }
                    return aSchermo(await fonti.mostraChat(chat.id), `«${chat.titolo}» is on the screen. ${CONTINUA_QUI}`, `«${chat.titolo}» could not be shown on the screen.`)
                },
            }
            case 'chat.rename': {
                const titolo = nomePulito(talosStripPromptEnvelope(value ?? ''))
                if (!titolo) return { no: 'chat.rename needs value: the new title' }
                return {
                    frase: frase('rinominaChat', { to: titolo }),
                    async esegui() {
                        await fonti.rinomina(chat.id, titolo)
                        const dopo = fonti.chat().find((voce) => voce.id === chat.id)?.titolo
                        return dopo === undefined || dopo === chat.titolo && dopo !== titolo
                            ? errore('The title did not change.', 'TALOS_ACTION_NOT_APPLIED')
                            : { ok: true, content: `Renamed «${chat.titolo}» to «${dopo}».`, evidence: { id: chat.id, before: chat.titolo, after: dopo } }
                    },
                }
            }
            case 'chat.archive':
            case 'chat.unarchive': {
                const archivia = name === 'chat.archive'
                return {
                    frase: frase(archivia ? 'archiviaChat' : 'ripristinaChat'),
                    async esegui() {
                        if (chat.archiviata === archivia) return { ok: true, content: `«${chat.titolo}» was already ${archivia ? 'archived' : 'in the list'}.`, senzaEffetto: true }
                        await fonti.archivia(chat.id, archivia)
                        return fonti.chat().find((voce) => voce.id === chat.id)?.archiviata === archivia
                            ? { ok: true, content: `«${chat.titolo}» is ${archivia ? 'archived. Undo with chat.unarchive' : 'back in the list'}.`, evidence: { id: chat.id } }
                            : errore('Nothing changed.', 'TALOS_ACTION_NOT_APPLIED')
                    },
                }
            }
            case 'chat.delete':
                if (chat.id === inCorso) {
                    return { no: 'this is the conversation we are in, and it cannot delete itself while it is answering. Tell the user to delete it from the conversations list after this answer, or offer to open that list' }
                }
                return {
                    // Titolo, quanto è lunga e quando si è usata: ciò che serve a riconoscerla prima di perderla.
                    async frase() {
                        // Il conto è un di più: se manca, la carta lo dice e la persona può eliminare lo stesso.
                        const misura = await talosWithTimeout(fonti.misuraChat(chat.id), ATTESA_DEL_CONTO_MS, 'TALOS_CHAT_MEASURE').catch(() => null)
                        return misura
                            ? frase('eliminaChat', { count: String(misura.messaggi), when: quandoSullaScheda(misura.ultimo) })
                            : frase('eliminaChatSenzaConto')
                    },
                    async esegui() {
                        await fonti.elimina(chat.id)
                        return fonti.chat().some((voce) => voce.id === chat.id)
                            ? errore(`«${chat.titolo}» is still there.`, 'TALOS_ACTION_NOT_APPLIED')
                            : { ok: true, content: `Deleted «${chat.titolo}» for good. Its files are still in the Library.`, evidence: { id: chat.id, title: chat.titolo } }
                    },
                }
            case 'chat.export': return {
                frase: frase('esportaChat'),
                async esegui() {
                    const esito = await fonti.esporta(chat.id)
                    if (esito === 'annullato') return errore('The user closed the share sheet: nothing was exported.', 'TALOS_ACTION_CANCELLED')
                    return { ok: true, content: esito === 'shared' ? `«${chat.titolo}» was handed to the share sheet as a Markdown file.` : `«${chat.titolo}» was downloaded as a Markdown file.` }
                },
            }
        }
    }

    switch (name) {
        case 'chat.list': return {
            frase: '',
            async esegui() {
                const cercate = parole(value ?? '')
                const tutte = fonti.chat().filter((chat) => cercate.every((parola) => parole(chat.titolo).some((pezzo) => pezzo.includes(parola))))
                const righe = tutte.slice(0, CHAT_IN_ELENCO).map((chat) => `- «${chat.titolo}» · id ${chat.id} · ${giorno(new Date(chat.aggiornata))}${chat.archiviata ? ' · archived' : ''}${chat.id === inCorso ? ' · this conversation' : ''}`)
                return riportaTesto({ ok: true, content: [`${tutte.length} conversations${tutte.length > righe.length ? `, first ${righe.length} shown` : ''}. Today is ${giorno(new Date())}.`, ...righe].join('\n') }, righe.length)
            },
        }
        case 'chat.new': return {
            frase: talosT('azioniTalos.nuovaChat'),
            esegui: async () => aSchermo(await fonti.nuovaChat(), `A new conversation is on the screen. ${CONTINUA_QUI}`, 'The new conversation was created but could not be shown.'),
        }
        case 'chat.compact': return {
            frase: talosT('azioniTalos.compatta'),
            async esegui() {
                fonti.compattaDopo(inCorso)
                return { ok: true, content: 'Not done yet: the context is shortened as soon as this answer ends. TALOS shows the result in the conversation.' }
            },
        }
        case 'model.list': return {
            frase: '',
            async esegui() {
                const { modelli, illeggibili } = await fonti.modelli()
                return {
                    ok: true,
                    content: [
                        `${modelli.length} downloaded models.${illeggibili ? ` ${illeggibili} folders could not be read, so the list may be incomplete.` : ''}`,
                        ...modelli.map((modello) => `- ${modello.nome} · ${mega(modello.bytes)} · id ${modello.id}${modello.inUso ? ' · answering now' : ''}`),
                    ].join('\n'),
                }
            },
        }
        case 'model.delete': {
            const modello = (await fonti.modelli()).modelli.find((voce) => voce.id === target)
            if (!modello) return { no: target ? `there is no downloaded model with the id «${target}». Take the id from model.list` : 'model.delete needs target: the id from model.list' }
            if (modello.inUso) return { no: `${modello.nome} is the model answering now. Choose another model first, then ask again` }
            return {
                frase: fraseDellaScheda('eliminaModello', { title: modello.nome, size: mega(modello.bytes) }),
                esegui: async () => await fonti.eliminaModello(modello.id)
                    ? { ok: true, content: `Deleted ${modello.nome}: ${mega(modello.bytes)} freed.`, evidence: { id: modello.id } }
                    : { ok: true, content: `${modello.nome} was already gone.`, senzaEffetto: true },
            }
        }
        case 'updates.check': return {
            frase: '',
            async esegui() {
                const { esito, installata, nuova } = await fonti.aggiornamenti()
                if (esito === 'trovata') return { ok: true, content: `A newer TALOS is available: ${nuova ?? 'version unknown'} (installed ${installata}). Installing is up to the user: open settings.updates.` }
                if (esito === 'aggiornata') return { ok: true, content: `TALOS is up to date (${installata}).` }
                return errore(esito === 'rifiutata' ? 'The update server refused the check. Try again later.' : esito === 'irraggiungibile' ? 'The update server could not be reached. Check the connection.' : 'Updates cannot be checked on this device.', 'TALOS_ACTION_UPDATES_UNKNOWN')
            },
        }
        case 'diagnosis.read': return {
            frase: '',
            async esegui() {
                const righe = await fonti.diagnosi()
                const guasti = righe.filter((riga) => !riga.ok)
                return {
                    ok: true,
                    content: [
                        `${righe.length} checks, ${guasti.length} with a problem.`,
                        ...[...guasti, ...righe.filter((riga) => riga.ok)].map((riga) => `- ${riga.ok ? 'ok' : 'PROBLEM'} · ${riga.nome}: ${riga.valore.slice(0, 200)}`),
                    ].join('\n'),
                }
            },
        }
        default: return { no: NON_ESISTE(name) }
    }
}

async function descriviImpostazione(fonti: TalosFontiAzioni, id: TalosImpostazioneId, cercate: readonly string[]): Promise<string> {
    const voce = fonti.impostazione(id)
    await voce.prepara?.()
    const ammessi = voce.valori()
    let valori: string
    if ('min' in ammessi) valori = `${ammessi.min} to ${ammessi.max}`
    else {
        // Con molti modelli si mostrano prima quelli nominati nella ricerca.
        const nominati = ammessi.filter((ammesso) => cercate.some((parola) => ammesso.toLowerCase().includes(parola)))
        const lista = ammessi.length > VALORI_IN_ELENCO && nominati.length ? nominati : ammessi
        valori = `${lista.slice(0, VALORI_IN_ELENCO).join(', ')}${ammessi.length > Math.min(lista.length, VALORI_IN_ELENCO) ? `, … (${ammessi.length} in all)` : ''}`
    }
    return `- run ${id}: ${TALOS_IMPOSTAZIONI[id].descrizione}. Now ${voce.leggi() ?? 'unset'}. value: ${valori}`
}

async function cerca(fonti: TalosFontiAzioni, testo: string): Promise<string> {
    const cercate = parole(testo)
    const voci: { peso: number, riga: () => string | Promise<string> }[] = []
    const aggiungi = (id: string, descrizione: string, altre: string, riga: () => string | Promise<string>) => {
        const proprie = parole(`${id} ${descrizione} ${altre}`)
        const peso = id === testo.trim() ? 100 : cercate.filter((parola) => proprie.some((propria) => propria.startsWith(parola) || (propria.length > 3 && parola.startsWith(propria)))).length
        voci.push({ peso, riga })
    }
    for (const [id, voce] of Object.entries(TALOS_AZIONI)) {
        const nota = talosAzione(id)!
        aggiungi(id, voce.descrizione, voce.parole, () => `- run ${id}: ${voce.descrizione}${nota.bersaglio ? ` target: id from ${TALOS_BERSAGLI[nota.bersaglio]}${nota.bersaglio === 'chat' && !nota.elimina ? ', or leave it out for this conversation' : ''}.` : ''}`)
    }
    for (const id of Object.keys(TALOS_IMPOSTAZIONI) as TalosImpostazioneId[]) {
        const voce = TALOS_IMPOSTAZIONI[id]
        aggiungi(id, voce.descrizione, voce.parole, () => descriviImpostazione(fonti, id, cercate))
    }
    for (const [id, voce] of Object.entries(TALOS_LUOGHI)) aggiungi(id, voce.descrizione, voce.parole, () => `- open ${id}: ${voce.descrizione}`)
    const trovate = voci.filter((voce) => voce.peso > 0).sort((a, b) => b.peso - a.peso).slice(0, VOCI_PER_RICERCA)
    if (trovate.length) return (await Promise.all(trovate.map((voce) => voce.riga()))).join('\n')
    return [
        'Nothing matches. All of it:',
        `run: ${[...Object.keys(TALOS_AZIONI), ...Object.keys(TALOS_IMPOSTAZIONI)].join(', ')}`,
        `open: ${Object.keys(TALOS_LUOGHI).join(', ')}`,
    ].join('\n')
}

/** Le fonti si caricano da qui, non dal controllore: il loro elenco di file resta fuori dal pezzo d'avvio. */
export const createTalosAzioniDellaChat = (presta: () => TalosPrestitoDellaChat) =>
    createTalosAzioniTools(async () => (await import('@/lib/tools/azioniTalos/fonti')).creaFontiAzioni(presta()))

/**
 * UN attrezzo e non due: `talos_settings` avrebbe portato un secondo guscio (nome, descrizione, schema, interruttore) per la
 * stessa forma «nome + valore». Le preferenze sono azioni `set.*`, e i dettagli arrivano solo quando si cerca.
 */
export function createTalosAzioniTools(carica: () => Promise<TalosFontiAzioni>): TalosToolDefinition<never>[] {
    const preparata = async (input: Ingresso, consentita?: string) => prepara(await carica(), input, consentita)
    return [
        defineTalosTool({
            name: 'talos_action',
            title: 'Act inside TALOS',
            description: 'Do in TALOS itself what the user would tap: manage conversations and downloaded models, change appearance, model and other preferences, check updates or health, open a TALOS screen. Search first for exact names. Keys, permissions, privacy and pairing can only be opened. Not for other apps.',
            action: 'read',
            input: INGRESSO,
            // Cercare, leggere e aprire una schermata non cambiano niente; il resto passa dal permesso di scrittura.
            azioniDellaChiamata: (input) => input.op === 'run' && (talosAzione(input.name)?.scrive || !talosAzione(input.name)) ? ['write'] : [],
            // Una eliminazione chiede sempre; una preferenza solo se lo dice lei (un modello di un altro fornitore).
            async confermaOgniVoltaSe({ op, name, value }) {
                if (op !== 'run') return false
                if (!eImpostazione(name)) return chiedeOgniVolta(name)
                const voce = (await carica()).impostazione(name)
                const ammesso = valoreAmmesso(name, voce, value)
                return 'valore' in ammesso && voce.confermaSempre?.(ammesso.valore) === true
            },
            async premesse(input) {
                if (input.op === 'open' && !talosLuogo(input.name)) {
                    return { stato: 'assente', perche: `there is no TALOS screen «${input.name}». Screens: ${Object.keys(TALOS_LUOGHI).join(', ')}`, copertura: 'completa' }
                }
                if (input.op !== 'run') return { stato: 'presente' }
                const pronta = await preparata(input)
                return 'no' in pronta ? { stato: 'assente', perche: pronta.no, copertura: 'completa' } : { stato: 'presente' }
            },
            async perLaScheda(input, context) {
                if (input.op !== 'run') return null
                const fonti = await carica()
                const pronta = await prepara(fonti, input)
                if ('no' in pronta) return null
                if (pronta.segno !== undefined) {
                    if (segni.size >= SEGNI_TENUTI) segni.delete(segni.keys().next().value!)
                    segni.set(chiaveDelSegno(fonti.chatInCorso(), input, context?.callId), pronta.segno)
                }
                const frase = typeof pronta.frase === 'function' ? await pronta.frase() : pronta.frase
                return frase ? { azione: frase.slice(0, 512) } : null
            },
            schedaObbligatoriaSe: ({ op, name }) => op === 'run' && (chiedeOgniVolta(name) || name === 'set.model' || name === 'set.code_model'),
            // I messaggi di un'altra chat valgono quanto i suoi file: la stessa carta, lo stesso sì per una volta sola.
            altraChat: async (input) => input.op === 'run' ? altreChatDi(await carica(), input.name, input.target, input.value) : null,
            async run(input, context) {
                try {
                    if (input.op === 'search') return { ok: true, content: await cerca(await carica(), input.name) }
                    if (input.op === 'open') {
                        const luogo = talosLuogo(input.name)
                        if (!luogo) return errore(`Not opened: there is no TALOS screen «${input.name}».`, 'TALOS_ACTION_UNKNOWN')
                        return aSchermo(await (await carica()).apri(luogo),
                            `The screen is open: ${luogo.descrizione}. Nothing was changed there: the user decides.`,
                            'Not opened: the screen did not appear. TALOS may be in the background; ask the user to come back and try again.')
                    }
                    const fonti = await carica()
                    const altrui = nominaTestoAltrui(input, fonti.chatInCorso())
                    const pronta = await prepara(fonti, input, context?.altraChatConsentita)
                    const chiave = chiaveDelSegno(fonti.chatInCorso(), input, context?.callId)
                    const visto = segni.get(chiave)
                    segni.delete(chiave)
                    if ('no' in pronta) return errore(`Not done: ${pronta.no}.`, 'TALOS_ACTION_NOT_POSSIBLE')
                    if (visto !== undefined && visto !== pronta.segno) {
                        return errore('Not done: it changed after the user saw the card, so nothing was touched. Read it again and ask again.', 'TALOS_ACTION_NOT_POSSIBLE')
                    }
                    return riportaTesto(await pronta.esegui(), altrui ? 1 : 0)
                } catch (causa) {
                    return errore(`Not done: ${causa instanceof Error && causa.message ? causa.message.slice(0, 300) : 'TALOS reported an error'}.`, 'TALOS_ACTION_FAILED')
                }
            },
        }) as unknown as TalosToolDefinition<never>,
    ]
}
