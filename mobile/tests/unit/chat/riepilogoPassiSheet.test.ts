// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, reactive } from 'vue'
import { createTalosI18n } from '@/i18n'
import TalosMobileAttivitaDelTurno from '@/components/chat/TalosMobileAttivitaDelTurno.vue'
import { handleTalosOverlayBack, __resetTalosOverlayBackForTests } from '@/composables/useTalosOverlayBack'

// The sheet imports the clipboard statically (it already lives in the start bundle): mocked once for the file, read by RPS-09.
const scrivi = vi.hoisted(() => vi.fn(async (_testo: string) => {}))
vi.mock('@/services/clipboard', () => ({ writeTalosClipboardText: scrivi }))

/*
 * ⭐ «Riepilogo dei passi» (owner 08/12/2026 13:06, riga 300), the four screens of the approved bozzetto
 * (`Downloads/TALOS/bozzetti/TELEFONO-RIEPILOGO-PASSI-0812.html`): the pill under the reply, the sheet with the timeline and the
 * filters, the code steps with +N/−N and the exit status, the detail with Richiesta and Risposta. The words are the bozzetto's.
 */
type Composer = { mergeLocaleMessage(locale: string, messages: object): void, locale: { value: string } }
let lingua = 'en'
beforeAll(async () => {
    const global = (await createTalosI18n()).global as unknown as Composer
    const { TALOS_IT_MESSAGES } = await import('@/i18n/locales/it')
    global.mergeLocaleMessage('it', TALOS_IT_MESSAGES)
    lingua = global.locale.value
    global.locale.value = 'it'
})
afterAll(async () => {
    ((await createTalosI18n()).global as unknown as Composer).locale.value = lingua
})

const montate: VueWrapper[] = []
afterEach(() => {
    while (montate.length) montate.pop()!.unmount()
    __resetTalosOverlayBackForTests()
    document.body.innerHTML = ''
})

function monta(props: Record<string, unknown>, ascolta: Record<string, (...a: unknown[]) => void> = {}) {
    const w = mount(defineComponent({ setup: () => () => h('div', [h(TalosMobileAttivitaDelTurno, { riepilogo: true, ...props, ...ascolta })]) }), { attachTo: document.body })
    montate.push(w)
    return w
}

async function pronto() {
    await vi.dynamicImportSettled()
    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()
}

const giro = (attrezzi: object[]) => ({ tipo: 'attrezzi', attrezzi })
/** Screen 2: the chat keeps a call's name, its detail and how it went. */
const CHAT = [
    { tipo: 'testo', testo: 'Ho trovato un progetto di reverse engineering proprio per il tuo modello.' },
    giro([{ name: 'web_search', detail: 'Allwinner V831 FEL mode SPI NOR dump' }]),
    { tipo: 'ragionamento', testo: 'Trovato un progetto di reverse engineering per la tua chiavetta' },
    giro([{ name: 'web_read', detail: 'github.com' }, { name: 'web_read', detail: 'medium.com', esito: 'errore' }]),
    giro([{ name: 'web_read', detail: 'github.com' }, { name: 'web_search', detail: 'android auto dongle firmware v851s aa-proxy' }]),
    { tipo: 'testo', testo: 'Ecco cosa propongo…' },
]

const sheet = () => document.querySelector('[data-testid="talos-riepilogo-passi"]') as HTMLElement | null
const passiNelFoglio = () => [...document.querySelectorAll('[data-testid="talos-riepilogo-passo"]')] as HTMLElement[]
const clic = async (el: Element | null | undefined) => { (el as HTMLElement).click(); await pronto() }

describe('riepilogo dei passi — schermata 1: la pillola sotto la risposta', () => {
    it('RPS-01 i passi del turno diventano UNA pillola: nessuna riga in chat, il testo resta, l’ultimo passo e quanti sono', async () => {
        const w = monta({ salvata: CHAT, testo: '' })
        await pronto()
        const pillole = w.findAll('[data-testid="talos-riepilogo-pillola"]')
        expect(pillole).toHaveLength(1)
        expect(w.findAll('[data-voce="attrezzo"]')).toHaveLength(0)
        expect(w.find('[data-testid="talos-tool-group"]').exists()).toBe(false)
        expect(w.text()).toContain('Ho trovato un progetto')
        expect(w.text()).toContain('Ecco cosa propongo')
        const pillola = pillole[0]!
        expect(pillola.get('b').text()).toBe('Cercato sul web')
        expect(pillola.text()).toContain('e letto 2 pagine')
        expect(pillola.get('[data-testid="talos-riepilogo-conteggio"]').text()).toBe('6')
        expect(pillola.attributes('data-vivo')).toBe('false')
        // Riga 300 (Pad 08/12/2026): the pill sits UNDER the reply, after the closing paragraph too (bozzetto, screen 1)
        const testo = w.html()
        expect(testo.indexOf('Ho trovato')).toBeLessThan(testo.indexOf('Ecco cosa propongo'))
        expect(testo.indexOf('Ecco cosa propongo')).toBeLessThan(testo.indexOf('talos-riepilogo-pillola'))
    })

    it('RPS-02 mentre lavora la pillola è viva e il testo segue il passo in corso', async () => {
        const confini = [
            { testo: 0, ragionamento: 0, attrezzi: [{ name: 'web_search', detail: 'aa-proxy' }] },
            { testo: 0, ragionamento: 0, attrezzi: [{ name: 'web_read', detail: 'github.com' }] },
        ]
        const w = monta({ confini, testo: '', ragionamento: '', vivo: true })
        await pronto()
        const pillola = w.get('[data-testid="talos-riepilogo-pillola"]')
        expect(pillola.attributes('data-vivo')).toBe('true')
        expect(pillola.get('b').text()).toBe('Leggendo github.com…')
        expect(pillola.get('[data-testid="talos-riepilogo-conteggio"]').text()).toBe('2')
        const piu = [...confini, { testo: 0, ragionamento: 0, attrezzi: [{ name: 'web_search', detail: 'v851s' }] }]
        const w2 = monta({ confini: piu, testo: '', ragionamento: '', vivo: true })
        await pronto()
        expect(w2.get('[data-testid="talos-riepilogo-pillola"] b').text()).toBe('Cercando sul web…')
    })
})

describe('riepilogo dei passi — schermata 2: il pannello della chat', () => {
    it('RPS-03 un tocco apre il pannello «Riepilogo»: la linea di tutti i passi in ordine, i filtri, il triangolo sul non riuscito', async () => {
        const w = monta({ salvata: CHAT, testo: '' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        expect(sheet()).not.toBeNull()
        expect(sheet()!.querySelector('h2')!.textContent).toBe('Riepilogo')
        const filtri = [...sheet()!.querySelectorAll('[role="tab"]')].map((el) => el.textContent!.trim())
        expect(filtri).toEqual(['Tutti 6', 'Web 5', 'Non riusciti 1'])
        expect(sheet()!.querySelector('[aria-selected="true"]')!.textContent!.trim()).toBe('Tutti 6')
        const titoli = passiNelFoglio().map((el) => el.querySelector('.talos-riepilogo-passo__titolo')!.textContent)
        expect(titoli).toEqual([
            'Cercato sul web', 'Trovato un progetto di reverse engineering per la tua chiavetta', 'Letto github.com',
            'Non riuscito: medium.com', 'Letto github.com', 'Cercato sul web',
        ])
        const ko = passiNelFoglio()[3]!
        expect(ko.dataset.nonRiuscito).toBe('true')
        expect(ko.querySelector('[data-testid="talos-riepilogo-avviso"]')).not.toBeNull()
        expect(passiNelFoglio().filter((el) => el.querySelector('[data-testid="talos-riepilogo-avviso"]'))).toHaveLength(1)
        expect(passiNelFoglio()[0]!.textContent).toContain('Allwinner V831 FEL mode SPI NOR dump')
        // a filter narrows the line
        await clic(sheet()!.querySelector('[data-filtro="non-riusciti"]'))
        expect(passiNelFoglio()).toHaveLength(1)
        await clic(sheet()!.querySelector('[data-filtro="tutti"]'))
        expect(passiNelFoglio()).toHaveLength(6)
    })

    it('RPS-B8-01 frecce, Home ed End selezionano il filtro e spostano il focus sulla sola scheda raggiungibile con Tab', async () => {
        const w = monta({ salvata: CHAT, testo: '' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        const filtri = [...sheet()!.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
        filtri[0]!.focus()
        for (const [key, indice, quanti] of [['ArrowRight', 1, 5], ['End', 2, 1], ['Home', 0, 6], ['ArrowLeft', 2, 1]] as const) {
            document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
            await pronto()
            const attivo = filtri[indice]!
            expect(document.activeElement).toBe(attivo)
            expect(attivo.getAttribute('aria-selected')).toBe('true')
            expect(filtri.map((el) => el.tabIndex)).toEqual(filtri.map((_, i) => i === indice ? 0 : -1))
            const pannello = document.getElementById(attivo.getAttribute('aria-controls')!)
            expect(pannello?.getAttribute('role')).toBe('tabpanel')
            expect(passiNelFoglio()).toHaveLength(quanti)
        }
    })

    it('RPS-B8-02 tornando dal dettaglio conserva il filtro e riporta il focus sul passo aperto', async () => {
        const w = monta({ salvata: CHAT, testo: '' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        await clic(sheet()!.querySelector('[data-filtro="web"]'))
        const passo = passiNelFoglio()[2]!.querySelector('button')!
        passo.focus()
        await clic(passo)
        expect(handleTalosOverlayBack()).toBe(true)
        await pronto()
        expect(sheet()!.querySelector('[aria-selected="true"]')?.getAttribute('data-filtro')).toBe('web')
        expect(passiNelFoglio()).toHaveLength(5)
        expect(document.activeElement).toBe(passiNelFoglio()[2]!.querySelector('button'))
    })

    it('RPS-B8-04 se il filtro con il focus scompare, il focus segue la selezione su Tutti', async () => {
        const turno = reactive({ salvata: CHAT, testo: '' })
        const w = monta(turno)
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        const errori = sheet()!.querySelector<HTMLButtonElement>('[data-filtro="non-riusciti"]')!
        errori.focus()
        await clic(errori)
        turno.salvata = [giro([{ name: 'web_read', detail: 'medium.com' }])]
        await pronto()
        expect(sheet()!.querySelector('[data-filtro="non-riusciti"]')).toBeNull()
        expect(document.activeElement).toBe(sheet()!.querySelector('[data-filtro="tutti"][aria-selected="true"]'))
    })

    it('RPS-04 il passo in corso è colorato e dice «in corso»', async () => {
        const confini = [{ testo: 0, ragionamento: 0, attrezzi: [{ name: 'web_read', detail: 'github.com' }] }]
        const w = monta({ confini, testo: '', ragionamento: '', vivo: true })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        const [vivo] = passiNelFoglio()
        expect(vivo!.dataset.vivo).toBe('true')
        expect(vivo!.textContent).toContain('Leggendo github.com…')
        expect(vivo!.textContent).toContain('in corso')
    })

    it('RPS-05 il tasto indietro di Android chiude il pannello; dal dettaglio torna prima alla linea', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout'] })
        try {
            const w = monta({ salvata: CHAT, testo: '' })
            await pronto()
            await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
            await clic(passiNelFoglio()[0]!.querySelector('button'))
            expect(document.querySelector('[data-testid="talos-riepilogo-dettaglio"]')).not.toBeNull()
            expect(handleTalosOverlayBack()).toBe(true)
            await pronto()
            expect(document.querySelector('[data-testid="talos-riepilogo-dettaglio"]')).toBeNull()
            expect(passiNelFoglio()).toHaveLength(6)
            expect(handleTalosOverlayBack()).toBe(true)
            vi.runAllTimers()
            await pronto()
            expect(sheet()).toBeNull()
        } finally {
            vi.useRealTimers()
        }
    })
})

describe('riepilogo dei passi — schermata 3: il pannello del Codice', () => {
    const contenuto = Array.from({ length: 12 }, (_, indice) => `riga ${indice + 1}`).join('\n')
    const CODICE = [
        giro([
            { name: 'scrivi', detail: 'docs/piano-firmware.md', argomenti: JSON.stringify({ percorso: 'docs/piano-firmware.md', contenuto }), risultato: { contenuto: 'written: docs/piano-firmware.md' } },
            {
                name: 'file_edit', detail: 'docs/piano-firmware.md',
                argomenti: JSON.stringify({ percorso: 'docs/piano-firmware.md', old_string: '- UART: serve un adattatore', new_string: '- UART: serve un adattatore USB' }),
                risultato: { contenuto: 'edited: docs/piano-firmware.md (1 occurrence replaced; the file is now 300 bytes).' },
            },
            { name: 'present_plan', detail: null },
        ]),
        giro([{
            name: 'shell', detail: 'mkdir lavoro',
            argomenti: JSON.stringify({ comando: 'mkdir lavoro', descrizione: 'crea cartella, copia i file, controlla gli strumenti' }),
            risultato: { contenuto: `exit 0\n${Array.from({ length: 50 }, (_, indice) => `out ${indice + 1}`).join('\n')}` },
        }]),
    ]

    it('RPS-06 file con +N verde e −N rosso, l’anteprima di 5 righe che sfuma, il comando con l’uscita, il piano approvato', async () => {
        const w = monta({ salvata: CODICE, testo: '', carte: [{ metadata: { piano: { proposta: { text: '1. crea la cartella' }, esito: { status: 'approved' } } } }] })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        const filtri = [...sheet()!.querySelectorAll('[role="tab"]')].map((el) => el.textContent!.trim())
        expect(filtri).toEqual(['Tutti 5', 'File 2', 'Comandi 1'])
        const [creato, modificato, proposto, comando, approvato] = passiNelFoglio()
        expect(creato!.querySelector('.talos-riepilogo-passo__titolo')!.textContent).toBe('Creato un file')
        expect(creato!.querySelector('[data-testid="talos-riepilogo-aggiunte"]')!.textContent).toBe('+12')
        expect(creato!.querySelector('[data-testid="talos-riepilogo-tolte"]')).toBeNull()
        const anteprima = creato!.querySelector('[data-testid="talos-riepilogo-anteprima"]')!
        expect(anteprima.querySelectorAll('.talos-riepilogo-diff__riga')).toHaveLength(5)
        expect(anteprima.classList.contains('talos-riepilogo-diff--sfuma')).toBe(true)
        expect(anteprima.textContent).toContain('+1riga 1')
        expect(modificato!.querySelector('.talos-riepilogo-passo__titolo')!.textContent).toBe('Modificato un file')
        expect(modificato!.querySelector('[data-testid="talos-riepilogo-aggiunte"]')!.textContent).toBe('+1')
        expect(modificato!.querySelector('[data-testid="talos-riepilogo-tolte"]')!.textContent).toBe('−1')
        expect(modificato!.querySelector('[data-testid="talos-riepilogo-anteprima"]')!.classList.contains('talos-riepilogo-diff--sfuma')).toBe(false)
        expect(proposto!.textContent).toContain('Proposto un piano')
        expect(comando!.querySelector('.talos-riepilogo-passo__titolo')!.textContent).toBe('Eseguito un comando')
        const uscita = comando!.querySelector('[data-testid="talos-riepilogo-uscita"]') as HTMLElement
        expect(uscita.textContent).toBe('uscita 0')
        expect(uscita.dataset.riuscita).toBe('true')
        expect(comando!.textContent).toContain('crea cartella, copia i file, controlla gli strumenti')
        expect(approvato!.querySelector('.talos-riepilogo-passo__titolo')!.textContent).toBe('Piano approvato')
        expect(approvato!.dataset.specie).toBe('piano')
    })

    it('RPS-07 dettaglio di un comando: Richiesta e Risposta, le ultime 40 righe con «Mostra tutto», Copia Condividi; ← torna', async () => {
        const w = monta({ salvata: CODICE, testo: '' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        await clic(passiNelFoglio()[3]!.querySelector('button'))
        const dettaglio = document.querySelector('[data-testid="talos-riepilogo-dettaglio"]')!
        expect(sheet()!.querySelector('h2')!.textContent).toBe('Eseguito un comando')
        // the «←» is drawn by the summary sheet through the shared sheet's `indietro` slot
        expect(sheet()!.querySelector('[data-testid="talos-sheet-indietro"] svg')).not.toBeNull()
        expect(dettaglio.querySelector('[data-testid="talos-riepilogo-stato"]')!.textContent).toBe('completato')
        expect([...dettaglio.querySelectorAll('.talos-riepilogo-lab')].map((el) => el.textContent)).toEqual(['Richiesta', 'Risposta'])
        expect(dettaglio.querySelector('[data-testid="talos-riepilogo-richiesta"]')!.textContent).toBe('mkdir lavoro')
        const risposta = () => dettaglio.querySelector('[data-testid="talos-riepilogo-risposta"]')!.textContent!
        expect(risposta().split('\n')).toHaveLength(40)
        expect(risposta().startsWith('out 11\n')).toBe(true)
        expect(risposta().endsWith('out 50')).toBe(true)
        await clic(dettaglio.querySelector('[data-testid="talos-riepilogo-mostra-tutto"]'))
        expect(risposta().split('\n')).toHaveLength(50)
        expect(dettaglio.querySelector('[data-testid="talos-riepilogo-mostra-tutto"]')).toBeNull()
        expect(dettaglio.querySelector('[data-testid="talos-riepilogo-copia"]')!.textContent).toBe('Copia')
        expect(dettaglio.querySelector('[data-testid="talos-riepilogo-condividi"]')!.textContent).toBe('Condividi')
        // a command has nothing to open
        expect(dettaglio.querySelector('[data-testid="talos-riepilogo-apri"]')).toBeNull()
        await clic(sheet()!.querySelector('[data-testid="talos-sheet-indietro"]'))
        expect(document.querySelector('[data-testid="talos-riepilogo-dettaglio"]')).toBeNull()
        expect(sheet()!.querySelector('h2')!.textContent).toBe('Riepilogo')
    })

    it('RPS-B8-03 indica le ultime 40 righe prima del log e porta il focus sul testo dopo «Mostra tutto»', async () => {
        const w = monta({ salvata: CODICE, testo: '' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        await clic(passiNelFoglio()[3]!.querySelector('button'))
        const dettaglio = sheet()!.querySelector('[data-testid="talos-riepilogo-dettaglio"]')!
        const mostra = dettaglio.querySelector<HTMLButtonElement>('button[data-testid="talos-riepilogo-mostra-tutto"]')!
        const risposta = () => dettaglio.querySelector('[data-testid="talos-riepilogo-risposta"]')!
        expect(dettaglio.textContent).toContain('Ultime 40 righe')
        expect(mostra.compareDocumentPosition(risposta()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        mostra.focus()
        await clic(mostra)
        expect(dettaglio.textContent).not.toContain('Ultime 40 righe')
        expect(document.activeElement).toBe(risposta())
    })

    it('RPS-B8-05 il titolo lungo rimane leggibile nel dettaglio e lo stato viene annunciato una volta', async () => {
        const comando = 'npm run build && npm run verify:mobile-export-compatibility'
        const w = monta({ salvata: [giro([{ name: 'shell', detail: comando, esito: 'interrotta' }])], testo: '' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        await clic(passiNelFoglio()[0]!.querySelector('button'))
        const regione = sheet()!.querySelector('[role="region"]')!
        expect(regione.querySelector('h3')?.textContent).toContain(comando)
        expect(regione.querySelector('[role="status"]')?.textContent).toBe('interrotto')
        expect(regione.querySelector('[data-testid="talos-riepilogo-stato"]')?.getAttribute('aria-hidden')).toBe('true')
    })

    it('RPS-08 dettaglio di un file: il diff intero e «Apri il file», che porta il percorso della sessione e chiude il pannello', async () => {
        const apriFile = vi.fn()
        const w = monta({ salvata: CODICE, testo: '', apriPercorso: (percorso: string) => (percorso.startsWith('docs/') ? percorso : null) }, { onApriFile: apriFile })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        await clic(passiNelFoglio()[0]!.querySelector('button'))
        const dettaglio = document.querySelector('[data-testid="talos-riepilogo-dettaglio"]')!
        expect(dettaglio.querySelector('[data-testid="talos-riepilogo-richiesta"]')!.textContent).toBe('docs/piano-firmware.md')
        expect(dettaglio.querySelectorAll('[data-testid="talos-riepilogo-risposta"] .talos-riepilogo-diff__riga')).toHaveLength(12)
        const apri = dettaglio.querySelector('[data-testid="talos-riepilogo-apri"]')!
        expect(apri.textContent).toBe('Apri il file')
        await clic(apri)
        expect(apriFile).toHaveBeenCalledWith('docs/piano-firmware.md')
        expect(sheet()).toBeNull()
    })

    it('RPS-09 copia: richiesta e risposta negli appunti', async () => {
        scrivi.mockClear()
        const w = monta({ salvata: CODICE, testo: '' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        await clic(passiNelFoglio()[3]!.querySelector('button'))
        await clic(document.querySelector('[data-testid="talos-riepilogo-copia"]'))
        expect(scrivi).toHaveBeenCalledTimes(1)
        const copiato = scrivi.mock.calls[0]![0]
        expect(copiato.startsWith('Richiesta\nmkdir lavoro\n\nRisposta\nout 1\n')).toBe(true)
        expect(copiato.endsWith('out 50')).toBe(true)
    })

    it('RPS-11 un comando fallito: «uscita 2» in rosso con ⚠, sotto ancora a cosa serviva, e il filtro «Non riusciti»', async () => {
        const w = monta({ salvata: [giro([{
            name: 'shell', detail: 'make', esito: 'errore',
            argomenti: JSON.stringify({ comando: 'make', descrizione: 'compila il firmware' }),
            risultato: { contenuto: 'exit 2\nmake: *** No rule to make target' },
        }])], testo: '' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        const filtri = [...sheet()!.querySelectorAll('[role="tab"]')].map((el) => el.textContent!.trim())
        expect(filtri).toEqual(['Tutti 1', 'Comandi 1', 'Non riusciti 1'])
        const [comando] = passiNelFoglio()
        const uscita = comando!.querySelector('[data-testid="talos-riepilogo-uscita"]') as HTMLElement
        expect(uscita.textContent).toBe('uscita 2')
        expect(uscita.dataset.riuscita).toBe('false')
        expect(comando!.querySelector('[data-testid="talos-riepilogo-avviso"]')).not.toBeNull()
        expect(comando!.textContent).toContain('compila il firmware')
    })
})

describe('riepilogo dei passi — senza il riepilogo', () => {
    it('RPS-10 senza `riepilogo` le righe restano in chat come prima (il modo che le prove del componente fissano)', async () => {
        const w = mount(defineComponent({ setup: () => () => h('div', [h(TalosMobileAttivitaDelTurno, { salvata: CHAT, testo: '' })]) }))
        montate.push(w)
        await pronto()
        expect(w.find('[data-testid="talos-riepilogo-pillola"]').exists()).toBe(false)
        expect(w.find('[data-testid="talos-tool-group"]').exists()).toBe(true)
    })
})
