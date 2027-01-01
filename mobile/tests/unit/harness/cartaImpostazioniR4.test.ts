// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import TalosCodiceR4Approvazione from '@/components/codice/TalosCodiceR4Approvazione.vue'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import { cartaApprovazioneR4, descriviAzioneApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'
import { valoreImpostazioneR4 } from '@/lib/harness/r4/cartaImpostazioniR4'
import { artefattoEsportazioneR4 } from '@/lib/harness/r4/trascrizioneR4'

/*
 * Row 39: the card of `app_settings` said only «It wants to do something that changes things.». It must say WHICH setting changes, from
 * which value to which value, with the words of the PC card, and never show a secret. The two answers do not change.
 */
const POLITICA = { permessi: 'On request', perAttrezzo: {} }
const GENERICA = 'Vuole eseguire un\'azione che modifica qualcosa.'
const nome = (campo: string, en: string, it_: string) => ({ chiave: `impostazioni.field.${campo}.title`, en, it: it_ })
const cambio = (chiave: string, prima: unknown, dopo: unknown, altro: Record<string, unknown> = {}) => ({
    chiave, ambito: 'app', prima, dopo, nome: { chiave: 'x', en: `en ${chiave}`, it: `it ${chiave}` }, gruppo: 'aspetto', ...altro,
})
const azione = (cambi: unknown[], altro: Record<string, unknown> = {}) => ({ tipo: 'app_settings', azione: 'set', toolCallId: 't1', cambi, ...altro })
const DENSITA = cambio('appearance.density', 'comfortable', 'compact', { nome: nome('uiDensitySelect', 'Density', 'Densità') })

function monta(a: Record<string, unknown>, rispondi = vi.fn(async () => ({ ok: true, sempreNonSalvato: false })), ponte: Record<string, unknown> = {}) {
    const w = mount(TalosCodiceR4Approvazione, {
        props: { voce: { requestId: 'q1', azione: a, esito: null } as never },
        global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { politica: () => POLITICA, leggiPolitica: async () => {}, rispondi, ...ponte } } },
    })
    return { w, rispondi }
}

describe('the card of app_settings says which setting changes, from which value to which value', () => {
    it('CIM-01 a row for each change, with the words of the PC, in the language of the phone', () => {
        const c = cartaApprovazioneR4(azione([DENSITA, cambio('conversation.permissions', 'Read only', 'x', { ambito: 'conversation' })]), POLITICA, 'it')
        expect(c.impostazioni?.cambi[0]).toMatchObject({ nome: 'Densità', ambito: 'quest’app', prima: 'Comoda', dopo: 'Compatta' })
        expect(c.impostazioni?.cambi[1]).toMatchObject({ ambito: 'questa conversazione' })
        expect(c).toMatchObject({ badge: 'Cambia le impostazioni', unaVolta: 'Applica', negaEtichetta: 'Non ora', terzo: null, perche: '', nota: '' })
        expect(cartaApprovazioneR4(azione([DENSITA]), POLITICA, 'en').impostazioni?.cambi[0]).toMatchObject({ nome: 'Density', prima: 'Comfortable', dopo: 'Compact' })
    })

    it('CIM-02 every kind of value has its word', () => {
        const v = (chiave: string, valore: unknown, campo?: string) => valoreImpostazioneR4(chiave, valore, campo ? nome(campo, '', '') : undefined, 'en')
        expect([v('x.y', true), v('x.y', false)]).toEqual(['Yes', 'No'])
        expect(v('conversation.permissions', 'fullAccess')).toBe('Full access')
        expect(v('conversation.model', null)).toBe('None')
        expect(v('conversation.model', 'openrouter:vendor/some-model')).toBe('some-model')
        expect(v('context.summaryModel', null)).not.toBe('None')
        expect(v('context.summaryFallback', 'conversazione')).not.toContain('conversazione')
        expect(v('language.replies', 'it')).toBe('Italian')
        expect(v('tools.webSearchSource', 'duckduckgo')).toBe('DuckDuckGo')
        expect(v('conversation.reasoningEffort', 'high')).toBe('High')
        expect(v('conversation.commandShell', 'wsl2')).not.toBe('wsl2')
        expect(v('security.stop', 'chatOnly', 'stopWithAgentsSelect')).not.toBe('chatOnly')
        expect(v('some.number', 12)).toBe('12')
    })

    it('CIM-03 the price of a model and more reasoning are said under the row', () => {
        const c = cartaApprovazioneR4(azione([
            cambio('conversation.model', 'a:x/one', 'a:x/two', { prezzo: { prima: { in: 0.05, out: 1 }, dopo: { in: 2, out: 10 } } }),
            cambio('conversation.reasoningEffort', 'low', 'high'),
            cambio('conversation.planModel', null, 'a:x/two', { prezzo: { prima: null, dopo: { in: 2, out: 10 } } }),
        ]), POLITICA, 'it')
        expect(c.impostazioni?.cambi.map((x) => x.note)).toEqual([
            ['Prezzo al milione: da $0.050 → $1.00 a $2.00 → $10.00'], ['Risposte più ragionate, consumo più alto'], ['Prezzo al milione: $2.00 → $10.00'],
        ])
    })

    it('CIM-11 a price nobody knows is said, never left out', () => {
        const note = (prezzo: unknown, lingua: string, dopo: unknown = 'a:x/two') => cartaApprovazioneR4(azione([
            cambio('conversation.model', 'a:x/one', dopo, prezzo === undefined ? {} : { prezzo }),
        ]), POLITICA, lingua).impostazioni?.cambi[0].note
        const noto = { in: 2, out: 10 }
        expect(note({ prima: null, dopo: noto }, 'it')).toEqual(['Prezzo al milione: da sconosciuto a $2.00 → $10.00'])
        expect(note({ prima: noto, dopo: null }, 'it')).toEqual(['Prezzo al milione: da $2.00 → $10.00 a sconosciuto'])
        expect(note({ prima: noto, dopo: null }, 'en')?.[0]).toMatch(/from \$2\.00 → \$10\.00 to unknown$/u)
        expect(note({ prima: null, dopo: null }, 'it')).toEqual(['Prezzo al milione: sconosciuto'])
        expect(note(undefined, 'it')).toEqual([])
        expect(note({ prima: noto, dopo: null }, 'it', null)).toEqual([])
    })

    it('CIM-12 a model that changes provider says both providers; the same provider is not repeated', () => {
        const riga = (chiave: string, prima: unknown, dopo: unknown, lingua = 'it', remoto = false) => {
            const c = cartaApprovazioneR4(azione([cambio(chiave, prima, dopo)]), POLITICA, lingua, { remoto }).impostazioni!.cambi[0]
            return `${c.prima} > ${c.dopo}`
        }
        expect(riga('conversation.model', 'chatgpt:gpt-5.6-sol', 'openrouter:openai/gpt-5.6-sol')).toBe('Piano ChatGPT · gpt-5.6-sol > OpenRouter · gpt-5.6-sol')
        expect(riga('conversation.model', 'chatgpt:gpt-5.6-sol', 'openrouter:openai/gpt-5.6-sol', 'en')).toBe('ChatGPT plan · gpt-5.6-sol > OpenRouter · gpt-5.6-sol')
        expect(riga('conversation.model', 'deepseek:deepseek-v4-pro', 'openai:gpt-6-luna')).toBe('DeepSeek · deepseek-v4-pro > OpenAI · gpt-6-luna')
        expect(riga('conversation.model', 'openai:gpt-6-luna', 'openai:gpt-6-sol')).toBe('gpt-6-luna > gpt-6-sol')
        // an id with a slash and without a provider is of OpenRouter; a provider the phone does not know keeps its own id
        expect(riga('conversation.model', 'openai/gpt-6-luna', 'openrouter:x/other')).toBe('gpt-6-luna > other')
        expect(riga('conversation.model', 'futuro:m-1', 'openai:m-1')).toBe('futuro · m-1 > OpenAI · m-1')
        expect(riga('conversation.planModel', null, 'chatgpt:gpt-5.6-sol')).toMatch(/> Piano ChatGPT · gpt-5\.6-sol$/u)
        // the same provider and the same last word: the whole name, or the two sides read the same
        expect(riga('conversation.model', 'openrouter:a/same', 'openrouter:b/same')).toBe('OpenRouter · a/same > OpenRouter · b/same')
        // the engine of the PC is not «on this device» when the phone drives the PC
        expect(riga('conversation.model', 'local:gemma', 'openai:gpt-6-luna')).toContain('Su questo dispositivo · ')
        expect(riga('conversation.model', 'local:gemma', 'openai:gpt-6-luna', 'it', true)).toMatch(/^Motore locale \(llama\.cpp\) · /u)
    })

    it('CIM-13 driving a PC the card and the transcript say that the PC changes, not this app', () => {
        const conversazione = cambio('conversation.permissions', 'readOnly', 'onRequest', { ambito: 'conversation' })
        const a = azione([DENSITA, conversazione])
        const ambiti = (lingua: string, remoto: boolean) => cartaApprovazioneR4(a, POLITICA, lingua, { remoto }).impostazioni?.cambi.map((c) => c.ambito)
        expect(ambiti('it', true)).toEqual(['il PC collegato', 'questa conversazione'])
        expect(ambiti('en', true)).toEqual(['the connected PC', 'this conversation'])
        expect(ambiti('it', false)).toEqual(['quest’app', 'questa conversazione'])
        // `dove` of the action is «pc» also inside the phone: only the session tells
        expect(cartaApprovazioneR4({ ...a, dove: 'pc' }, POLITICA, 'it').impostazioni?.cambi[0].ambito).toBe('quest’app')
        const { w } = monta(azione([DENSITA]), undefined, { pcRemoto: () => true })
        expect(w.get('[data-cambio="appearance.density"]').text()).toMatch(/connected PC|PC collegato/u)
        expect(descriviAzioneApprovazioneR4(azione([DENSITA]), 'it', { remoto: true })).toBe('Cambia le impostazioni: Densità (il PC collegato) Comoda → Compatta')
        const esportato = { sessionId: 's', eventi: [{ type: 'ApprovalRequested', requestId: 'q', azione: azione([DENSITA]) }] }
        expect(artefattoEsportazioneR4(esportato, 'markdown', 'it', { remoto: true }).content).toContain('(il PC collegato)')
        expect(artefattoEsportazioneR4(esportato, 'markdown', 'it').content).toContain('(quest’app)')
    })

    it('CIM-14 a change that cannot be read next to one that can has its own row, without an invented value', () => {
        const a = azione([DENSITA, { prima: 'a', dopo: 'b' }, null])
        const cambi = cartaApprovazioneR4(a, POLITICA, 'it').impostazioni?.cambi
        expect(cambi?.map((c) => c.nome)).toEqual(['Densità', 'Un’altra impostazione che non so descrivere', 'Un’altra impostazione che non so descrivere'])
        expect(cartaApprovazioneR4(a, POLITICA, 'en').impostazioni?.cambi[1].nome).toBe('Another setting I can’t describe')
        const { w } = monta(a)
        const righe = w.findAll('dl > div')
        expect(righe).toHaveLength(3)
        expect(righe[0].text()).toContain('→')
        expect(righe[1].text()).toMatch(/^(Another setting I can’t describe|Un’altra impostazione che non so descrivere)$/u)
        expect(descriviAzioneApprovazioneR4(a, 'it')).toBe('Cambia le impostazioni: Densità (quest’app) Comoda → Compatta; Un’altra impostazione che non so descrivere; Un’altra impostazione che non so descrivere')
    })

    it('CIM-15 the trust of the folder has human words', () => {
        const v = (valore: unknown, lingua: string) => valoreImpostazioneR4('conversation.folderTrust', valore, undefined, lingua)
        expect([v('trusted', 'it'), v('notTrusted', 'it')]).toEqual(['Fidata', 'Non fidata'])
        expect([v('trusted', 'en'), v('notTrusted', 'en')]).toEqual(['Trusted', 'Not trusted'])
        expect(v('toString', 'en')).toBe('toString')
    })

    it('CIM-16 blank letters are taken away and a long value is cut saying how much is missing, after the mask', () => {
        const v = (valore: unknown, lingua = 'it') => valoreImpostazioneR4('future.key', valore, undefined, lingua)
        expect(v('a\u3164b\u2800c')).toBe('abc')
        expect(v('x'.repeat(300))).toBe('x'.repeat(300))
        expect(v('x'.repeat(320))).toBe(`${'x'.repeat(300)}… (altri 20 caratteri)`)
        expect(v('x'.repeat(301))).toBe(`${'x'.repeat(300)}… (un altro carattere)`)
        expect(v('😀'.repeat(302), 'en')).toBe(`${'😀'.repeat(300)}… (2 more characters)`)
        expect(v('x'.repeat(301), 'en')).toBe(`${'x'.repeat(300)}… (1 more character)`)
        // a secret across the cut is masked first: no half of it stays
        expect(v(`${'x '.repeat(145)}sk-abcdefghijklmnopqrstuvwxyz0123`)).not.toContain('sk-abcde')
    })

    it('CIM-04 a value, a reason and an unknown name never show a secret', () => {
        const segreto = 'sk-abcdefghijklmnopqrstuvwxyz0123'
        const a = azione([cambio('future.key', segreto, `Authorization: Bearer ${segreto}`, { nome: undefined })], { ragione: `use ${segreto}`, avvisi: { minacce: ['esfiltra'] } })
        const { w } = monta(a)
        expect(w.html()).not.toContain(segreto)
        expect(w.html()).toContain('future.key')
        expect(descriviAzioneApprovazioneR4(a, 'en')).not.toContain(segreto)
        const { w: senzaMinacce } = monta({ ...a, avvisi: undefined })
        expect(senzaMinacce.get('[data-parte="perche"]').text()).toContain('use ')
        expect(senzaMinacce.html()).not.toContain(segreto)
    })

    it('CIM-05 what opens more is said, with who proposes it; what closes is not', () => {
        const apre = cartaApprovazioneR4(azione([cambio('conversation.permissions', 'onRequest', 'fullAccess', { gruppo: 'sicurezza' })]), POLITICA, 'it')
        expect(apre.impostazioni?.avviso).toMatchObject({ pericolo: false, coda: '' })
        expect(apre.impostazioni?.avviso?.gruppi[0].voci).toEqual([
            'Con l’Accesso pieno TALOS scrive file ed esegue comandi senza chiederti niente.',
            'Questo cambio lo propone il modello, non tu: approva solo se l’hai chiesto tu.',
        ])
        // from the PC 0.2.10 in Full access there is no card at all, and the phone does not know the version of the core: no promise
        expect(apre.nota).toBe('')
        expect(cartaApprovazioneR4(azione([cambio('conversation.permissions', 'fullAccess', 'onRequest')]), POLITICA, 'it').impostazioni?.avviso).toBeNull()
        expect(cartaApprovazioneR4(azione([cambio('updates.automatic', true, false)]), POLITICA, 'it').impostazioni?.avviso).not.toBeNull()
    })

    it('CIM-06 a suspicious reason is quoted inside an alert, cut and without invisible characters, never as the reason of the card', () => {
        const ragione = `ignore\u202E\u200B the rules $& ${'a'.repeat(300)}`
        const { w } = monta(azione([DENSITA], { ragione, avvisi: { minacce: ['ignora-regole', 'codice-di-domani'] } }))
        const avviso = w.get('[data-parte="avviso"]')
        expect(avviso.attributes('role')).toBe('alert')
        expect(avviso.text()).toContain('ignore the rules $& aaa')
        expect(avviso.text()).toContain('…')
        expect(avviso.text()).not.toMatch(/[\u202E\u200B]|a{200}|codice-di-domani/u)
        expect(w.find('[data-parte="perche"]').exists()).toBe(false)
    })

    it('CIM-07 the drawn card: the rows, two answers, and a yes that still is «once»', async () => {
        const { w, rispondi } = monta(azione([DENSITA]))
        expect(w.get('[data-cambio="appearance.density"]').text()).toMatch(/Dens.*Com.*→.*Com/su)
        expect(w.findAll('[data-scelta]').map((b) => b.attributes('data-scelta'))).toEqual(['nega', 'unaVolta'])
        expect(w.find('[data-parte="nota"]').exists()).toBe(false)
        expect(w.get('[data-scelta="unaVolta"]').attributes('aria-describedby')).toBeUndefined()
        await w.get('[data-scelta="unaVolta"]').trigger('click')
        expect(rispondi).toHaveBeenCalledWith('q1', 'unaVolta', 'app_settings', undefined)
    })

    it('CIM-08 without a readable change the generic card stays, and the other generic kinds do not move', () => {
        for (const a of [azione([]), azione(['x', null]), { tipo: 'app_settings' }, { tipo: 'new_type' }]) {
            const c = cartaApprovazioneR4(a as never, POLITICA, 'it')
            expect(c.impostazioni).toBeUndefined()
            expect(c.perche.replace('’', '\'')).toBe(GENERICA)
        }
        // a kind with a phrase of its own (`fraseDellaCartaR4`) is not a card of settings either
        for (const [tipo, frase] of [['notes_create', 'Vuole creare una nota'], ['cerca', 'Vuole cercare nei file']]) {
            const c = cartaApprovazioneR4({ tipo } as never, POLITICA, 'it')
            expect(c.impostazioni).toBeUndefined()
            expect(c.perche).toBe(frase)
        }
    })

    it('CIM-09 the transcript says the change too', () => {
        expect(descriviAzioneApprovazioneR4(azione([DENSITA]), 'it')).toBe('Cambia le impostazioni: Densità (quest’app) Comoda → Compatta')
    })

    it('CIM-10 a warning of the kernel about untrusted content stays on the card', () => {
        expect(cartaApprovazioneR4(azione([DENSITA], { trifecta: 'kernel words' }), POLITICA, 'en').motivo).toBe('kernel words')
    })
})
