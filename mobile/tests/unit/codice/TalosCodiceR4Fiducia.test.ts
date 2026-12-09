// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { effectScope, nextTick } from 'vue'
import { createTalosI18n } from '@/i18n'
import TalosCodiceR4Fiducia from '@/components/codice/TalosCodiceR4Fiducia.vue'
import { corpoFiduciaR4, fiduciaDaFonteR4, fidataDallaRispostaR4 } from '@/lib/harness/r4/fiduciaR4'
import { creaPonteRemotoR4, type ClientePerIlPonte } from '@/lib/remoto/ponteRemotoR4'
import { useConversazioneR4 } from '@/composables/useConversazioneR4'
import testi from '@/lib/harness/r4/testi/chat-fiducia-r4.json'

/*
 * ⛔ Riga 70 (owner 11/11/2026 13:30 «"Mi fido" anche dal telefono» e 16:35 «Solo per questa chat»): la carta del Codice remoto, la sua
 * forma pura, il ponte e il Codice con un PC finto che risponde come `session.folder-trust` (`operazioni.mjs` `fiduciaPerIlTelefono`).
 * Il percorso vero col PC vero è `tests/unit/remoto/fiduciaDalTelefono70.test.ts`; questa gira anche dove il nucleo non è installato.
 */
type Composer = { locale: { value: string } }
let lingua = 'en'
beforeAll(async () => { lingua = ((await createTalosI18n()).global as unknown as Composer).locale.value })
afterAll(async () => { ((await createTalosI18n()).global as unknown as Composer).locale.value = lingua })
const inLingua = async (l: string) => { ((await createTalosI18n()).global as unknown as Composer).locale.value = l }

describe('riga 70: la forma della fiducia, come il PC', () => {
    it('FID-01 dall\'istantanea o dalla riga: da chiedere, non fidata, solo qui; un PC più vecchio non chiede niente', () => {
        expect(fiduciaDaFonteR4({ fiduciaDaChiedere: true, pienoTrattenuto: true })).toEqual({ daChiedere: true, nonFidata: false, soloQui: false })
        expect(fiduciaDaFonteR4({ fiduciaDaChiedere: true, fiduciaSoloConversazione: true })).toEqual({ daChiedere: true, nonFidata: false, soloQui: true })
        // il «No» vince sulla domanda (`testiRigaFiducia` del PC): niente carta
        expect(fiduciaDaFonteR4({ fiduciaDaChiedere: true, cartellaNonFidata: true })).toEqual({ daChiedere: false, nonFidata: true, soloQui: false })
        expect(fiduciaDaFonteR4({ permessi: 'On request' })).toEqual({ daChiedere: false, nonFidata: false, soloQui: false })
        expect(fiduciaDaFonteR4({ fiduciaDaChiedere: 'true' })).toEqual({ daChiedere: false, nonFidata: false, soloQui: false })
        expect(fiduciaDaFonteR4(null)).toEqual({ daChiedere: false, nonFidata: false, soloQui: false })
        expect(fiduciaDaFonteR4([])).toEqual({ daChiedere: false, nonFidata: false, soloQui: false })
    })

    it('FID-02 il corpo: la conversazione e sì o no, la terza scelta solo su disco intero o casa; la risposta del PC dice la decisione vera', () => {
        expect(corpoFiduciaR4('s1', true, false)).toEqual({ sessionId: 's1', fidata: true })
        expect(corpoFiduciaR4('s1', false, true)).toEqual({ sessionId: 's1', fidata: false, soloPerLaConversazione: true })
        expect(fidataDallaRispostaR4('{"ok":true,"data":{"fidata":false,"cambiate":[]}}', true)).toBe(false)
        expect(fidataDallaRispostaR4('{"ok":true,"data":{}}', true)).toBe(true)
        expect(fidataDallaRispostaR4('non json', false)).toBe(false)
    })

    it('FID-03 il ponte remoto porta la rotta a `session.folder-trust` con SOLO tre chiavi; un id storto non parte', async () => {
        const chiamate: Array<{ op: string; args: Record<string, unknown> }> = []
        const cliente: ClientePerIlPonte = {
            richiesta: vi.fn(async (op: string, args: Record<string, unknown>) => { chiamate.push({ op, args }); return { fidata: true, cambiate: ['s1'] } }),
            iscrivi: vi.fn(async () => ({ sub: 's', disiscrivi: async () => {} })),
            onChiuso: () => {},
        }
        const ponte = creaPonteRemotoR4(cliente)
        const r = await ponte.richiesta({ metodo: 'POST', percorso: '/api/v1/folder-trust',
            corpo: JSON.stringify({ sessionId: 's1', fidata: true, soloPerLaConversazione: true, cartellaLibera: 'C:\\', soloSeMaiChiesta: false }) })
        expect(r.stato).toBe(200)
        expect(chiamate).toEqual([{ op: 'session.folder-trust', args: { sessionId: 's1', fidata: true, soloPerLaConversazione: true } }])
        await ponte.richiesta({ metodo: 'POST', percorso: '/api/v1/folder-trust', corpo: JSON.stringify({ sessionId: 's1', fidata: false, soloPerLaConversazione: 'si' }) })
        expect(chiamate[1]).toEqual({ op: 'session.folder-trust', args: { sessionId: 's1', fidata: false } })
        const storto = await ponte.richiesta({ metodo: 'POST', percorso: '/api/v1/folder-trust', corpo: JSON.stringify({ sessionId: '../x', fidata: true }) })
        expect(storto.stato).toBe(400)
        expect(chiamate).toHaveLength(2)
    })
})

describe('riga 70: il Codice remoto con un PC finto', () => {
    /** Il PC finto: l'evento di adesso con la fotografia, la risposta di `session.folder-trust`, poi la fotografia che il PC annuncia. */
    function pcFinto(istantanea: Record<string, unknown>, risposta: (args: Record<string, unknown>) => unknown) {
        const ascolti: Array<(e: unknown) => void> = []
        let seq = 0
        const annuncia = (foto: Record<string, unknown>) => { for (const a of ascolti) a({ _sequenza: ++seq, type: 'CUSTOM', name: 'talos.impostazioni-sessione', value: { permessi: foto.permessi, istantanea: foto } }) }
        const chiamate: Array<{ op: string; args: Record<string, unknown> }> = []
        const cliente: ClientePerIlPonte = {
            async richiesta(op, args) {
                chiamate.push({ op, args })
                if (op === 'session.folder-trust') return risposta(args)
                if (op === 'sessions.list') return { items: [] }
                return {}
            },
            async iscrivi(_id, _after, onEvento) {
                ascolti.push(onEvento)
                setTimeout(() => annuncia(istantanea), 0)
                return { sub: 's', disiscrivi: async () => {} }
            },
            onChiuso: () => {},
        }
        return { cliente, chiamate, annuncia }
    }
    const aspetta = async () => { for (let i = 0; i < 6; i++) { await new Promise((fatto) => setTimeout(fatto, 0)); await nextTick() } }
    const FOTO = { versione: 4, modello: 'm', reasoning: null, permessi: 'On request', permessiPerAttrezzo: {}, modalitaOperativa: 'normale', nome: 'x' }

    it('FID-04 la domanda arriva con la fotografia; il Sì passa, la pillola torna Accesso pieno; un rifiuto del PC torna con le sue parole', async () => {
        const scope = effectScope()
        let rifiuta = false
        const pc = pcFinto({ ...FOTO, fiduciaDaChiedere: true, pienoTrattenuto: true }, () => {
            if (rifiuta) throw Object.assign(new Error('Folder trust from the device takes only the conversation and yes or no.'), { code: 'BAD_MESSAGE' })
            return { fidata: true, cambiate: ['s1'] }
        })
        const conv = scope.run(() => useConversazioneR4({ cliente: creaPonteRemotoR4(pc.cliente), cartella: '', sessioneId: 's1', attesaRiapertura: () => 0 }))!
        await conv.apri()
        await aspetta()
        expect(conv.fiducia.value).toEqual({ daChiedere: true, nonFidata: false, soloQui: false })
        rifiuta = true
        const no = await conv.rispondiFiducia(true)
        expect(no.ok).toBe(false)
        expect((no as { messaggio: string }).messaggio).toBeTruthy()
        expect(conv.fiducia.value.daChiedere).toBe(true)
        rifiuta = false
        expect(await conv.rispondiFiducia(true)).toEqual({ ok: true })
        expect(conv.fiducia.value).toEqual({ daChiedere: false, nonFidata: false, soloQui: false })
        expect(conv.politica.value.permessi).toBe('Full access')
        await conv.chiudi(); scope.stop()
    })

    it('FID-05 la risposta data dal PC (stessa versione, `riapplicaFiducia`): la carta sparisce e il permesso segue la fotografia', async () => {
        const scope = effectScope()
        const pc = pcFinto({ ...FOTO, fiduciaDaChiedere: true, pienoTrattenuto: true, fiduciaSoloConversazione: true }, () => ({ fidata: true, cambiate: [] }))
        const conv = scope.run(() => useConversazioneR4({ cliente: creaPonteRemotoR4(pc.cliente), cartella: '', sessioneId: 's1', attesaRiapertura: () => 0 }))!
        await conv.apri()
        await aspetta()
        expect(conv.fiducia.value).toEqual({ daChiedere: true, nonFidata: false, soloQui: true })
        pc.annuncia({ ...FOTO, permessi: 'Full access' })
        await aspetta()
        expect(conv.fiducia.value.daChiedere).toBe(false)
        expect(conv.politica.value.permessi).toBe('Full access')
        expect(pc.chiamate.some((c) => c.op === 'session.folder-trust')).toBe(false)
        await conv.chiudi(); scope.stop()
    })
})

describe('riga 70: la carta', () => {
    it('FID-UI-01 in italiano, cartella di progetto: domanda, perché, Sì e No, la nota del No; il clic risponde e i pulsanti si spengono finché il PC risponde', async () => {
        await inLingua('it')
        let fine: (v: { ok: true }) => void = () => {}
        const rispondi = vi.fn(() => new Promise<{ ok: true }>((r) => { fine = r }))
        const carta = mount(TalosCodiceR4Fiducia, { props: { soloQui: false, rispondi } })
        expect(carta.get('[data-testid="talos-codice-r4-fiducia"]').attributes('aria-label')).toBe(testi.it['trust.title'])
        expect(carta.get('[data-parte="perche"]').text()).toBe(testi.it['trust.plainOpen'])
        expect(carta.get('[data-parte="motivo"]').text()).toBe(testi.it['trust.fullAccess'])
        expect(carta.get('[data-scelta="si"]').text()).toBe('Sì, mi fido di questa cartella')
        expect(carta.get('[data-scelta="no"]').text()).toBe('No')
        expect(carta.get('[data-parte="nota"]').text()).toBe(testi.it['trust.noHintOpen'])
        await carta.get('[data-scelta="si"]').trigger('click')
        expect(rispondi).toHaveBeenCalledWith(true)
        expect(carta.get('[data-scelta="si"]').attributes('disabled')).toBeDefined()
        expect(carta.get('[data-scelta="no"]').attributes('disabled')).toBeDefined()
        fine({ ok: true })
        await flushPromises()
        expect(carta.find('[data-parte="errore"]').exists()).toBe(false)
    })

    it('FID-UI-02 in inglese, disco intero o casa: il Sì è «solo per questa conversazione»; un errore resta nella carta e i pulsanti tornano', async () => {
        await inLingua('en')
        const rispondi = vi.fn(async (_si: boolean) => ({ ok: false as const, messaggio: 'The computer did not answer in time.' }))
        const carta = mount(TalosCodiceR4Fiducia, { props: { soloQui: true, rispondi } })
        expect(carta.get('[data-testid="talos-codice-r4-fiducia"]').attributes('data-solo-qui')).toBe('')
        expect(carta.get('[data-parte="perche"]').text()).toBe(testi.en['trust.plainWide'])
        expect(carta.get('[data-scelta="si"]').text()).toBe('Trust for this conversation only')
        await carta.get('[data-scelta="no"]').trigger('click')
        await flushPromises()
        expect(rispondi).toHaveBeenCalledWith(false)
        expect(carta.get('[data-parte="errore"]').text()).toBe('Trust was not saved: The computer did not answer in time.')
        expect(carta.get('[data-parte="errore"]').attributes('role')).toBe('alert')
        expect(carta.get('[data-scelta="si"]').attributes('disabled')).toBeUndefined()
    })
})
