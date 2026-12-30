import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { conLeParoleNuove } from './paroleNuoveNelGolden'
import { leggiFlussoSse } from '@/lib/harness/r4/eventiR4'
import {
    anteprimaIndiceGiriR4, applicaEventoPannelloR4, contaDiffR4, creaPannelloR4, giriDelPannelloR4, kiloR4, limiteCheAgisceR4,
    percentoR4, percheDelLimiteR4, riassuntoFileR4, righeAmbienteR4, righeFileR4, righeFinestraR4, righeFinestraSulLimiteR4,
    righeGiriR4, testoPannelloR4, testoRiusoCacheR4, SCHEDE_PANNELLO_R4, nomeSchedaPannelloR4,
} from '@/lib/harness/r4/pannelloR4'
import { limiteCheAgisce, percheDelLimite } from '../../../../harness-ui/frontend/src/components/contesto-scheda.js'
import PROCESSI_PC from '../../../../harness-ui/frontend/src/i18n/testi/processi.js'
import PROCESSI_TELEFONO from '@/lib/harness/r4/testi/processi-inspector-r4.json'

/**
 * ⛔ K3-C3b-1 (ledger `LEDGER-K3-CODICE-COME-LA-CHAT-2026-10-15.md`): le schede Contesto e File del pannello ▤ dicono ESATTAMENTE
 * ciò che dicono le funzioni del desktop r4. Il golden l'hanno calcolato `inspector.js`, `contesto-scheda.js`, `consumo-sessione.js` e
 * `review.js` @ fc5e25d62 (in Node, `impostaLingua('it'|'en')`); lo stato viene dal golden VERO di una sessione che scrive un file.
 */
const FIXTURE = resolve(__dirname, '..', '..', 'fixtures', 'r4')
const golden = JSON.parse(readFileSync(resolve(FIXTURE, 'pannello-4cee78f33.json'), 'utf8'))
const stato = (nome: string) => leggiFlussoSse(readFileSync(resolve(FIXTURE, nome), 'utf8')).map((e) => e.dati)
    .reduce(applicaEventoPannelloR4, creaPannelloR4())

describe('il pannello ▤ del Codice su r4 (K3-C3b-1)', () => {
    it('PAN-01 le regole del desktop, parola per parola, in italiano e in inglese', () => {
        const c = golden.casi
        for (const vecchio of golden.esiti) {
            const l = vecchio.lingua
            // `inspector.envWorktree`, `windowTools`, `turnToolsOne` e `turnToolsMany`: parole nuove della 0.2.9, solo in italiano
            const e = l === 'it'
                ? conLeParoleNuove(vecchio, [['Worktree', 'Albero di lavoro'], ['Attrezzi', 'Strumenti'], [' attrezzo', ' strumento'], [' attrezzi', ' strumenti']])
                : vecchio
            expect(c.ambiente.map((x: any) => righeAmbienteR4(x, l)), `${l} ambiente`).toEqual(e.ambiente)
            expect(c.limite.map((x: any) => limiteCheAgisceR4(x)), `${l} limite`).toEqual(e.limite)
            expect(c.limite.map((x: any) => percheDelLimiteR4(limiteCheAgisceR4(x))), `${l} perché`).toEqual(e.perche)
            expect(c.finestraSulLimite.map((x: any) => righeFinestraSulLimiteR4(x, l)), `${l} finestra sul limite`).toEqual(e.finestraSulLimite)
            expect(c.finestra.map((a: any[]) => righeFinestraR4(a[0], a[1], a[2], a[3], l)), `${l} finestra`).toEqual(e.finestra)
            expect([null, { percentuale: 85, giriMisurati: 11 }, { percentuale: 100, giriMisurati: 1 }, { percentuale: 120, giriMisurati: 2 }]
                .map((m) => testoRiusoCacheR4(m, l)), `${l} cache`).toEqual(e.cache)
            expect(c.giri.map((g: any) => righeGiriR4(g, l)), `${l} giri`).toEqual(e.giri)
            expect(c.giri.map((g: any) => anteprimaIndiceGiriR4(g, l)), `${l} anteprima`).toEqual(e.anteprimaGiri)
            expect(c.file.map((f: any) => righeFileR4(f)), `${l} file`).toEqual(e.file)
            expect(c.file.map((f: any) => riassuntoFileR4(f, l)), `${l} riassunto`).toEqual(e.riassuntoFile)
            expect([0, 400, 41234, 200000, -1, 'x'].map((n) => kiloR4(n, l)), `${l} kilo`).toEqual(e.kilo)
            expect([[3.75, 100], [1, 3], [5, 0]].map(([a, b]) => percentoR4(a, b, l)), `${l} percento`).toEqual(e.percento)
        }
    })

    it('PAN-01b (0.2.10) la finestra di lavoro dice chi l\'ha messa; un server di prima, o un tetto vero, resta com\'era', () => {
        // la politica di `session-registry.mjs` per deepseek-v4-pro in Automatica: `explicit-cap` per i telefoni di prima, il resto per questo
        const politica = { triggerTokens: 300_000, windowTokens: 1_000_000, source: 'explicit-cap', windowSource: 'working-window', workingWindowTokens: 400_000 }
        const frase = (p: any, l: string) => righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4({ politica: p }) }, l)?.perche
        expect(frase(politica, 'it')).toBe('Per questo modello TALOS usa una finestra di lavoro di 400k (la finestra intera del modello è 1000k) e compatta oltre 300k.')
        expect(frase(politica, 'en')).toBe('For this model TALOS uses a working window of 400k (the model\'s full window is 1,000k) and compacts above 300k.')
        expect(frase({ ...politica, workingWindowChosen: true }, 'it')).toBe('Hai scelto una finestra di lavoro di 400k per questo modello (la sua è 1000k): TALOS compatta oltre 300k.')
        expect(frase({ ...politica, workingWindowChosen: true }, 'en')).toBe('You chose a working window of 400k for this model (its own is 1,000k): TALOS compacts above 300k.')
        for (const detto of [false, 'true', 1]) expect(frase({ ...politica, workingWindowChosen: detto }, 'it')).toMatch(/^Per questo modello TALOS/u)
        const tetto = 'Tetto impostato per questa installazione: TALOS compatta oltre 300k.'
        expect(frase({ triggerTokens: 300_000, windowTokens: 1_000_000, source: 'explicit-cap' }, 'it')).toBe(tetto)
        expect(frase({ ...politica, windowSource: 'explicit-cap' }, 'it')).toBe(tetto)
        for (const rotto of [0, -1, 1.5, '400000', undefined]) expect(frase({ ...politica, workingWindowTokens: rotto }, 'it')).toBe(tetto)
    })

    it('PAN-02 la sessione vera che scrive un file: +1 alla nascita, poi +4 −1 sulla riscrittura (col suo «prima»)', () => {
        const p = stato('r4-fc5e25d62-scrittura-vivo.sse')
        // K3 Revisione: la voce porta anche giro, righe e simboli (provati in `revisioneR4.test.ts`); qui i conteggi
        expect(p.file).toMatchObject([{ path: 'slugify.mjs', aggiunte: 4, rimozioni: 1, nuovo: false }])
        expect(riassuntoFileR4(p.file, 'it')).toBe('1 file modificato · +4 −1')
        const soloNascita = leggiFlussoSse(readFileSync(resolve(FIXTURE, 'r4-fc5e25d62-scrittura-vivo.sse'), 'utf8')).map((e) => e.dati)
        const finoAllaNascita = soloNascita.slice(0, soloNascita.findIndex((e) => (e.delta as any)?.[0]?.op === 'replace' && String((e.delta as any)?.[0]?.path).startsWith('/file/')))
        expect(finoAllaNascita.reduce(applicaEventoPannelloR4, creaPannelloR4()).file).toMatchObject([{ path: 'slugify.mjs', aggiunte: 1, rimozioni: 0, nuovo: true }])
    })

    it('PAN-03 ambiente, misura del contesto (solo il prompt dell\'ultima chiamata) e giri dagli eventi', () => {
        const p = stato('r4-fc5e25d62-scrittura-vivo.sse')
        expect(p.contesto).toMatchObject({ progetto: 'progetto', modello: 'lmstudio:finto' })
        expect(p.ultimaRichiesta).toEqual({ prompt_tokens: 100, completion_tokens: 0 })
        const giri = giriDelPannelloR4(p)
        // il titolo è l'inizio del testo COME SI LEGGE (5 parole, senza «##», «-» o accenti gravi), come `titoloRispostaDaTurno`
        expect(giri).toEqual([
            { numero: 1, titolo: 'Leggi NOTA.md e dimmi cosa', tu: true },
            { numero: 2, titolo: 'Cosa dice la nota Il', attrezzi: 1 },
            { numero: 3, titolo: 'Riassumi in una riga', tu: true },
            { numero: 4, titolo: 'In una riga: la nota', attrezzi: 0 },
            { numero: 5, titolo: 'Scrivi slugify.mjs con una prima', tu: true },
            { numero: 6, titolo: 'Fatto: slugify.mjs ora toglie gli', attrezzi: 2 },
        ])
        expect(righeGiriR4(giri, 'it')[1]).toEqual(['2 · Cosa dice la nota Il', '1 strumento', ''])
        expect(anteprimaIndiceGiriR4(giri, 'it')).toBe('3 giri · 3 messaggi')
    })

    it('PAN-04 la storia rigiocata dà lo stesso pannello del dal vivo', () => {
        const vivo = stato('r4-fc5e25d62-scrittura-vivo.sse')
        const rigiocata = stato('r4-fc5e25d62-scrittura-rigiocata.sse')
        expect(rigiocata.file).toEqual(vivo.file)
        expect(rigiocata.contesto).toEqual(vivo.contesto)
        expect(giriDelPannelloR4(rigiocata)).toEqual(giriDelPannelloR4(vivo))
    })

    it('PAN-05 diff onesto: senza «prima» una riscrittura non conta righe; oltre 1.500 righe non si finge un diff', () => {
        expect(contaDiffR4('a\nb\nc\n', 'a\nx\nc\n')).toEqual({ aggiunte: 1, rimozioni: 1 })
        expect(contaDiffR4('', 'uno\ndue\n')).toEqual({ aggiunte: 2, rimozioni: 0 })
        expect(contaDiffR4('x\n'.repeat(1501), 'y')).toBeNull()
        let p = creaPannelloR4()
        p = applicaEventoPannelloR4(p, { type: 'StateDelta', delta: [{ op: 'replace', path: '/file/a.txt', value: 'nuovo\ntesto' }] })
        expect(p.file).toMatchObject([{ path: 'a.txt', aggiunte: 0, rimozioni: 0, nuovo: false, diffVero: false }])
        p = applicaEventoPannelloR4(p, { type: 'StateDelta', delta: [{ op: 'add', path: '/file/b.txt', value: 'uno\ndue\ntre\n' }] })
        p = applicaEventoPannelloR4(p, { type: 'StateDelta', delta: [{ op: 'replace', path: '/file/a.txt', value: 'z', prima: 'nuovo\ntesto' }] })
        expect(p.file.map((f) => f.path)).toEqual(['a.txt', 'b.txt'])
        // K3 Revisione (golden 701c6c0d2, `vecchio-chiamante.txt`): senza «prima» il desktop disegna `dopo.split('\n')` e conta le
        // righe disegnate (`contaDiff`): un a-capo finale è una riga «+» vuota in più. Prima qui c'era 3 (contato con `righeDelTesto`).
        expect(p.file[1]).toMatchObject({ path: 'b.txt', aggiunte: 4, rimozioni: 0, nuovo: true, diffVero: false })
        // un uso fallito o a zero non è una misura; `/usage` cumulativo non tocca la misura del contesto
        p = applicaEventoPannelloR4(p, { type: 'CUSTOM', name: 'consumo-fornitore', value: { usage: { prompt_tokens: 0 }, esito: 'completato' } })
        p = applicaEventoPannelloR4(p, { type: 'CUSTOM', name: 'consumo-fornitore', value: { usage: { prompt_tokens: 900 }, esito: 'interrotto' } })
        p = applicaEventoPannelloR4(p, { type: 'StateDelta', delta: [{ op: 'replace', path: '/usage', value: { prompt_tokens: 99999 } }] })
        expect(p.ultimaRichiesta).toBeNull()
        expect(testoPannelloR4('modello.inspector.contextWindow', 'it')).toBe('Finestra del contesto')
        expect(testoPannelloR4('modello.inspector.contextWindow', 'en')).toBe('Context window')
    })
})

/*
 * ⛔ K3-C3b-2a: il pannello tiene gli eventi dei comandi (solo di quelli visti partire), i giri cominciati e se l'ultimo è vivo.
 * Dal golden VERO di r4: un comando fermato con lo Stop (130), uno che esce 2, uno riuscito; nella rigiocata il primo è «tolto».
 */
describe('i comandi nello stato del pannello (K3-C3b-2a)', () => {
    it('PAN-06 dal flusso alle righe dei Processi; un attrezzo che non è un comando non entra; il giro finito non è vivo', async () => {
        const { processiDagliEventiR4 } = await import('@/lib/harness/r4/processiR4')
        const vivo = stato('r4-fc5e25d62-comando-vivo.sse')
        expect(vivo.giriVisti).toBe(3)
        expect(vivo.giroVivo).toBe(false)
        expect(vivo.attrezzi.every((a) => /^comando[0-2]$/u.test(a.toolCallId) || a.type === 'ApprovalResolved')).toBe(true)
        const righe = processiDagliEventiR4(vivo.attrezzi, { giroCorrente: vivo.giriVisti, giroVivo: vivo.giroVivo })
        expect(righe.map((p) => [p.id, p.stato, p.uscita])).toEqual([['comando2', 'riuscito', 0], ['comando1', 'fallito', 2], ['comando0', 'annullato', 130]])
        const rigiocata = stato('r4-fc5e25d62-comando-rigiocata.sse')
        expect(processiDagliEventiR4(rigiocata.attrezzi, { giroCorrente: rigiocata.giriVisti, giroVivo: false }).filter((p) => p.tolto).map((p) => p.id)).toEqual(['comando0'])
        // `reduce` passa l'indice come terzo argomento: non deve diventare l'ora d'arrivo
        const prima = Date.now()
        const p = applicaEventoPannelloR4(creaPannelloR4(), { type: 'ToolCallStart', toolCallId: 'x', toolCallName: 'shell' }, 3 as never)
        expect(p.attrezzi[0].ricevutoA as number).toBeGreaterThanOrEqual(prima)
        expect(applicaEventoPannelloR4(creaPannelloR4(), { type: 'ToolCallStart', toolCallId: 'y', toolCallName: 'leggi' }).attrezzi).toEqual([])
    })

    /*
     * ⛔ K3-IDX (15/10 sera, foto del Pad di K3-PAN840): l'«Indice dei giri» diceva «2 · Ho delegato due compiti.Fatto: conta». Un
     * risultato di sotto-agente consegnato DENTRO il giro divide la risposta in due messaggi (K3-RISDEL); il desktop fa l'indice dai
     * blocchi della sua conversazione, quindi qui una riga per parte, ognuna col suo titolo e i suoi attrezzi.
     */
    it('PAN-07 un risultato consegnato dentro il giro apre una riga nuova dell\'indice: niente testi incollati', () => {
        const giri = leggiFlussoSse(readFileSync(resolve(FIXTURE, 'r4-fc5e25d62-delega-rigiocata.sse'), 'utf8')).map((e) => e.dati as Record<string, unknown>).reduce((p, e) => applicaEventoPannelloR4(p, e), creaPannelloR4()).giri
        const dopo = giri.slice(giri.findIndex((g) => g.tu && g.titolo === 'Delega ancora un controllo') + 1)
        expect(dopo.map((g) => ({ titolo: g.titolo, attrezzi: g.attrezzi, tu: g.tu ?? false }))).toEqual([
            { titolo: 'Ho delegato un compito.', attrezzi: 1, tu: false },
            { titolo: 'Fatto: controlla la data di', attrezzi: 0, tu: false },
        ])
        expect(giri.map((g) => g.numero)).toEqual(giri.map((_, i) => i + 1))
        expect(giri.some((g) => /\.[A-Z]/u.test(g.titolo ?? ''))).toBe(false)
        // una consegna della persona (senza `origine`) non divide la riga
        let p = creaPannelloR4()
        for (const e of [
            { type: 'RunStarted', input: { consegna: 'x' } },
            { type: 'TextMessageContent', delta: 'Prima parte.' },
            { type: 'QueuedMessageDelivered', testo: 'seguito' },
            { type: 'TextMessageContent', delta: ' Seconda.' },
            { type: 'RunFinished' },
        ]) p = applicaEventoPannelloR4(p, e)
        expect(p.giri.filter((g) => !g.tu).map((g) => g.titolo)).toEqual(['Prima parte. Seconda.'])
    })
})

/**
 * Riga 85, seguito (owner 11/11 17:27 Q1; revisore unico, foto 7): la memoria della finestra scritta dalla persona si dice nel pannello,
 * come la scheda Contesto del PC (`contesto-scheda.js:23-28` e `percheDelLimite` :67,69): «Scritta da te», e se supera il catalogo
 * «più grande del catalogo» col numero letto. Le parole sono quelle di `i18n/testi/processi.js` del PC; i casi senza memoria scritta
 * restano come prima (una riga sola, nessuna parola nuova).
 */
describe('il pannello dice da dove viene la finestra (riga 85, seguito)', () => {
    const casi = [
        { nome: 'scritta, sotto il catalogo', politica: { source: 'route-minimum', triggerTokens: 96000, windowTokens: 128000, windowWritten: true } },
        { nome: 'scritta, sopra il catalogo', politica: { source: 'route-minimum', triggerTokens: 150000, windowTokens: 200000, windowWritten: true, windowWrittenAboveCatalog: 128000 } },
        { nome: 'scritta ma un tetto scritto apposta vince', politica: { source: 'explicit-cap', triggerTokens: 50000, windowTokens: 128000, windowWritten: true, windowWrittenAboveCatalog: 64000 } },
        { nome: 'scritta e il motore decide', budget: { triggerTokens: 120000, windowTokens: 200000 }, politica: { source: 'route-minimum', triggerTokens: 150000, windowTokens: 200000, windowWritten: true } },
        { nome: 'sopra il catalogo e il motore decide', budget: { triggerTokens: 120000, windowTokens: 200000 }, politica: { source: 'route-minimum', triggerTokens: 150000, windowTokens: 200000, windowWritten: true, windowWrittenAboveCatalog: 128000 } },
        { nome: 'non scritta', politica: { source: 'route-minimum', triggerTokens: 96000, windowTokens: 128000 } },
        { nome: 'sopra il catalogo storto', politica: { source: 'route-minimum', triggerTokens: 96000, windowTokens: 128000, windowWrittenAboveCatalog: -5 } },
        { nome: 'memoria non nota', politica: { source: 'fallback', triggerTokens: 96000, windowTokens: 128000, windowUnknown: true } },
        { nome: 'memoria non nota e il motore decide', budget: { triggerTokens: 90000, windowTokens: 128000 }, politica: { source: 'fallback', triggerTokens: 96000, windowTokens: 128000, windowUnknown: true } },
        { nome: 'memoria non nota ma un tetto scritto apposta', politica: { source: 'explicit-cap', triggerTokens: 50000, windowTokens: 128000, windowUnknown: true } },
        // il tetto del motore non c'è più (nucleo 0.2.9): un vecchio `engineCeiling` non cambia niente, nemmeno con la memoria scritta
        { nome: 'vecchio tetto del motore', politica: { source: 'explicit-cap', engineCeiling: true, triggerTokens: 200000, windowTokens: 1000000 } },
        { nome: 'vecchio tetto del motore con la memoria scritta sopra', politica: { source: 'explicit-cap', engineCeiling: true, triggerTokens: 200000, windowTokens: 1000000, windowWritten: true, windowWrittenAboveCatalog: 400000 } },
        { nome: 'finestra larga, soglia sotto il 75%', politica: { source: 'route-minimum', triggerTokens: 200000, windowTokens: 1000000 } },
        { nome: 'motore senza politica', budget: { triggerTokens: 180000, windowTokens: 200000 } },
        // la finestra di lavoro: prima di tutto tranne la memoria non nota
        { nome: 'lavoro', politica: { source: 'explicit-cap', windowSource: 'working-window', workingWindowTokens: 400000, triggerTokens: 300000, windowTokens: 1000000 } },
        { nome: 'lavoro e il motore decide', budget: { triggerTokens: 290000, windowTokens: 1000000 }, politica: { source: 'explicit-cap', windowSource: 'working-window', workingWindowTokens: 400000, triggerTokens: 300000, windowTokens: 1000000 } },
        { nome: 'lavoro con la memoria scritta sopra il catalogo', politica: { source: 'route-minimum', windowSource: 'working-window', workingWindowTokens: 400000, triggerTokens: 300000, windowTokens: 1000000, windowWritten: true, windowWrittenAboveCatalog: 600000 } },
        { nome: 'lavoro senza finestra', politica: { source: 'explicit-cap', windowSource: 'working-window', workingWindowTokens: 400000, triggerTokens: 300000, windowTokens: null } },
        { nome: 'lavoro ma memoria non nota', politica: { source: 'fallback', windowSource: 'working-window', workingWindowTokens: 400000, triggerTokens: 96000, windowTokens: 128000, windowUnknown: true } },
        { nome: 'lavoro, memoria non nota, tetto scritto', politica: { source: 'explicit-cap', windowSource: 'working-window', workingWindowTokens: 400000, triggerTokens: 96000, windowTokens: 128000, windowUnknown: true } },
        { nome: 'lavoro a zero', politica: { source: 'explicit-cap', windowSource: 'working-window', workingWindowTokens: 0, triggerTokens: 300000, windowTokens: 1000000 } },
        { nome: 'lavoro negativo', politica: { source: 'explicit-cap', windowSource: 'working-window', workingWindowTokens: -1, triggerTokens: 300000, windowTokens: 1000000 } },
        { nome: 'lavoro come stringa', politica: { source: 'explicit-cap', windowSource: 'working-window', workingWindowTokens: '400000', triggerTokens: 300000, windowTokens: 1000000 } },
        { nome: 'lavoro da un altra fonte', politica: { source: 'explicit-cap', windowSource: 'model-window', workingWindowTokens: 400000, triggerTokens: 300000, windowTokens: 1000000 } },
        { nome: 'soglia al 75% esatto', politica: { source: 'route-minimum', triggerTokens: 75000, windowTokens: 100000 } },
        { nome: 'tetto scritto apposta', politica: { source: 'explicit-cap', triggerTokens: 50000, windowTokens: 128000 } },
        { nome: 'ripiego', politica: { source: 'fallback', triggerTokens: 200000, windowTokens: null } },
    ]

    it('PAN-08 la stessa riga del perché del PC, in italiano e in inglese', () => {
        for (const c of casi) {
            const pc = percheDelLimite(limiteCheAgisce(c as any))
            const telefono = percheDelLimiteR4(limiteCheAgisceR4(c as any))
            expect(telefono?.chiave, c.nome).toBe(pc?.chiave)
            // ogni frase è quella del PC; le sole eccezioni dichiarate: il dove della memoria non nota (PAN-10) e la finestra di lavoro (PAN-11)
            expect((telefono as any)?.lavoro, c.nome).toBe((pc as any)?.lavoro)
            expect(limiteCheAgisceR4(c as any)?.lavoro, c.nome).toBe((limiteCheAgisce(c as any) as any)?.lavoro)
            for (const lingua of ['it', 'en']) {
                const pcFrase = (PROCESSI_PC as any)[lingua][pc!.chiave.replace(/^processi\./u, '')]
                    .replace(/\{soglia\}/gu, kiloR4(pc!.soglia, lingua)).replace(/\{finestra\}/gu, pc!.finestra === null ? '—' : kiloR4(pc!.finestra, lingua))
                    .replace(/\{catalogo\}/gu, Number.isSafeInteger((pc as any).catalogo) ? kiloR4((pc as any).catalogo, lingua) : '—')
                    .replace(/\{lavoro\}/gu, Number.isSafeInteger((pc as any).lavoro) ? kiloR4((pc as any).lavoro, lingua) : '—')
                    .replace(/ (Puoi cambiarla in|You can change it in) [^.]+\.$/u, '')
                const frase = righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4(c as any) }, lingua)?.perche
                if (pc!.chiave.endsWith('limitWhyPrudent')) expect(frase?.split('. ')[0], `${c.nome} ${lingua}`).toBe(pcFrase.split('. ')[0])
                else expect(frase, `${c.nome} ${lingua}`).toBe(pcFrase)
            }
        }
    })

    it('PAN-09 le parole a schermo: «Scritta da te», «più grande del catalogo»; senza memoria scritta nulla cambia', () => {
        const [sotto, sopra] = casi
        expect(righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4(sotto as any) }, 'it')?.perche).toBe('Scritta da te (128k): TALOS compatta oltre 96k.')
        expect(righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4(sopra as any) }, 'it')?.perche)
            .toBe('Scritta da te (200k), più grande del catalogo (128k): TALOS usa la tua e compatta oltre 150k.')
        expect(righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4(sopra as any) }, 'en')?.perche)
            .toBe('Written by you (200k), larger than the catalog (128k): TALOS uses yours and compacts above 150k.')
        expect(righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4(casi.find((c) => c.nome === 'non scritta') as any) }, 'it')?.perche).toBe('TALOS compatta oltre 96k: il 75% della finestra del modello (128k), tolto lo spazio per la risposta.')
        // le due voci sono copie esatte di quelle del PC
        for (const lingua of ['it', 'en'] as const) {
            for (const k of ['inspector.limitWhyWritten', 'inspector.limitWhyWrittenAbove']) {
                expect((PROCESSI_TELEFONO as any)[lingua][k], `${lingua} ${k}`).toBe((PROCESSI_PC as any)[lingua][k])
            }
        }
    })

    it('PAN-10 memoria non nota: «~» davanti al limite e il dove del telefono; tetto del motore con la finestra', () => {
        const trova = (nome: string) => casi.find((c) => c.nome === nome) as any
        const ignota = righeFinestraSulLimiteR4({ usage: { prompt_tokens: 40000 }, limite: limiteCheAgisceR4(trova('memoria non nota')) }, 'it')
        expect(ignota?.perche).toBe('La memoria di questo modello non è nota: TALOS usa una misura prudente e compatta oltre 96k. Puoi scrivere quella giusta in Modelli → Provider e accessi → Memoria del modello.')
        expect(ignota?.titoloDestra).toBe('~96k')
        expect(ignota?.anteprima).toBe('40k / ~96k')
        expect(righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4(trova('memoria non nota e il motore decide')) }, 'en'))
            .toMatchObject({ titoloDestra: '~90k', perche: 'This model\'s memory is not known: TALOS uses a careful measure and compacts above 90k. You can write the right one in Models → Providers and access → Model memory.' })
        expect(righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4(trova('vecchio tetto del motore')) }, 'it'))
            .toMatchObject({ titoloDestra: '200k', perche: 'Tetto impostato per questa installazione: TALOS compatta oltre 200k.' })
        expect(righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4(trova('tetto scritto apposta')) }, 'it')?.titoloDestra).toBe('50k')
    })

    /*
     * Eccezione dichiarata, come il dove di PAN-10. Il PC aggiunge «Puoi cambiarla in Impostazioni → Memoria e contesto»; sul telefono
     * quella scelta non ha ancora una schermata, e la frase si ferma prima. Chi ha messo la finestra lo dice il nucleo (0.2.10, PAN-01b):
     * senza `workingWindowChosen` la frase non afferma una scelta.
     */
    it('PAN-11 la finestra di lavoro: i numeri del PC, senza promettere una scelta o una schermata che il telefono non ha', () => {
        const frase = (nome: string, lingua: string) => righeFinestraSulLimiteR4({ limite: limiteCheAgisceR4(casi.find((c) => c.nome === nome) as any) }, lingua)?.perche
        expect(frase('lavoro', 'it')).toBe('Per questo modello TALOS usa una finestra di lavoro di 400k (la finestra intera del modello è 1000k) e compatta oltre 300k.')
        expect(frase('lavoro', 'en')).toBe('For this model TALOS uses a working window of 400k (the model\'s full window is 1,000k) and compacts above 300k.')
        expect(frase('lavoro e il motore decide', 'it')).toBe('Per questo modello TALOS usa una finestra di lavoro di 400k (la finestra intera del modello è 1000k) e compatta oltre 290k.')
        expect(frase('lavoro senza finestra', 'en')).toBe('For this model TALOS uses a working window of 400k (the model\'s full window is —) and compacts above 300k.')
        for (const lingua of ['it', 'en'] as const) {
            const testi = (PROCESSI_TELEFONO as any)[lingua]
            // il tetto del motore è sparito dal PC e da qui; la frase della finestra è quella del PC alla lettera
            expect(testi['inspector.limitWhyCeiling'], lingua).toBeUndefined()
            for (const k of ['limitWhyWindow', 'limitWhyCap', 'limitWhyEngine', 'limitWhyUnverified']) expect(testi[`inspector.${k}`], `${lingua} ${k}`).toBe((PROCESSI_PC as any)[lingua][`inspector.${k}`])
        }
    })
})

/**
 * ⛔ 029 Consumo sul telefono (owner 16/12/2026): la scheda «Consumo» del pannello ▤, accanto a Contesto, File, Agenti e Processi; il
 * nome viene dai testi del PC (`consumo.board.tab` @ 5b8a402e0), le altre restano quelle di `inspector.js`.
 */
describe('pannello r4: la scheda Consumo (029)', () => {
    it('le schede in ordine, con Consumo ultima', () => {
        expect(SCHEDE_PANNELLO_R4).toEqual(['contesto', 'file', 'agenti', 'processi', 'consumo'])
    })
    it('i nomi delle schede nelle due lingue', () => {
        expect(SCHEDE_PANNELLO_R4.map((s) => nomeSchedaPannelloR4(s, 'it'))).toEqual(['Contesto', 'File', 'Agenti', 'Processi', 'Consumo'])
        expect(SCHEDE_PANNELLO_R4.map((s) => nomeSchedaPannelloR4(s, 'en'))).toEqual(['Context', 'Files', 'Agents', 'Processes', 'Usage'])
    })
})
