// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createTalosI18n } from '@/i18n'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({
        chat: { state: { sending: false, streamingText: null, streamingSessionId: null }, activeSession: { value: { id: 's1', title: 'A' } } },
        toolActivity: { value: [] as Array<{ name: string; detail: string | null }> },
    }),
}))

import delPc from '../../../../harness-ui/frontend/src/i18n/testi/senza-carta.js'
import { conversazioneDaEventi } from '@/lib/harness/r4/eventiR4'
import { TALOS_APPROVAZIONI_R4, type PonteApprovazioniR4 } from '@/lib/harness/r4/approvazioniPonte'
import { TALOS_METADATA_SENZA_CARTA, type VoceSenzaCartaR4 } from '@/lib/harness/r4/senzaCartaChiave'
import { annulloSenzaCartaR4, testiSenzaCartaR4, voceSenzaCartaR4, type EsitoAnnulloR4 } from '@/lib/harness/r4/senzaCartaR4'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import TalosCodiceR4RigaDiSistema from '@/components/codice/TalosCodiceR4RigaDiSistema.vue'
import TalosMobileMessageList from '@/components/chat/TalosMobileMessageList.vue'
import type { TalosMobileMessageView } from '@/components/chat/mobileChatTypes'

/*
 * Telefono 0.1.56 (BRIEF-AVVISO): in Accesso pieno il kernel cambia ganci e configurazione di git, elenco di fiducia e file dell'uso del
 * computer senza carta e lo dice con `CUSTOM talos.senza-carta`. Il telefono lo mostra come il PC (`avviso-senza-carta.js`).
 */
type Composer = { locale: { value: string } }
let lingua = 'en'
const composer = async () => (await createTalosI18n()).global as unknown as Composer
beforeAll(async () => { const c = await composer(); lingua = c.locale.value; c.locale.value = 'it' })
afterAll(async () => { (await composer()).locale.value = lingua })

const ID = 'git-0a1b2c3d-1111-4222-8333-444455556666'
const GIT = { idAvviso: ID, genere: 'git', file: ['.git/config', '.git/hooks/pre-commit'], at: '2026-12-29T10:00:00.000Z', comando: 'git config core.pager x', annulla: ID, testo: 'server text' }
const ANNULLATO = { idAvviso: ID, genere: 'git', file: ['.git/config'], annullato: true, at: '2026-12-29T10:01:00.000Z', testo: 'undone text' }
const evento = (value: unknown) => ({ type: 'CUSTOM', name: 'talos.senza-carta', value })
const voceDi = (m: TalosMobileMessageView) => m.metadata[TALOS_METADATA_SENZA_CARTA] as VoceSenzaCartaR4 | undefined
const righe = (...valori: unknown[]) => conversazioneDaEventi(valori.map(evento)).messaggi.filter(voceDi)
const voce = (value: unknown) => voceSenzaCartaR4(evento(value))!

describe('SC-EV — l’evento diventa una riga della chat', () => {
    it('SC-EV-01 nel giro giusto: dopo ciò che il giro ha già detto, prima del resto; uguale alla riapertura', () => {
        const eventi = [
            { type: 'RunStarted', runId: 'r1', input: { consegna: 'Configura git' } },
            { type: 'TextMessageStart', messageId: 'a1' }, { type: 'TextMessageContent', messageId: 'a1', delta: 'Prima.' }, { type: 'TextMessageEnd', messageId: 'a1' },
            evento(GIT),
            { type: 'TextMessageStart', messageId: 'a2' }, { type: 'TextMessageContent', messageId: 'a2', delta: 'Dopo.' }, { type: 'TextMessageEnd', messageId: 'a2' },
            { type: 'RunFinished', runId: 'r1' },
        ]
        const { messaggi } = conversazioneDaEventi(eventi)
        expect(messaggi.map((m) => voceDi(m)?.genere ?? m.content)).toEqual(['Configura git', 'Prima.', 'git', 'Dopo.'])
        const riga = messaggi.find(voceDi)!
        expect([riga.role, riga.state, riga.content, riga.run_id, riga.metadata.origine]).toEqual(['system', 'persisted', '', 'r1', 'r4'])
        expect(conversazioneDaEventi(eventi).messaggi).toEqual(messaggi)
    })
    it('SC-EV-02 i tre generi del PC, una riga per avviso', () => {
        const trovate = righe(GIT, { idAvviso: 'cu-1', genere: 'computer-use', file: ['a.json'] }, { idAvviso: 'fiducia-persa', genere: 'fiducia', file: ['Uno'] }, GIT)
        expect(trovate.map((m) => voceDi(m)!.genere)).toEqual(['git', 'computer-use', 'fiducia'])
    })
    it('SC-EV-03 l’annullo aggiorna la sua riga dov’è; l’avviso di prima rigiocato non lo cancella', () => {
        const altro = { idAvviso: 'cu-1', genere: 'computer-use', file: ['a.json'] }
        const dopo = righe(GIT, altro, ANNULLATO)
        expect(dopo.map((m) => [voceDi(m)!.idAvviso, voceDi(m)!.annullato])).toEqual([[ID, true], ['cu-1', false]])
        expect(voceDi(dopo[0]!)!.annulla).toBeNull()
        expect(righe(GIT, ANNULLATO, GIT).map((m) => voceDi(m)!.annullato)).toEqual([true])
        // una chat che vede solo l'annullo ha comunque la sua riga
        expect(righe(ANNULLATO)).toHaveLength(1)
    })
    it('SC-EV-04 valori storti: nessuna riga rotta', () => {
        expect(righe(null, 'x', 7, [], {}, { idAvviso: '', genere: 'git' }, { idAvviso: 3, genere: 'git' }, { idAvviso: 'a' }, { idAvviso: 'a', genere: 'altro' })).toEqual([])
        expect(voce({ idAvviso: 'a', genere: 'git', file: ['x', '', 4, null], comando: {}, annullato: 'si', testo: [] }))
            .toEqual({ idAvviso: 'a', genere: 'git', annullato: false, file: ['x'], comando: '', annulla: null, testo: '' })
        expect(voce({ idAvviso: 'a', genere: 'git', file: 'x' }).file).toEqual([])
    })
    it('SC-EV-05 l’id dell’annullo entra in un percorso: solo la forma della rotta, solo git, mai dopo l’annullo', () => {
        for (const annulla of ['git-../../x', `${ID}/..`, `x${ID}`, ID.toUpperCase(), `git-${'-'.repeat(36)}`, 5]) {
            expect(voce({ ...GIT, annulla }).annulla, String(annulla)).toBeNull()
        }
        expect(voce(GIT).annulla).toBe(ID)
        expect(voce({ ...GIT, genere: 'computer-use' }).annulla).toBeNull()
        expect(voce({ ...GIT, annullato: true }).annulla).toBeNull()
    })
})

describe('SC-TESTI — le parole del PC', () => {
    it('SC-TESTI-01 ogni voce del PC, in italiano e in inglese', () => {
        for (const l of ['it', 'en'] as const) {
            const p = delPc[l] as Record<string, string>
            const git = testiSenzaCartaR4(voce(GIT), l)
            expect(git.riga).toBe(p['row.git'])
            expect(git.dettagli).toBe([p['details.git'], p['details.files']!.replace('{file}', GIT.file.join(', ')), p['details.command']!.replace('{comando}', GIT.comando)].join(' '))
            expect(testiSenzaCartaR4(voce({ ...GIT, annulla: undefined }), l).dettagli).toContain(p['details.noUndo'])
            const cu = testiSenzaCartaR4(voce({ idAvviso: 'c', genere: 'computer-use' }), l)
            expect([cu.riga, cu.dettagli]).toEqual([p['row.computerUse'], p['details.computerUse']])
            const fiducia = testiSenzaCartaR4(voce({ idAvviso: 'f', genere: 'fiducia', file: ['Uno', 'Due'] }), l)
            expect(fiducia.riga).toBe(p['row.trust'])
            // il posto del PC («Estensioni») sul telefono non c'è: la frase nomina il foglio col nome che si vede a schermo
            expect(fiducia.dettagli).toContain(': Uno, Due. ')
            expect(fiducia.dettagli).toContain({ it: TALOS_IT_MESSAGES, en: TALOS_EN_MESSAGES }[l].harness.r4Hooks)
            expect(fiducia.dettagli).not.toMatch(/Estensioni|Extensions/u)
            const annullato = testiSenzaCartaR4(voce(ANNULLATO), l)
            expect([annullato.riga, annullato.dettagli]).toEqual([p['row.undone'], p['details.filesBack']!.replace('{file}', '.git/config')])
        }
        expect(testiSenzaCartaR4(voce(GIT), 'it')).toMatchObject({ apri: 'Dettagli', tecnico: 'Dettagli tecnici', annulla: 'Annulla' })
    })
    it('SC-TESTI-02 un comando con i segni di sostituzione resta com’è', () => {
        expect(testiSenzaCartaR4(voce({ ...GIT, comando: 'echo $& $1 {file}' }), 'it').dettagli).toContain('Comando: echo $& $1 {file}')
    })
})

describe('SC-ROTTA — la stessa rotta del PC', () => {
    const cliente = (risposta: () => { stato: number; corpo: string }) => {
        const richieste: unknown[] = []
        return { richieste, c: { richiesta: async (r: unknown) => { richieste.push(r); return risposta() } } as unknown as TalosR4ClientePonte }
    }
    it('SC-ROTTA-01 GET per sapere, POST per rimettere, con lo stesso corpo', async () => {
        const { c, richieste } = cliente(() => ({ stato: 200, corpo: JSON.stringify({ ok: true, data: { ok: true, disponibile: true } }) }))
        const a = annulloSenzaCartaR4(c, 'se/ssione', ID)
        expect([await a.disponibile(), await a.annulla()]).toEqual([true, 'annullato'])
        const percorso = `/api/v1/sessions/se%2Fssione/file-undo/${ID}`
        expect(richieste).toEqual([{ metodo: 'GET', percorso }, { metodo: 'POST', percorso, corpo: '{"include":[]}' }])
    })
    it('SC-ROTTA-02 ogni rifiuto ha il suo perché; busta storta o rete caduta non lanciano', async () => {
        const con = (corpo: string) => annulloSenzaCartaR4(cliente(() => ({ stato: 200, corpo })).c, 's', ID)
        for (const [perche, atteso] of [['copia-assente', 'copia-assente'], ['cambiato-dopo', 'cambiato-dopo'], ['non-scritto', 'non-riuscito'], ['boh', 'non-riuscito']]) {
            expect(await con(JSON.stringify({ ok: true, data: { ok: false, perche } })).annulla()).toBe(atteso)
        }
        for (const corpo of ['', 'null', '{"ok":true}', '{"ok":false,"error":{"code":"X"}}', '{"data":{"disponibile":"si","ok":1}}']) {
            expect([await con(corpo).disponibile(), await con(corpo).annulla()], corpo).toEqual([false, 'non-riuscito'])
        }
        const caduta = annulloSenzaCartaR4({ richiesta: async () => { throw new Error('rete') } } as unknown as TalosR4ClientePonte, 's', ID)
        expect([await caduta.disponibile(), await caduta.annulla()]).toEqual([false, 'non-riuscito'])
    })
})

describe('SC-RIGA — la riga e il suo «Annulla»', () => {
    const disegna = async (value: unknown, disponibile: boolean | null = null, annulla: () => Promise<EsitoAnnulloR4> = async () => 'annullato') => {
        const chiesti: string[] = []
        const ponte = { annulloSenzaCarta: (id: string) => { chiesti.push(id); return disponibile === null ? null : { disponibile: async () => disponibile, annulla } } }
        const w = mount(TalosCodiceR4RigaDiSistema, {
            props: { message: righe(value)[0]! }, global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: ponte as unknown as PonteApprovazioniR4 } },
        })
        await flushPromises()
        return { w, chiesti, tasto: () => w.find('[data-parte="annulla"]') }
    }
    it('SC-RIGA-01 titolo, dettagli richiusi, testo del server dentro i dettagli; un gruppo col suo nome', async () => {
        const { w } = await disegna(GIT)
        const riga = w.get('[data-testid="talos-codice-r4-senza-carta"]')
        expect([riga.attributes('role'), riga.attributes('aria-label')]).toEqual(['group', delPc.it['row.git']])
        expect(w.get('[data-parte="cosa"]').text()).toBe(delPc.it['row.git'])
        expect(w.findAll('details').map((d) => (d.element as HTMLDetailsElement).open)).toEqual([false, false])
        expect(w.findAll('summary').map((s) => [s.text(), s.classes().includes('min-h-touch')])).toEqual([['Dettagli', true], ['Dettagli tecnici', true]])
        expect(w.get('[data-parte="perche"]').text()).toContain('Comando: git config core.pager x')
        expect(w.get('details details [data-parte="tecnico"]').text()).toBe('server text')
    })
    it('SC-RIGA-02 «Annulla» solo se il server dice che la copia c’è: 48 px e un nome che dice che cosa', async () => {
        expect((await disegna(GIT, null)).tasto().exists()).toBe(false)
        expect((await disegna(GIT, false)).tasto().exists()).toBe(false)
        const { tasto, chiesti } = await disegna(GIT, true)
        expect(chiesti).toEqual([ID])
        expect(tasto().text()).toBe('Annulla')
        expect(tasto().classes()).toContain('min-h-touch')
        expect(tasto().attributes('aria-label')).toBe(`Annulla. ${delPc.it['row.git']}`)
        // senza id non si chiede niente; senza schermata intorno la riga c'è lo stesso
        expect((await disegna({ idAvviso: 'f', genere: 'fiducia', file: ['Uno'] }, true)).chiesti).toEqual([])
        expect(mount(TalosCodiceR4RigaDiSistema, { props: { message: righe(GIT)[0]! } }).find('[data-testid="talos-codice-r4-senza-carta"]').exists()).toBe(true)
    })
    it('SC-RIGA-03 due tocchi, una richiesta; dopo il sì la riga dice che è rimesso e il pulsante va via', async () => {
        let volte = 0
        let rispondi: (e: EsitoAnnulloR4) => void = () => undefined
        const { w, tasto } = await disegna(GIT, true, () => { volte += 1; return new Promise((ok) => { rispondi = ok }) })
        const bottone = tasto().element as HTMLButtonElement
        // due tocchi prima che la pagina si ridisegni: `disabled` non c'è ancora
        bottone.dispatchEvent(new MouseEvent('click')); bottone.dispatchEvent(new MouseEvent('click'))
        await flushPromises()
        expect(volte).toBe(1)
        expect(tasto().attributes('disabled')).toBeDefined()
        rispondi('annullato'); await flushPromises()
        expect(tasto().exists()).toBe(false)
        expect(w.get('[data-parte="cosa"]').text()).toBe(delPc.it['row.undone'])
        expect(w.get('[data-parte="perche"]').text()).toBe('Rimessi: .git/config, .git/hooks/pre-commit.')
    })
    it('SC-RIGA-04 il rifiuto si legge; con la copia sparita il pulsante va via, altrimenti si riprova', async () => {
        for (const [esito, chiave, resta] of [['copia-assente', 'undo.gone', false], ['cambiato-dopo', 'undo.changedLater', true], ['non-riuscito', 'undo.failed', true]] as const) {
            const { w, tasto } = await disegna(GIT, true, async () => esito)
            expect(w.get('[role="status"]').text()).toBe('')
            await tasto().trigger('click'); await flushPromises()
            expect(w.get('[role="status"]').text()).toBe(delPc.it[chiave])
            expect(tasto().exists(), esito).toBe(resta)
            if (resta) expect(tasto().attributes('disabled')).toBeUndefined()
        }
    })
    it('SC-RIGA-05 l’annullo fatto altrove (dal PC) arriva con l’evento: via il pulsante e il rifiuto di prima', async () => {
        const { w, tasto } = await disegna(GIT, true, async () => 'cambiato-dopo')
        await tasto().trigger('click'); await flushPromises()
        await w.setProps({ message: righe(GIT, ANNULLATO)[0]! }); await flushPromises()
        expect(tasto().exists()).toBe(false)
        expect(w.get('[role="status"]').text()).toBe('')
        expect(w.get('[data-parte="cosa"]').text()).toBe(delPc.it['row.undone'])
    })
    it('SC-RIGA-06 una risposta tardiva non rimette il pulsante su una riga già annullata', async () => {
        let di: (v: boolean) => void = () => undefined
        const ponte = { annulloSenzaCarta: () => ({ disponibile: () => new Promise<boolean>((ok) => { di = ok }), annulla: async () => 'annullato' as const }) }
        const w = mount(TalosCodiceR4RigaDiSistema, {
            props: { message: righe(GIT)[0]! }, global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: ponte as unknown as PonteApprovazioniR4 } },
        })
        await w.setProps({ message: righe({ ...GIT, annulla: undefined })[0]! })
        di(true); await flushPromises()
        expect(w.find('[data-parte="annulla"]').exists()).toBe(false)
    })
    it('SC-LISTA-01 la lista della chat la disegna come riga del Codice', async () => {
        const lista = mount(TalosMobileMessageList, { props: { messages: righe(GIT), sending: false } })
        await flushPromises(); await vi.dynamicImportSettled(); await flushPromises()
        expect(lista.get('[data-testid="talos-codice-r4-senza-carta"] [data-parte="cosa"]').text()).toBe(delPc.it['row.git'])
    })
})
