// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { effectScope } from 'vue'
import { createTalosI18n } from '@/i18n'
import { useConversazioneR4 } from '@/composables/useConversazioneR4'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({
        chat: { state: { sending: false, streamingText: null, streamingSessionId: null }, activeSession: { value: { id: 's1', title: 'A' } } },
        toolActivity: { value: [] as Array<{ name: string; detail: string | null }> },
    }),
}))

import chatPc from '../../../../harness-ui/frontend/src/i18n/testi/chat.js'
import appPc from '../../../../harness-ui/frontend/src/i18n/testi/app.js'
import serverPc from '../../../../harness-ui/frontend/src/i18n/testi/server.js'
import { conversazioneDaEventi, senzaRigheInAttesaR4 } from '@/lib/harness/r4/eventiR4'
import { TALOS_APPROVAZIONI_R4, type PonteApprovazioniR4 } from '@/lib/harness/r4/approvazioniPonte'
import { TALOS_METADATA_AVVISO_NUCLEO, type VoceAvvisoNucleoR4 } from '@/lib/harness/r4/avvisiNucleoChiave'
import TalosCodiceR4RigaDiSistema from '@/components/codice/TalosCodiceR4RigaDiSistema.vue'
import TalosMobileMessageList from '@/components/chat/TalosMobileMessageList.vue'
import type { TalosMobileMessageView } from '@/components/chat/mobileChatTypes'

/*
 * Telefono 0.1.57: cinque avvisi del nucleo che la chat del PC mostra (`harness-ui/frontend/src/components/`) e il telefono ignorava.
 * Le frasi attese vengono dai testi del PC, non da una copia scritta qui.
 */
type Composer = { locale: { value: string } }
type Lingua = 'it' | 'en'
let c: Composer
let lingua = 'en'
beforeAll(async () => { c = (await createTalosI18n()).global as unknown as Composer; lingua = c.locale.value; c.locale.value = 'it' })
afterAll(() => { c.locale.value = lingua })

const chat = (chiave: string, valori: Record<string, string> = {}, l: Lingua = 'it') =>
    Object.entries(valori).reduce((t, [n, v]) => t.replaceAll(`{${n}}`, v), (chatPc[l] as Record<string, string>)[chiave]!)
const server = (chiave: string, l: Lingua = 'it') => (serverPc[l] as Record<string, string>)[chiave]!

const CONTROLLO = { runId: 'r1', giro: 2, codice: 'compilatore-assente', perche: 'typescript is not installed', percorso: 'src/a.ts' }
const FILE_CU = { idAvviso: 'cu-1', file: ['settings.json'], copie: ['settings.json.changed'], testo: 'server text' }
const WORKTREE = { childId: 'f1', ramo: 'talos/f1', percorso: '.talos/worktrees/f1', commit: 'abc', sporco: true }
const ASPETTA = { id: 'n1', stato: 'in-attesa', message: 'fallback', messageChiave: 'server.sessionPersistence.lateLineWaiting' }
const SALVATA = { id: 'n1', stato: 'adottata', message: 'saved', messageChiave: 'server.sessionPersistence.lateLineAdded' }
const JOURNAL = { riparato: true, righeScartate: 3, byteScartati: 1234, backup: 'C:\\Users\\x\\journal.bak' }
const CINQUE = [
    ['controllo-spento', 'talos.controllo-spento', CONTROLLO],
    ['file-computer-use', 'talos.file-computer-use-ripristinati', FILE_CU],
    ['worktree-da-unire', 'talos.worktree-da-unire', WORKTREE],
    ['riga-in-attesa', 'talos.riga-in-attesa', ASPETTA],
    ['journal-riparato', 'talos.journal-riparato', JOURNAL],
] as const

type Evento = { type: 'CUSTOM'; name: string; value: unknown }
const evento = (name: string, value: unknown): Evento => ({ type: 'CUSTOM', name, value })
const voceDi = (m: TalosMobileMessageView) => m.metadata[TALOS_METADATA_AVVISO_NUCLEO] as VoceAvvisoNucleoR4 | undefined
const righe = (name: string, ...valori: unknown[]) => conversazioneDaEventi(valori.map((v) => evento(name, v))).messaggi.filter(voceDi)
const giro = (avviso: Evento) => [
    { type: 'RunStarted', runId: 'r1', input: { consegna: 'Vai' } },
    { type: 'TextMessageStart', messageId: 'a1' }, { type: 'TextMessageContent', messageId: 'a1', delta: 'Prima.' }, { type: 'TextMessageEnd', messageId: 'a1' },
    avviso,
    { type: 'TextMessageStart', messageId: 'a2' }, { type: 'TextMessageContent', messageId: 'a2', delta: 'Dopo.' }, { type: 'TextMessageEnd', messageId: 'a2' },
    { type: 'RunFinished', runId: 'r1' },
]
function disegna(name: string, value: unknown, remoto = false) {
    const w = mount(TalosCodiceR4RigaDiSistema, {
        props: { message: righe(name, value)[0]! },
        global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { pcRemoto: () => remoto } as unknown as PonteApprovazioniR4 } },
    })
    return { w, parte: (nome: string) => { const p = w.find(`[data-parte="${nome}"]`); return p.exists() ? p.text() : null } }
}

describe.each(CINQUE)('AN-EV %s', (tipo, name, value) => {
    it('compare nel giro giusto, in italiano e in inglese ha una frase', async () => {
        const { messaggi } = conversazioneDaEventi(giro(evento(name, value)))
        expect(messaggi.map((m) => voceDi(m)?.tipo ?? m.content)).toEqual(['Vai', 'Prima.', tipo, 'Dopo.'])
        const riga = messaggi.find(voceDi)!
        expect([riga.role, riga.state, riga.content, riga.run_id]).toEqual(['system', 'persisted', '', 'r1'])
        const { w, parte } = disegna(name, value)
        const it = parte('cosa')
        expect(w.get('[data-testid="talos-codice-r4-avviso-nucleo"]').attributes('data-tipo')).toBe(tipo)
        c.locale.value = 'en'
        await flushPromises()
        const en = parte('cosa')
        c.locale.value = 'it'
        expect(it && en && it !== en).toBe(true)
        expect(`${it}${en}`).not.toMatch(/[{}]/u)
    })
    it('la rigiocata non la raddoppia, neanche in un giro dopo', () => {
        const avviso = evento(name, value)
        expect(conversazioneDaEventi([...giro(avviso), avviso, { type: 'RunStarted', runId: 'r2' }, structuredClone(avviso)]).messaggi.filter(voceDi)).toHaveLength(1)
    })
    it('un evento storto non mostra niente e la chat continua', () => {
        for (const storto of [undefined, null, 'x', 7, [], {}, { altro: true }, { id: 3, idAvviso: 4, codice: 5, ramo: {}, percorso: [] }]) {
            const { messaggi } = conversazioneDaEventi(giro(evento(name, storto)))
            expect(messaggi.map((m) => m.content).join('|'), JSON.stringify(storto)).toBe('Vai|Prima.Dopo.')
        }
    })
    it('la lista della chat la disegna come riga del Codice', async () => {
        const lista = mount(TalosMobileMessageList, { props: { messages: righe(name, value), sending: false } })
        await flushPromises(); await vi.dynamicImportSettled(); await flushPromises()
        expect(lista.find(`[data-testid="talos-codice-r4-avviso-nucleo"][data-tipo="${tipo}"]`).exists()).toBe(true)
    })
})

describe('AN-FRASI le parole del PC', () => {
    it('controllo delle scritture: nome del file, motivo, testo del server richiuso; mai un percorso intero', () => {
        const { parte } = disegna('talos.controllo-spento', CONTROLLO)
        expect(parte('cosa')).toBe(chat('writeCheck.rowFile', { file: 'src/a.ts' }))
        expect(parte('perche')).toBe(chat('writeCheck.details', { motivo: chat('writeCheck.reasonCompiler') }))
        expect(parte('tecnico')).toBe(CONTROLLO.perche)
        for (const percorso of ['C:\\Users\\x\\a.ts', '/home/x/a.ts', '\\\\pc\\a.ts', undefined]) {
            const senza = disegna('talos.controllo-spento', { ...CONTROLLO, percorso, codice: 'nuovo' })
            expect(senza.parte('cosa')).toBe(chat('writeCheck.row'))
            expect(senza.parte('perche')).toBe(chat('writeCheck.details', { motivo: chat('writeCheck.reasonInternal') }))
        }
        // due file nello stesso giro sono due righe
        expect(righe('talos.controllo-spento', CONTROLLO, { ...CONTROLLO, percorso: 'src/b.ts' })).toHaveLength(2)
    })
    it('file dell’uso del computer: le quattro frasi, e l’avviso che cresce si riscrive dov’è', () => {
        const frase = (v: Record<string, unknown>) => disegna('talos.file-computer-use-ripristinati', { idAvviso: 'cu', ...v }).parte('cosa')
        expect(frase(FILE_CU)).toBe(chat('computerUseFiles.row'))
        expect(frase({ file: ['a'] })).toBe(chat('computerUseFiles.rowPutBack'))
        expect(frase({ nonRimessi: ['a'] })).toBe(chat('computerUseFiles.rowNotPutBack'))
        expect(frase({ altreChiavi: [{ chiave: 'server.computerUseFiles.fingerprintUnreadable' }] })).toBe(chat('computerUseFiles.rowLocked'))
        const dopo = righe('talos.file-computer-use-ripristinati', { idAvviso: 'cu', file: ['a'] }, { idAvviso: 'altro', file: ['b'] }, { idAvviso: 'cu', file: ['a'], copie: ['a.1'] })
        expect(dopo.map((m) => { const v = voceDi(m)!; return [v.chiave, v.tipo === 'file-computer-use' && v.copie] })).toEqual([['cu', true], ['altro', false]])
    })
    it('worktree da unire', () => {
        const attesa = (appPc.it as Record<string, string>)['worktree.toMerge']!.replace('{ramo}', WORKTREE.ramo).replace('{percorso}', WORKTREE.percorso)
        expect(disegna('talos.worktree-da-unire', WORKTREE).parte('cosa')).toBe(attesa)
        expect(righe('talos.worktree-da-unire', { ...WORKTREE, percorso: '' }, { ...WORKTREE, ramo: ' ' })).toEqual([])
    })
    it('riga in attesa: «dispositivo» qui, «computer» quando il nucleo è quello di un PC', () => {
        for (const l of ['it', 'en'] as const) {
            c.locale.value = l
            const delPc = server('sessionPersistence.lateLineWaiting', l)
            expect(delPc).toContain('computer')
            expect(disegna('talos.riga-in-attesa', ASPETTA, true).parte('cosa')).toBe(delPc)
            expect(disegna('talos.riga-in-attesa', ASPETTA).parte('cosa')).toBe(delPc.replace('computer', l === 'it' ? 'dispositivo' : 'device'))
        }
        c.locale.value = 'it'
    })
    it('riga in attesa: diventa salvata dov’è e non torna indietro; alla riapertura del flusso solo l’attesa si toglie', () => {
        const nome = 'talos.riga-in-attesa'
        const salvata = righe(nome, ASPETTA, SALVATA, ASPETTA)
        expect(salvata.map((m) => (voceDi(m) as { salvata: boolean }).salvata)).toEqual([true])
        expect(disegna(nome, SALVATA).parte('cosa')).toBe(server('sessionPersistence.lateLineAdded'))
        const stato = conversazioneDaEventi([evento(nome, { ...ASPETTA, id: 'n2' }), evento(nome, SALVATA), evento('talos.worktree-da-unire', WORKTREE)])
        const riaperta = senzaRigheInAttesaR4(stato)
        expect(riaperta.messaggi.map((m) => voceDi(m)!.chiave)).toEqual(['n1', voceDi(stato.messaggi[2]!)!.chiave])
        expect(senzaRigheInAttesaR4(riaperta)).toBe(riaperta)
    })
    it('il flusso caduto e riaperto: l’attesa salvata nel frattempo non resta, quella che il server rimanda torna una volta sola', async () => {
        const ascoltatori: Record<string, (dati: Record<string, unknown>) => void> = {}
        const flussi: { id: string; percorso: string }[] = []
        const cliente: TalosR4ClientePonte = {
            richiesta: async () => ({ stato: 200, corpo: '{"ok":true,"data":{}}' }),
            apriFlusso: async (f) => { flussi.push(f) },
            chiudiFlusso: async () => undefined,
            addListener: async (nome, a) => { ascoltatori[nome] = a; return { remove: async () => undefined } },
        }
        const pezzo = (...eventi: unknown[]) => ascoltatori.r4Pezzo!({ id: flussi.at(-1)!.id, testo: eventi.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') })
        const aspetta = async () => { for (let i = 0; i < 5; i++) await new Promise((fatto) => setTimeout(fatto, 0)) }
        const nome = 'talos.riga-in-attesa'
        const fine = evento('talos.fine-rigiocata', null)
        const scope = effectScope()
        const conv = scope.run(() => useConversazioneR4({ cliente, cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 0 }))!
        const attese = () => conv.messaggi.value.filter(voceDi).map((m) => voceDi(m)!.chiave)
        await conv.apri(); await aspetta()
        pezzo({ ...evento('talos.worktree-da-unire', WORKTREE), _sequenza: 1 }, evento(nome, ASPETTA), evento(nome, { ...ASPETTA, id: 'n2' }), fine)
        expect(attese().slice(1)).toEqual(['n1', 'n2'])
        ascoltatori.r4Errore!({ id: flussi.at(-1)!.id, motivo: 'SocketException' }); await aspetta()
        expect(flussi).toHaveLength(2)
        pezzo(evento(nome, { ...ASPETTA, id: 'n2' }), fine)
        expect(attese().slice(1)).toEqual(['n2'])
        scope.stop()
    })
    it('conversazione recuperata: titolo, frase, perché; il percorso della copia solo nella parte richiusa', () => {
        const { w, parte } = disegna('talos.journal-riparato', JOURNAL)
        expect(parte('titolo')).toBe(chat('context.recovery.titleRecovered'))
        expect(parte('cosa')).toBe(chat('context.recovery.discardedMany', { n: '3' }))
        expect(parte('tecnico')).toBe(JOURNAL.backup)
        expect(w.get('[data-parte="piega-tecnica"]').attributes('open')).toBeUndefined()
        expect(w.text().split(JOURNAL.backup)).toHaveLength(2)
        const frase = (v: Record<string, unknown>) => disegna('talos.journal-riparato', v).parte('cosa')
        expect(frase({ righeScartate: 1 })).toBe(chat('context.recovery.discardedOne', { n: '1' }))
        expect(frase({ scrittaAltrove: true })).toBe(chat('context.recovery.writtenElsewhere'))
        expect(frase({ rinumerate: 9, doppie: 2 })).toBe(chat('context.recovery.reorderedMany', { n: '2' }))
        expect(frase({ buco: { recuperataFinoAlGiro: 4, deltaScartati: 1 } })).toBe(chat('context.recovery.upToTurn', { g: '4' }))
        const fallita = disegna('talos.journal-riparato', { riparato: false, errore: 'EBUSY' })
        expect(fallita.parte('titolo')).toBe(chat('context.recovery.titleNotRecovered'))
        expect(fallita.parte('spiegazione')).toBe(chat('context.recovery.systemAnswered', { e: 'EBUSY' }))
    })
    it('solo questi cinque: un avviso sconosciuto non mostra niente', () => {
        expect(righe('talos.altro-avviso', { ...CONTROLLO, ...FILE_CU, ...WORKTREE })).toEqual([])
    })
})
