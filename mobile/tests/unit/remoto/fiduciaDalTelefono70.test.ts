import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { useConversazioneR4 } from '@/composables/useConversazioneR4'
import { creaPonteRemotoR4, type ClientePerIlPonte } from '@/lib/remoto/ponteRemotoR4'

/*
 * ⛔ Riga 70 del registro dell'owner (decisioni 11/11/2026 13:30 «Sì, "Mi fido" anche dal telefono» e 16:35 «Solo per questa chat, come
 * Claude Code»). Il PC è pronto da novembre: `session.folder-trust` (`harness-ui/src/remoto/operazioni.mjs:141-153` e `:395`), con la terza
 * scelta `soloPerLaConversazione` su un disco intero o sulla cartella utente; l'istantanea delle impostazioni dice `fiduciaDaChiedere` e
 * `fiduciaSoloConversazione`. Il telefono non la chiamava mai: una chat del PC passata ad Accesso pieno restava trattenuta in «Chiede
 * prima» e dal telefono non si poteva rispondere.
 *
 * Il percorso VERO, senza scorciatoie: il Codice del telefono (`useConversazioneR4`) → il ponte remoto (`creaPonteRemotoR4`, la rotta del
 * Codice diventa l'operazione) → le operazioni del PC (`creaOperazioni`) → la chiamata in processo (`creaChiamataInterna`) → la rotta
 * `/api/v1/folder-trust` (`createHttpApp`) → il registro vero con lo store vero della fiducia. Gli eventi tornano per `session.events`,
 * come sul filo. Il nucleo si carica col `require` di Node come in `codiceNucleoDiOggiCarta.test.ts`; senza `npm ci` in harness-ui la
 * prova non può girare, e lo dice.
 */
const RADICE = process.env.TALOS_R4_RADICE_PROVA || resolve(__dirname, '..', '..', '..', '..')
const SRC = join(RADICE, 'harness-ui', 'src')
/* il registro vuole anche il motore del contesto (`context-engine`, che importa `zod`): senza le due installazioni la prova lo dice */
const senzaDipendenze = !existsSync(join(RADICE, 'harness-ui', 'node_modules', 'eventsource-parser'))
    || !existsSync(join(RADICE, 'context-engine', 'node_modules', 'zod'))
const richiedi = createRequire(import.meta.url)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pc = (file: string): any => richiedi(join(SRC, file))

const cartelleDaTogliere: string[] = []
const chiusure: Array<() => unknown> = []
let scope = effectScope()
afterEach(async () => {
    scope.stop(); scope = effectScope()
    for (const c of chiusure.splice(0)) await c()
    for (const c of cartelleDaTogliere.splice(0)) rmSync(c, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})
const temp = (p: string) => { const c = realpathSync(mkdtempSync(join(tmpdir(), p))); cartelleDaTogliere.push(c); return c }
const aspetta = async (giri = 8) => { for (let i = 0; i < giri; i++) { await new Promise((fatto) => setTimeout(fatto, 5)); await nextTick() } }
/* the real registry and its events take the time the computer gives them: wait for the state itself. `aspetta` stays only where nothing must change */
vi.setConfig({ testTimeout: 40_000 })
const finche = (controllo: () => void) => vi.waitFor(controllo, { timeout: 10_000, interval: 5 })

/** Il PC (registro, rotta, operazioni) con una «casa» finta, e un telefono collegato che parla solo per operazioni. */
function banco() {
    const { creaFiduciaCartelle, opzioniFiduciaPerIlRegistro } = pc('fiducia-cartelle.mjs')
    const { createSessionRegistry } = pc('session-registry.mjs')
    const { createHttpApp } = pc('http-app.mjs')
    const { creaChiamataInterna } = pc(join('remoto', 'chiamata-interna.mjs'))
    const { creaOperazioni } = pc(join('remoto', 'operazioni.mjs'))
    const { iscriviConRigiocata } = pc('iscrizione-sessione.mjs')
    const dati = temp('talos-r70-')
    const casa = join(dati, 'nino')
    const progetto = join(casa, 'progetto')
    mkdirSync(progetto, { recursive: true })
    const store = creaFiduciaCartelle({ file: join(dati, 'fiducia-cartelle.json'), avvisa: () => {}, casaFn: () => casa })
    const registro = createSessionRegistry({ cartellaStore: temp('talos-r70-store-'), modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
        ...opzioniFiduciaPerIlRegistro(store),
        preparaEsecuzioneLiberaFn: (_c: unknown, { cartellaLibera, consegna }: { cartellaLibera: string; consegna: string }) => ({ cartella: cartellaLibera, comandoProva: null, task: { consegna, consegnaCorta: consegna } }),
        avviaSessioneFn: async (input: { onEvento: (e: unknown) => void }) => {
            input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' })
            input.onEvento({ type: 'RunFinished' })
            return { ok: true, esito: { esito: 'completato', motivo: 'fine', messaggiFinali: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'ok' }] } }
        } })
    chiusure.push(() => registro.chiudi())
    const cartelle = { consentita: async () => true, descrivi: async () => ({ cartellaId: 'x', nome: 'casa' }), elenco: async () => [], chat: async () => null,
        chiedi: async () => null, attendi: async () => null, trova: async () => null, segnaSessioneChat: async () => {}, dispositivoDellaSessioneChat: async () => null }
    const httpApp = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registro, fiduciaCartelle: store })
    const chiama = creaChiamataInterna({ httpApp, porta: 4997 })
    const operazioni = creaOperazioni({ chiama, sessionRegistry: registro, iscriviConRigiocata, cartelle, battitoMs: 60_000 })
    const operazioniChieste: Array<{ op: string; args: Record<string, unknown> }> = []
    const iscrizioni = new Map<string, () => void>()
    const ascolti = new Map<string, (e: unknown) => void>()
    const contesto = {
        dispositivo: { id: 'disp-finto', nome: 'Telefono finto' }, iscrizioni,
        iscrivi: (sub: string, chiudi: () => void) => { iscrizioni.set(sub, chiudi); return (evento: unknown) => { ascolti.get(sub)?.(JSON.parse(JSON.stringify(evento))); return Promise.resolve() } },
    }
    chiusure.push(() => { for (const chiudi of iscrizioni.values()) chiudi() })
    let numero = 0
    /* il cliente del canale (`clienteRemoto.ts`): solo operazioni e argomenti, come sul filo (JSON andata e ritorno) */
    const cliente: ClientePerIlPonte = {
        async richiesta(op, args) {
            operazioniChieste.push({ op, args })
            return JSON.parse(JSON.stringify(await operazioni.esegui(op, JSON.parse(JSON.stringify(args)), contesto) ?? null))
        },
        async iscrivi(sessionId, after, onEvento) {
            const sub = `s${++numero}`
            ascolti.set(sub, onEvento)
            await cliente.richiesta('session.events', { sessionId, after, sub })
            return { sub, async disiscrivi() { ascolti.delete(sub); await cliente.richiesta('session.unsubscribe', { sub }) } }
        },
        onChiuso: () => {},
    }
    /** Una conversazione del PC nella cartella data, passata ad Accesso pieno: trattenuta finché la persona risponde. */
    const trattenuta = async (cartella: string) => {
        const { sessionId } = registro.avviaLibero({ cartellaLibera: cartella, consegna: 'ciao', permessi: 'Workspace write' })
        await finche(() => expect(registro.statoGiroAutomazione(sessionId)).toBe('finita'))
        await registro.aggiornaImpostazioni(sessionId, { permessi: 'Full access' })
        return sessionId as string
    }
    /** Il Codice del telefono aperto su quella conversazione, attraverso il ponte remoto. */
    const telefono = async (sessioneId: string) => {
        const conv = scope.run(() => useConversazioneR4({ cliente: creaPonteRemotoR4(cliente), cartella: '', sessioneId, attesaRiapertura: () => 0 }))!
        chiusure.unshift(() => conv.chiudi()) // come la schermata, che la apre al montaggio (`CodiceR4Screen.vue`, `apri()`)
        await conv.apri()
        return conv
    }
    /** La carta del PC (la rotta della finestra, `creaDomandaFiducia`): risponde dal computer mentre il telefono guarda. */
    const dalPc = (corpo: Record<string, unknown>) => chiama({ metodo: 'POST', percorso: '/api/v1/folder-trust', corpo })
    return { casa, progetto, store, registro, trattenuta, telefono, operazioniChieste, dalPc }
}

describe.skipIf(senzaDipendenze)('riga 70: «Mi fido» dal telefono, sul percorso vero (Codice → ponte → operazioni del PC → registro)', () => {
    it('FID-TEL-01 una chat del PC trattenuta in una cartella di progetto: il telefono vede la domanda, risponde Sì, la chat torna in Accesso pieno e la fiducia si salva', async () => {
        const b = banco()
        const id = await b.trattenuta(b.progetto)
        expect(b.registro.impostazioniCorrenti(id)).toMatchObject({ permessi: 'On request', fiduciaDaChiedere: true, pienoTrattenuto: true })
        const conv = await b.telefono(id)
        await finche(() => expect(conv.fiducia.value).toEqual({ daChiedere: true, nonFidata: false, soloQui: false }))
        expect(await conv.rispondiFiducia(true)).toEqual({ ok: true })
        expect(b.operazioniChieste.filter((c) => c.op === 'session.folder-trust')).toEqual([{ op: 'session.folder-trust', args: { sessionId: id, fidata: true } }])
        expect(b.registro.impostazioniCorrenti(id).permessi).toBe('Full access')
        expect(b.store.stato(b.progetto)).toBe(true)
        await finche(() => expect(conv.fiducia.value).toEqual({ daChiedere: false, nonFidata: false, soloQui: false }))
        await finche(() => expect(conv.politica.value.permessi).toBe('Full access'))
    })

    it('FID-TEL-02 sulla cartella utente la sola scelta è «solo per questa conversazione»: vale per lei, mai nel file, non per un\'altra chat', async () => {
        const b = banco()
        const id = await b.trattenuta(b.casa)
        const altra = await b.trattenuta(b.casa)
        const conv = await b.telefono(id)
        await finche(() => expect(conv.fiducia.value).toEqual({ daChiedere: true, nonFidata: false, soloQui: true }))
        expect(await conv.rispondiFiducia(true)).toEqual({ ok: true })
        expect(b.operazioniChieste.filter((c) => c.op === 'session.folder-trust').map((c) => c.args)).toEqual([{ sessionId: id, fidata: true, soloPerLaConversazione: true }])
        expect(b.registro.impostazioniCorrenti(id).permessi).toBe('Full access')
        expect(b.registro.impostazioniCorrenti(altra).permessi).toBe('On request')
        expect(b.store.stato(b.casa)).toBeNull()
        await finche(() => expect(conv.fiducia.value.daChiedere).toBe(false))
    })

    it('FID-TEL-03 il No dal telefono: la chat resta in Chiede prima, la cartella non è fidata, e il telefono non può più cambiarlo', async () => {
        const b = banco()
        const id = await b.trattenuta(b.progetto)
        const conv = await b.telefono(id)
        await finche(() => expect(conv.fiducia.value.daChiedere).toBe(true))
        expect(await conv.rispondiFiducia(false)).toEqual({ ok: true })
        expect(b.registro.impostazioniCorrenti(id)).toMatchObject({ permessi: 'On request', cartellaNonFidata: true })
        await finche(() => expect(conv.fiducia.value).toEqual({ daChiedere: false, nonFidata: true, soloQui: false }))
        /* un «Sì» tardivo (una seconda carta, un doppio tocco) non rovescia il «No»: lo cambia solo il PC (ELENCO-AZIONI §7.3) */
        expect(await conv.rispondiFiducia(true)).toEqual({ ok: true })
        expect(b.registro.impostazioniCorrenti(id).permessi).toBe('On request')
        await aspetta()
        expect(conv.fiducia.value.nonFidata).toBe(true)
    })

    it('FID-TEL-05 la persona risponde dal PC: sul telefono la carta sparisce e la pillola dice Accesso pieno, senza che il telefono chiami', async () => {
        const b = banco()
        const id = await b.trattenuta(b.progetto)
        const conv = await b.telefono(id)
        await finche(() => expect(conv.fiducia.value.daChiedere).toBe(true))
        await b.dalPc({ sessionId: id, fidata: true, soloSeMaiChiesta: true })
        await finche(() => expect(conv.fiducia.value).toEqual({ daChiedere: false, nonFidata: false, soloQui: false }))
        await finche(() => expect(conv.politica.value.permessi).toBe('Full access'))
        expect(b.operazioniChieste.some((c) => c.op === 'session.folder-trust')).toBe(false)
    })

    it('FID-TEL-04 nessuna domanda dove non serve: una chat in Workspace write non mostra la carta, e il PC si riapre con la domanda ancora lì', async () => {
        const b = banco()
        const { sessionId } = b.registro.avviaLibero({ cartellaLibera: b.progetto, consegna: 'ciao', permessi: 'Workspace write' })
        await finche(() => expect(b.registro.statoGiroAutomazione(sessionId)).toBe('finita'))
        const conv = await b.telefono(sessionId)
        await aspetta()
        expect(conv.fiducia.value).toEqual({ daChiedere: false, nonFidata: false, soloQui: false })
        /* la riga dell'elenco porta la domanda anche a chi apre la chat dopo (non solo l'evento dal vivo) */
        const id = await b.trattenuta(b.progetto)
        scope.stop(); scope = effectScope()
        const riaperta = await b.telefono(id)
        await finche(() => expect(riaperta.fiducia.value.daChiedere).toBe(true))
    })
})
