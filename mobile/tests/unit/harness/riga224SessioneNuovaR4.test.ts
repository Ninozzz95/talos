import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import { CHIAVE_COORDINAZIONE_R4 } from '@/lib/harness/r4/coordinazioneR4'

/**
 * ⛔ Riga 224 (owner 22/11 16:56, «Niente di una sessione nella nuova»), parte del CODICE del telefono: il r4 dentro l'app. La prova
 * del PC (`harness-ui/tests/prima-richiesta-chat-nuova-dal-ponte.test.mjs`) dice che dopo una chat che ha usato tutto la prima
 * richiesta di una chat nuova è quella di un programma appena aperto. Qui la stessa garanzia sulla strada vera del telefono:
 * `useConversazioneR4`, montato in uno scope come fa `CodiceR4Screen.vue` (`apriSessione`: lo scope di prima si ferma, uno nuovo
 * nasce, la sessione nuova è `sessioneId: null`).
 *   Vita 1: la sessione A rigioca un giro vero (testo, ragionamento, un attrezzo: `r4-99ffa3d38-vivo.sse`), riceve le impostazioni
 *   dal PC (modello, ragionamento, permessi per attrezzo, nome), una coda, un secondo giro con l'accesso a ChatGPT in
 *   rinnovo; la persona accende il modo Piano, l'Accesso pieno e la coordinazione. Poi «Nuova sessione» e il messaggio fisso.
 *   Vita 2: i moduli ricaricati da capo (`vi.resetModules`, l'app appena aperta), la sessione C col messaggio fisso.
 *   Il corpo di `POST /api/v1/sessions/custom` di B è quello di C, byte per byte; e ciò che la schermata mostra di B prima e dopo
 *   l'invio è quello di C.
 */
const FIXTURE = resolve(__dirname, '..', '..', 'fixtures', 'r4')
const vivo = readFileSync(resolve(FIXTURE, 'r4-99ffa3d38-vivo.sse'), 'utf8').replace(/\n*$/u, '\n\n')
const MESSAGGIO_FISSO = 'Messaggio fisso della prova: elenca i file della cartella.'
const SESSIONE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const SESSIONE_NUOVA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

interface Richiesta { metodo: string; percorso: string; corpo?: string }
type Ascoltatore = (dati: Record<string, unknown>) => void

/** Il ponte verso il r4 del telefono: una sola istanza per le due sessioni della vita, come `talosClienteR4()`. */
function clienteFinto() {
    const ascoltatori: Record<string, Ascoltatore[]> = {}
    const flussi: { id: string; percorso: string }[] = []
    const richieste: Richiesta[] = []
    const ponte: TalosR4ClientePonte = {
        richiesta: async (r) => {
            richieste.push(r)
            if (r.metodo === 'GET' && r.percorso === '/api/v1/sessions') {
                return { stato: 200, corpo: JSON.stringify({ ok: true, data: { items: [{
                    sessionId: SESSIONE_A, nome: 'Sessione di prima', modello: 'anthropic:claude-sonnet-4.5', reasoning: { effort: 'high' },
                    permessi: 'Read only', permessiPerAttrezzo: { shell: 'nega' }, modalitaOperativa: 'piano', versioneImpostazioni: 10,
                }] } }) }
            }
            if (r.metodo === 'POST' && r.percorso === '/api/v1/sessions/custom') {
                return { stato: 200, corpo: JSON.stringify({ ok: true, data: { sessionId: SESSIONE_NUOVA } }) }
            }
            return { stato: 200, corpo: '{"ok":true,"data":{"ok":true}}' }
        },
        apriFlusso: async (f) => { flussi.push(f) },
        chiudiFlusso: async () => {},
        addListener: async (evento, ascoltatore) => {
            ;(ascoltatori[evento] ??= []).push(ascoltatore)
            return { remove: async () => { ascoltatori[evento] = (ascoltatori[evento] ?? []).filter((a) => a !== ascoltatore) } }
        },
    }
    const pezzo = (testo: string) => { for (const a of [...(ascoltatori.r4Pezzo ?? [])]) a({ id: flussi.at(-1)!.id, testo }) }
    return { ponte, flussi, richieste, pezzo }
}
const sse = (...dati: Record<string, unknown>[]) => dati.map((d) => `data: ${JSON.stringify(d)}\n\n`).join('')
const aspetta = async () => { for (let i = 0; i < 6; i++) { await new Promise((fatto) => setTimeout(fatto, 0)); await nextTick() } }

type Composable = typeof import('@/composables/useConversazioneR4')
type Conversazione = ReturnType<Composable['useConversazioneR4']>
const scopes: ReturnType<typeof effectScope>[] = []
afterEach(() => { scopes.splice(0).forEach((s) => s.stop()); vi.resetModules() })

/** Come `apriSessione` di `CodiceR4Screen.vue`: uno scope nuovo per ogni sessione. */
function monta(modulo: Composable, cliente: TalosR4ClientePonte, sessioneId: string | null): { conv: Conversazione, scope: ReturnType<typeof effectScope> } {
    const scope = effectScope()
    scopes.push(scope)
    const primaDiInviare = vi.fn(async () => undefined)
    const conv = scope.run(() => modulo.useConversazioneR4({ cliente, cartella: '/data/w', sessioneId, attesaRiapertura: () => 0, primaDiInviare }))!
    return { conv, scope }
}

/** Ciò che la schermata del Codice legge della conversazione: messaggi, giro, righe vive, impostazioni, pannello, coda, ripresa. */
function vista(conv: Conversazione) {
    return JSON.parse(JSON.stringify({
        sessioneId: conv.sessioneId.value, titolo: conv.titolo.value, messaggi: conv.messaggi.value, inCorso: conv.inCorso.value,
        errore: conv.errore.value, storiaFinita: conv.storiaFinita.value, ultimaSequenza: conv.ultimaSequenza.value,
        pannello: conv.pannello.value, cartelle: conv.cartelle.value, coda: conv.coda.value,
        modello: conv.modello.value, ragionamento: conv.ragionamento.value, modalita: conv.modalita.value, politica: conv.politica.value,
        coordinazione: conv.coordinazione.value, fiducia: conv.fiducia.value, pianoRichiesto: conv.pianoRichiesto.value,
        revisioneDalVivo: conv.revisioneDalVivo.value, rigaViva: conv.rigaViva.value, rinnovoAccesso: conv.rinnovoAccesso.value,
        riprendibile: conv.riprendibile.value, collegamentoPerso: conv.collegamentoPerso.value, ricollegamento: conv.ricollegamento.value,
        interrottaDaUnRiavvio: conv.interrottaDaUnRiavvio.value, codaPausaPerChiusura: conv.codaPausaPerChiusura.value,
        attesaConsenso: conv.attesaConsenso.value, sorgenteTesto: conv.sorgente.testo.value,
    }, (_k, v) => (v === undefined ? null : v)))
}

/** La sessione nuova di una vita: vista prima di scrivere, il corpo della prima richiesta, la vista dopo. */
async function sessioneNuova(modulo: Composable, c: ReturnType<typeof clienteFinto>) {
    const { conv } = monta(modulo, c.ponte, null)
    await conv.apri()
    await aspetta()
    const prima = vista(conv)
    const da = c.richieste.length
    expect(await conv.invia(MESSAGGIO_FISSO)).toBe(true)
    await aspetta()
    const nuove = c.richieste.slice(da)
    const avvio = nuove.filter((r) => r.metodo === 'POST' && r.percorso === '/api/v1/sessions/custom')
    expect(avvio, 'una sola richiesta d’avvio').toHaveLength(1)
    return { prima, corpo: avvio[0].corpo ?? '', dopo: vista(conv), percorsi: nuove.map((r) => `${r.metodo} ${r.percorso}`) }
}

describe('Riga 224 — una sessione nuova del Codice del telefono nasce pulita', () => {
    it('R224-R4-01 dopo una sessione che ha usato tutto, la prima richiesta della sessione nuova è quella dell’app appena aperta', async () => {
        // vita 1
        const moduloUno: Composable = await import('@/composables/useConversazioneR4')
        const uno = clienteFinto()
        const a = monta(moduloUno, uno.ponte, SESSIONE_A)
        await a.conv.apri()
        await aspetta()
        uno.pezzo(vivo)
        uno.pezzo(sse(
            { type: 'CUSTOM', name: 'talos.impostazioni-sessione', value: { modalitaOperativa: 'normale', permessi: 'Workspace write', motivo: 'impostazioni', origine: { tipo: 'pc' },
                istantanea: { modello: 'chatgpt:gpt-6-luna', modelId: 'gpt-6-luna', provider: 'chatgpt', runtimeId: null, modelloPlanner: null, reasoning: { effort: 'high' },
                    permessi: 'Workspace write', permessiPerAttrezzo: { [CHIAVE_COORDINAZIONE_R4]: 'mai', shell: 'sempre' }, modalitaOperativa: 'normale', fallbackProviders: [],
                    doveGiranoIComandi: null, comandiNellaConversazione: false, nome: 'Sessione di prima', versione: 20 } } },
            { type: 'CUSTOM', name: 'talos.coda', value: { voci: [{ id: 'v1', testo: 'Messaggio in coda della sessione di prima' }], inPausa: true } },
            { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null },
            { type: 'RunStarted', runId: 'giro-a2', threadId: 't-a', input: { consegna: 'Secondo giro della sessione di prima' } },
            { type: 'CUSTOM', name: 'talos.provider-retry', value: { schema: 'talos.provider-retry.v1', canale: 'rinnovo-accesso', runId: 'giro-a2', threadId: 't-a',
                requestId: 'q-a', fase: 'invio', tentativo: 1, tentativiMassimi: 1, at: Date.now() } },
        ))
        await aspetta()
        expect(a.conv.modello.value).toBe('chatgpt:gpt-6-luna')
        expect(await a.conv.impostaModo('piano')).toEqual({ ok: true })
        expect(await a.conv.impostaPermesso('Full access')).toEqual({ ok: true })
        expect(await a.conv.impostaCoordinazione(true)).toEqual({ ok: true })
        await aspetta()
        // la sessione A ha davvero usato tutto
        const usata = vista(a.conv)
        expect(usata.messaggi.length).toBeGreaterThan(2)
        expect(usata.modello).toBe('chatgpt:gpt-6-luna')
        expect(usata.coda.voci).toHaveLength(1)
        expect(usata.rinnovoAccesso).not.toBeNull()
        expect(usata.inCorso).not.toBeNull()
        expect(usata.titolo).toBe('Sessione di prima')
        expect(usata.modalita).toBe('piano')
        expect(usata.politica.permessi).toBe('Full access')
        expect(usata.coordinazione.accesa).toBe(true)
        // «Nuova sessione»: lo scope di A si ferma, quello di B nasce sullo stesso ponte
        a.scope.stop()
        const b = await sessioneNuova(moduloUno, uno)

        // vita 2: l'app appena aperta, i moduli da capo
        vi.resetModules()
        const moduloDue: Composable = await import('@/composables/useConversazioneR4')
        expect(moduloDue).not.toBe(moduloUno)
        const c = await sessioneNuova(moduloDue, clienteFinto())

        expect(JSON.parse(c.corpo)).toEqual({ cartellaLibera: '/data/w', consegna: MESSAGGIO_FISSO })
        expect(b.corpo, 'la prima richiesta della sessione nuova porta qualcosa della sessione di prima').toBe(c.corpo)
        expect(b.prima, 'la sessione nuova mostra qualcosa della sessione di prima prima di scrivere').toEqual(c.prima)
        expect(b.dopo, 'la sessione nuova mostra qualcosa della sessione di prima dopo il primo invio').toEqual(c.dopo)
        expect(b.percorsi, 'la sessione nuova chiede al r4 qualcosa della sessione di prima').toEqual(c.percorsi)
        expect(b.percorsi.join('\n')).not.toContain(SESSIONE_A)
    })

    it('R224-R4-02 dopo «Nuova sessione» e il primo invio, un pezzo che arriva ancora dal flusso di A non entra nella sessione nuova', async () => {
        const modulo: Composable = await import('@/composables/useConversazioneR4')
        const uno = clienteFinto()
        const a = monta(modulo, uno.ponte, SESSIONE_A)
        await a.conv.apri()
        await aspetta()
        const flussoDiA = uno.flussi.at(-1)!
        a.scope.stop()
        const { conv } = monta(modulo, uno.ponte, null)
        await conv.apri()
        await aspetta()
        expect(await conv.invia(MESSAGGIO_FISSO)).toBe(true)
        await aspetta()
        expect(uno.flussi.at(-1)!.id, 'la sessione nuova apre il suo flusso').not.toBe(flussoDiA.id)
        const pulita = vista(conv)
        // un pezzo in ritardo del flusso di A, sul ponte condiviso
        uno.flussi.push(flussoDiA)
        uno.pezzo(vivo)
        await aspetta()
        expect(vista(conv)).toEqual(pulita)
    })
})
