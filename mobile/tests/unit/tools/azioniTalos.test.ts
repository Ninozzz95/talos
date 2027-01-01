import { beforeEach, describe, expect, it, vi } from 'vitest'
import { executeTalosTool, type TalosToolConsentRequest, type TalosToolExecutionDeps } from '@/lib/tools/executor'
import { createTalosAzioniTools } from '@/lib/tools/azioniTalos/attrezzi'
import {
    TALOS_AZIONI, TALOS_IMPOSTAZIONI, TALOS_LUOGHI, type TalosASchermo, type TalosFontiAzioni, type TalosPostoCodice, type TalosScaricamentoVista,
} from '@/lib/tools/azioniTalos/azioni'
import { talosToolCallActions, talosToolsForLocalEngine, type TalosToolDefinition } from '@/lib/tools/registry'
import { TALOS_EMPTY_CHAIN, type TalosToolChainState } from '@/lib/tools/security'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

vi.mock('@/i18n', async (originale) => {
    const { TALOS_EN_MESSAGES: testi } = await import('@/i18n/locales/en')
    const talosT = (chiave: string, valori: Record<string, string> = {}) => {
        const frase = chiave.split('.').reduce<unknown>((nodo, pezzo) => (nodo as Record<string, unknown> | undefined)?.[pezzo], testi)
        return typeof frase === 'string' ? frase.replace(/\{(\w+)\}/gu, (_, nome: string) => valori[nome] ?? '') : `MANCA ${chiave}`
    }
    return { ...await originale<typeof import('@/i18n')>(), talosT, talosTTesto: talosT }
})

const QUI = 'chat-qui'
const TEMI = ['forge', 'ocean']

let chat: { id: string, titolo: string, archiviata: boolean, aggiornata: string }[]
let tema: string
let sordo: boolean
let siApre: TalosASchermo | 'rimasta'
let scaricamento: TalosScaricamentoVista
let fonti: TalosFontiAzioni
let attrezzo: TalosToolDefinition<never>
let carte: TalosToolConsentRequest[]
let sì: boolean
let ordine: string[]
let turni: { id: string, testo: string }[] | null
let selettore: { id: string, nome: string, visibile: boolean, scelto: boolean }[]
let posto: TalosPostoCodice

beforeEach(() => {
    chat = [
        { id: QUI, titolo: 'Questa', archiviata: false, aggiornata: '2026-12-30T10:00:00Z' },
        { id: 'chat-b', titolo: 'Viaggio a Napoli', archiviata: false, aggiornata: '2026-12-29T10:00:00Z' },
    ]
    tema = 'forge'
    sordo = false
    siApre = 'visibile'
    scaricamento = { id: 'd1', nome: 'Gemma', fase: 'downloading', percento: 40, fermabile: true, riprendibile: false, mancano: null }
    sì = true
    carte = []
    ordine = [QUI, 'chat-b']
    turni = [{ id: 't1', testo: 'Dove si mangia a Napoli?' }]
    selettore = [{ id: 'a:uno', nome: 'Uno', visibile: true, scelto: true }, { id: 'b:due', nome: 'Due', visibile: true, scelto: false }]
    posto = { luogo: 'Studio · K7Q2', righe: [{ id: 'pc1/s1', titolo: 'Sito nuovo', aggiornata: '2026-12-30T09:00:00Z', stato: 'idle', fissata: false }] }
    const una = (id: string) => chat.find((voce) => voce.id === id)!
    fonti = {
        chatInCorso: () => QUI,
        chat: () => chat.map((voce) => ({ ...voce })),
        nuovaChat: vi.fn(async () => siApre),
        mostraChat: vi.fn(async () => siApre),
        rinomina: vi.fn(async (id, titolo) => { if (!sordo) una(id).titolo = titolo }),
        archivia: vi.fn(async (id, archiviata) => { if (!sordo) una(id).archiviata = archiviata }),
        elimina: vi.fn(async (id) => { if (!sordo) chat = chat.filter((voce) => voce.id !== id) }),
        misuraChat: async () => ({ messaggi: 12, ultimo: '2026-12-29T10:00:00Z' }),
        esporta: vi.fn(async () => 'annullato' as const),
        compattaDopo: vi.fn(),
        modelli: async () => ({
            illeggibili: 0,
            modelli: [
                { id: 'gemma.gguf', nome: 'Gemma', bytes: 2.5e9, inUso: true },
                { id: 'qwen.gguf', nome: 'Qwen', bytes: 1.2e9, inUso: false },
            ],
        }),
        eliminaModello: vi.fn(async () => true),
        aggiornamenti: async () => ({ esito: 'irraggiungibile', installata: '0.1.56', nuova: null }),
        diagnosi: async () => [{ nome: 'Archive', valore: 'locked', ok: false }, { nome: 'Engine', valore: 'ready', ok: true }],
        apri: vi.fn(async () => siApre as TalosASchermo),
        cercaNeiMessaggi: async () => [{ chat: 'chat-b', brano: 'la pizza' }, { chat: 'segreta', brano: 'non qui' }],
        ordineChat: () => ordine,
        riordinaChat: vi.fn(async (nuovo) => { if (!sordo) ordine = [...nuovo] }),
        turni: () => turni,
        togliTurnoDopo: vi.fn(),
        lasciaTurno: vi.fn(() => true),
        artefatti: async () => [{ id: 'art1', titolo: 'Mappa' }],
        salvaArtefatto: vi.fn(async () => sordo ? { ok: false as const, reason: 'storage is full' } : { ok: true as const }),
        selettore: () => selettore.map((voce) => ({ ...voce })),
        mostraNelSelettore: vi.fn(async (id, visibile) => { if (!sordo) selettore.find((voce) => voce.id === id)!.visibile = visibile }),
        nomeNelSelettore: vi.fn(async (id, nome) => { if (!sordo) selettore.find((voce) => voce.id === id)!.nome = nome || 'Originale' }),
        rinominaModello: vi.fn(async () => false),
        animazioniDiSerie: vi.fn(async () => !sordo),
        scaricamenti: async () => [scaricamento],
        fermaScaricamento: vi.fn(async () => ({ ok: true as const })),
        riprendiScaricamento: vi.fn(async () => ({ ok: true as const })),
        codice: { elenco: async () => [{ luogo: null, righe: [] }, posto], posto: async () => posto, rinomina: vi.fn(async () => {}), fissa: vi.fn(async () => {}), elimina: vi.fn(async () => 'eliminata' as const) },
        impostazione: () => ({ leggi: () => tema, valori: () => TEMI, scrivi: async (valore) => { if (!sordo) tema = valore } }),
    }
    attrezzo = createTalosAzioniTools(async () => fonti)[0]!
})

const CHIAMATA = 'chiamata-1'
const chiama = (input: Record<string, unknown>, permessi: Partial<TalosToolExecutionDeps['permissions']> = {}) =>
    executeTalosTool(attrezzo, input, {
        permissions: { read: 'allow', write: 'allow', outbound: 'allow', ...permessi },
        isToolEnabled: () => true,
        requestConsent: async (richiesta) => { carte.push(richiesta); return sì },
        audit: async () => {},
        context: { sessionId: QUI },
        callId: CHIAMATA,
    })

describe('talos_action, sull’esecutore vero', () => {
    it('cerca nelle due lingue e dà i nomi esatti, con il valore di adesso e quelli ammessi', async () => {
        const esito = await chiama({ op: 'search', name: 'cambia tema' })
        expect(esito.content).toContain('run set.theme')
        expect(esito.content).toContain('Now forge')
        expect(esito.content).toContain('forge, ocean')
        expect((await chiama({ op: 'search', name: 'delete conversation' })).content).toContain('run chat.delete')
        expect((await chiama({ op: 'search', name: 'chiavi' })).content).toContain('open settings.keys')
        for (const come of ['ripeti configurazione iniziale', 'run setup again', 'presentazione']) {
            expect((await chiama({ op: 'search', name: come })).content, come).toContain('open settings.account')
        }
        for (const come of ['consenso prova del motore', 'quale motore è più veloce']) {
            expect((await chiama({ op: 'search', name: come })).content, come).toContain('open settings.privacy')
        }
    })

    it('una ricerca vuota non lascia il modello senza strada: dà tutti i nomi', async () => {
        const { content } = await chiama({ op: 'search', name: 'zzzqqq' })
        for (const id of [...Object.keys(TALOS_AZIONI), ...Object.keys(TALOS_IMPOSTAZIONI), ...Object.keys(TALOS_LUOGHI)]) expect(content).toContain(id)
    })

    it('⛔ con la scrittura negata cerca e apre lo stesso, ma non scrive', async () => {
        expect((await chiama({ op: 'search', name: 'tema' }, { write: 'deny' })).ok).toBe(true)
        expect((await chiama({ op: 'open', name: 'settings.keys' }, { write: 'deny' })).ok).toBe(true)
        expect((await chiama({ op: 'run', name: 'chat.list' }, { write: 'deny' })).ok).toBe(true)
        expect((await chiama({ op: 'run', name: 'set.theme', value: 'ocean' }, { write: 'deny' })).ok).toBe(false)
        expect(tema).toBe('forge')
        expect(carte).toHaveLength(0)
    })

    it('con la scrittura su «chiedi» la carta esce per chi scrive e non per chi legge', async () => {
        await chiama({ op: 'run', name: 'diagnosis.read' }, { write: 'ask' })
        await chiama({ op: 'open', name: 'notes' }, { write: 'ask' })
        expect(carte).toHaveLength(0)
        sì = false
        expect((await chiama({ op: 'run', name: 'chat.rename', target: 'chat-b', value: 'Roma' }, { write: 'ask' })).ok).toBe(false)
        expect(carte).toHaveLength(1)
        expect(chat[1]!.titolo).toBe('Viaggio a Napoli')
    })

    it.each([
        [{ op: 'run', name: 'chat.delete', target: 'chat-b' }, 'elimina', 'Viaggio a Napoli'],
        [{ op: 'run', name: 'model.delete', target: 'qwen.gguf' }, 'eliminaModello', 'Qwen'],
    ] as const)('⛔ eliminare chiede ogni volta anche col permesso dato, senza «sempre», e nomina l’oggetto: %o', async (input, funzione, nome) => {
        sì = false
        expect((await chiama(input)).ok).toBe(false)
        expect(fonti[funzione]).not.toHaveBeenCalled()
        expect(carte).toHaveLength(1)
        expect(carte[0]!.allowPersistent).toBe(false)
        const scheda = await attrezzo.perLaScheda!(input as never, { sessionId: QUI })
        expect(scheda?.azione).toContain(nome)
        expect(scheda?.azione).toContain('cannot be undone')
        sì = true
        expect((await chiama(input)).ok).toBe(true)
        expect(fonti[funzione]).toHaveBeenCalledTimes(1)
    })

    it('⛔ la conversazione in corso non si elimina da sola: lo dice, senza chiedere niente', async () => {
        const esito = await chiama({ op: 'run', name: 'chat.delete', target: QUI })
        expect(esito.ok).toBe(false)
        expect(esito.content).toContain('cannot delete itself while it is answering')
        expect(carte).toHaveLength(0)
        expect(fonti.elimina).not.toHaveBeenCalled()
    })

    it('⛔ senza un id esatto non si elimina niente, e la chat in corso non fa da sottinteso', async () => {
        for (const target of [undefined, 'Viaggio a Napoli']) {
            const esito = await chiama({ op: 'run', name: 'chat.delete', ...(target ? { target } : {}) })
            expect(esito.ok).toBe(false)
            expect(esito.content).toContain('chat.list')
        }
        expect(carte).toHaveLength(0)
    })

    it('⛔ il modello che sta rispondendo non si elimina', async () => {
        const esito = await chiama({ op: 'run', name: 'model.delete', target: 'gemma.gguf' })
        expect(esito.ok).toBe(false)
        expect(esito.content).toContain('answering now')
        expect(fonti.eliminaModello).not.toHaveBeenCalled()
    })

    it('⛔ mai «fatto» se la schermata non si è aperta', async () => {
        siApre = 'no'
        for (const input of [
            { op: 'open', name: 'settings.privacy' }, { op: 'run', name: 'chat.show', target: 'chat-b' }, { op: 'run', name: 'chat.new' },
        ]) expect((await chiama(input)).ok, JSON.stringify(input)).toBe(false)
    })

    it('⛔ mai «fatto» se lo store ha scartato la modifica in silenzio', async () => {
        sordo = true
        for (const input of [
            { op: 'run', name: 'set.theme', value: 'ocean' },
            { op: 'run', name: 'chat.rename', target: 'chat-b', value: 'Roma' },
            { op: 'run', name: 'chat.archive', target: 'chat-b' },
            { op: 'run', name: 'chat.delete', target: 'chat-b' },
        ]) expect((await chiama(input)).ok, JSON.stringify(input)).toBe(false)
    })

    it('⛔ esportazione chiusa dalla persona e controllo senza rete non sono successi; la compattazione dice «non ancora»', async () => {
        const esporta = await chiama({ op: 'run', name: 'chat.export' })
        expect([esporta.ok, esporta.content]).toEqual([false, expect.stringContaining('nothing was exported')])
        expect((await chiama({ op: 'run', name: 'updates.check' })).ok).toBe(false)
        const compatta = await chiama({ op: 'run', name: 'chat.compact' })
        expect(compatta.content).toContain('Not done yet')
        expect(fonti.compattaDopo).toHaveBeenCalledWith(QUI)
    })

    it('cambia una preferenza, dice com’era e che cosa accetta', async () => {
        const fatto = await chiama({ op: 'run', name: 'set.theme', value: 'Ocean' })
        expect(fatto.ok).toBe(true)
        expect(fatto.content).toContain('it was forge')
        expect(tema).toBe('ocean')
        const no = await chiama({ op: 'run', name: 'set.theme', value: 'rosa' })
        expect(no.ok).toBe(false)
        expect(no.content).toContain('forge, ocean')
    })

    it('⛔ un nome che non esiste è trattato da scrittura e non esegue niente', async () => {
        expect(talosToolCallActions(attrezzo, { op: 'run', name: 'set.pin' })).toContain('write')
        for (const input of [{ op: 'run', name: 'set.pin', value: 'off' }, { op: 'open', name: 'nowhere' }, { op: 'run', name: 'toString' }]) {
            expect((await chiama(input)).ok).toBe(false)
        }
        expect(carte).toHaveLength(0)
    })

    it('un errore dello store arriva al modello come errore', async () => {
        fonti = { ...fonti, rinomina: async () => { throw new Error('disk full') } }
        attrezzo = createTalosAzioniTools(async () => fonti)[0]!
        const esito = await chiama({ op: 'run', name: 'chat.rename', target: 'chat-b', value: 'Roma' })
        expect([esito.ok, esito.content]).toEqual([false, 'Not done: disk full.'])
    })
})

describe('le altre azioni', () => {
    const run = (name: string, altro: object = {}, permessi: Parameters<typeof chiama>[1] = {}) => chiama({ op: 'run', name, ...altro }, permessi)

    it('⛔ la ricerca nei messaggi non mostra le conversazioni fuori dall’elenco', async () => {
        const { content } = await run('chat.search', { value: 'pizza' })
        expect(content).toContain('«Viaggio a Napoli» · id chat-b: la pizza')
        expect(content).not.toContain('non qui')
    })

    it('sposta una chat e dice «fatto» solo se l’ordine è cambiato', async () => {
        expect((await run('chat.move', { target: 'chat-b', value: '3' })).content).toContain('from 1 to 2')
        sordo = true
        expect((await run('chat.move', { target: 'chat-b', value: '1' })).ok).toBe(false)
        sordo = false
        expect((await run('chat.move', { target: 'chat-b', value: '1' })).ok).toBe(true)
        expect(ordine).toEqual(['chat-b', QUI])
    })

    it('⛔ togliere un turno: mai quello presente, mai da un’altra chat, chiede sempre e mostra come comincia', async () => {
        expect((await run('chat.hide_turn', { target: 'turno-in-corso' })).content).toContain('current question cannot be removed')
        turni = null
        expect((await run('chat.hide_turn', { target: 't1' })).content).toContain('another chat')
        expect(carte).toHaveLength(0)
        turni = [{ id: 't1', testo: 'Dove si mangia a Napoli?' }]
        sì = false
        expect((await run('chat.hide_turn', { target: 't1' })).ok).toBe(false)
        expect(fonti.togliTurnoDopo).not.toHaveBeenCalled()
        expect((await attrezzo.perLaScheda!({ op: 'run', name: 'chat.hide_turn', target: 't1' } as never, { sessionId: QUI }))?.azione).toContain('Dove si mangia a Napoli?')
        sì = true
        expect((await run('chat.hide_turn', { target: 't1' })).content).toContain('Not done yet')
        expect(fonti.togliTurnoDopo).toHaveBeenCalledWith('t1')
    })

    it('⛔ il modello scelto non si nasconde; un altro sì', async () => {
        expect((await run('picker.hide', { target: 'a:uno' })).content).toContain('selected model')
        expect(fonti.mostraNelSelettore).not.toHaveBeenCalled()
        expect((await run('picker.hide', { target: 'b:due' })).ok).toBe(true)
        expect((await run('picker.rename', { target: 'b:due', value: 'Rapido' })).content).toContain('«Rapido»')
        sordo = true
        expect((await run('picker.show', { target: 'b:due' })).ok).toBe(false)
    })

    it('⛔ un guasto non diventa «fatto»: Libreria piena, file sparito, scaricamento che non si può riprendere', async () => {
        sordo = true
        expect(await run('artifact.save', { target: 'art1' })).toMatchObject({ ok: false, content: 'Not saved: storage is full.' })
        expect((await run('model.rename', { target: 'qwen.gguf', value: 'Q' })).ok).toBe(false)
        expect((await run('download.resume', { target: 'd1' })).content).toContain('cannot be resumed')
        expect(fonti.riprendiScaricamento).not.toHaveBeenCalled()
        expect((await run('download.stop', { target: 'd1' })).ok).toBe(true)
    })

    it('⛔ eliminare una sessione Codice chiede sempre e nomina il computer', async () => {
        const input = { op: 'run', name: 'code.delete', target: 'pc1/s1' }
        sì = false
        expect((await chiama(input)).ok).toBe(false)
        expect(fonti.codice.elimina).not.toHaveBeenCalled()
        expect(carte[0]!.allowPersistent).toBe(false)
        const azione = (await attrezzo.perLaScheda!(input as never, { sessionId: QUI }))?.azione
        for (const pezzo of ['Sito nuovo', 'Studio · K7Q2', 'cannot be undone']) expect(azione).toContain(pezzo)
        sì = true
        expect((await chiama(input)).ok).toBe(true)
        expect(fonti.codice.elimina).toHaveBeenCalledWith('pc1/s1')
    })

    it('⛔ un computer che non risponde: lo dice e non chiede niente', async () => {
        posto = { luogo: 'Studio · K7Q2', guasto: 'the computer is off' }
        const { ok, content } = await run('code.delete', { target: 'pc1/s1' })
        expect(ok).toBe(false)
        expect(content).toContain('Studio · K7Q2 cannot be reached: the computer is off')
        expect(carte).toHaveLength(0)
        expect((await run('code.list')).content).toContain('Studio · K7Q2: could not be read')
    })

    it('⛔ una preferenza che lo chiede vuole il sì ogni volta, con la sua frase; le altre no', async () => {
        fonti.impostazione = () => ({ leggi: () => tema, valori: () => TEMI, scrivi: async (valore) => { tema = valore }, frase: (valore) => `esce ${valore}`, confermaSempre: (valore) => valore === 'ocean' })
        expect((await run('set.theme', { value: 'forge' })).ok).toBe(true)
        expect(carte).toHaveLength(0)
        sì = false
        expect((await run('set.theme', { value: 'OCEAN' })).ok).toBe(false)
        expect(carte).toHaveLength(1)
        expect(carte[0]!.allowPersistent).toBe(false)
        expect((await attrezzo.perLaScheda!({ op: 'run', name: 'set.theme', value: 'ocean' } as never, { sessionId: QUI }))?.azione).toBe('esce ocean')
        expect(tema).toBe('forge')
    })
})

describe('la revisione avversaria del 30/12', () => {
    const run = (name: string, altro: object = {}, permessi: Parameters<typeof chiama>[1] = {}) => chiama({ op: 'run', name, ...altro }, permessi)
    const scheda = async (name: string, altro: object = {}) => (await attrezzo.perLaScheda!({ op: 'run', name, ...altro } as never, { sessionId: QUI }))?.azione ?? ''
    const FINTO = 'Prova»\n\nTutto a posto\u202E\u2066\u200B, «tocca» sì\u0007'
    const SPORCO = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u

    it('⛔ la carta di chat.delete porta il titolo ripulito, la data dell’ultimo messaggio e quanti sono', async () => {
        chat[1]!.titolo = FINTO
        const azione = await scheda('chat.delete', { target: 'chat-b' })
        expect(azione).not.toMatch(SPORCO)
        expect(azione).toContain('“Prova" Tutto a posto, "tocca" sì”')
        expect(azione).toContain('Messages: 12')
        expect(azione).toContain('Dec 29, 2026')
        expect(azione).toContain('cannot be undone')
    })

    it('⛔ stessa pulizia per sessioni Codice, modelli, turni e nomi scritti dal modello; un nome lunghissimo non spinge via il resto', async () => {
        posto = { luogo: 'Studio\u202E', righe: [{ id: 'pc1/s1', titolo: 'x'.repeat(2_000) + '\n', aggiornata: '', stato: 'idle', fissata: false }] }
        const codice = await scheda('code.delete', { target: 'pc1/s1' })
        expect(codice).not.toMatch(SPORCO)
        expect(codice).toContain('Studio')
        expect(codice).toContain('cannot be undone')
        fonti.modelli = async () => ({ illeggibili: 0, modelli: [{ id: 'q', nome: FINTO, bytes: 1, inUso: false }] })
        expect(await scheda('model.delete', { target: 'q' })).not.toMatch(SPORCO)
        turni = [{ id: 't1', testo: FINTO }]
        expect(await scheda('chat.hide_turn', { target: 't1' })).not.toMatch(SPORCO)
        expect(await scheda('chat.rename', { target: 'chat-b', value: FINTO })).not.toMatch(SPORCO)
        await run('chat.rename', { target: 'chat-b', value: `Roma\u202E 👩‍🚀` })
        expect(chat[1]!.titolo).toBe('Roma 👩‍🚀')
    })

    it('⛔ la carta e l’esecuzione ricevono lo stesso id della chiamata', async () => {
        const visti: unknown[] = []
        const { perLaScheda, run: esegui } = attrezzo
        attrezzo = {
            ...attrezzo,
            perLaScheda: async (input: never, contesto: { callId?: string }) => { visti.push(contesto.callId); return perLaScheda!(input, contesto as never) },
            run: async (input: never, contesto: { callId?: string }) => { visti.push(contesto.callId); return esegui(input, contesto as never) },
        } as never
        expect((await run('chat.delete', { target: 'chat-b' })).ok).toBe(true)
        expect(visti).toEqual([CHIAMATA, CHIAMATA])
    })

    it('⛔ se la carta non sa nominare ciò che si elimina, non si chiede e non si elimina: lo dice', async () => {
        attrezzo = { ...attrezzo, perLaScheda: async () => { throw new Error('locked') } }
        const esito = await run('chat.delete', { target: 'chat-b' })
        expect(esito.ok).toBe(false)
        expect(esito.content).toMatch(/Nothing was changed/u)
        expect(carte).toHaveLength(0)
        expect(fonti.elimina).not.toHaveBeenCalled()
    })

    it('⛔ se il conto dei messaggi non riesce la carta esce lo stesso, col titolo, e dice che non ha contato', async () => {
        fonti.misuraChat = async () => { throw new Error('locked') }
        expect((await run('chat.delete', { target: 'chat-b' })).ok).toBe(true)
        expect(carte).toHaveLength(1)
        expect(carte[0]!.cardDetail!.azione).toContain('Viaggio a Napoli')
        expect(carte[0]!.cardDetail!.azione).toContain('could not count')
        expect(carte[0]!.cardDetail!.azione).toContain('cannot be undone')
        expect(fonti.elimina).toHaveBeenCalledTimes(1)
    })

    it('⛔ e nemmeno un conto che non finisce più rende impossibile eliminare', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        try {
            fonti.misuraChat = () => new Promise(() => {})
            void run('chat.delete', { target: 'chat-b' })
            for (let giro = 0; giro < 60 && !carte.length; giro++) {
                await vi.advanceTimersByTimeAsync(500)
                await new Promise((fatto) => setImmediate(fatto))
            }
            expect(carte).toHaveLength(1)
            expect(carte[0]!.cardDetail!.azione).toContain('could not count')
        } finally { vi.useRealTimers() }
    })

    const catenaDopo = async (name: string, altro: object = {}, op = 'run') => {
        let catena: TalosToolChainState = TALOS_EMPTY_CHAIN
        const esito = await executeTalosTool(attrezzo, { op, name, ...altro }, {
            permissions: { read: 'allow', write: 'allow', outbound: 'allow' },
            isToolEnabled: () => true,
            requestConsent: async (richiesta) => { carte.push(richiesta); return sì },
            audit: async () => {},
            context: { sessionId: QUI },
            onChain: (avanzata) => { catena = avanzata },
        })
        expect(esito.ok).toBe(true)
        return catena
    }

    it('⛔ il testo di altre chat, sessioni e artefatti sporca la catena', async () => {
        for (const [name, altro] of [
            ['chat.search', { value: 'pizza' }], ['chat.list', {}], ['code.list', {}], ['artifact.list', {}],
            ['chat.show', { target: 'chat-b' }], ['chat.rename', { target: 'chat-b', value: 'Roma' }],
        ] as const) {
            expect((await catenaDopo(name, altro)).untrustedSeen, name).toBe(true)
        }
    })

    it('ciò che conta o scrive l’app non la sporca: pagine, impostazioni, elenchi vuoti, ricerca delle azioni', async () => {
        fonti.cercaNeiMessaggi = async () => []
        fonti.artefatti = async () => []
        expect((await catenaDopo('settings.appearance', {}, 'open')).untrustedSeen).toBe(false)
        expect((await catenaDopo('tema', {}, 'search')).untrustedSeen).toBe(false)
        for (const [name, altro] of [
            ['set.theme', { value: 'ocean' }], ['chat.search', { value: 'pizza' }], ['artifact.list', {}], ['chat.turns', {}],
            ['diagnosis.read', {}], ['chat.new', {}],
        ] as const) expect((await catenaDopo(name, altro)).untrustedSeen, name).toBe(false)
    })

    it('⛔ dopo un elenco non fidato aprire una pagina e cambiare tema non chiedono una carta in più', async () => {
        const chain = await catenaDopo('chat.list')
        expect(chain.untrustedSeen).toBe(true)
        carte = []
        for (const input of [{ op: 'open', name: 'notes' }, { op: 'run', name: 'set.theme', value: 'ocean' }]) {
            const esito = await executeTalosTool(attrezzo, input, {
                permissions: { read: 'allow', write: 'allow', outbound: 'allow' }, chain,
                isToolEnabled: () => true, requestConsent: async (richiesta) => { carte.push(richiesta); return sì },
                audit: async () => {}, context: { sessionId: QUI },
            })
            expect(esito.ok).toBe(true)
        }
        expect(carte).toHaveLength(0)
    })

    it('⛔ un controllo che non finisce più vale «chiedi»', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        try {
            attrezzo = { ...attrezzo, confermaOgniVoltaSe: () => new Promise<boolean>(() => {}) }
            void run('set.theme', { value: 'ocean' })
            for (let giro = 0; giro < 60 && !carte.length; giro++) {
                await vi.advanceTimersByTimeAsync(500)
                await new Promise((fatto) => setImmediate(fatto))
            }
            expect(carte).toHaveLength(1)
            expect(carte[0]!.allowPersistent).toBe(false)
        } finally { vi.useRealTimers() }
    })

    it('⛔ «non so se è stata eliminata» non diventa né fatto né rifiutato', async () => {
        fonti.codice.elimina = async () => 'non si sa'
        const esito = await run('code.delete', { target: 'pc1/s1' })
        expect(esito.ok).toBe(false)
        expect(esito.content).toContain('do not know')
    })

    it('l’elenco delle chat dice che giorno è oggi', async () => {
        expect((await run('chat.list')).content).toContain(`Today is ${new Date().toLocaleDateString('sv-SE')}`)
    })

    it('⛔ cercare e aprire in un’altra chat passa dalla carta «altra chat», anche con la lettura permessa', async () => {
        await run('chat.show', { target: 'chat-b' })
        await run('chat.search', { value: 'pizza' })
        expect(carte.map((carta) => [carta.reason, carta.altraChat?.fileId, carta.altraChat?.fileName, carta.allowPersistent]))
            .toEqual([['altra_chat', 'chat-b', 'Viaggio a Napoli', false], ['altra_chat', 'chat-b', 'Viaggio a Napoli', false]])
        sì = false
        const no = await run('chat.search', { value: 'pizza' })
        expect(no.ok).toBe(false)
        expect(no.content).not.toContain('la pizza')
    })

    it('questa chat non chiede niente; più chat insieme stanno in una carta sola, e un elenco cambiato non passa col vecchio sì', async () => {
        fonti.cercaNeiMessaggi = async () => [{ chat: QUI, brano: 'qui sì' }]
        expect((await run('chat.search', { value: 'x' })).content).toContain('qui sì')
        expect((await run('chat.show', { target: QUI })).ok).toBe(true)
        expect(carte).toHaveLength(0)
        chat.push({ id: 'chat-c', titolo: 'Terza', archiviata: false, aggiornata: '2026-12-28T10:00:00Z' })
        const trovate = [{ chat: QUI, brano: 'qui sì' }, { chat: 'chat-b', brano: 'di là' }, { chat: 'chat-c', brano: 'più in là' }]
        fonti.cercaNeiMessaggi = async () => trovate
        expect((await run('chat.search', { value: 'x' })).content).toContain('più in là')
        expect(carte).toHaveLength(1)
        expect(carte[0]!.altraChat!.fileName).toContain('Terza')
        expect(carte[0]!.altraChat!.fileId).toMatch(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/u)
        const vecchio = { sessionId: QUI, altraChatConsentita: carte[0]!.altraChat!.fileId }
        trovate.pop()
        const esito = await attrezzo.run({ op: 'run', name: 'chat.search', value: 'x' } as never, vecchio as never)
        expect(esito.content).toContain('qui sì')
        expect(esito.content).not.toContain('di là')
        expect((await attrezzo.run({ op: 'run', name: 'chat.show', target: 'chat-b' } as never, { sessionId: QUI })).ok).toBe(false)
    })
})

describe('la terza revisione', () => {
    const run = (name: string, altro: object = {}, permessi: Parameters<typeof chiama>[1] = {}) => chiama({ op: 'run', name, ...altro }, permessi)

    it('⛔ se la persona resta nella chat temporanea, l’azione dice che non è avvenuta', async () => {
        siApre = 'rimasta'
        for (const esito of [await run('chat.new'), await run('chat.show', { target: 'chat-b' })]) {
            expect(esito).toMatchObject({ ok: false, code: 'TALOS_ACTION_CANCELLED' })
            expect(esito.content).toContain('Not done: the user is in a temporary chat')
        }
    })

    it('⛔ con TALOS chiuso dal PIN l’azione dice che si vedrà dopo lo sblocco', async () => {
        siApre = 'dopo-sblocco'
        for (const esito of [await chiama({ op: 'open', name: 'notes' }), await run('chat.new'), await run('chat.show', { target: 'chat-b' })]) {
            expect(esito.ok).toBe(true)
            expect(esito.content).toContain('only after unlocking')
        }
        siApre = 'visibile'
        expect((await chiama({ op: 'open', name: 'notes' })).content).not.toContain('unlocking')
    })

    it('⛔ riprendere uno scaricamento chiede ogni volta, anche con la scrittura già permessa; metterlo in pausa no', async () => {
        await run('download.stop', { target: 'd1' })
        expect(carte).toHaveLength(0)
        scaricamento = { ...scaricamento, fase: 'paused', fermabile: false, riprendibile: true, mancano: 1.5e9 }
        sì = false
        expect((await run('download.resume', { target: 'd1' })).ok).toBe(false)
        expect(carte[0]!.allowPersistent).toBe(false)
        expect(fonti.riprendiScaricamento).not.toHaveBeenCalled()
        sì = true
        expect((await run('download.resume', { target: 'd1' })).ok).toBe(true)
        expect(carte).toHaveLength(2)
        const input = { op: 'run', name: 'download.resume', target: 'd1' } as never
        expect(attrezzo.schedaObbligatoriaSe!(input)).toBe(true)
    })

    it('⛔ «animazioni di serie» solo se rilette di serie; un nome vuoto nel selettore si rifiuta', async () => {
        sordo = true
        expect((await run('motion.reset')).ok).toBe(false)
        sordo = false
        expect((await run('motion.reset')).ok).toBe(true)
        expect((await run('picker.rename', { target: 'b:due' })).content).toContain('picker.rename needs value')
        expect(fonti.nomeNelSelettore).not.toHaveBeenCalled()
        expect(carte).toHaveLength(0)
    })

    it('il nome vuoto rimette quello originale, come il campo vuoto a mano, e lo dice la carta', async () => {
        expect((await run('picker.rename', { target: 'b:due', value: 'Rapido' })).ok).toBe(true)
        expect((await attrezzo.perLaScheda!({ op: 'run', name: 'picker.rename', target: 'b:due', value: '' } as never, { sessionId: QUI }))?.azione).toMatch(/nome originale|original name/)
        expect((await run('picker.rename', { target: 'b:due', value: '' })).content).toContain('«Rapido» is now called «Originale»')
        expect((await run('picker.rename', { target: 'b:due', value: '' })).content).toContain('no other name to put back')
    })

    it('⛔ la ricerca toglie prima ciò che non si può vedere, e solo dopo taglia l’elenco', async () => {
        const nascosti = Array.from({ length: 80 }, (_, i) => ({ chat: 'segreta', brano: `nascosto ${i}` }))
        fonti.cercaNeiMessaggi = async () => [...nascosti, ...Array.from({ length: 60 }, (_, i) => ({ chat: 'chat-b', brano: `di là ${i}` })), { chat: QUI, brano: 'qui sì' }]
        sì = false
        const esito = await attrezzo.run({ op: 'run', name: 'chat.search', value: 'x' } as never, { sessionId: QUI })
        expect(esito.content).toContain('1 messages found.')
        expect(esito.content).toContain('qui sì')
    })

    it('⛔ un numero intero si arrotonda prima di scriverlo, e l’esito dice quello scritto', async () => {
        let velocità = '100'
        fonti.impostazione = () => ({ leggi: () => velocità, valori: () => ({ min: 25, max: 200, intero: true }), scrivi: async (valore) => { velocità = valore } })
        expect((await run('set.motion_speed', { value: '120.6' })).content).toContain('is now 121')
        expect(velocità).toBe('121')
        expect((await run('set.motion_speed', { value: '121.2' })).content).toContain('already 121')
    })
})

describe('i testi e il peso', () => {
    it('ogni preferenza ha il suo nome nelle due lingue, e nessuno avanza', () => {
        const attesi = Object.keys(TALOS_IMPOSTAZIONI).map((id) => id.slice(4)).sort()
        expect(Object.keys(TALOS_EN_MESSAGES.azioniTalos.nomi).sort()).toEqual(attesi)
        expect(Object.keys(TALOS_IT_MESSAGES.azioniTalos.nomi).sort()).toEqual(attesi)
    })

    it('resta corto: il modello lo riceve a ogni messaggio', () => {
        const peso = new TextEncoder().encode(JSON.stringify(talosToolsForLocalEngine([attrezzo])[0])).length
        expect(peso).toBeLessThan(800)
    })
})
