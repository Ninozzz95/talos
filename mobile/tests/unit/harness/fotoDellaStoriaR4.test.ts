import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, shallowRef } from 'vue'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import type { TalosMobileMessageView } from '@/components/chat/mobileChatTypes'
import { clienteConFotoR4, creaSceltaFotoR4, FERMO_PER_LA_SCELTA, sorvegliaSceltaFotoR4, type FermoR4 } from '@/lib/harness/r4/fotoDellaStoriaR4'

const MODELLO = 'openai:gpt-vede'
const bolla = (...foto: string[]) => ({ attachments: foto.map((id) => ({ vault_file_id: id })) }) as unknown as TalosMobileMessageView

/** Una schermata del Codice con le sue scelte; `risposta` è ciò che la persona dice, `null` = la frase dell'illeggibile. */
function scena() {
    const conv = {
        sessioneId: ref<string | null>('s1'), messaggi: ref([bolla('r4:a')]), storiaFinita: ref(true), collegamentoPerso: ref(false),
        modello: ref<string | null>(MODELLO), errore: ref<FermoR4 | null>(null),
    }
    const s = {
        conv, aperta: conv as typeof conv | null, scelta: 'ask' as unknown, fornitore: { id: 'uno', indirizzo: null as string | null, inCambio: false }, letture: [] as string[], prima: null as Promise<void> | null,
        si: true, chiesto: [] as [number, boolean][], siDellaBozza: ref(false), errore: ref<string | null>(null),
        modelli: [] as unknown[], contesto: { modelloDelRiassunto: null, riservaDelRiassunto: null } as Record<string, unknown>,
    }
    const cliente = { richiesta: async ({ percorso }: { percorso: string }) => (s.letture.push(percorso), await s.prima, {
        stato: 200, corpo: JSON.stringify({ ok: true, data: percorso.endsWith('/models') ? { modelli: s.modelli } : s.contesto }),
    }) } as unknown as TalosR4ClientePonte
    const porta = creaSceltaFotoR4({ cliente: () => cliente, storia: () => s.aperta, consenso: () => s.scelta, fornitore: () => s.fornitore, t: (c) => c },
        s.errore, s.siDellaBozza, async (quante, gia) => {
            s.chiesto.push([quante, gia])
            if (s.scelta === 'unreadable') s.errore.value = 'chat.imageConsentUnreadable'
            const si = s.scelta === 'ask' && (gia || s.si)
            if (si) s.siDellaBozza.value = true // come `rispondi`
            return si
        })
    return Object.assign(s, porta)
}
const domande = (s: ReturnType<typeof scena>) => s.chiesto.filter(([, gia]) => !gia).length

// I sì vivono quanto l'app: ogni prova parte da una scelta appena cambiata.
beforeEach(() => { sorvegliaSceltaFotoR4(() => 'deny'); sorvegliaSceltaFotoR4(() => 'ask') })
afterEach(() => { vi.useRealTimers() })

describe('le foto già nella conversazione del Codice', () => {
    it('FS-01 ogni giro che parte dal dispositivo chiede prima; fermare e annullare no', async () => {
        const vera = vi.fn(async () => ({ stato: 200, corpo: '{}' }))
        const fermo = vi.fn(async (): Promise<FermoR4 | null> => ({ code: 'X', message: 'frase' }))
        const cliente = clienteConFotoR4({ richiesta: vera } as unknown as TalosR4ClientePonte, fermo)
        const manda = (fine: string) => cliente.richiesta({ metodo: 'POST', percorso: `/api/v1/sessions/s%201/${fine}`, corpo: '{}' })
        for (const fine of ['resume', 'queue', 'queue/invia', 'approve', 'question', 'plan-decision', 'compact']) {
            const esito = await manda(fine)
            expect([fine, esito.stato, JSON.parse(esito.corpo).error]).toEqual([fine, 422, { code: 'X', message: 'frase' }])
        }
        expect(fermo).toHaveBeenCalledWith('s 1')
        expect(vera).not.toHaveBeenCalled()
        for (const fine of ['stop', 'queue/annulla', 'settings']) expect((await manda(fine)).stato).toBe(200)
        fermo.mockResolvedValue(null)
        expect((await manda('approve')).stato).toBe(200)
    })

    it('FS-02 il sì vale per quelle foto e quel destinatario: foto nuova, altro fornitore o altro indirizzo richiedono', async () => {
        const s = scena()
        expect(await s.fermoDellaStoria()).toBeNull()
        expect(s.siDellaBozza.value).toBe(false)
        await s.fermoDellaStoria()
        expect(domande(s)).toBe(1)
        await s.possono(['r4:b'])
        expect(domande(s)).toBe(2)
        s.siDellaBozza.value = false
        s.fornitore.id = 'due'
        await s.fermoDellaStoria()
        expect(domande(s)).toBe(3)
        s.fornitore.indirizzo = 'https://altrove.example/v1'
        await s.fermoDellaStoria()
        expect(domande(s)).toBe(4)
        await s.fermoDellaStoria()
        expect(domande(s)).toBe(4)
    })

    it('FS-03 il sì resta quando si esce e si rientra, e una scelta cambiata lo cancella', async () => {
        const scelta = ref('ask')
        sorvegliaSceltaFotoR4(() => scelta.value)
        await scena().fermoDellaStoria()
        const rientro = scena()
        await rientro.fermoDellaStoria()
        expect(domande(rientro)).toBe(0)
        scelta.value = 'deny'
        scelta.value = 'ask' // anche se torna subito com'era
        await rientro.fermoDellaStoria()
        expect(domande(rientro)).toBe(1)
    })

    it('FS-04 la storia che non è finita si aspetta; a pezzi, si chiede per tutte le foto insieme', async () => {
        const s = scena()
        s.conv.storiaFinita.value = false
        s.conv.messaggi.value = []
        let esito: unknown = 'aspetta'
        const parte = s.possono([]).then((si) => { esito = si })
        for (let i = 0; i < 40; i++) await Promise.resolve() // fin dove arriva senza la storia
        s.conv.messaggi.value = [bolla('r4:a')]
        await nextTick()
        s.conv.messaggi.value = [bolla('r4:a'), bolla('r4:b')]
        await nextTick()
        expect([esito, s.chiesto]).toEqual(['aspetta', []])
        s.conv.storiaFinita.value = true
        await parte
        expect([esito, s.chiesto]).toEqual([true, [[2, false]]])
    })

    it.each([
        ['il flusso cade', (s: ReturnType<typeof scena>) => { s.conv.collegamentoPerso.value = true }],
        ['si apre un’altra conversazione', (s: ReturnType<typeof scena>) => { s.aperta = null; s.conv.collegamentoPerso.value = true }],
        ['passa il tempo', () => { vi.advanceTimersByTime(15_000) }],
    ] as const)('FS-05 storia mai arrivata (%s): non parte e lo dice', async (_nome, fai) => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        const s = scena()
        s.conv.storiaFinita.value = false
        const parte = s.fermoDellaStoria()
        for (let i = 0; i < 20; i++) await Promise.resolve()
        fai(s)
        expect(await parte).toEqual({ code: 'TALOS_STORIA_NON_ARRIVATA', message: 'chat.imageHistoryNotLoaded' })
        expect(s.chiesto).toEqual([])
    })

    it('FS-06 «sempre», o nessuna sessione: nessuna attesa', async () => {
        const s = scena()
        s.conv.storiaFinita.value = false
        s.scelta = 'allow'
        expect(await s.possono([])).toBe(true)
        s.scelta = 'deny'
        s.conv.sessioneId.value = null
        expect(await s.possono([])).toBe(true)
        expect(s.chiesto).toEqual([])
    })

    const vede = { id: MODELLO, inputModalities: ['text', 'image'] }
    const nonVede = { id: MODELLO, inputModalities: ['text'] }
    it.each([
        ['non vede: il nucleo le toglie', [nonVede], {}, true],
        ['vede', [vede], {}, false],
        ['vista ignota', [{ id: MODELLO, inputModalities: [] }], {}, false],
        ['fuori dal catalogo', [], {}, false],
        ['non vede, ma quello dei riassunti sì', [nonVede, { id: 'altro', inputModalities: ['image'] }], { modelloDelRiassunto: 'altro' }, false],
        ['non vede, nemmeno quello dei riassunti', [nonVede, { id: 'altro', inputModalities: ['text'] }], { modelloDelRiassunto: 'altro' }, true],
        ['non vede, ma c’è una riserva dei riassunti', [nonVede], { riservaDelRiassunto: 'altro' }, false],
        ['non vede, impostazioni dei riassunti ignote', [nonVede], { modelloDelRiassunto: undefined }, false],
    ] as const)('FS-07 «mai» e un modello che %s', async (_nome, modelli, contesto, parte) => {
        const s = scena()
        s.scelta = 'deny'
        s.modelli = [...modelli]
        Object.assign(s.contesto, contesto)
        expect((await s.fermoDellaStoria())?.code ?? 'parte').toBe(parte ? 'parte' : FERMO_PER_LA_SCELTA)
    })

    it.each([
        ['il modello', (s: ReturnType<typeof scena>) => { s.conv.modello.value = 'openai:altro' }, FERMO_PER_LA_SCELTA],
        ['l’indirizzo', (s: ReturnType<typeof scena>) => { s.fornitore.indirizzo = 'https://altrove.example/v1' }, FERMO_PER_LA_SCELTA],
        ['un cambio ancora in corso', (s: ReturnType<typeof scena>) => { s.fornitore.inCambio = true }, 'TALOS_STORIA_NON_ARRIVATA'],
    ] as const)('FS-09 «mai», modello cieco e rete lenta: se intanto cambia %s, le foto non partono', async (_nome, cambia, codice) => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
        const s = scena()
        s.scelta = 'deny'
        s.modelli = [nonVede]
        let arriva!: () => void
        s.prima = new Promise((ok) => { arriva = ok })
        const parte = s.fermoDellaStoria()
        for (let i = 0; i < 20; i++) await Promise.resolve()
        cambia(s)
        arriva()
        for (let i = 0; i < 40; i++) await Promise.resolve()
        vi.advanceTimersByTime(15_000)
        expect((await parte)?.code).toBe(codice)
    })

    it('FS-10 un tetto solo per letture e storia, e l’invio non rilegge quello che ha appena letto', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
        const s = scena()
        s.scelta = 'deny'
        s.modelli = [nonVede]
        expect([await s.possono([]), await s.fermoDellaStoria(), s.letture.length]).toEqual([true, null, 2])
        expect([await s.fermoDellaStoria(), s.letture.length]).toEqual([null, 4])
        const lenta = scena()
        lenta.scelta = 'deny'
        lenta.conv.storiaFinita.value = false
        lenta.prima = new Promise(() => undefined)
        let esito: unknown = 'aspetta'
        void lenta.fermoDellaStoria().then((f) => { esito = f?.code })
        for (let i = 0; i < 20; i++) await Promise.resolve()
        await vi.advanceTimersByTimeAsync(15_001)
        expect(esito).toBe('TALOS_STORIA_NON_ARRIVATA')
    })

    it('FS-11 il modello cambiato a domanda aperta: il sì era per l’altro, e si chiede di nuovo', async () => {
        const s = scena()
        const chiesto = s.chiesto.push.bind(s.chiesto)
        s.chiesto.push = (...c) => { if (s.chiesto.length === 0) s.fornitore.id = 'due'; return chiesto(...c) }
        expect(await s.fermoDellaStoria()).toBeNull()
        expect(domande(s)).toBe(2)
    })

    it('FS-12 chi passa a un’altra conversazione non trova lì l’errore di quella di prima', async () => {
        const s = scena()
        const prima = s.conv
        const dopo = { ...prima, errore: ref<FermoR4 | null>(null) }
        const aperta = shallowRef(prima)
        Object.defineProperty(s, 'aperta', { get: () => aperta.value })
        prima.storiaFinita.value = false
        s.errore.value = 'della nuova'
        const parte = s.possono([])
        for (let i = 0; i < 40; i++) await Promise.resolve()
        aperta.value = dopo
        expect(await parte).toBe(false)
        expect([prima.errore.value, dopo.errore.value, s.errore.value, s.chiesto]).toEqual([null, null, 'della nuova', []])
    })

    it('FS-08 una scelta illeggibile ha la sua frase, un «mai» la sua', async () => {
        const s = scena()
        s.scelta = 'unreadable'
        expect((await s.fermoDellaStoria())?.message).toBe('chat.imageHistoryUnreadable')
        s.scelta = 'deny'
        expect((await s.fermoDellaStoria())?.message).toBe('chat.imageHistoryStopped')
        expect(s.conv.errore.value?.message).toBe('chat.imageHistoryStopped')
    })
})
