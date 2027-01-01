// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import TalosCodiceR4Coda from '@/components/codice/TalosCodiceR4Coda.vue'
import TalosCodiceR4ModoSheet from '@/components/codice/TalosCodiceR4ModoSheet.vue'
import { useTalosLocalization } from '@/i18n'
import { statoCodaR4 } from '@/lib/harness/r4/codaR4'
import { creaMessaggiDuranteIlLavoroR4, type MessaggiDuranteIlLavoroR4 } from '@/lib/harness/r4/messaggiDuranteIlLavoroR4'
import { creaPonteRemotoR4, type ClientePerIlPonte } from '@/lib/remoto/ponteRemotoR4'

/**
 * Riga 316, N1f-P4: «Messaggi mentre TALOS lavora» sul telefono. Il PC finto sta dietro il ponte remoto vero e segue
 * `operazioni.mjs` (`message-during-run.settings`, sola lettura) e `servizio-impostazioni.mjs` (`app-settings.apply`: `cambi` col
 * valore pubblico, oppure `cambi` vuoto e la chiave in `gia`).
 */
type Quando = 'subito' | 'fine'
type Args = Record<string, unknown>
const PUBBLICO = { subito: 'stepEnd', fine: 'workEnd' } as const
const CHIAVE = 'chat.messageDuringRun'
const errore = (code: string, stato?: number) => Object.assign(new Error('no'), { code, ...(stato ? { stato } : {}) })
function computer(iniziale: Quando = 'subito') {
    const pc = {
        valore: iniziale, chiamate: [] as Array<[string, Args]>, attesa: null as null | Promise<void>,
        leggere: null as null | (() => unknown), scrivere: null as null | ((v: string) => unknown),
    }
    const richiesta = async (op: string, args: Args = {}) => {
        pc.chiamate.push([op, args])
        if (op === 'message-during-run.settings') {
            if (pc.leggere) return pc.leggere()
            return { messageDuringRun: pc.valore }
        }
        if (op !== 'app-settings.apply') throw errore('UNKNOWN_OPERATION')
        if (pc.attesa) await pc.attesa
        const { value } = (args.corpo as { changes: Array<{ key: string; value: string }> }).changes[0]!
        if (pc.scrivere) return pc.scrivere(value)
        const prima = PUBBLICO[pc.valore]
        if (prima === value) return { ricevuta: null, cambi: [], gia: [CHIAVE], revisione: 3 }
        pc.valore = value === 'workEnd' ? 'fine' : 'subito'
        return { ricevuta: { id: 'r1' }, cambi: [{ chiave: CHIAVE, prima, dopo: value }], gia: [], revisione: 4 }
    }
    const cliente = { richiesta, iscrivi: async () => ({ sub: 's', disiscrivi: async () => {} }), onChiuso: () => {} } as unknown as ClientePerIlPonte
    const ponte = creaPonteRemotoR4(cliente)
    return Object.assign(pc, { durante: creaMessaggiDuranteIlLavoroR4(() => ponte), scritture: () => pc.chiamate.filter(([op]) => op === 'app-settings.apply') })
}
type Computer = ReturnType<typeof computer>

const montati: VueWrapper[] = []
async function asciuga() { for (let i = 0; i < 4; i++) { await flushPromises(); await vi.dynamicImportSettled() } }
async function foglio(durante?: MessaggiDuranteIlLavoroR4, altro: Record<string, unknown> = {}) {
    const w = mount(TalosCodiceR4ModoSheet, {
        attachTo: document.body, global: { stubs: { teleport: true } },
        props: {
            modalita: 'normale', permesso: null, riassunto: { testo: '', suggerimento: 'a\nb', gruppi: [], parziali: [], spenti: [] }, giroInCorso: true,
            scegliModo: async () => ({ ok: true }), scegliPermesso: async () => ({ ok: true }), durante, ...altro,
        },
    })
    montati.push(w)
    await asciuga()
    return w
}
async function striscia(durante: MessaggiDuranteIlLavoroR4 | undefined, voci = 1, conRevisione = true) {
    const coda = statoCodaR4({ voci: Array.from({ length: voci }, (_, i) => ({ id: `v${i}`, testo: `t${i}` })), inPausa: false, ...(conRevisione ? { revisione: 4 } : {}) })
    const w = mount(TalosCodiceR4Coda, {
        attachTo: document.body, global: { stubs: { teleport: true } },
        props: { coda, giroVivo: true, sessioneId: 's1', richiesta: async () => null, alCompositore: () => {}, durante },
    })
    montati.push(w)
    await asciuga()
    return w
}
const gruppo = (w: VueWrapper) => w.find('[data-parte="messaggi-durante"]')
const voce = (w: VueWrapper, v: Quando) => w.get(`[data-quando="${v}"]`)
const scelte = (w: VueWrapper) => (['subito', 'fine'] as const).map((v) => voce(w, v).attributes('aria-checked'))
const premi = async (w: VueWrapper, v: Quando) => { await voce(w, v).trigger('click'); await asciuga() }
const avviso = (w: VueWrapper) => { const x = w.find('[data-parte="esito"]'); return x.exists() ? [x.attributes('role'), x.text()] : null }
const NON_SALVATO = 'Not saved: your choice is back where it was. Try again.'
const nonSalvato = async (w: VueWrapper) => { expect(avviso(w)).toEqual(['alert', NON_SALVATO]) }

beforeEach(async () => { await useTalosLocalization().setMode('en') })
afterEach(async () => { montati.splice(0).forEach((w) => w.unmount()); await useTalosLocalization().setMode('en'); document.body.innerHTML = '' })

describe('«Messaggi mentre TALOS lavora» nel foglio (riga 316, N1f-P4)', () => {
    it('DUR-01 in fondo al foglio, con le parole della pagina, la scelta del PC accesa, usabile a giro in corso', async () => {
        const w = await foglio(computer('fine').durante)
        const sezioni = w.findAll('section')
        expect(sezioni.at(-1)!.attributes('data-parte')).toBe('messaggi-durante')
        expect(gruppo(w).text()).toBe('Messages while TALOS is workingApplies to messages you send with Enter. “Send now” always works.Read as soon as the current step endsRead when the work is done')
        expect(scelte(w)).toEqual(['false', 'true'])
        expect((voce(w, 'subito').element as HTMLButtonElement).disabled).toBe(false)
        const radio = gruppo(w).get('[role="radiogroup"]')
        expect(document.getElementById(radio.attributes('aria-labelledby')!)?.textContent).toBe('Messages while TALOS is working')
        expect(document.getElementById(radio.attributes('aria-describedby')!)?.textContent).toContain('Applies to messages')
        expect((['subito', 'fine'] as const).map((v) => voce(w, v).attributes('tabindex'))).toEqual(['-1', '0'])
        await useTalosLocalization().setMode('it')
        await asciuga()
        expect(gruppo(w).text()).toBe('Messaggi mentre TALOS lavoraVale per i messaggi che mandi con Invio. «Invia ora» funziona sempre.Letti appena finisce il passo in corsoLetti alla fine del lavoro')
    })

    it('DUR-02 le due scelte: una richiesta ciascuna, coi nomi del PC; toccare quella accesa non chiede niente', async () => {
        const pc = computer('subito')
        const w = await foglio(pc.durante)
        await premi(w, 'subito')
        expect(pc.scritture()).toEqual([])
        await premi(w, 'fine')
        expect(pc.scritture()).toEqual([['app-settings.apply', { corpo: { changes: [{ key: CHIAVE, value: 'workEnd' }] } }]])
        expect([scelte(w), pc.valore, avviso(w)]).toEqual([['false', 'true'], 'fine', null])
        await premi(w, 'subito')
        expect(pc.scritture().at(-1)).toEqual(['app-settings.apply', { corpo: { changes: [{ key: CHIAVE, value: 'stepEnd' }] } }])
        expect([scelte(w), pc.valore]).toEqual([['true', 'false'], 'subito'])
    })

    it('DUR-03 doppio tocco: una richiesta sola, anche toccando l\'altra; a schermo resta la scelta del PC finché non risponde', async () => {
        const pc = computer('subito')
        const w = await foglio(pc.durante)
        let libera = () => {}
        pc.attesa = new Promise((r) => { libera = r })
        void voce(w, 'fine').trigger('click')
        void voce(w, 'fine').trigger('click')
        void voce(w, 'subito').trigger('click')
        await asciuga()
        expect([pc.scritture().length, scelte(w), gruppo(w).get('[role="radiogroup"]').attributes('aria-busy')]).toEqual([1, ['true', 'false'], 'true'])
        libera()
        await asciuga()
        expect([pc.scritture().length, scelte(w), gruppo(w).get('[role="radiogroup"]').attributes('aria-busy')]).toEqual([1, ['false', 'true'], 'false'])
    })

    it('DUR-04 il PC rifiuta: «Non salvato», la scelta torna com\'era; al tentativo riuscito l\'avviso sparisce', async () => {
        const pc = computer('subito')
        const w = await foglio(pc.durante)
        pc.scrivere = () => { throw errore('CONFLICT', 409) }
        await premi(w, 'fine')
        await nonSalvato(w)
        expect([scelte(w), pc.durante.scelta.value]).toEqual([['true', 'false'], 'subito'])
        pc.scrivere = null
        await premi(w, 'fine')
        expect([scelte(w), avviso(w)]).toEqual([['false', 'true'], null])
    })

    it('DUR-05 la risposta dice un valore diverso da quello chiesto: a schermo quello del PC, e «Non salvato»', async () => {
        const pc = computer('subito')
        const w = await foglio(pc.durante)
        pc.scrivere = () => ({ ricevuta: { id: 'r' }, cambi: [{ chiave: CHIAVE, prima: 'stepEnd', dopo: 'stepEnd' }], gia: [], revisione: 5 })
        await premi(w, 'fine')
        expect(scelte(w)).toEqual(['true', 'false'])
        await nonSalvato(w)
    })

    it('DUR-06 una risposta che non dice il valore si rilegge dal PC; «già così» è riuscita', async () => {
        const pc = computer('subito')
        const w = await foglio(pc.durante)
        // salvato, ma con una risposta che il telefono non capisce
        pc.scrivere = () => { pc.valore = 'fine'; return { ricevuta: { id: 'r' }, cambi: [{ chiave: CHIAVE, dopo: 'domani' }] } }
        await premi(w, 'fine')
        expect([scelte(w), avviso(w)]).toEqual([['false', 'true'], null])
        // qualcuno l'ha già cambiata altrove: il PC risponde `cambi` vuoto e la chiave in `gia`
        pc.scrivere = null
        pc.valore = 'subito'
        const letture = pc.chiamate.length
        await premi(w, 'subito')
        expect([scelte(w), avviso(w), pc.chiamate.length - letture]).toEqual([['true', 'false'], null, 1])
    })

    it('DUR-07 PC di prima, 503, valore ignoto o nessun telefono collegato: il gruppo non c\'è, mai un valore inventato', async () => {
        const casi: Array<() => unknown> = [
            () => { throw errore('UNKNOWN_OPERATION') }, () => { throw errore('CHAT_SETTINGS_UNAVAILABLE', 503) },
            () => ({ messageDuringRun: 'domani' }), () => ({}), () => null,
        ]
        for (const leggere of casi) {
            const pc = computer()
            pc.leggere = leggere
            const w = await foglio(pc.durante)
            expect([gruppo(w).exists(), pc.durante.scelta.value, avviso(w)], String(leggere)).toEqual([false, null, null])
        }
        expect(gruppo(await foglio(undefined)).exists()).toBe(false)
        // il server di questo telefono non ha la rotta: 404
        const senza = creaMessaggiDuranteIlLavoroR4(() => ({ richiesta: async () => ({ stato: 404, corpo: '<html>' }) }) as never)
        expect(gruppo(await foglio(senza)).exists()).toBe(false)
    })

    it('DUR-08 il foglio rilegge a ogni apertura; un PC che non sa più rispondere toglie il gruppo, una rete che cade no', async () => {
        const pc = computer('subito')
        const primo = await foglio(pc.durante)
        expect(scelte(primo)).toEqual(['true', 'false'])
        primo.unmount()
        pc.valore = 'fine'
        const secondo = await foglio(pc.durante)
        expect(scelte(secondo)).toEqual(['false', 'true'])
        pc.leggere = () => { throw errore('CHAT_SETTINGS_UNAVAILABLE', 503) }
        expect(gruppo(await foglio(pc.durante)).exists()).toBe(false)
        const caduta = creaMessaggiDuranteIlLavoroR4(() => ({ richiesta: async () => { throw new Error('rete') } }) as never)
        caduta.scelta.value = 'fine'
        await caduta.leggi()
        expect(caduta.scelta.value).toBe('fine')
    })

    it('DUR-09 una lettura partita prima di una scelta non la riporta indietro', async () => {
        const pc = computer('subito')
        const w = await foglio(pc.durante)
        let rispondi = (_: unknown) => {}
        pc.leggere = () => new Promise((r) => { rispondi = r })
        const lettura = pc.durante.leggi()
        await premi(w, 'fine')
        rispondi({ messageDuringRun: 'subito' })
        await lettura
        await asciuga()
        expect(scelte(w)).toEqual(['false', 'true'])
    })
})

describe('la nota sopra i messaggi in attesa segue la scelta del PC (riga 316, N1f-P4)', () => {
    const PASSO = ['TALOS reads it as soon as the current step ends', 'TALOS reads them as soon as the current step ends']
    const FINE = ['TALOS reads it when the work is done', 'TALOS reads them when the work is done']

    it('DUR-10 «subito» e «fine», uno o più messaggi; scelta non nota (PC di prima o 503) ⇒ «alla fine del lavoro»', async () => {
        for (const [quando, frasi] of [['subito', PASSO], ['fine', FINE]] as const) for (const n of [1, 2]) {
            expect((await striscia(computer(quando).durante, n)).text(), `${quando} ${n}`).toContain(frasi[n - 1])
        }
        const vecchio = computer()
        vecchio.leggere = () => { throw errore('UNKNOWN_OPERATION') }
        for (const conRevisione of [true, false]) expect((await striscia(vecchio.durante, 1, conRevisione)).text()).toContain(FINE[0])
        expect((await striscia(undefined, 2)).text()).toContain(FINE[1])
    })

    it('DUR-11 cambiata nel foglio la nota cambia subito; un salvataggio rifiutato non la tocca', async () => {
        const pc: Computer = computer('subito')
        const coda = await striscia(pc.durante)
        const w = await foglio(pc.durante)
        expect(coda.text()).toContain(PASSO[0])
        pc.scrivere = () => { throw errore('CONFLICT', 409) }
        await premi(w, 'fine')
        expect(coda.text()).toContain(PASSO[0])
        pc.scrivere = null
        await premi(w, 'fine')
        expect(coda.text()).toContain(FINE[0])
        // cambiata altrove: si rilegge riaprendo il foglio
        pc.valore = 'subito'
        await foglio(pc.durante)
        expect(coda.text()).toContain(PASSO[0])
    })
})
