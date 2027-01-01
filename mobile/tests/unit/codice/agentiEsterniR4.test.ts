// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createTalosI18n } from '@/i18n'

vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({
        chat: {
            state: { sending: false, streamingText: null, streamingSessionId: null },
            activeSession: { value: { id: 's1', title: 'A' } },
        },
        toolActivity: { value: [] as Array<{ name: string; detail: string | null }> },
    }),
}))

import { conversazioneDaEventi } from '@/lib/harness/r4/eventiR4'
import { TALOS_METADATA_AGENTE_ESTERNO } from '@/lib/harness/r4/agenteEsternoChiave'
import { fraseErroreEsternoR4 } from '@/lib/harness/r4/agentiEsterniR4'
import { messaggioErroreModelloR4, nomeModelloUmanoR4, profiloDelModelloR4 } from '@/lib/harness/r4/modelloR4'
import { trascrizioneMarkdownR4 } from '@/lib/harness/r4/trascrizioneR4'
import type { AgenteDelPannelloR4 } from '@/lib/harness/r4/agentiR4'
import TalosCodiceR4Agenti from '@/components/codice/TalosCodiceR4Agenti.vue'
import TalosCodiceR4RigaDiSistema from '@/components/codice/TalosCodiceR4RigaDiSistema.vue'
import TalosMobileMessageList from '@/components/chat/TalosMobileMessageList.vue'
import type { TalosMobileMessageView } from '@/components/chat/mobileChatTypes'

/*
 * Righe 321 e 322 (owner 30/12/2026 «anche da cli e mobile»; contratto `FORMA-AGENTI-ESTERNI-321-322.md`): Claude e Antigravity girano
 * sul computer. Qui: il nome umano ovunque, le frasi degli errori, e l'evento durevole `talos.agente-esterno` che diventa una riga.
 */
type Composer = { locale: { value: string } }
let lingua = 'en'
beforeAll(async () => {
    const global = (await createTalosI18n()).global as unknown as Composer
    lingua = global.locale.value
    global.locale.value = 'it'
})
afterAll(async () => {
    ((await createTalosI18n()).global as unknown as Composer).locale.value = lingua
})

const CLAUDE = 'esterno:abbonamento-claude'
const evento = (value: unknown, sequenza?: number) => ({ type: 'CUSTOM', name: 'talos.agente-esterno', value, ...(sequenza ? { _sequenza: sequenza } : {}) })
const avvio = (sessioneFiglia: string, extra: Record<string, unknown> = {}) => ({ fase: 'avvio', agente: 'claude', nome: 'Claude', inCloud: true, sessioneFiglia, ...extra })
const fine = (sessioneFiglia: string, extra: Record<string, unknown> = {}) => ({ ...avvio(sessioneFiglia), fase: 'fine', ...extra })
const righe = (eventi: Record<string, unknown>[]) => conversazioneDaEventi(eventi).messaggi.filter((m) => m.metadata[TALOS_METADATA_AGENTE_ESTERNO])
const fasi = (eventi: Record<string, unknown>[]) => righe(eventi).map((m) => { const v = m.metadata[TALOS_METADATA_AGENTE_ESTERNO] as { sessioneFiglia: string; fase: string }; return `${v.sessioneFiglia}:${v.fase}` })

describe('AGE-NOME: mai l’identificativo grezzo', () => {
    it('AGE-NOME-01 il modello della sessione, la pillola e la trascrizione dicono «Claude» e «Antigravity»', () => {
        const profilo = profiloDelModelloR4(CLAUDE, [], { dispositivo: false })!
        expect([profilo.display_name, profilo.provider, profilo.model]).toEqual(['Claude', 'esterno', CLAUDE])
        expect(nomeModelloUmanoR4(CLAUDE, 'it')).toBe('Claude')
        expect(nomeModelloUmanoR4('esterno:antigravity', 'it')).toBe('Antigravity')
        const testo = trascrizioneMarkdownR4({ sessionId: 's', modello: CLAUDE, eventi: [{ type: 'RunStarted', input: { consegna: 'Ciao' }, contesto: { modello: CLAUDE } }] }, 'it')
        expect(testo).toContain('Claude')
        expect(testo).not.toContain('abbonamento-claude')
        // un agente che quest'app non conosce ancora: parole, non l'identificativo; un modello qualsiasi non cambia
        expect(nomeModelloUmanoR4('esterno:agente-nuovo')).toBe('Agente nuovo')
        expect(nomeModelloUmanoR4('openrouter:z-ai/glm-4.7')).toBe('glm-4.7')
    })
    it('AGE-NOME-02 la figlia sta fra gli agenti come le altre: nome del modello leggibile, si apre e si ferma', async () => {
        const figlia = { sessionId: 'f1', padreId: 'chat', nome: 'Rivedi il codice', modello: CLAUDE, numeroFigli: 0, richiesta: null, conclusa: false } as unknown as AgenteDelPannelloR4
        const w = mount(TalosCodiceR4Agenti, { props: { agenti: [figlia], errore: null, ferma: async () => ({ ok: true as const }) } })
        await flushPromises()
        expect(w.text()).toContain('Claude')
        expect(w.text()).not.toContain('esterno:')
        expect(w.find('[data-testid="talos-codice-r4-agente-azioni-f1"]').exists()).toBe(true)
        w.unmount()
    })
})

describe('AGE-ERR: ogni errore dice cosa fare, nella lingua dell’app', () => {
    const codici = ['ESTERNO_SPENTO', 'ESTERNO_ASSENTE', 'ESTERNO_LOGIN', 'ESTERNO_LIMITE', 'ESTERNO_VERSIONE', 'ESTERNO_CONTESTO', 'ESTERNO_AVVIO', 'ESTERNO_TIMEOUT', 'ESTERNO_ANNULLATO', 'ESTERNO_PROTOCOLLO', 'ESTERNO_USCITO', 'ESTERNO_RICHIESTA', 'ESTERNO_DISPOSITIVO', 'ESTERNO_MODO', 'ESTERNO_SENZA_PERMESSO']
    it('AGE-ERR-01 il messaggio inglese del computer non arriva mai alla persona', () => {
        for (const code of codici) {
            const errore = { code, message: 'External agent stopped.', params: { agente: 'antigravity' } }
            const it = messaggioErroreModelloR4(errore, 'it')
            const en = messaggioErroreModelloR4(errore, 'en')
            for (const frase of [it, en]) expect(frase).toMatch(/^(?:Antigravity|La versione di Antigravity|The version of Antigravity) .+\..+/u)
            expect(it).not.toBe(en)
            expect(`${it} ${en}`).not.toMatch(/External agent stopped|ESTERNO|[{}]/u)
        }
    })
    it('AGE-ERR-03 chi ha agito senza permesso si dice com’è, mai come un guasto da riprovare', () => {
        const frase = messaggioErroreModelloR4({ code: 'ESTERNO_SENZA_PERMESSO', message: 'x', params: { agente: 'antigravity' } }, 'it')
        expect(frase).toContain('ha agito senza chiedere il permesso')
        expect(frase).not.toContain('Riprova')
    })
    it('AGE-ERR-02 l’accesso si fa sul computer, col passo giusto per ognuno; senza nome la frase resta vera', () => {
        const di = (params?: Record<string, unknown>) => fraseErroreEsternoR4({ code: 'ESTERNO_LOGIN', message: 'External agent stopped.', params }, 'it')
        expect(di({ agente: 'claude' })).toBe('Claude chiede l’accesso. Sul computer apri un terminale, scrivi claude e accedi con /login, poi riprova.')
        expect(di({ agente: 'antigravity' })).toBe('Antigravity chiede l’accesso. Sul computer apri un terminale, scrivi agy login e accedi col tuo account Google, poi riprova.')
        expect(di()).toBe('Il programma dell’agente chiede l’accesso. Apri il suo programma sul computer, accedi, poi riprova.')
        // AL CONTRARIO: gli altri codici restano alle tabelle di sempre
        expect(fraseErroreEsternoR4({ code: 'CHATGPT_LIMITE', message: 'x' }, 'it')).toBeNull()
    })
})

describe('AGE-EV: l’evento durevole diventa la riga del Codice', () => {
    const giro = [{ type: 'RunStarted', runId: 'r1', input: { consegna: 'Rivedi' }, _sequenza: 1 }]
    it('AGE-EV-01 una riga `system`; la rigiocata non la raddoppia; `fine` la aggiorna dov’è', () => {
        const inizio = [...giro, evento(avvio('f1'), 2)]
        const [riga, ...altre] = righe(inizio)
        expect(altre).toEqual([])
        expect([riga!.role, riga!.content]).toEqual(['system', ''])
        expect(riga!.metadata[TALOS_METADATA_AGENTE_ESTERNO]).toEqual({ fase: 'avvio', agente: 'claude', nome: 'Claude', inCloud: true, token: null, esito: null, sessioneFiglia: 'f1' })
        expect(righe([...inizio, evento(avvio('f1'), 2)])).toHaveLength(1)
        const finito = [...inizio, evento(fine('f1', { token: 18204 }), 5)]
        expect(righe(finito).map((m) => m.id)).toEqual([riga!.id])
        expect(fasi([...finito, evento(fine('f1'), 5)])).toEqual(['f1:fine'])
        expect((righe(finito)[0]!.metadata[TALOS_METADATA_AGENTE_ESTERNO] as { token: number }).token).toBe(18204)
    })
    it('AGE-EV-02 due agenti insieme non si scambiano la fine; un compito nuovo alla stessa figlia ha la sua riga; un evento storto niente', () => {
        const eventi = [...giro, evento(avvio('f1'), 2), evento(avvio('f2', { agente: 'antigravity', nome: 'Antigravity' }), 3), evento(fine('f1'), 4)]
        expect(fasi(eventi)).toEqual(['f1:fine', 'f2:avvio'])
        expect(fasi([...eventi, evento(avvio('f1'), 6)])).toEqual(['f1:fine', 'f2:avvio', 'f1:avvio'])
        // si apre la chat a lavoro finito e l'avvio non c'è più: la riga c'è lo stesso
        expect(fasi([...giro, evento(fine('f3'), 9)])).toEqual(['f3:fine'])
        expect(righe([evento(null, 1), evento(avvio('../x'), 2), evento({ ...avvio('f1'), fase: 'altro' }, 3), evento({ ...avvio('f1'), agente: 'x', nome: ' ' }, 4)])).toEqual([])
    })
    it('AGE-EV-03 la frase del contratto, in cloud e no; alla fine i token e mai il denaro', () => {
        const disegna = (eventi: Record<string, unknown>[]) => mount(TalosCodiceR4RigaDiSistema, { props: { message: righe(eventi)[0]! } })
        const lavora = disegna([evento(avvio('f1'), 1)])
        expect(lavora.get('[data-parte="cosa"]').text()).toBe('TALOS ha passato il compito a Claude, in cloud')
        expect(lavora.get('[data-parte="perche"]').text()).toBe('Lavora sul computer: lo trovi fra gli agenti della sessione.')
        expect(disegna([evento(avvio('f1', { inCloud: false }), 1)]).get('[data-parte="cosa"]').text()).toBe('TALOS ha passato il compito a Claude')
        const finita = disegna([evento(avvio('f1'), 1), evento(fine('f1', { token: 18204, costo: 3.2 }), 2)])
        expect(finita.get('[data-parte="perche"]').text()).toBe('Il lavoro di Claude è terminato, 18.204 token: l’esito è fra gli agenti della sessione.')
        expect(finita.text()).not.toMatch(/3[.,]2|\$|€/u)
    })
    it('AGE-EV-05 i token arrivano come li manda il computer; l’esito detto dal computer cambia la frase, un altro valore no', () => {
        const frase = (extra: Record<string, unknown>) => mount(TalosCodiceR4RigaDiSistema, { props: { message: righe([evento(avvio('f1'), 1), evento(fine('f1', extra), 2)])[0]! } }).get('[data-parte="perche"]').text()
        const token = { ingresso: 18000, uscita: 204 }
        expect(frase({ token, esito: 'riuscito' })).toBe('Claude ha finito il compito, 18.204 token: la risposta è fra gli agenti della sessione.')
        expect(frase({ esito: 'fallito' })).toBe('Claude non ha finito il compito: il motivo è fra gli agenti della sessione.')
        expect(frase({ token, esito: 'fermato' })).toBe('Il lavoro di Claude è stato fermato, 18.204 token. Lo trovi fra gli agenti della sessione.')
        expect(frase({ token: { ingresso: 5 }, esito: 'boh' })).toBe('Il lavoro di Claude è terminato: l’esito è fra gli agenti della sessione.')
    })
    it('AGE-EV-04 la lista dei messaggi disegna la riga, non una riga di sistema vuota', async () => {
        const w = mount(TalosMobileMessageList, { props: { messages: righe([evento(avvio('f1'), 1)]) as TalosMobileMessageView[] } })
        await vi.waitFor(() => expect(w.find('[data-testid="talos-codice-r4-agente-esterno"]').exists()).toBe(true), { timeout: 5000 })
        w.unmount()
    })
})
