import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChatStore, type ChatCompletion, type ChatTurn, type TalosStreamHandlers } from '@/stores/chat'
import { createSqliteChatRepository } from '@/repositories/sqliteChatRepository'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { createTalosEphemeralRoutingRepository } from '@/repositories/ephemeralRoutingRepository'
import { TALOS_CHAT_DATABASE_UPGRADES } from '@/persistence/chatDatabaseSchema'
import type { TalosSqlConnection } from '@/persistence/sqliteTypes'
import { riprendiParziali, seguiParziale, TALOS_PARZIALE_OGNI_MS } from '@/lib/chat/parzialeDelGiro'
import { createTalosChatSendIdentity } from '@/lib/chat/sendSnapshot'
import { createSqlJsConnection } from '../repositories/sqlJsConnection'
import { talosTestT } from '../../helpers/talosTestI18n'

/**
 * Riga 319, punto 1: la risposta mentre arriva resta sul disco. Qui il negozio vero e il deposito vero (SQLite in memoria, stesse
 * migrazioni del telefono). «Riaprire» = un deposito e un negozio nuovi sullo stesso archivio, senza che quelli di prima finiscano.
 */
const ORA = '2026-12-30T10:00:00.000Z'

async function archivio() {
    const connection = await createSqlJsConnection()
    for (const upgrade of TALOS_CHAT_DATABASE_UPGRADES) for (const statement of upgrade.statements) await connection.execute(statement)
    const scritture: string[] = []
    const contata: TalosSqlConnection = {
        ...connection,
        run: async (statement, values) => {
            if (statement.includes('INSERT INTO talos_chat_state') && String(values?.[0]).startsWith('partial_reply:')) scritture.push(String(values?.[1]))
            return connection.run(statement, values)
        },
    }
    const deposito = () => createSqliteChatRepository({ platform: 'web', connect: async () => contata, persist: async () => undefined, close: async () => undefined })
    const parziali = async () => (await connection.query("SELECT key FROM talos_chat_state WHERE key LIKE 'partial%'")).length
    return { deposito, scritture, parziali }
}

/** Un modello che resta in attesa: il testo lo manda la prova, e la fine pure. */
function modello() {
    const giri: Array<{ turni: ChatTurn[]; stream: TalosStreamHandlers; finisci(testo: string): void; rompi(errore: Error): void }> = []
    const complete = ((turni: ChatTurn[], stream: TalosStreamHandlers) => new Promise((risolvi, rifiuta) => {
        giri.push({ turni, stream, finisci: (text) => risolvi({ text, finishReason: 'stop' }), rompi: rifiuta })
        stream.signal?.addEventListener('abort', () => rifiuta(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    })) as unknown as ChatCompletion
    return { giri, complete }
}

/**
 * Le Web Locks di UN processo del telefono: quando Android lo uccide spariscono coi giri che le tenevano. Quelle vere di Node restano
 * a chi non finisce mai (qui i giri «uccisi» restano appesi nello stesso processo), e si usano solo dove le due schermate sono vive.
 */
function processoNuovo(): void {
    const prese: Array<{ name: string }> = []
    const locks = {
        request: async (name: string, opzioni: unknown, fai: () => Promise<unknown>) => {
            const presa = { name }
            prese.push(presa)
            try { return await fai() } finally { prese.splice(prese.indexOf(presa), 1) }
        },
        query: async () => ({ held: [...prese], pending: [] }),
    }
    vi.stubGlobal('navigator', { locks })
}

/** Il testo arrivato è sul disco, poi Android chiude l'app: nessuno finisce il giro. */
async function muore(banco: Awaited<ReturnType<typeof archivio>>): Promise<string> {
    await vi.waitFor(async () => expect(await banco.parziali()).toBe(1))
    await passano(0)
    vi.clearAllTimers()
    processoNuovo()
    return (JSON.parse(banco.scritture.at(-1)!) as { created_at: string }).created_at
}

async function apri(repository: ReturnType<typeof createSqliteChatRepository>, barra?: boolean) {
    const { giri, complete } = modello()
    const store = createChatStore(complete, { repository, translate: talosTestT('it'), barra })
    await store.initialize()
    return { repository, store, giri }
}

type Aperta = Awaited<ReturnType<typeof apri>>
async function manda({ store, giri }: Aperta, testo = 'Spiegami la fotosintesi') {
    const prima = giri.length
    const invio = store.send(testo)
    await vi.waitFor(() => expect(giri).toHaveLength(prima + 1))
    return { invio, giro: giri[prima]!, sessione: store.activeSession.value!.id }
}
const passano = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const righe = async (repository: Aperta['repository'], sessione: string) =>
    (await repository.listMessages(sessione)).map((m) => [m.role, m.content, m.metadata?.interrupted === true])

const DOMANDA = ['user', 'Spiegami la fotosintesi', false]

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); processoNuovo() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('risposta parziale: chiusura a metà e riapertura', () => {
    it('PARZ-01 riaprendo, il testo arrivato è una risposta interrotta sola, come dopo uno Stop', async () => {
        const banco = await archivio()
        const { giro, sessione } = await manda(await apri(banco.deposito()))
        giro.stream.onChunk('Le piante ')
        giro.stream.onReasoning?.('Penso alla luce')
        giro.stream.onChunk('usano la luce')
        await passano(TALOS_PARZIALE_OGNI_MS)
        await muore(banco)

        const dopo = await apri(banco.deposito())
        expect(await righe(dopo.repository, sessione)).toEqual([DOMANDA, ['assistant', 'Le piante usano la luce', true]])
        expect(JSON.stringify((await dopo.repository.listMessages(sessione))[1]!.metadata)).toContain('Penso alla luce')
        expect(await banco.parziali()).toBe(0)
        // Una terza apertura non ne aggiunge un'altra.
        const ancora = await apri(banco.deposito())
        expect(await righe(ancora.repository, sessione)).toHaveLength(2)
    })

    it('PARZ-02 «Riprendi» dopo la riapertura manda al modello ciò che manda dopo uno Stop, e non raddoppia il testo', async () => {
        const banco = await archivio()
        const { giro, sessione } = await manda(await apri(banco.deposito()))
        giro.stream.onChunk('Mezza risp')
        await passano(TALOS_PARZIALE_OGNI_MS)
        await muore(banco)
        const dopo = await apri(banco.deposito())
        await dopo.store.selectSession(sessione)
        const ripresa = dopo.store.resumeTurn()
        await vi.waitFor(() => expect(dopo.giri).toHaveLength(1))
        dopo.giri[0]!.finisci('Risposta completa.')
        expect(await ripresa).toBe(true)

        const fermato = await archivio()
        const conStop = await apri(fermato.deposito())
        const { giro: primo, invio } = await manda(conStop)
        primo.stream.onChunk('Mezza risp')
        conStop.store.stopStreaming()
        await invio
        const ripresaStop = conStop.store.resumeTurn()
        await vi.waitFor(() => expect(conStop.giri).toHaveLength(2))
        conStop.giri[1]!.finisci('Risposta completa.')
        await ripresaStop

        expect(dopo.giri[0]!.turni.map((t) => [t.role, t.content])).toEqual(conStop.giri[1]!.turni.map((t) => [t.role, t.content]))
        expect(dopo.giri[0]!.turni.map((t) => t.role)).toEqual(['user'])
        expect(await righe(dopo.repository, sessione)).toEqual([
            DOMANDA, ['assistant', 'Mezza risp', true], ['assistant', 'Risposta completa.', false],
        ])
    })

    it('PARZ-03 in secondo piano si scrive subito, senza aspettare i 3 secondi', async () => {
        const documento = Object.assign(new EventTarget(), { visibilityState: 'visible' })
        vi.stubGlobal('document', documento)
        const banco = await archivio()
        const { giro } = await manda(await apri(banco.deposito()))
        giro.stream.onChunk('Appena arrivato')
        documento.visibilityState = 'hidden'
        documento.dispatchEvent(new Event('visibilitychange'))
        await passano(0)
        await vi.waitFor(() => expect(banco.scritture).toHaveLength(1))
        expect(banco.scritture[0]).toContain('Appena arrivato')
    })
})

describe('risposta parziale: la barra, seconda WebView sullo stesso archivio', () => {
    it.each([[undefined], [true]])('PARZ-16 seconda WebView durante il giro (barra: %s): il parziale resta, e la risposta è una sola', async (barra) => {
        vi.unstubAllGlobals() // Web Locks vere: le due schermate sono vive
        const banco = await archivio()
        const { giro, invio, sessione } = await manda(await apri(banco.deposito()))
        giro.stream.onChunk('Mezza')
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(async () => expect(await banco.parziali()).toBe(1))
        const seconda = await apri(banco.deposito(), barra)
        expect(await righe(seconda.repository, sessione)).toEqual([DOMANDA])
        expect(await banco.parziali()).toBe(1)
        giro.finisci('Intera')
        await invio
        const dopo = await apri(banco.deposito())
        expect(await righe(dopo.repository, sessione)).toEqual([DOMANDA, ['assistant', 'Intera', false]])
        expect(await banco.parziali()).toBe(0)
    })

    it('PARZ-17 ad app morta la barra non tocca il parziale aprendosi; se manda in quella chat, prima lo fa diventare risposta interrotta', async () => {
        const banco = await archivio()
        const { giro, sessione } = await manda(await apri(banco.deposito()))
        giro.stream.onChunk('Mezza')
        await passano(TALOS_PARZIALE_OGNI_MS)
        const salvato = await muore(banco)
        const barra = await apri(banco.deposito(), true)
        expect(await banco.parziali()).toBe(1)
        await barra.store.selectSession(sessione)
        const { giro: secondo, invio } = await manda(barra, 'E di notte?')
        expect(secondo.turni.map((t) => t.role)).toEqual(['user', 'assistant', 'user'])
        secondo.finisci('Respirano.')
        await invio
        expect(await righe(barra.repository, sessione)).toEqual([
            DOMANDA, ['assistant', 'Mezza', true], ['user', 'E di notte?', false], ['assistant', 'Respirano.', false],
        ])
        expect((await barra.repository.listMessages(sessione))[1]!.created_at).toBe(salvato)
    })

    it('PARZ-18 la barra manda nella STESSA chat mentre l’app risponde: ogni testo c’è una volta sola', async () => {
        vi.unstubAllGlobals()
        const banco = await archivio()
        const { giro, invio, sessione } = await manda(await apri(banco.deposito()))
        giro.stream.onChunk('Dell’app')
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(async () => expect(await banco.parziali()).toBe(1))
        const barra = await apri(banco.deposito(), true)
        await barra.store.selectSession(sessione)
        const { giro: secondo, invio: secondoInvio } = await manda(barra, 'Dalla barra')
        giro.stream.onChunk(', ancora')
        await passano(TALOS_PARZIALE_OGNI_MS) // la sua domanda non è più l'ultima: non scrive sopra quella della barra
        giro.finisci('Dell’app, intera')
        await invio
        secondo.finisci('Della barra')
        await secondoInvio
        const dopo = await apri(banco.deposito())
        expect(await righe(dopo.repository, sessione)).toEqual([
            DOMANDA, ['user', 'Dalla barra', false], ['assistant', 'Dell’app, intera', false], ['assistant', 'Della barra', false],
        ])
    })

    it('PARZ-19 un parziale che non si riesce a convertire non ferma gli altri', async () => {
        const parziale = (session_id: string) => ({ session_id, content: 'x', metadata: {}, model_profile_id: null, created_at: ORA })
        const salva = vi.fn(async (p: { session_id: string }) => { if (p.session_id === 'a') throw new Error('disco') })
        await riprendiParziali({ listPartialReplies: async () => [parziale('a'), parziale('b')] }, salva)
        expect(salva.mock.calls.map(([p]) => p.session_id)).toEqual(['a', 'b'])
    })
})

describe('risposta parziale: il giro ripreso da un permesso', () => {
    const ripresa = {
        identity: createTalosChatSendIdentity({ sendId: 'invio-1', sessionId: 's1', sessionTitle: 's1', modelProfileId: 'p:m', acceptedAt: ORA }),
        checkpoint_id: 'c1', checkpoint: { phase: 'before_model' },
    } as unknown as Parameters<Aperta['store']['continueFromCheckpoint']>[0]
    // Come le lascia `send` quando si ferma su un permesso: la domanda e la riga vuota che porta il punto di controllo in attesa.
    const CHIESTO = [['user', 'Crea il file', false], ['assistant', '', false]]
    const INTERA = ['assistant', 'Il file è pronto', false]

    /** La persona ha dato il permesso, la continuazione scorre, il parziale è sul disco. */
    async function continua(arriva = (stream: TalosStreamHandlers) => stream.onChunk('Il file è')) {
        const banco = await archivio()
        const repository = banco.deposito()
        await repository.initialize()
        await repository.createSession({ id: 's1', title: 's1', active_model_profile_id: null, created_at: ORA })
        const riga = { session_id: 's1', state: 'persisted' as const, created_at: ORA }
        await repository.appendMessage({ ...riga, id: 'm1', role: 'user', content: 'Crea il file' })
        await repository.appendMessage({ ...riga, id: 'm2', role: 'assistant', content: '', metadata: { tool_authorization_pending_checkpoint_id: 'c1' } })
        const app = await apri(repository)
        const fine = app.store.continueFromCheckpoint(ripresa)
        await vi.waitFor(() => expect(app.giri).toHaveLength(1))
        arriva(app.giri[0]!.stream)
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(async () => expect(await banco.parziali()).toBe(1))
        return { banco, app, fine }
    }
    async function riparte(aperta: Aperta) {
        await aperta.store.selectSession('s1')
        const fine = aperta.store.continueFromCheckpoint(ripresa)
        await vi.waitFor(() => expect(aperta.giri).toHaveLength(1))
        return { fine, giro: aperta.giri[0]! }
    }
    const aSchermo = ({ store }: Aperta) => store.messages.map((m) => m.content)

    it('PARZ-20 chiuso a metà: la metà si vede, il giro riparte una volta dal punto di controllo, e la risposta intera prende il suo posto', async () => {
        const { banco } = await continua()
        await muore(banco)
        const dopo = await apri(banco.deposito())
        const { fine, giro } = await riparte(dopo)
        const conMeta = [...CHIESTO, ['assistant', 'Il file è', true]]
        expect(await righe(dopo.repository, 's1')).toEqual(conMeta)
        expect(aSchermo(dopo)).toEqual(['Crea il file', '', 'Il file è'])
        expect(giro.turni).toEqual([]) // il contesto è quello del punto di controllo: la metà non ci entra
        giro.finisci('Il file è pronto')
        expect(await fine).toBe(true)
        expect(await righe(dopo.repository, 's1')).toEqual([...CHIESTO, INTERA])
        expect(aSchermo(dopo)).toEqual(['Crea il file', '', 'Il file è pronto'])
        expect(await banco.parziali()).toBe(0)

        // La ricevuta è la risposta intera: un altro avvio non richiama il modello, e la domanda dopo porta il testo una volta sola.
        const ancora = await apri(banco.deposito())
        expect(await ancora.store.continueFromCheckpoint(ripresa)).toBe(true)
        expect(ancora.giri).toHaveLength(0)
        await ancora.store.selectSession('s1')
        const { giro: seguente } = await manda(ancora, 'E adesso?')
        expect(JSON.stringify(seguente.turni).split('Il file è').length - 1).toBe(1)
    })

    it('PARZ-21 morto quando c’era solo il ragionamento: il giro riparte lo stesso, e la risposta è una', async () => {
        const { banco } = await continua((stream) => stream.onReasoning?.('Penso al nome'))
        await muore(banco)
        const dopo = await apri(banco.deposito())
        const { fine, giro } = await riparte(dopo)
        expect(JSON.stringify(await dopo.repository.listMessages('s1'))).toContain('Penso al nome')
        giro.finisci('Il file è pronto')
        expect(await fine).toBe(true)
        expect(await righe(dopo.repository, 's1')).toEqual([...CHIESTO, INTERA])
    })

    it('PARZ-22 la continuazione ripartita fallisce: la metà resta, e il modello dopo la vede una volta', async () => {
        const { banco } = await continua()
        await muore(banco)
        const dopo = await apri(banco.deposito())
        const { fine, giro } = await riparte(dopo)
        giro.rompi(new Error('rete giù'))
        await fine.catch(() => undefined)
        expect((await righe(dopo.repository, 's1')).filter(([, testo]) => testo === 'Il file è')).toEqual([['assistant', 'Il file è', true]])
        const poi = await apri(banco.deposito())
        await poi.store.selectSession('s1')
        const { giro: seguente } = await manda(poi, 'E adesso?')
        expect(JSON.stringify(seguente.turni).split('Il file è').length - 1).toBe(1)
    })

    it('PARZ-23 la barra si apre mentre l’app continua: non tocca la metà, e la risposta è una sola', async () => {
        vi.unstubAllGlobals() // Web Locks vere: le due schermate sono vive
        const { banco, app, fine } = await continua()
        const barra = await apri(banco.deposito(), true)
        await barra.store.selectSession('s1')
        expect(await righe(barra.repository, 's1')).toEqual(CHIESTO)
        expect(await banco.parziali()).toBe(1)
        app.giri[0]!.finisci('Il file è pronto')
        expect(await fine).toBe(true)
        expect(await righe(barra.repository, 's1')).toEqual([...CHIESTO, INTERA])
        expect(await banco.parziali()).toBe(0)
    })

    it('PARZ-24 ad app morta è la barra a ripartire: la metà passa da riga interrotta a risposta intera', async () => {
        const { banco } = await continua()
        await muore(banco)
        const barra = await apri(banco.deposito(), true)
        const { fine, giro } = await riparte(barra)
        expect(await righe(barra.repository, 's1')).toEqual([...CHIESTO, ['assistant', 'Il file è', true]])
        giro.finisci('Il file è pronto')
        expect(await fine).toBe(true)
        expect(await righe(barra.repository, 's1')).toEqual([...CHIESTO, INTERA])
        expect(aSchermo(barra)).toEqual(['Crea il file', '', 'Il file è pronto'])
    })

    it('PARZ-34 la risposta intera di quel permesso c’è già: la metà dell’altra schermata non le finisce sotto', async () => {
        const { banco } = await continua()
        const deposito = banco.deposito()
        const meta = (permesso: string) => ({ content: 'Il file è', metadata: { tool_authorization_partial_of: permesso }, model_profile_id: null, created_at: ORA })
        await deposito.appendMessage({ id: 'intera', session_id: 's1', role: 'assistant', content: 'Il file è pronto', state: 'persisted', created_at: ORA, metadata: { tool_authorization_checkpoint_id: 'c1' } })
        await deposito.savePartialReply('s1', 'm1', meta('c1'))
        expect(await banco.parziali()).toBe(0)
        await deposito.savePartialReply('s1', 'm1', meta('c2')) // il permesso dopo, nello stesso giro, si salva
        expect(await banco.parziali()).toBe(1)
    })

    it('PARZ-35 la metà non si riesce a scrivere: la continuazione non parte, il testo resta e dopo riparte', async () => {
        const { banco } = await continua()
        await muore(banco)
        const barra = await apri(banco.deposito(), true)
        await barra.store.selectSession('s1')
        const scrive = vi.spyOn(barra.repository, 'appendMessage').mockRejectedValue(new Error('occupato'))
        expect(await barra.store.continueFromCheckpoint(ripresa)).toBe(false)
        expect(barra.giri).toHaveLength(0)
        expect(barra.store.state.lastError).toBe(talosTestT('it')('chat.localStorageFailed'))
        expect(await banco.parziali()).toBe(1)
        scrive.mockRestore()
        const { fine, giro } = await riparte(barra)
        giro.finisci('Il file è pronto')
        expect(await fine).toBe(true)
        expect(await righe(barra.repository, 's1')).toEqual([...CHIESTO, INTERA])
    })

    it.each([['SQLite', true], ['memoria', false]])('PARZ-25 deposito %s: le righe sostituite spariscono con la nuova, o restano se lei non entra', async (_nome, sqlite) => {
        const repository = sqlite ? (await archivio()).deposito() : createMemoryChatRepository()
        await repository.initialize()
        for (const id of ['s1', 's2']) await repository.createSession({ id, title: id, active_model_profile_id: null, created_at: ORA })
        const riga = { role: 'assistant' as const, content: 'x', state: 'persisted' as const, created_at: ORA }
        await repository.appendMessage({ ...riga, id: 'a', session_id: 's1' })
        await repository.appendMessage({ ...riga, id: 'b', session_id: 's2' })
        const dentro = async (sessione: string) => (await repository.listMessages(sessione)).map((m) => m.id)
        if (sqlite) await expect(repository.appendMessage({ ...riga, id: 'b', session_id: 's1', replaces: ['a'] })).rejects.toThrow()
        expect(await dentro('s1')).toEqual(['a'])
        await repository.appendMessage({ ...riga, id: 'c', session_id: 's1', replaces: ['a', 'b'] })
        expect(await dentro('s1')).toEqual(['c'])
        expect(await dentro('s2')).toEqual(['b']) // mai una riga di un'altra chat
    })
})

describe('risposta parziale: la metà che non si riesce a trasformare in riga', () => {
    async function mortaEConBarra() {
        const banco = await archivio()
        const { giro, sessione } = await manda(await apri(banco.deposito()))
        giro.stream.onChunk('Mezza')
        await passano(TALOS_PARZIALE_OGNI_MS)
        await muore(banco)
        const barra = await apri(banco.deposito(), true)
        await barra.store.selectSession(sessione)
        return { banco, barra, sessione, scrive: vi.spyOn(barra.repository, 'appendMessage') }
    }

    it('PARZ-26 un inciampo solo: il secondo tentativo la scrive prima della domanda', async () => {
        const { barra, sessione, scrive } = await mortaEConBarra()
        scrive.mockRejectedValueOnce(new Error('occupato'))
        await manda(barra, 'Dalla barra')
        expect(await righe(barra.repository, sessione)).toEqual([DOMANDA, ['assistant', 'Mezza', true], ['user', 'Dalla barra', false]])
    })

    it('PARZ-27 due inciampi: la domanda non parte e il testo resta sul disco; alla riapertura c’è', async () => {
        const { banco, barra, sessione, scrive } = await mortaEConBarra()
        // Solo la risposta non si scrive: la domanda ci riuscirebbe, e porterebbe via il parziale.
        const sano = banco.deposito()
        scrive.mockImplementation((riga) => riga.role === 'assistant' ? Promise.reject(new Error('occupato')) : sano.appendMessage(riga))
        const svuotaIlCampo = vi.fn()
        expect(await barra.store.send('Dalla barra', null, {}, [], svuotaIlCampo)).toBe(false)
        expect(svuotaIlCampo).not.toHaveBeenCalled()
        expect(barra.giri).toHaveLength(0)
        expect(await righe(barra.repository, sessione)).toEqual([DOMANDA])
        expect(await banco.parziali()).toBe(1)
        const dopo = await apri(banco.deposito())
        expect(await righe(dopo.repository, sessione)).toEqual([DOMANDA, ['assistant', 'Mezza', true]])
    })

    it('PARZ-28 un’altra riga della chat toglie il parziale a giro vivo: lo scatto dopo lo rimette anche senza testo nuovo', async () => {
        const banco = await archivio()
        const { giro, sessione } = await manda(await apri(banco.deposito()))
        giro.stream.onChunk('Mezza')
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(async () => expect(await banco.parziali()).toBe(1))
        await banco.deposito().appendMessage({ id: 'altra', session_id: sessione, role: 'assistant', content: 'nota', state: 'persisted', created_at: ORA })
        expect(await banco.parziali()).toBe(0)
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(async () => expect(await banco.parziali()).toBe(1))
        const scritte = banco.scritture.length
        await passano(TALOS_PARZIALE_OGNI_MS * 5)
        expect(banco.scritture).toHaveLength(scritte) // finché c'è, si guarda e non si scrive
        giro.finisci('Intera')
        await vi.waitFor(async () => expect(await banco.parziali()).toBe(0))
        await passano(TALOS_PARZIALE_OGNI_MS * 2)
        expect(await banco.parziali()).toBe(0)
    })

    /** La prima metà è già sul disco; da qui il modello tace e il disco inciampa. */
    async function inSilenzio() {
        const banco = await archivio()
        const aperta = await apri(banco.deposito())
        const { giro, sessione } = await manda(aperta)
        giro.stream.onChunk('Prima.')
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(async () => expect(await banco.parziali()).toBe(1))
        await passano(0)
        return { banco, giro, sessione, repository: aperta.repository }
    }
    const sulDisco = (banco: Awaited<ReturnType<typeof archivio>>) => (JSON.parse(banco.scritture.at(-1)!) as { content: string }).content

    it('PARZ-31 una scrittura inciampa e poi il modello tace: lo scatto dopo la riscrive', async () => {
        const { banco, giro, repository } = await inSilenzio()
        vi.spyOn(repository, 'savePartialReply').mockRejectedValueOnce(new Error('occupato'))
        giro.stream.onChunk(' Il resto.')
        await passano(TALOS_PARZIALE_OGNI_MS)
        expect(sulDisco(banco)).toBe('Prima.')
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(() => expect(sulDisco(banco)).toBe('Prima. Il resto.'))
    })

    it('PARZ-32 un’altra riga toglie il parziale e rimetterlo inciampa: lo scatto dopo ci riprova', async () => {
        const { banco, sessione, repository } = await inSilenzio()
        const salva = vi.spyOn(repository, 'savePartialReply').mockRejectedValueOnce(new Error('occupato'))
        await banco.deposito().appendMessage({ id: 'altra', session_id: sessione, role: 'assistant', content: 'nota', state: 'persisted', created_at: ORA })
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(() => expect(salva).toHaveBeenCalledTimes(1))
        expect(await banco.parziali()).toBe(0)
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(async () => expect(await banco.parziali()).toBe(1))
    })

    it('PARZ-33 tre letture inciampate, ma non di fila, non spengono la protezione', async () => {
        const { banco, giro, repository } = await inSilenzio()
        const legge = vi.spyOn(repository, 'listPartialReplies')
        for (let i = 0; i < 3; i += 1) {
            legge.mockRejectedValueOnce(new Error('occupato'))
            for (let scatto = 0; scatto < 4; scatto += 1) { await passano(TALOS_PARZIALE_OGNI_MS); await vi.dynamicImportSettled() }
        }
        expect(legge.mock.calls.length).toBeGreaterThanOrEqual(6)
        giro.stream.onChunk(' Dopo l’attrezzo.')
        await passano(TALOS_PARZIALE_OGNI_MS * 2)
        await vi.waitFor(() => expect(sulDisco(banco)).toBe('Prima. Dopo l’attrezzo.'))
    })
})

describe('risposta parziale: il giro finisce', () => {
    it('PARZ-04 fine normale: resta solo la risposta finale, sul disco e dopo la riapertura', async () => {
        const banco = await archivio()
        const aperta = await apri(banco.deposito())
        const { giro, invio, sessione } = await manda(aperta)
        giro.stream.onChunk('Mezza')
        await passano(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(async () => expect(await banco.parziali()).toBe(1))
        giro.finisci('Intera')
        await invio
        expect(await banco.parziali()).toBe(0)
        const dopo = await apri(banco.deposito())
        expect(await righe(dopo.repository, sessione)).toEqual([DOMANDA, ['assistant', 'Intera', false]])
    })

    it('PARZ-05 Stop: una sola risposta interrotta, col testo più nuovo di quello già salvato', async () => {
        const banco = await archivio()
        const aperta = await apri(banco.deposito())
        const { giro, invio, sessione } = await manda(aperta)
        giro.stream.onChunk('Uno ')
        await passano(TALOS_PARZIALE_OGNI_MS)
        giro.stream.onChunk('due')
        aperta.store.stopStreaming()
        await invio
        const dopo = await apri(banco.deposito())
        expect(await righe(dopo.repository, sessione)).toEqual([DOMANDA, ['assistant', 'Uno due', true]])
        expect(await banco.parziali()).toBe(0)
    })

    it('PARZ-06 errore del fornitore a metà: testo interrotto ed errore, e nessun parziale', async () => {
        const banco = await archivio()
        const { giro, invio, sessione } = await manda(await apri(banco.deposito()))
        giro.stream.onChunk('Prima del guasto')
        await passano(TALOS_PARZIALE_OGNI_MS)
        giro.rompi(new Error('provider giù'))
        await invio
        const dopo = await apri(banco.deposito())
        expect((await righe(dopo.repository, sessione)).map((r) => r[0])).toEqual(['user', 'assistant', 'system'])
        expect(await banco.parziali()).toBe(0)
    })

    it('PARZ-07 la fine del parziale sta nella stessa transazione della risposta: se quella fallisce, il parziale resta', async () => {
        const banco = await archivio()
        const repository = banco.deposito()
        await repository.initialize()
        await repository.createSession({ id: 's1', title: 's1', active_model_profile_id: null, created_at: ORA })
        const domanda = { id: 'm1', session_id: 's1', role: 'user' as const, content: 'ciao', state: 'persisted' as const, created_at: ORA }
        await repository.appendMessage(domanda)
        await repository.savePartialReply('s1', 'm1', { content: 'mezza', metadata: { interrupted: true }, model_profile_id: null, created_at: ORA })
        await expect(repository.appendMessage({ ...domanda, role: 'assistant' })).rejects.toThrow() // stesso id: la riga non entra
        expect(await banco.parziali()).toBe(1)
        await repository.appendMessage({ ...domanda, id: 'm2', role: 'assistant' })
        expect(await banco.parziali()).toBe(0)
    })
})

describe('risposta parziale: chat cancellata, domanda rifatta', () => {
    async function conParziale() {
        const banco = await archivio()
        const repository = banco.deposito()
        await repository.initialize()
        await repository.createSession({ id: 's1', title: 's1', active_model_profile_id: null, created_at: ORA })
        await repository.appendMessage({ id: 'm1', session_id: 's1', role: 'user', content: 'ciao', state: 'persisted', created_at: ORA })
        const scrivi = (domanda = 'm1') => repository.savePartialReply('s1', domanda,
            { content: 'mezza', metadata: { interrupted: true }, model_profile_id: null, created_at: ORA })
        await scrivi()
        expect(await banco.parziali()).toBe(1)
        return { banco, repository, scrivi }
    }

    it('PARZ-08 chat cancellata: il parziale va via, e una scrittura in ritardo non lo rimette', async () => {
        const { banco, repository, scrivi } = await conParziale()
        await repository.deleteSession('s1')
        expect(await banco.parziali()).toBe(0)
        await scrivi()
        expect(await banco.parziali()).toBe(0)
        expect(await repository.listPartialReplies()).toEqual([])
    })

    it('PARZ-09 domanda modificata o rifatta: niente parziale vecchio sotto la risposta nuova', async () => {
        const { banco, repository, scrivi } = await conParziale()
        await repository.rewindUserMessage('s1', 'm1', 'm1')
        expect(await banco.parziali()).toBe(0)
        await repository.appendMessage({ id: 'm9', session_id: 's1', role: 'user', content: 'ciao bis', state: 'persisted', created_at: ORA })
        await scrivi('m1') // la scrittura del giro di prima, arrivata tardi
        expect(await banco.parziali()).toBe(0)
        const dopo = await apri(banco.deposito())
        expect(await righe(dopo.repository, 's1')).toEqual([['user', 'ciao bis', false]])
    })

    it('PARZ-10 elenco, messaggi e coda non vedono il parziale: copia ed esportazione leggono solo quelli', async () => {
        const { repository } = await conParziale()
        expect((await repository.listMessages('s1')).map((m) => m.id)).toEqual(['m1'])
        expect(JSON.stringify(await repository.listSessions())).not.toContain('mezza')
        expect(await repository.listComposerQueues()).toEqual([])
        expect(await repository.loadComposerDraft('s1')).toBe('')
    })

    it('PARZ-11 chat temporanea: il parziale non arriva mai al disco', async () => {
        const { banco, repository } = await conParziale()
        const instradato = createTalosEphemeralRoutingRepository({
            durable: repository, ephemeral: createMemoryChatRepository(), isEphemeral: (id: string) => id === 'temp',
        } as Parameters<typeof createTalosEphemeralRoutingRepository>[0])
        const prima = banco.scritture.length
        await instradato.savePartialReply('temp', 'm1', { content: 'segreto', metadata: {}, model_profile_id: null, created_at: ORA })
        expect(banco.scritture).toHaveLength(prima)
    })
})

describe('risposta parziale: quanto scrive', () => {
    it('PARZ-12 una risposta da 60 secondi scrive al più 20 volte', async () => {
        const banco = await archivio()
        const { giro, invio } = await manda(await apri(banco.deposito()))
        for (let mezzo = 0; mezzo < 120; mezzo += 1) {
            giro.stream.onChunk(`p${mezzo} `)
            await passano(500)
        }
        console.info(`PARZ-12 scritture in 60 s: ${banco.scritture.length}`)
        expect(banco.scritture.length).toBeLessThanOrEqual(20)
        expect(banco.scritture.length).toBeGreaterThanOrEqual(15)
        giro.finisci('fine')
        await invio
    })

    function solo(savePartialReply: () => Promise<void>, testo: () => string) {
        return seguiParziale({
            repository: { savePartialReply, listPartialReplies: async () => [{ session_id: 's', content: '', metadata: {}, model_profile_id: null, created_at: ORA }] }, sessionId: 's', userMessageId: 'm', modelProfileId: null, now: () => ORA,
            contenuto: async () => ({ content: testo(), metadata: {} }),
        })
    }

    it('PARZ-13 testo uguale: nessuna scrittura in più', async () => {
        const salva = vi.fn(async () => undefined)
        const parziale = solo(salva, () => 'fermo')
        for (let i = 0; i < 4; i += 1) { parziale.tocca(); await passano(TALOS_PARZIALE_OGNI_MS) }
        expect(salva).toHaveBeenCalledTimes(1)
    })

    it('PARZ-14 mai due scritture insieme, e la chiusura aspetta quella in corso', async () => {
        const fini: Array<() => void> = []
        const salva = vi.fn(() => new Promise<void>((ok) => { fini.push(ok) }))
        let testo = 'a'
        const parziale = solo(salva, () => testo)
        parziale.tocca()
        await passano(TALOS_PARZIALE_OGNI_MS)
        for (let i = 0; i < 5; i += 1) { testo += 'b'; parziale.tocca(); await passano(TALOS_PARZIALE_OGNI_MS) }
        expect(salva).toHaveBeenCalledTimes(1)
        let chiusa = false
        const fine = parziale.chiudi().then(() => { chiusa = true })
        await passano(10)
        expect(chiusa).toBe(false)
        fini[0]!()
        await fine
        await passano(TALOS_PARZIALE_OGNI_MS * 2)
        expect(salva).toHaveBeenCalledTimes(1)
    })

    it('PARZ-15 una scrittura che fallisce non ferma il giro né la risposta, e dopo tre si smette', async () => {
        const banco = await archivio()
        const repository = banco.deposito()
        const guasto = vi.spyOn(repository, 'savePartialReply').mockRejectedValue(new Error('disco pieno'))
        const aperta = await apri(repository)
        const { giro, invio, sessione } = await manda(aperta)
        for (let i = 0; i < 6; i += 1) { giro.stream.onChunk(`p${i} `); await passano(TALOS_PARZIALE_OGNI_MS) }
        expect(guasto).toHaveBeenCalledTimes(3)
        expect(aperta.store.state.streamingText).toBe('p0 p1 p2 p3 p4 p5 ')
        giro.finisci('Intera')
        await invio
        expect(aperta.store.state.lastError).toBeNull()
        expect(await righe(repository, sessione)).toEqual([DOMANDA, ['assistant', 'Intera', false]])
    })
})
