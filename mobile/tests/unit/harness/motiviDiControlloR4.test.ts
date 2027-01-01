// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createTalosI18n } from '@/i18n'
import TalosCodiceR4Approvazione from '@/components/codice/TalosCodiceR4Approvazione.vue'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import { cartaApprovazioneR4, corpoApprovazioneR4, descriviAzioneApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'

/**
 * Row 135 (owner 27/12/2026): ONE card for a shell command that touches several protected areas. The core sends the reasons in
 * `motiviDiControllo`; same rule as the page (`components/several-areas.js`). The words are written here again on purpose.
 */
const PAROLE = {
    it: {
        frase: 'Vuole eseguire un comando che tocca più cose protette. Solo tu puoi consentirlo, una volta:',
        fiducia: 'Dà fiducia a un connettore, a un gancio o a un’estensione, o tocca la fiducia salvata.',
        git: 'Cambia le impostazioni di git di questo progetto: possono far partire programmi ora o più tardi, quando usi git.',
        telefono: 'Tocca le impostazioni di Uso del computer (cosa TALOS può fare su questo telefono).',
        pc: 'Tocca le impostazioni di Uso del computer (cosa TALOS può fare su questo computer).',
        soloUso: 'Vuole eseguire un comando che tocca le impostazioni di Uso del computer (cosa TALOS può fare su questo telefono). Solo tu puoi consentirlo, una volta:',
        soloUsoPc: 'Vuole eseguire un comando che tocca le impostazioni di Uso del computer (cosa TALOS può fare su questo computer). Solo tu puoi consentirlo, una volta:',
        soloFiducia: /connettore.*una volta/u, soloGit: /impostazioni di git.*una volta/u,
    },
    en: {
        frase: 'Wants to run a command that touches several protected things. Only you can allow it, once:',
        fiducia: 'It trusts a connector, a hook or an extension, or touches the saved trust.',
        git: 'It changes this project’s git settings: they can start programs now or later, when you use git.',
        telefono: 'It touches the Computer use settings (what TALOS can do on this phone).',
        pc: 'It touches the Computer use settings (what TALOS can do on this computer).',
        soloUso: 'It wants to run a command that touches the Computer use settings (what TALOS may do on this phone). Only you can allow it, one time:',
        soloUsoPc: 'It wants to run a command that touches the Computer use settings (what TALOS may do on this computer). Only you can allow it, one time:',
        soloFiducia: /connector.*one time/u, soloGit: /git settings.*one time/u,
    },
} as const
const LINGUE = ['it', 'en'] as const
const POLITICA = { permessi: 'On request', perAttrezzo: {} }
const base = { tipo: 'shell', comando: 'talos trust x && git config core.hooksPath .h && cat .computer-use-luoghi.json', fileDiControllo: true, sempreNonBasta: true }
const FIDUCIA = { ...base, daFiducia: true }
const GIT = { ...base, ganciDiGit: true }
const DUE = { ...base, daFiducia: true, ganciDiGit: true, motiviDiControllo: ['fiducia', 'git'] }
const TRE = { ...DUE, motiviDiControllo: ['fiducia', 'git', 'computer-use'] }
const carta = (azione: unknown, lingua: string = 'it', remoto = false) => cartaApprovazioneR4(azione, POLITICA, lingua, { remoto })

describe('row 135: the reasons of the one card', () => {
    it('MDC-01 two reasons: the opening sentence and both, in Italian and in English', () => {
        for (const l of LINGUE) {
            const p = PAROLE[l]
            expect(carta(DUE, l)).toMatchObject({ perche: p.frase, motivi: [p.fiducia, p.git] })
            expect(carta({ ...GIT, motiviDiControllo: ['git', 'computer-use'] }, l)).toMatchObject({ perche: p.frase, motivi: [p.git, p.telefono] })
            expect(carta({ ...FIDUCIA, motiviDiControllo: ['fiducia', 'computer-use'] }, l)).toMatchObject({ perche: p.frase, motivi: [p.fiducia, p.telefono] })
        }
    })

    it('MDC-02 three reasons, always in the fixed order, whatever the order of the list', () => {
        for (const l of LINGUE) {
            const p = PAROLE[l]
            for (const motiviDiControllo of [TRE.motiviDiControllo, ['computer-use', 'git', 'fiducia'], ['git', 'fiducia', 'computer-use']]) {
                expect(carta({ ...TRE, motiviDiControllo }, l)).toMatchObject({ perche: p.frase, motivi: [p.fiducia, p.git, p.telefono] })
            }
        }
    })

    it('MDC-03 where the session runs: the phone says the phone, the PC says the computer', () => {
        for (const l of LINGUE) {
            const p = PAROLE[l]
            expect(carta(TRE, l, true).motivi).toEqual([p.fiducia, p.git, p.pc])
            expect(carta(base, l).perche).toBe(p.soloUso)
            expect(carta(base, l, true).perche).toBe(p.soloUsoPc)
            expect(descriviAzioneApprovazioneR4(base, l, { remoto: true })).toBe(p.soloUsoPc)
        }
    })

    it('MDC-04 one reason: the card is the one of before, with or without the list', () => {
        for (const l of LINGUE) {
            const p = PAROLE[l]
            expect(carta(FIDUCIA, l).perche).toMatch(p.soloFiducia)
            expect(carta(GIT, l).perche).toMatch(p.soloGit)
            for (const [azione, nome] of [[FIDUCIA, 'fiducia'], [GIT, 'git'], [base, 'computer-use']] as const) {
                const prima = carta(azione, l)
                expect(prima).not.toHaveProperty('motivi')
                expect(prima.perche).not.toBe(p.frase)
                for (const lista of [[nome], [nome, nome, nome], [nome, 'boh', 7, null, {}, '__proto__']]) {
                    expect(carta({ ...azione, motiviDiControllo: lista }, l), JSON.stringify(lista)).toEqual(prima)
                }
            }
        }
    })

    it('MDC-05 a strange list never breaks the card and never hides a real reason', () => {
        const p = PAROLE.it
        // not a list (an older core, a malformed field): the card of before, even with two real marks
        for (const strano of [undefined, null, 'fiducia,git', { 0: 'fiducia', 1: 'git', length: 2 }, 3, true]) {
            const { motiviDiControllo: _via, ...senza } = DUE
            expect(carta({ ...DUE, motiviDiControllo: strano })).toEqual(carta(senza))
        }
        // a list with nothing known: the real marks of the card still count
        for (const lista of [[], ['boh', null, 4], ['toString', 'constructor']]) {
            expect(carta({ ...DUE, motiviDiControllo: lista }).motivi).toEqual([p.fiducia, p.git])
            expect(carta({ ...base, motiviDiControllo: lista })).toEqual(carta(base))
        }
        // a mark missing from the list is added; an unknown name is not shown; doubles count once
        expect(carta({ ...DUE, motiviDiControllo: ['computer-use'] }).motivi).toEqual([p.fiducia, p.git, p.telefono])
        expect(carta({ ...TRE, motiviDiControllo: ['git', 'git', 'boh', 'fiducia', 'fiducia'] }).motivi).toEqual([p.fiducia, p.git])
        // a mark is real only when it is `true`
        expect(carta({ ...base, daFiducia: 'true', ganciDiGit: true, motiviDiControllo: ['git'] })).not.toHaveProperty('motivi')
    })

    it('MDC-06 only the control card of a shell command: any other action with that list is as before', () => {
        for (const azione of [{ ...TRE, tipo: 'prova' }, { ...TRE, tipo: 'scrivi', percorso: 'a.txt' }, { ...TRE, fileDiControllo: undefined }, { ...TRE, fileDiControllo: 'true' }]) {
            const { motiviDiControllo: _via, ...senza } = azione
            expect(carta(azione)).toEqual(carta(senza))
            expect(carta(azione)).not.toHaveProperty('motivi')
        }
    })

    it('MDC-07 never a third button, not even without the mark of the core; the answer has the same shape as before', () => {
        const segreto = { percorso: '/p/.env', fraseChiave: 'x', frase: 'x' }
        const fuori = { verificato: true, chiave: 'k', frase: 'x' }
        for (const azione of [DUE, TRE, { ...TRE, sempreNonBasta: undefined }, { ...TRE, segreto }, { ...TRE, fuoriDalProgetto: fuori }]) {
            const c = carta(azione)
            expect(c.terzo).toBeNull()
            expect(c).toMatchObject({ unaVolta: 'Consenti una volta', nota: 'Vale solo per questa richiesta', notaDi: 'unaVolta' })
        }
        expect(corpoApprovazioneR4('q', 'unaVolta')).toEqual({ requestId: 'q', approvato: true })
        expect(corpoApprovazioneR4('q', 'nega')).toEqual({ requestId: 'q', approvato: false })
    })
})

describe('row 135: the card on the screen', () => {
    let i18n: { locale: { value: string } }
    let linguaDiPrima = 'en'
    const montate: { unmount: () => void }[] = []
    beforeAll(async () => {
        i18n = (await createTalosI18n()).global as unknown as typeof i18n
        linguaDiPrima = i18n.locale.value
    })
    afterEach(() => { for (const w of montate.splice(0)) w.unmount() })
    afterAll(() => { i18n.locale.value = linguaDiPrima })
    function monta(azione: Record<string, unknown>, lingua: string, remoto = false) {
        i18n.locale.value = lingua
        const rispondi = vi.fn(async () => ({ ok: true, sempreNonSalvato: false }))
        const w = mount(TalosCodiceR4Approvazione, {
            props: { voce: { requestId: 'q1', azione, esito: null } as never },
            global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { politica: () => POLITICA, leggiPolitica: async () => {}, rispondi, pcRemoto: () => remoto } } },
        })
        montate.push(w)
        return { w, rispondi }
    }

    it('MDC-08 the reasons are a real list under the sentence and before the command; two buttons; nothing answers by itself', async () => {
        for (const l of LINGUE) for (const remoto of [false, true]) {
            const p = PAROLE[l]
            const { w, rispondi } = monta(TRE, l, remoto)
            const lista = w.get('ul[data-parte="motivi"]')
            expect(lista.element.previousElementSibling?.textContent).toBe(p.frase)
            expect(lista.element.nextElementSibling?.getAttribute('data-parte')).toBe('codice')
            expect([...lista.element.children].map((r) => [r.tagName, r.textContent])).toEqual([p.fiducia, p.git, remoto ? p.pc : p.telefono].map((x) => ['LI', x]))
            expect(w.findAll('[data-scelta]').map((b) => b.attributes('data-scelta'))).toEqual(['nega', 'unaVolta'])
            await flushPromises()
            expect(rispondi).not.toHaveBeenCalled()
            await w.get('[data-scelta="unaVolta"]').trigger('click')
            await flushPromises()
            expect(rispondi.mock.calls).toEqual([['q1', 'unaVolta', 'shell', undefined]])
        }
    })

    it('MDC-09 one reason: no list on the screen', () => {
        for (const azione of [FIDUCIA, GIT, base, { ...GIT, motiviDiControllo: ['git'] }]) expect(monta(azione, 'it').w.find('[data-parte="motivi"]').exists()).toBe(false)
    })
})
