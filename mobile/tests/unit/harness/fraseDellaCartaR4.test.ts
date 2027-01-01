import { describe, expect, it } from 'vitest'
import { cartaApprovazioneR4, descriviAzioneApprovazioneR4, fraseSoloSulPcR4 } from '@/lib/harness/r4/approvazioniR4'
import { ATTREZZI_CON_CARTA_R4, ATTREZZI_FORNITORI_CON_CARTA_R4 } from '@/lib/harness/r4/automazioniR4'
import { trascrizioneMarkdownR4 } from '@/lib/harness/r4/trascrizioneR4'
import { fraseErroreR4 } from '@/lib/harness/r4/fraseErroreR4'
import { FRASI_DELLA_CARTA, TETTO_TITOLO, VARIANTI_DELLE_FRASI, datiDellaCarta } from '../../../../harness-ui/src/kernel/frasi-della-carta.mjs'
import { CARTE_BLOCCANTI, CARTE_RIMANDABILI } from '../../../../harness-ui/src/kernel/azione-della-carta.mjs'
import permessi from '../../../../harness-ui/frontend/src/i18n/testi/permessi.js'
import erroriBrowser from '../../../../harness-ui/frontend/src/i18n/testi/errori-browser.js'
import erroriInvio from '../../../../harness-ui/frontend/src/i18n/testi/errori-invio.js'
import erroriRifiuti from '../../../../harness-ui/frontend/src/i18n/testi/errori-rifiuti.js'
import appApprovazione from '@/lib/harness/r4/testi/app-approvazione-r4.json'

/*
 * The phone card says WHAT is asked, in the words of the PC (`frasi-della-carta.mjs`, `i18n/testi/permessi.js`), never the generic
 * «wants to change something». The PC sources are read here as they are today: a type added there without a phrase here breaks FC-02.
 */
const LINGUE = ['it', 'en'] as const
type Voci = Record<string, string>
const pc = permessi as { it: Voci; en: Voci }
const generica = (lingua: 'it' | 'en') => (appApprovazione[lingua] as Voci)['approval.wantsChangeSomething']
const TIPI = Object.keys(FRASI_DELLA_CARTA)
const politica = { permessi: 'On request', perAttrezzo: {} }

/** The types that still end in the generic phrase: no card of the PC reaches the phone like this. Each one with its proof (PC 0.2.11, `harness-ui/src`). */
const ANCORA_GENERICI: Readonly<Record<string, string>> = {
    automation_pause: 'never a card: the preview says `carta: false` (automation-per-il-modello.mjs:326) and only `carta` asks (kernel/talosHarness.mjs:18377)',
    automation_stop: 'never a card: the preview says `carta: false` (automation-per-il-modello.mjs:356) and only `carta` asks (kernel/talosHarness.mjs:18377)',
    computer_use: 'never a permission card: it is a question with options (computer-use/supervisione.mjs:193, computer-use/chrome/compito.mjs:169)',
    'chiamata-dal-testo': 'never without its key (kernel/talosHarness.mjs:12990, 15053, 15543: FC-06) or `origine` (kernel/creazioni-nel-nucleo.mjs:137: FC-10)',
}
const CON_LA_LORO_CARTA = [...ATTREZZI_CON_CARTA_R4, ...ATTREZZI_FORNITORI_CON_CARTA_R4, 'app_settings']

describe('the phone card says what TALOS wants to do', () => {
    it('FC-01 an old PC without a key: every type says its own phrase, the one of the PC, in it and en', () => {
        expect(TIPI.length).toBeGreaterThanOrEqual(23)
        for (const lingua of LINGUE) for (const tipo of TIPI.filter((t) => !Object.hasOwn(ANCORA_GENERICI, t))) {
            const detta = descriviAzioneApprovazioneR4({ tipo }, lingua)
            expect(detta, `${lingua} ${tipo}`).toBe(pc[lingua][`perm.${tipo}`])
            expect(detta, `${lingua} ${tipo}`).not.toBe(generica(lingua))
            expect(cartaApprovazioneR4({ tipo }, politica, lingua).perche, `${lingua} ${tipo}`).toBe(detta)
        }
    })

    it('FC-02 every card type of the PC of today has a phrase here, or is declared generic with a reason; no stale declaration', () => {
        const tutti = [...new Set([...CARTE_RIMANDABILI, ...Object.keys(CARTE_BLOCCANTI), ...TIPI])]
        expect(tutti.length).toBeGreaterThan(60)
        const senza = tutti.filter((tipo) => !CON_LA_LORO_CARTA.includes(tipo) && descriviAzioneApprovazioneR4({ tipo }, 'en') === generica('en'))
        expect(senza.sort()).toEqual(Object.keys(ANCORA_GENERICI).sort())
    })

    it('FC-03 the key of the PC wins over the type, for every variant, with its parameters and its datum', async () => {
        for (const lingua of LINGUE) for (const nome of [...TIPI, ...Object.keys(VARIANTI_DELLE_FRASI)].filter((n) => !/^mode_|^policy_mode$/u.test(n))) {
            const azione = { tipo: 'tasks_complete', frase: 'raw english', fraseChiave: `server.perm.${nome}`, datoDellaCarta: 'Spesa' }
            expect(descriviAzioneApprovazioneR4(azione, lingua), `${lingua} ${nome}`).toBe(`${pc[lingua][`perm.${nome}`]}: Spesa`)
        }
        // the card exactly as the kernel of today builds it
        const modo = { tipo: 'library_context_policy_update', ...await datiDellaCarta('library_context_policy_update', { action: 'set_mode', mode: 'smart_relevant_v1' }) }
        expect(descriviAzioneApprovazioneR4(modo, 'it')).toBe('Vuole cambiare come la Libreria entra nel contesto: solo i file pertinenti')
        expect(descriviAzioneApprovazioneR4(modo, 'en')).toBe('It wants to change how the Library enters the context: only relevant files')
        const nota = { tipo: 'notes_create', ...await datiDellaCarta('notes_create', { title: 'Lista della spesa' }) }
        expect(descriviAzioneApprovazioneR4(nota, 'it', { remoto: true })).toBe('Vuole creare una nota: Lista della spesa')
    })

    it('FC-04 an unknown key falls to the phrase of the type, then to the words of the PC, then to the generic one', () => {
        for (const chiave of ['server.perm.never_seen', 'server.perm.toString', 'app.approval.x', 7, null, { a: 1 }]) {
            const azione = { tipo: 'notes_delete', frase: 'It wants to shred a note', fraseChiave: chiave, datoDellaCarta: 'Casa' }
            expect(descriviAzioneApprovazioneR4(azione, 'it'), String(chiave)).toBe('Vuole eliminare una nota: Casa')
            expect(descriviAzioneApprovazioneR4({ ...azione, tipo: 'notes_shred' }, 'it'), String(chiave)).toBe('It wants to shred a note: Casa')
            for (const frase of [undefined, '', '  \n ', 7, { a: 1 }]) {
                expect(descriviAzioneApprovazioneR4({ ...azione, tipo: 'notes_shred', frase }, 'it')).toBe(generica('it'))
            }
        }
        // a hole nobody fills is not shown
        expect(descriviAzioneApprovazioneR4({ tipo: 'library_context_policy_update', fraseChiave: 'server.perm.policy_mode' }, 'it')).toBe(pc.it['perm.library_context_policy_update'])
        // a new PC phrase is plain text on one line, and says that it is cut
        const lunga = descriviAzioneApprovazioneR4({ tipo: 'new_type', frase: `It wants\nto \u202Edo ${'x'.repeat(500)}` }, 'en')
        expect(lunga).toMatch(/^It wants to do x+…$/u)
        expect([...lunga].length).toBeLessThanOrEqual(240)
        for (const tipo of ['toString', '__proto__', 'constructor', 'policy_on', 'mode_ask', '', 3, null, undefined]) {
            expect(descriviAzioneApprovazioneR4({ tipo }, 'it'), String(tipo)).toBe(generica('it'))
        }
    })

    it('FC-05 the datum: missing or bad says nothing more; otherwise one line, no hidden characters, no secret, and a visible cut', () => {
        const con = (datoDellaCarta: unknown) => descriviAzioneApprovazioneR4({ tipo: 'notes_create', fraseChiave: 'server.perm.notes_create', datoDellaCarta }, 'it')
        const sola = 'Vuole creare una nota'
        for (const cattivo of [undefined, null, '', ' \n\t ', '\u202E\u200B\u2800', {}, ['a'], true, Number.NaN, Number.POSITIVE_INFINITY]) expect(con(cattivo), String(cattivo)).toBe(sola)
        expect(con(3)).toBe(`${sola}: 3`)
        expect(con('uno\r\ndue\u2028tre\u0085quattro\tcinque')).toBe(`${sola}: uno due tre quattro cinque`)
        expect(con('fattura\u202Egpj.exe\u2066\u200B\u00AD\u3164')).toBe(`${sola}: fatturagpj.exe`)
        const token = `ghp_${'a1B2c3D4e5'.repeat(4)}`
        expect(con(`token ${token}`)).not.toContain(token)
        // two whole titles of the PC fit: the new name is never the part that is lost
        const cambio = `${'a'.repeat(TETTO_TITOLO)} → ${'b'.repeat(TETTO_TITOLO)}`
        expect(con(cambio)).toBe(`${sola}: ${cambio}`)
        const lungo = con(`inizio ${'\u{1F600}'.repeat(5000)}`)
        expect(lungo).toMatch(/^Vuole creare una nota: inizio (?:\u{1F600})+…$/u)
        expect([...lungo].length).toBeLessThanOrEqual(sola.length + 2 + 200)
        // the datum alone, without any phrase, explains nothing
        expect(descriviAzioneApprovazioneR4({ tipo: 'new_type', datoDellaCarta: 'x' }, 'it')).toBe(generica('it'))
    })

    it('FC-06 the call written as text: the question of the PC with the readable name of the tool', () => {
        const azione = { tipo: 'chiamata-dal-testo', nome: 'scrivi', frase: 'raw', fraseChiave: 'server.approval.callFromText', fraseParams: { nome: 'scrivi' } }
        const detta = descriviAzioneApprovazioneR4(azione, 'it')
        expect(detta).toMatch(/^Il modello ha scritto questa chiamata come testo .*la eseguo\?$/u)
        expect(detta).not.toContain('(scrivi)')
        expect(detta).not.toContain('{nome}')
        expect(descriviAzioneApprovazioneR4({ ...azione, fraseParams: { nome: 'a\n\u202Eb' } }, 'it')).not.toMatch(/[\n\u202E]/u)
    })

    it('FC-07 the types with their own phrase keep it: a key of the PC does not replace them', () => {
        for (const tipo of ['scrivi', 'shell', 'mcp_tool', 'stop_child', 'research_start']) {
            const prima = descriviAzioneApprovazioneR4({ tipo }, 'it')
            expect(prima).not.toBe(generica('it'))
            expect(descriviAzioneApprovazioneR4({ tipo, frase: 'x', fraseChiave: 'server.perm.notes_create', datoDellaCarta: 'y' }, 'it'), tipo).toBe(prima)
        }
    })

    it('FC-08 in the exported Markdown the datum stays inside a code span, whatever it contains', () => {
        const righe = (datoDellaCarta: string) => trascrizioneMarkdownR4({ sessione: {}, eventi: [{ type: 'ApprovalRequested', azione: { tipo: 'notes_create', datoDellaCarta } }] }, 'it')
        expect(righe('**x** [a](https://e)')).toContain('Vuole creare una nota: `**x** [a](https://e)`')
        expect(righe('a``b`')).toContain('Vuole creare una nota: ``` a``b` ```')
        expect(righe('uno\n# due')).toContain('Vuole creare una nota: `uno # due`')
        // on the card it is plain text, without the fence
        expect(descriviAzioneApprovazioneR4({ tipo: 'notes_create', datoDellaCarta: '**x**' }, 'it')).toBe('Vuole creare una nota: **x**')
    })

    /* The fields are the ones the PC 0.2.11 puts in the event (`session-registry.mjs`, `fornitori-per-il-modello.mjs`, `abbonamento-claude.mjs`). */
    const mio = { idCorto: 'ab12cd34', nome: 'Pad di casa', piattaforma: 'android', inLinea: true, ultimaVoltaAlle: 1 }
    const cartella = { cartellaId: 'cart-9f8e7d', nome: 'progetti', percorso: 'C:\\Users\\Anna\\progetti' }
    const claude = (nome: string, dettaglio: unknown) => ({ tipo: 'abbonamento', nome, dettaglio: typeof dettaglio === 'string' ? dettaglio : JSON.stringify(dettaglio, null, 2), soloUnaVolta: true, sempreNonBasta: true })
    const undo = (ripristina: number, salta: string[] = [], inclusi: string[] = []) => ({ tipo: 'file_changes_undo', turno: 'run-77', ripristina: Array.from({ length: ripristina }, (_, i) => ({ percorso: `a/${i}.txt` })), salta: salta.map((percorso) => ({ percorso })), inclusi })
    const CASI: ReadonlyArray<readonly [azione: Record<string, unknown>, it: string, en: string]> = [
        [{ tipo: 'cerca', percorso: 'src' }, 'Vuole cercare nei file', 'It wants to search files'],
        [{ tipo: 'steer_child', childId: 'child-77aa' }, 'Vuole dare un\'indicazione a un agente al lavoro', 'It wants to send guidance to a running agent'],
        [{ tipo: 'continue_child', childId: 'child-77aa' }, 'Vuole far continuare un agente con un nuovo messaggio', 'It wants to continue an agent with a new message'],
        [{ tipo: 'workflow_run', nome: 'Rassegna', impronta: 'f00d', agentiMax: 5 }, 'Vuole avviare il workflow «Rassegna»', 'It wants to start the workflow “Rassegna”'],
        [{ tipo: 'local_model', azione: 'open', modello: 'Qwen3 8B', peso: 5e9, aperto: null }, 'Vuole aprire il modello locale Qwen3 8B', 'It wants to open the local model Qwen3 8B'],
        [{ tipo: 'local_model', azione: 'open', modello: 'Qwen3 8B', aperto: 'Gemma 4B' }, 'Vuole aprire il modello locale Qwen3 8B. Ora è aperto Gemma 4B', 'It wants to open the local model Qwen3 8B. Gemma 4B is open now'],
        [{ tipo: 'local_model', azione: 'free', modello: 'Gemma 4B', memoria: 3e9 }, 'Vuole chiudere il modello locale Gemma 4B e liberare la memoria', 'It wants to close the local model Gemma 4B and free its memory'],
        [{ tipo: 'local_model_window', modello: 'Gemma 4B', prima: 8192, dopo: 32768 }, 'Vuole riaprire il modello locale Gemma 4B con una finestra di 32.768 token', 'It wants to reopen the local model Gemma 4B with a window of 32,768 tokens'],
        [undo(1), 'Vuole annullare le modifiche a un file', 'It wants to undo the changes to one file'],
        [undo(2, ['x', 'y', 'z'], ['x']), 'Vuole annullare le modifiche a 3 file', 'It wants to undo the changes to 3 files'],
        [{ tipo: 'remote_phone_pair', telefoni: 1, acceso: false }, 'Vuole mostrare il QR per collegare un dispositivo', 'It wants to show the QR code to connect a device'],
        [{ tipo: 'remote_phone_revoke', telefono: mio }, 'Vuole revocare il dispositivo «Pad di casa»', 'It wants to revoke the device “Pad di casa”'],
        [{ tipo: 'remote_phone_folder_allow', telefono: mio, cartella }, 'Vuole consentire al dispositivo «Pad di casa» di lavorare nella cartella «progetti»', 'It wants to allow the device “Pad di casa” to work in the folder “progetti”'],
        [{ tipo: 'remote_phone_folder_revoke', telefono: mio, cartella }, 'Vuole togliere al dispositivo «Pad di casa» la cartella «progetti»', 'It wants to stop the device “Pad di casa” working in the folder “progetti”'],
        [{ tipo: 'remote_phone_folder_unblock', telefono: { ...mio, nome: '' }, cartella }, 'Vuole sbloccare la cartella «progetti» per un dispositivo', 'It wants to unblock the folder “progetti” for a device'],
        [{ tipo: 'remote_phone_folder_unblock', telefono: mio, cartella }, 'Vuole sbloccare la cartella «progetti» per il dispositivo «Pad di casa»', 'It wants to unblock the folder “progetti” for the device “Pad di casa”'],
        [{ tipo: 'remote_control', acceso: true, telefoni: 1 }, 'Vuole accendere il controllo remoto', 'It wants to turn on remote control'],
        [{ tipo: 'remote_control', acceso: false, telefoni: 1 }, 'Vuole spegnere il controllo remoto', 'It wants to turn off remote control'],
        [{ tipo: 'remote_device_send_file', file: { nome: 'conti.pdf', dimensione: 9, percorso: 'C:\\Users\\Anna\\conti.pdf' }, telefono: mio }, 'Vuole mandare il file «conti.pdf» al dispositivo «Pad di casa»', 'It wants to send the file “conti.pdf” to the device “Pad di casa”'],
        [claude('Write', { file_path: 'C:\\Users\\Anna\\app\\main.js', content: 'x' }), 'Claude vuole scrivere il file «main.js»', 'Claude wants to write the file “main.js”'],
        [claude('MultiEdit', { file_path: '/home/anna/app/main.js', edits: [] }), 'Claude vuole modificare il file «main.js»', 'Claude wants to edit the file “main.js”'],
        [claude('NotebookEdit', { notebook_path: 'C:\\n\\uno.ipynb' }), 'Claude vuole modificare il file «uno.ipynb»', 'Claude wants to edit the file “uno.ipynb”'],
        [claude('Read', { file_path: 'nota.md' }), 'Claude vuole leggere il file «nota.md»', 'Claude wants to read the file “nota.md”'],
        [claude('Bash', { command: 'npm test', description: 'x' }), 'Claude vuole eseguire un comando: npm test', 'Claude wants to run a command: npm test'],
        [claude('Grep', { pattern: 'TODO' }), 'Claude vuole cercare nei file: TODO', 'Claude wants to search the files: TODO'],
        [claude('WebSearch', { query: 'meteo Roma' }), 'Claude vuole cercare sul web: meteo Roma', 'Claude wants to search the web: meteo Roma'],
        [claude('WebFetch', { url: 'https://example.com/a' }), 'Claude vuole aprire una pagina web: https://example.com/a', 'Claude wants to open a web page: https://example.com/a'],
        [claude('mcp__github__create_issue', {}), 'Claude vuole usare lo strumento «create issue (github)»', 'Claude wants to use the tool “create issue (github)”'],
        [{ tipo: 'chiamata-dal-testo', origine: 'creazione', nome: 'plugin_note', frase: 'A creation started this turn, not you' }, 'Questo giro l\'ha avviato una creazione, non tu. Eseguo «plugin note»?', 'A creation started this turn, not you. Run “plugin note”?'],
    ]

    it('FC-10 the cards the PC draws by itself: the action and its object, from the data of the event, in it and en', () => {
        for (const [azione, it, en] of CASI) for (const remoto of [true, false]) {
            expect([descriviAzioneApprovazioneR4(azione, 'it', { remoto }), descriviAzioneApprovazioneR4(azione, 'en', { remoto })], String(azione.tipo)).toEqual([it, en])
            expect(cartaApprovazioneR4(azione, politica, 'it', { remoto }).perche).toBe(it)
            // no technical id, no whole path, and never the word «phone»
            for (const testo of [it, en]) expect(testo).not.toMatch(/ab12cd34|cart-9f8e7d|child-77aa|run-77|f00d|Users|\/home|telefono|phone|\{/iu)
        }
        // the guidance the PC sends beside the phrase is said as it is
        expect(descriviAzioneApprovazioneR4({ tipo: 'steer_child', fraseChiave: 'server.perm.steer_child', datoDellaCarta: 'solo i test' }, 'it')).toBe('Vuole dare un\'indicazione a un agente al lavoro: solo i test')
    })

    it('FC-11 a missing or bad value gives the shorter phrase: nothing invented, no hole, no «undefined»', () => {
        const storti = [undefined, null, '', '  \n ', '\u202E\u200B', {}, [], true]
        for (const lingua of LINGUE) for (const [azione] of CASI) for (const v of storti) {
            const guasta = Object.fromEntries(Object.entries(azione).map(([k, vero]) => [k, ['tipo', 'origine', 'azione'].includes(k) ? vero : v]))
            const corta = descriviAzioneApprovazioneR4(guasta, lingua)
            expect(corta, `${lingua} ${String(azione.tipo)}`).not.toMatch(/undefined|\bnull\b|NaN|\[object|\{|[«“]\s*[»”]|:\s*$/u)
            if (azione.tipo !== 'remote_control' || v !== true) expect(corta).not.toBe(generica(lingua))
        }
        expect(descriviAzioneApprovazioneR4({ tipo: 'remote_control' }, 'it')).toBe('Vuole accendere o spegnere il controllo remoto')
        expect(descriviAzioneApprovazioneR4({ tipo: 'local_model', modello: 'X' }, 'it')).toBe('Vuole aprire o chiudere un modello locale')
        expect(descriviAzioneApprovazioneR4(claude('Bash', '{"command": "npm'), 'it')).toBe('Claude vuole usare lo strumento «Bash»')
        expect(descriviAzioneApprovazioneR4(claude('toString', {}), 'it')).toBe('Claude vuole usare lo strumento «toString»')
        expect(descriviAzioneApprovazioneR4({ tipo: 'remote_device_send_file', file: { nome: 'conti.pdf' }, telefono: { nome: '' } }, 'it')).toBe('Vuole mandare il file «conti.pdf» a un dispositivo')
        expect(descriviAzioneApprovazioneR4({ tipo: 'remote_phone_folder_allow', telefono: mio, cartella: null }, 'it')).toBe('Vuole consentire a un dispositivo di lavorare in una cartella')
    })

    it('FC-12 the values are data: one line, no hidden characters, no secret, a visible cut, a code span in the Markdown; a phrase of the PC wins', () => {
        const nome = { tipo: 'remote_phone_revoke', telefono: { nome: 'Pad\n\u202Edi\u200B casa {n}' } }
        expect(descriviAzioneApprovazioneR4(nome, 'it')).toBe('Vuole revocare il dispositivo «Pad di casa {n}»')
        const segreto = descriviAzioneApprovazioneR4(claude('Bash', { command: 'curl -H "Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123456789" https://e.com' }), 'it')
        expect(segreto).toContain('Claude vuole eseguire un comando: curl')
        expect(segreto).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789')
        expect(descriviAzioneApprovazioneR4(claude('Bash', { command: `echo ${'x'.repeat(900)}` }), 'it')).toMatch(/^Claude vuole eseguire un comando: echo x{100,200}…$/u)
        const righe = trascrizioneMarkdownR4({ sessione: {}, eventi: [{ type: 'ApprovalRequested', azione: claude('Bash', { command: '**x** [a](https://e)' }) }] }, 'it')
        expect(righe).toContain('Claude vuole eseguire un comando: `**x** [a](https://e)`')
        expect(descriviAzioneApprovazioneR4({ tipo: 'workflow_run', nome: 'A', fraseChiave: 'server.perm.notes_create' }, 'it')).toBe(pc.it['perm.notes_create'])
    })

    it('FC-13 a card only the computer can allow says so and what it asks; the others keep their answers', () => {
        const segno = { siSoloSulPC: { fraseChiave: 'server.approval.onlyOnComputer', frase: 'x' } }
        for (const tipo of ['remote_phone_pair', 'remote_phone_folder_allow', 'remote_phone_folder_unblock', 'remote_control']) {
            expect(fraseSoloSulPcR4({ tipo, ...segno }, 'it'), tipo).toBe('Per consentire, rispondi sul computer. Da qui puoi solo negare.')
            expect(descriviAzioneApprovazioneR4({ tipo, ...segno }, 'it'), tipo).not.toBe(generica('it'))
        }
        expect(fraseSoloSulPcR4({ tipo: 'remote_phone_revoke', telefono: mio }, 'it')).toBeNull()
    })

    it('FC-09 the refusals the PC keeps in its small files are said in the language of the phone', () => {
        for (const file of [erroriRifiuti, erroriInvio, erroriBrowser] as { it: Voci; en: Voci }[]) for (const chiave of Object.keys(file.en)) {
            const [code, motivo] = chiave.split('.')
            const busta = { code, message: file.en[chiave], reason: motivo === 'message' ? undefined : motivo.replace(/_/gu, '-') }
            for (const lingua of LINGUE) expect(fraseErroreR4(busta, lingua), `${lingua} ${chiave}`).toBe(file[lingua][chiave])
        }
    })
})
