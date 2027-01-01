import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { createSqliteChatRepository } from '@/repositories/sqliteChatRepository'
import { TALOS_CHAT_DATABASE_UPGRADES } from '@/persistence/chatDatabaseSchema'
import type { TalosChatRepository } from '@/repositories/chatRepository'
import { createSqlJsConnection } from '../repositories/sqlJsConnection'
import { talosTestT } from '../../helpers/talosTestI18n'

/** Riga 319, punto 1b: il testo del Codice resta sul disco finché il PC non dà la ricevuta. Deposito vero, SQLite in memoria. */
const banco = vi.hoisted(() => ({ repository: null as unknown }))
vi.mock('@/repositories/productionChatRepositorySingleton', () => ({ get productionChatRepository() { return banco.repository } }))

const disco = (id: string, pc = 'qui') => (banco.repository as TalosChatRepository).loadComposerDraft(`codice:${pc}:${id}`)

/** L'app appena aperta: moduli nuovi, stesso disco. */
async function app() {
    vi.resetModules()
    const modulo = await import('@/composables/useBozzaCodiceR4')
    const schermata = (pcId: string | null = null) => {
        const scope = effectScope()
        const bozza = scope.run(() => modulo.useBozzaCodiceR4(talosTestT('it'), pcId))!
        return { ...bozza, esci: () => scope.stop() }
    }
    return { modulo, schermata }
}

function consegna() {
    let finisci!: (ricevuta: boolean) => void
    const promessa = new Promise<boolean>((ok) => { finisci = ok })
    const azione = vi.fn(() => promessa)
    return { azione, finisci }
}
/** Più della pausa con cui la bozza va sul disco (250 ms). */
const unPo = () => new Promise((ok) => setTimeout(ok, 350))

beforeEach(async () => {
    const connection = await createSqlJsConnection()
    for (const upgrade of TALOS_CHAT_DATABASE_UPGRADES) for (const statement of upgrade.statements) await connection.execute(statement)
    const repository = createSqliteChatRepository({ platform: 'web', connect: async () => connection, persist: async () => undefined, close: async () => undefined })
    await repository.initialize()
    banco.repository = repository
})

describe('bozza del Codice fino alla ricevuta', () => {
    it('BOZZA-01 il campo si svuota subito, il testo resta sul disco; con la ricevuta sparisce e non torna', async () => {
        const { schermata } = await app()
        const s = schermata()
        s.apri('s1')
        await unPo()
        s.prompt.value = 'aggiusta il test'
        const { azione, finisci } = consegna()
        const invio = s.manda('aggiusta il test', azione)
        expect(s.prompt.value).toBe('')
        await vi.waitFor(async () => expect(await disco('s1')).toBe('aggiusta il test'))
        await unPo()
        expect(await disco('s1')).toBe('aggiusta il test')
        finisci(true)
        expect(await invio).toBe(true)
        await vi.waitFor(async () => expect(await disco('s1')).toBe(''))
        const dopo = (await app()).schermata()
        dopo.apri('s1')
        await unPo()
        expect(dopo.prompt.value).toBe('')
    })

    it('BOZZA-02 app chiusa prima della ricevuta: riaprendo il testo è nel campo, e non riparte da solo', async () => {
        const s = (await app()).schermata()
        s.apri('s1')
        await unPo()
        const { azione } = consegna()
        void s.manda('testo lungo da non perdere', azione)
        await vi.waitFor(async () => expect(await disco('s1')).toBe('testo lungo da non perdere'))
        const dopo = (await app()).schermata()
        dopo.apri('s1')
        await vi.waitFor(() => expect(dopo.prompt.value).toBe('testo lungo da non perdere'))
        await unPo()
        expect(azione).toHaveBeenCalledTimes(1)
    })

    it('BOZZA-03 invio fallito: il testo torna nel campo, davanti a ciò che si è scritto nel frattempo', async () => {
        const s = (await app()).schermata()
        s.apri('s1')
        await unPo()
        const { azione, finisci } = consegna()
        const invio = s.manda('primo', azione)
        s.prompt.value = 'secondo'
        await unPo()
        expect(await disco('s1')).toBe('primo\n\nsecondo')
        finisci(false)
        expect(await invio).toBe(false)
        expect(s.prompt.value).toBe('primo\n\nsecondo')
        await unPo()
        expect(await disco('s1')).toBe('primo\n\nsecondo')
    })

    it('BOZZA-04 ricevuta arrivata mentre si scrive altro: resta solo il testo nuovo', async () => {
        const s = (await app()).schermata()
        s.apri('s1')
        await unPo()
        const { azione, finisci } = consegna()
        const invio = s.manda('mandato', azione)
        s.prompt.value = 'nuovo'
        await unPo()
        finisci(true)
        await invio
        expect(s.prompt.value).toBe('nuovo')
        await vi.waitFor(async () => expect(await disco('s1')).toBe('nuovo'))
    })

    it('BOZZA-05 una bozza per conversazione e per PC', async () => {
        const { schermata } = await app()
        const s = schermata()
        s.apri('s1')
        await unPo()
        s.prompt.value = 'bozza uno'
        s.apri('s2')
        await unPo()
        expect(s.prompt.value).toBe('')
        s.prompt.value = 'bozza due'
        s.apri('s1')
        await vi.waitFor(() => expect(s.prompt.value).toBe('bozza uno'))
        s.apri('s2')
        await vi.waitFor(() => expect(s.prompt.value).toBe('bozza due'))
        const altroPc = schermata('pc-1')
        altroPc.apri('s1')
        await unPo()
        expect(altroPc.prompt.value).toBe('')
    })

    it('BOZZA-06 sessione nuova: quando nasce, il testo senza ricevuta la segue', async () => {
        const s = (await app()).schermata()
        s.apri(null)
        await unPo()
        const { azione, finisci } = consegna()
        const invio = s.manda('crea il progetto', azione)
        await vi.waitFor(async () => expect(await disco('new')).toBe('crea il progetto'))
        s.nata('s9')
        await vi.waitFor(async () => expect([await disco('new'), await disco('s9')]).toEqual(['', 'crea il progetto']))
        finisci(true)
        await invio
        await vi.waitFor(async () => expect(await disco('s9')).toBe(''))
        expect(s.prompt.value).toBe('')
    })

    it('BOZZA-07 cambio di conversazione durante l’invio: il fallimento torna a chi l’ha mandato', async () => {
        const s = (await app()).schermata()
        s.apri('s1')
        await unPo()
        const { azione, finisci } = consegna()
        const invio = s.manda('per s1', azione)
        s.apri('s2')
        await unPo()
        s.prompt.value = 'per s2'
        finisci(false)
        await invio
        expect(s.prompt.value).toBe('per s2')
        s.apri('s1')
        await vi.waitFor(() => expect(s.prompt.value).toBe('per s1'))
    })

    it('BOZZA-08 schermata chiusa e riaperta durante l’invio: niente doppione, e il fallimento arriva nel campo nuovo', async () => {
        const { schermata } = await app()
        const s = schermata()
        s.apri('s1')
        await unPo()
        const { azione, finisci } = consegna()
        const invio = s.manda('in viaggio', azione)
        s.esci()
        const dopo = schermata()
        dopo.apri('s1')
        await unPo()
        expect(dopo.prompt.value).toBe('') // è ancora in viaggio, l'app è viva
        dopo.prompt.value = 'scritto dopo'
        finisci(false)
        await invio
        expect(dopo.prompt.value).toBe('in viaggio\n\nscritto dopo')
        await vi.waitFor(async () => expect(await disco('s1')).toBe('in viaggio\n\nscritto dopo'))
    })

    it('BOZZA-09 sessione cancellata: la bozza va via; disco guasto: l’invio va avanti', async () => {
        const { modulo, schermata } = await app()
        const s = schermata()
        s.apri('s1')
        await unPo()
        s.prompt.value = 'bozza'
        await vi.waitFor(async () => expect(await disco('s1')).toBe('bozza'))
        await modulo.dimenticaBozzaCodice('s1')
        expect(await disco('s1')).toBe('')
        vi.spyOn(banco.repository as TalosChatRepository, 'saveComposerDraft').mockRejectedValue(new Error('disco pieno'))
        expect(await s.manda('parte lo stesso', async () => true)).toBe(true)
        expect(s.prompt.value).toBe('')
    })

    it('BOZZA-10 PC dimenticato: via le bozze di tutte le sue conversazioni, solo le sue, e un invio in viaggio non le rimette', async () => {
        const { modulo, schermata } = await app()
        const repository = banco.repository as TalosChatRepository
        await repository.saveComposerDraft('codice:pc-1:vecchia', 'di un altro giorno')
        await repository.saveComposerDraft('codice:pc-10:s1', 'di un altro PC')
        await repository.saveComposerDraft('codice:qui:s1', 'di questo telefono')
        const s = schermata('pc-1')
        s.apri('s1')
        await unPo()
        const { azione, finisci } = consegna()
        const invio = s.manda('in viaggio', azione)
        await vi.waitFor(async () => expect(await disco('s1', 'pc-1')).toBe('in viaggio'))
        s.esci()
        await modulo.dimenticaBozzeDelPc('pc-1')
        finisci(false)
        await invio
        await unPo()
        expect([await disco('s1', 'pc-1'), await disco('vecchia', 'pc-1'), await disco('s1', 'pc-10'), await disco('s1')])
            .toEqual(['', '', 'di un altro PC', 'di questo telefono'])
    })
})

describe('bozza del Codice: scrivere mentre quella di prima si sta ancora caricando', () => {
    /** Il disco risponde quando lo dice la prova. */
    async function discoLento() {
        const repository = banco.repository as TalosChatRepository
        await repository.saveComposerDraft('codice:qui:s1', 'di ieri')
        const vera = repository.loadComposerDraft.bind(repository)
        let rispondi!: () => void
        const attesa = new Promise<void>((ok) => { rispondi = ok })
        const spia = vi.spyOn(repository, 'loadComposerDraft').mockImplementation(async (scope) => { await attesa; return vera(scope) })
        return { rispondi: () => { rispondi(); spia.mockRestore() } }
    }

    it('BOZZA-11 si continua a scrivere: restano la bozza vecchia e tutto il testo nuovo, nel campo e sul disco', async () => {
        const { schermata } = await app()
        const { rispondi } = await discoLento()
        const s = schermata()
        s.apri('s1')
        s.prompt.value = 'ap'
        await unPo()
        s.prompt.value = 'appena scritto'
        rispondi()
        await vi.waitFor(() => expect(s.prompt.value).toBe('di ieri\n\nappena scritto'))
        s.prompt.value += ' e ancora'
        await unPo()
        expect(await disco('s1')).toBe('di ieri\n\nappena scritto e ancora')
    })

    it('BOZZA-12 si esce prima che il disco risponda: niente si perde, che si sia scritto o no', async () => {
        for (const [scritto, atteso] of [['', 'di ieri'], ['nuovo', 'di ieri\n\nnuovo']] as const) {
            const { schermata } = await app()
            const { rispondi } = await discoLento()
            const s = schermata()
            s.apri('s1')
            if (scritto) s.prompt.value = scritto
            s.apri('s2')
            rispondi()
            await unPo()
            expect(s.prompt.value).toBe('')
            expect(await disco('s1')).toBe(atteso)
            s.apri('s1')
            await vi.waitFor(() => expect(s.prompt.value).toBe(atteso))
        }
    })

    it('BOZZA-13 schermata chiusa prima che il disco risponda: il testo nuovo va sul disco sotto quello di prima', async () => {
        const { schermata } = await app()
        const { rispondi } = await discoLento()
        const s = schermata()
        s.apri('s1')
        s.prompt.value = 'nuovo'
        s.esci()
        rispondi()
        await vi.waitFor(async () => expect(await disco('s1')).toBe('di ieri\n\nnuovo'))
    })
})
