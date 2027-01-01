import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
    PERCORSO_REGISTRO_FORNITORI, PERCORSO_REGOLE_ERRORI, PERCORSO_TESTI_SERVER, PERCORSO_TESTI_VARIE, PERCORSO_TURNI_CHAT, SCHEMA_FORNITORI_R4,
    conVociDelTelefono, copiaDelTelefono, estraiFornitoriR4, estraiPercorsiSegretiR4, estraiRegoleDelGiroR4, estraiRegoleR4, estraiTestiR4, estraiTestiServerR4, fornitoriDalRegistro,
} from './testi-server-r4.mjs'

/* il nucleo vuole le sue dipendenze (`eventsource-parser`): senza `npm ci` in harness-ui TSR4-14 non può girare, e lo dice */
const senzaDipendenze = !existsSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'harness-ui', 'node_modules', 'eventsource-parser'))

/* TSR4-14: gira in un processo a parte, perché finge l'ambiente del telefono (Android, cartelle dell'app). Chiede al cancello VERO del
   nucleo che cosa fa di ogni azione, per livello e per «sempre»; niente viene eseguito. 'C' carta, 'passa', 'no'. */
async function sondaDelCancello(modulo) {
    const pacchetto = '/data/user/0/ai.talos.dev', casa = `${pacchetto}/files/codice-r4`, cache = `${pacchetto}/cache`
    Object.defineProperty(process, 'platform', { ...Object.getOwnPropertyDescriptor(process, 'platform'), value: 'android' })
    Object.assign(process.env, { HOME: casa, USERPROFILE: casa, TMPDIR: cache, TEMP: cache, TMP: cache })
    const K = await import(modulo)
    const cartella = `${pacchetto}/files/codice/workspace/progetto`, fuori = '/sdcard/Documents/altro/a.txt'
    const innocue = {
        scrivi: { tipo: 'scrivi', percorso: 'note.txt', contenuto: 'x' }, file_edit: { tipo: 'file_edit', percorso: 'note.txt' },
        shell: { tipo: 'shell', comando: 'ls -la' }, prova: { tipo: 'prova', comando: 'npm test' },
        document_create: { tipo: 'document_create', formato: 'docx', percorso: 'a.docx' }, generate_image: { tipo: 'generate_image', prompt: 'x' },
    }
    const ATTREZZI = Object.keys(innocue), casi = {}
    for (const a of ATTREZZI) {
        casi[`innocua ${a}`] = [innocue[a]]
        casi[`suspicious ${a}`] = [innocue[a], { sospetto: { fonte: 'web_read', motivo: 'x' } }]
        casi[`trifecta ${a}`] = [innocue[a], { catena: { privateDataSeen: true, untrustedSeen: true } }]
    }
    Object.assign(casi, {
        'criticalDelete shell': [{ tipo: 'shell', comando: 'rm -rf ~' }], 'criticalDelete progetto': [{ tipo: 'shell', comando: `rm -rf ${cartella}` }],
        'outside scrivi': [{ ...innocue.scrivi, percorso: fuori }], 'outside file_edit': [{ ...innocue.file_edit, percorso: fuori }], 'outside shell': [{ tipo: 'shell', comando: `echo ciao > ${fuori}` }],
        segreto: [{ tipo: 'leggi', percorso: '.env' }], chiavi: [{ tipo: 'leggi', percorso: `${casa}/.ssh/id_rsa` }], ricerca: [K.azioneCartaRicerca('t', { question: 'x', depth: 'quick' })],
    })
    const uscita = []
    for (const livelloAccesso of ['lettura', 'scrittura-progetto', 'su-richiesta', 'accesso-pieno']) for (const sempre of [null, ...ATTREZZI]) {
        const mappa = sempre ? { [sempre]: 'sempre' } : {}, esiti = {}
        for (const [nome, [azione, extra]] of Object.entries(casi)) {
            let carte = 0
            const chiediApprovazioneFn = async () => { carte++; return false }
            let esito = await K.verificaPermessoScrittura({ toolCallId: 't', ...azione }, { livelloAccesso, cartella, consensiSessione: {}, permessiPerAttrezzo: mappa, chiediApprovazioneFn, ...extra })
            // la ricerca a pagamento, lasciata passare dal livello, ha poi la sua carta (`talosHarness.mjs`, ramo `conferma`)
            if (nome === 'ricerca' && esito.consentito) esito = await K.verificaAzioneAutomazione(azione, { chiediApprovazioneFn })
            esiti[nome] = carte ? 'C' : esito.consentito ? 'passa' : 'no'
        }
        uscita.push({ livelloAccesso, mappa, esiti })
    }
    process.stdout.write(`\n@@${JSON.stringify(uscita)}`, () => process.exit(0))
}

/* K3-C3a2: il dizionario si prende dal COMMIT, non dall'albero di lavoro, e porta la sua provenienza. */
function git(radice, ...argomenti) {
    return execFileSync('git', ['-C', radice, ...argomenti], { encoding: 'utf8' }).trim()
}

function repoDiProva() {
    const radice = mkdtempSync(join(tmpdir(), 'r4-testi-'))
    git(radice, 'init', '-q')
    git(radice, 'config', 'user.email', 'prova@example.invalid')
    git(radice, 'config', 'user.name', 'prova')
    git(radice, 'config', 'core.autocrlf', 'false')
    mkdirSync(join(radice, dirname(PERCORSO_TESTI_SERVER)), { recursive: true })
    return radice
}

describe('testi del server r4 (K3-C3a2)', () => {
    it('TSR4-01 estrae it ed en dal commit fissato, con commit completo, percorso e impronta della sorgente', async () => {
        const radice = repoDiProva()
        try {
            const sorgente = "export default {\n  it: { 'a.b': 'Ciao {nome}' },\n  en: { 'a.b': 'Hello {nome}' },\n};\n"
            writeFileSync(join(radice, PERCORSO_TESTI_SERVER), sorgente)
            git(radice, 'add', '.')
            git(radice, 'commit', '-q', '-m', 'uno')
            const commit = git(radice, 'rev-parse', 'HEAD')
            // l'albero di lavoro cambia dopo il commit: non deve entrare
            writeFileSync(join(radice, PERCORSO_TESTI_SERVER), "export default { it: { 'a.b': 'SPORCO' }, en: { 'a.b': 'DIRTY' } };\n")
            const testi = await estraiTestiServerR4({ r4: radice, commit: commit.slice(0, 9) })
            assert.deepEqual(testi, {
                origine: { commit, percorso: PERCORSO_TESTI_SERVER, sha256: createHash('sha256').update(sorgente).digest('hex') },
                it: { 'a.b': 'Ciao {nome}' },
                en: { 'a.b': 'Hello {nome}' },
            })
        } finally {
            rmSync(radice, { recursive: true, force: true })
        }
    })

    it('TSR4-02 una forma diversa da { it, en } si ferma con un errore, non scrive un dizionario vuoto', async () => {
        const radice = repoDiProva()
        try {
            writeFileSync(join(radice, PERCORSO_TESTI_SERVER), 'export default { solo: {} };\n')
            git(radice, 'add', '.')
            git(radice, 'commit', '-q', '-m', 'uno')
            await assert.rejects(estraiTestiServerR4({ r4: radice, commit: 'HEAD' }), /forma inattesa/)
        } finally {
            rmSync(radice, { recursive: true, force: true })
        }
    })

    it("TSR4-03 un'altra area con un prefisso: solo le sue chiavi, con la provenienza del file e il prefisso", async () => {
        const radice = repoDiProva()
        try {
            mkdirSync(join(radice, dirname(PERCORSO_TESTI_VARIE)), { recursive: true })
            const sorgente = "export default {\n  it: { 'doctor.a': 'Uno', 'altro.b': 'Due' },\n  en: { 'doctor.a': 'One', 'altro.b': 'Two' },\n};\n"
            writeFileSync(join(radice, PERCORSO_TESTI_VARIE), sorgente)
            git(radice, 'add', '.')
            git(radice, 'commit', '-q', '-m', 'uno')
            const commit = git(radice, 'rev-parse', 'HEAD')
            const testi = await estraiTestiR4({ r4: radice, commit, percorso: PERCORSO_TESTI_VARIE, prefisso: 'doctor.' })
            assert.deepEqual(testi, {
                origine: { commit, percorso: PERCORSO_TESTI_VARIE, sha256: createHash('sha256').update(sorgente).digest('hex'), prefisso: 'doctor.' },
                it: { 'doctor.a': 'Uno' },
                en: { 'doctor.a': 'One' },
            })
            // K3-C3b: più prefissi nella stessa area (il pannello vuole `usage.` e `review.` di `varie`)
            const due = await estraiTestiR4({ r4: radice, commit, percorso: PERCORSO_TESTI_VARIE, prefisso: ['doctor.', 'altro.'] })
            assert.deepEqual(due.it, { 'doctor.a': 'Uno', 'altro.b': 'Due' })
            assert.deepEqual(due.origine.prefisso, ['doctor.', 'altro.'])
        } finally {
            rmSync(radice, { recursive: true, force: true })
        }
    })
    /* D-0147-ERR-2: le regole del desktop come DATI (chiave, sorgente, flag, nomi dei parametri), dal commit e non dall'albero. */
    it("TSR4-04 una tabella di regole: chiavi, espressioni e parametri nell'ordine del file; una tabella che manca si ferma", () => {
        const radice = repoDiProva()
        try {
            mkdirSync(join(radice, dirname(PERCORSO_REGOLE_ERRORI)), { recursive: true })
            const sorgente = [
                "import { t } from '../i18n';",
                'const ALTRA = [1];',
                'const TABELLA = [',
                String.raw`  { chiave: 'errori.kernel.uno', re: /^(?:One\.|Uno\.)$/u },`,
                '  // un commento in mezzo',
                String.raw`  { chiave: 'errori.kernel.due', re: /^Two (\d+)$/u, parametri: (m) => ({ n: m[1], q: t('errori.kernel.x', { n: m[1] }) }) },`,
                '];',
                'export function f() {}',
                '',
            ].join('\n')
            writeFileSync(join(radice, PERCORSO_REGOLE_ERRORI), sorgente)
            git(radice, 'add', '.')
            git(radice, 'commit', '-q', '-m', 'uno')
            const commit = git(radice, 'rev-parse', 'HEAD')
            // l'albero di lavoro cambia dopo il commit: non deve entrare
            writeFileSync(join(radice, PERCORSO_REGOLE_ERRORI), 'const TABELLA = [\n];\n')
            const { origine, regole } = estraiRegoleR4({ r4: radice, commit, percorso: PERCORSO_REGOLE_ERRORI, tabella: 'TABELLA' })
            assert.deepEqual(origine, { commit, percorso: PERCORSO_REGOLE_ERRORI, tabella: 'TABELLA', sha256: createHash('sha256').update(sorgente).digest('hex') })
            assert.deepEqual(regole, [
                { chiave: 'errori.kernel.uno', sorgente: String.raw`^(?:One\.|Uno\.)$`, flag: 'u', parametri: [] },
                { chiave: 'errori.kernel.due', sorgente: String.raw`^Two (\d+)$`, flag: 'u', parametri: ['n', 'q'] },
            ])
            assert.throws(() => estraiRegoleR4({ r4: radice, commit, percorso: PERCORSO_REGOLE_ERRORI, tabella: 'MANCA' }), /manca MANCA/)
        } finally {
            rmSync(radice, { recursive: true, force: true })
        }
    })

    /*
     * MOD-20, lato script (Desktop, 27/10): la tabella che il telefono usa (`errori-kernel-r4.json`) è ESATTAMENTE `MESSAGGI_DEL_KERNEL`
     * del desktop al commit che dichiara: rosso se una voce si aggiunge, sparisce o cambia. Senza quel commit nel clone, lo si dice.
     */
    it('TSR4-05 MOD-20: le regole nel JSON del telefono sono quelle di components/errori.js al commit dichiarato', (t) => {
        const qui = dirname(fileURLToPath(import.meta.url))
        const json = JSON.parse(readFileSync(join(qui, '..', '..', 'src', 'lib', 'harness', 'r4', 'testi', 'errori-kernel-r4.json'), 'utf8'))
        const radice = git(qui, 'rev-parse', '--show-toplevel')
        try {
            git(radice, 'cat-file', '-e', `${json.origineRegole.commit}^{commit}`)
        } catch {
            t.skip(`il commit ${json.origineRegole.commit.slice(0, 9)} non è in questo clone`)
            return
        }
        const { origine, regole } = estraiRegoleR4({ r4: radice, commit: json.origineRegole.commit, percorso: json.origineRegole.percorso, tabella: json.origineRegole.tabella })
        assert.deepEqual(origine, json.origineRegole)
        assert.deepEqual(regole, json.regole)
    })

    /*
     * Riga 156: the rules and the words of the errors of a turn (`errori-giro-r4.json`) are the PC's: at the commit they declare, and
     * still TODAY. Red when a rule of the PC is added, moved or changed and nobody regenerates (`--area errori-giro`).
     */
    it('TSR4-19 errori-giro-r4.json: the rules and the words are those of the PC, at its commit and at HEAD', async (t) => {
        const qui = dirname(fileURLToPath(import.meta.url))
        const json = JSON.parse(readFileSync(join(qui, '..', '..', 'src', 'lib', 'harness', 'r4', 'testi', 'errori-giro-r4.json'), 'utf8'))
        const radice = git(qui, 'rev-parse', '--show-toplevel')
        const { percorso, tabella } = json.origineRegole
        const commits = ['HEAD']
        try {
            git(radice, 'cat-file', '-e', `${json.origineRegole.commit}^{commit}`)
            commits.push(json.origineRegole.commit)
        } catch {
            t.diagnostic(`il commit ${json.origineRegole.commit.slice(0, 9)} non è in questo clone`)
        }
        for (const commit of commits) {
            const { origine, regole } = estraiRegoleDelGiroR4({ r4: radice, commit, percorso, tabella })
            if (commit !== 'HEAD') assert.deepEqual(origine, json.origineRegole)
            assert.deepEqual(regole, json.regole)
            const pc = await estraiTestiR4({ r4: radice, commit, percorso: json.origine.percorso, prefisso: json.origine.prefisso })
            for (const l of ['it', 'en']) {
                assert.deepEqual(Object.keys(json[l]), Object.keys(pc[l]))
                assert.deepEqual(Object.keys(json[l]).filter((k) => json[l][k] !== pc[l][k]), Object.keys(json.vociDelTelefono))
            }
        }
        // the shapes the phone relies on: a code, a code with its text, an open prefix, a text
        const regola = (id) => json.regole.find((r) => r.id === id)
        assert.deepEqual(regola('giri-esauriti').codici, ['giri-esauriti'])
        assert.equal(regola('credito-basso').insieme, true)
        assert.deepEqual(regola('piano-chatgpt').prefissi, ['CHATGPT_'])
        assert.match('fetch failed', new RegExp(regola('rete').testi[0].sorgente, regola('rete').testi[0].flag))
        // «telefono», «computer» and «server» are not words of the phone's sentences
        for (const l of ['it', 'en']) for (const [k, v] of Object.entries(json[l])) assert.doesNotMatch(v, /telefono|computer|\bserver\b|\bphone\b/iu, k)
    })

    /*
     * ⛔ Riga 281 (owner v3058, giudice v3059): i fornitori del telefono vengono dal registro di r4, non da un elenco a mano.
     * `fornitori-r4.json` è il registro al commit dichiarato (TSR4-06) ed è ancora quello che il registro dice OGGI (TSR4-07): se un
     * record del telefono cambia e nessuno rigenera, qui si vede.
     */
    const jsonFornitori = () => JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'lib', 'harness', 'r4', 'testi', 'fornitori-r4.json'), 'utf8'))

    it('TSR4-06 riga 281: fornitori-r4.json è il registro dei fornitori al commit dichiarato, coi nomi del dizionario server', async (t) => {
        const json = jsonFornitori()
        const radice = git(dirname(fileURLToPath(import.meta.url)), 'rev-parse', '--show-toplevel')
        try {
            git(radice, 'cat-file', '-e', `${json.origine.commit}^{commit}`)
        } catch {
            t.skip(`il commit ${json.origine.commit.slice(0, 9)} non è in questo clone`)
            return
        }
        assert.equal(json.schema, SCHEMA_FORNITORI_R4)
        assert.deepEqual(await estraiFornitoriR4({ r4: radice, commit: json.origine.commit }), json)
        assert.equal(json.telefono.length, 26)
    })

    it('TSR4-07 riga 281: il registro di OGGI (HEAD) dà ancora gli stessi fornitori del telefono e le stesse fonti', async () => {
        const json = jsonFornitori()
        const radice = git(dirname(fileURLToPath(import.meta.url)), 'rev-parse', '--show-toplevel')
        const oggi = await estraiFornitoriR4({ r4: radice, commit: 'HEAD' })
        assert.deepEqual(oggi.fonti, json.fonti)
        assert.deepEqual(oggi.telefono, json.telefono)
        // the chat offers the providers of the engine only when this engine can answer it (`NUCLEO_CON_LA_CHAT`)
        assert.equal(oggi.chatTurns, json.chatTurns, 'regenerate fornitori-r4.json: the chat turns of the engine changed')
    })

    it('TSR4-08 riga 281: solo i record col segno; il motore ospite diventa `local`; un registro senza segno si ferma', async () => {
        const radice = repoDiProva()
        try {
            mkdirSync(join(radice, dirname(PERCORSO_REGISTRO_FORNITORI)), { recursive: true })
            const registro = [
                "export const REGISTRO_FORNITORI = {",
                "  a: { id: 'a', etichetta: 'A', telefono: true, chiaveObbligatoria: true, paginaChiavi: 'https://a.invalid/keys', modelliDiRiserva: [{ id: 'm1', nome: 'M uno' }, { id: 'm2' }] },",
                "  b: { id: 'b', etichetta: 'B', telefono: false, chiaveObbligatoria: true },",
                "  'locale-ospite': { id: 'locale-ospite', etichetta: 'x', etichettaChiave: 'server.provider.label.guestEngine', telefono: true, chiaveObbligatoria: false, modelliDiRiserva: null },",
                "  l: { id: 'l', etichetta: 'L', telefono: true, chiaveObbligatoria: false },",
                "};",
                "export const ID_DESTINAZIONE_CHAT = ['a', 'b', 'locale-ospite', 'l'];",
                "export const ID_ADATTI_AL_TELEFONO = ['a', 'locale-ospite', 'l'];",
                "export const ID_MOTORI_LOCALI_OPENAI = ['l'];",
                '',
            ].join('\n')
            writeFileSync(join(radice, PERCORSO_REGISTRO_FORNITORI), registro)
            writeFileSync(join(radice, PERCORSO_TESTI_SERVER), "export default { it: { 'provider.label.guestEngine': 'Su questo dispositivo' }, en: { 'provider.label.guestEngine': 'On this device' } };\n")
            git(radice, 'add', '.')
            git(radice, 'commit', '-q', '-m', 'uno')
            const commit = git(radice, 'rev-parse', 'HEAD')
            const dati = await estraiFornitoriR4({ r4: radice, commit })
            assert.deepEqual(dati, {
                schema: SCHEMA_FORNITORI_R4,
                origine: { commit, percorso: PERCORSO_REGISTRO_FORNITORI, sha256: createHash('sha256').update(registro).digest('hex') },
                chatTurns: false,
                fonti: ['a', 'b', 'locale-ospite', 'l'],
                telefono: [
                    { id: 'a', app: 'a', nome: { en: 'A', it: 'A' }, chiave: true, indirizzo: false, paginaChiavi: 'https://a.invalid/keys', modelli: [{ id: 'm1', nome: 'M uno' }, { id: 'm2', nome: 'm2' }] },
                    { id: 'locale-ospite', app: 'local', nome: { en: 'On this device', it: 'Su questo dispositivo' }, chiave: false, indirizzo: false, paginaChiavi: null, modelli: [] },
                    { id: 'l', app: 'l', nome: { en: 'L', it: 'L' }, chiave: false, indirizzo: true, paginaChiavi: null, modelli: [] },
                ],
            })
            const testi = { it: {}, en: {} }
            assert.throws(() => fornitoriDalRegistro({ REGISTRO_FORNITORI: {}, ID_DESTINAZIONE_CHAT: [], ID_MOTORI_LOCALI_OPENAI: [] }, testi), /manca ID_ADATTI_AL_TELEFONO/)
            assert.throws(() => fornitoriDalRegistro({ REGISTRO_FORNITORI: { z: { id: 'z', etichettaChiave: 'server.manca' } }, ID_DESTINAZIONE_CHAT: [], ID_ADATTI_AL_TELEFONO: ['z'], ID_MOTORI_LOCALI_OPENAI: [] }, testi), /z: server\.manca non è nel dizionario server/)
        } finally {
            rmSync(radice, { recursive: true, force: true })
        }
    })

    it('TSR4-11 percorsi-segreti-r4.json è l’elenco del nucleo al commit dichiarato, e quello di OGGI (HEAD) è ancora lo stesso', async () => {
        const json = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'lib', 'harness', 'r4', 'testi', 'percorsi-segreti-r4.json'), 'utf8'))
        const radice = git(dirname(fileURLToPath(import.meta.url)), 'rev-parse', '--show-toplevel')
        const { origine: origineDiOggi, ...oggi } = await estraiPercorsiSegretiR4({ r4: radice, commit: 'HEAD' })
        const { origine, ...dati } = json
        assert.deepEqual(oggi, dati)
        assert.equal(origineDiOggi.percorso, origine.percorso)
        assert.ok(dati.elenco.cartelle.includes('.ssh') && dati.elenco.nomiFile.length > 10 && dati.elenco.estensioni.includes('.pem'))
        assert.match('my-service_account-1.json', new RegExp(dati.accountDiServizio.sorgente, dati.accountDiServizio.segni))
    })

    /* Nucleo 0.2.9: il registro importa altri file di `harness-ui/src`; l'estrattore li prende dallo stesso commit, anche annidati. */
    it('TSR4-10 gli import relativi del registro, annidati e a cerchio, vengono dallo stesso commit; uno che esce da harness-ui/src si ferma', async () => {
        const radice = repoDiProva()
        try {
            const scrivi = (percorso, testo) => {
                mkdirSync(join(radice, dirname(percorso)), { recursive: true })
                writeFileSync(join(radice, percorso), testo)
            }
            const salva = (messaggio) => {
                git(radice, 'add', '.')
                git(radice, 'commit', '-q', '-m', messaggio)
                return git(radice, 'rev-parse', 'HEAD')
            }
            const registro = [
                "import { createHash } from 'node:crypto';",
                "import {",
                "  UNO,",
                "} from './fornitori/uno.mjs';",
                "export const REGISTRO_FORNITORI = { uno: UNO };",
                "export const ID_DESTINAZIONE_CHAT = ['uno'];",
                "export const ID_ADATTI_AL_TELEFONO = ['uno'];",
                "export const ID_MOTORI_LOCALI_OPENAI = [];",
                "export const IMPRONTA = () => createHash('sha256');",
                '',
            ].join('\n')
            scrivi(PERCORSO_REGISTRO_FORNITORI, registro)
            scrivi('harness-ui/src/fornitori/uno.mjs', "import { NOME } from './dentro/nome.mjs'\nexport const UNO = { id: 'uno', get etichetta() { return NOME }, chiaveObbligatoria: true }\n")
            scrivi('harness-ui/src/fornitori/dentro/nome.mjs', "import '../uno.mjs'\nexport { NOME } from \"../../comune.mjs\"\n")
            scrivi('harness-ui/src/comune.mjs', "export const NOME = 'Uno'\n")
            scrivi(PERCORSO_TESTI_SERVER, 'export default { it: {}, en: {} };\n')
            scrivi(PERCORSO_TURNI_CHAT, 'export {}\n')
            const buono = salva('uno')
            scrivi('harness-ui/src/comune.mjs', "export { NOME } from '../fuori.mjs'\n")
            scrivi('harness-ui/fuori.mjs', "export const NOME = 'Fuori'\n")
            const fuori = salva('due')

            const dati = await estraiFornitoriR4({ r4: radice, commit: buono })
            assert.equal(dati.chatTurns, true)
            assert.deepEqual(dati.telefono.map((r) => [r.id, r.nome.it]), [['uno', 'Uno']])
            assert.equal(dati.origine.sha256, createHash('sha256').update(registro).digest('hex'))
            await assert.rejects(estraiFornitoriR4({ r4: radice, commit: fuori }), /harness-ui\/src\/comune\.mjs: l'import «\.\.\/fuori\.mjs» esce da harness-ui\/src\//u)
        } finally {
            rmSync(radice, { recursive: true, force: true })
        }
    })

    /*
     * CURA-029 (riga 84, allineamento del 16/12): il telefono riconosce la frase nuova del credito basso, IT ed EN, e non la confonde
     * con quella del budget occupato (che resta per le richieste davvero in volo).
     */
    it('TSR4-09 riga 84: la regola errori.kernel.creditoBasso riconosce le due frasi del credito e non quella del budget occupato', () => {
        const qui = dirname(fileURLToPath(import.meta.url))
        const json = JSON.parse(readFileSync(join(qui, '..', '..', 'src', 'lib', 'harness', 'r4', 'testi', 'errori-kernel-r4.json'), 'utf8'))
        const regola = json.regole.find((r) => r.chiave === 'errori.kernel.creditoBasso')
        assert.ok(regola, 'manca la regola del credito basso nella copia del telefono')
        const re = new RegExp(regola.sorgente, regola.flag)
        for (const lingua of ['it', 'en']) {
            assert.match(json[lingua]['kernel.creditoBasso'], re)
            assert.doesNotMatch(json[lingua]['kernel.budgetOccupato'], re)
        }
    })

    const cartellaTesti = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'lib', 'harness', 'r4', 'testi')
    const leggiTesti = (nome) => JSON.parse(readFileSync(join(cartellaTesti, nome), 'utf8'))

    /*
     * ⛔ AGGANCIO (nucleo 0.2.9, pezzo 6): `fraseErroreR4.ts` traduce un rifiuto solo se l'inglese del nucleo è IDENTICO alla voce inglese
     * del telefono. Se il nucleo ritocca una frase e il dizionario no, l'errore resta in inglese e nessuno se ne accorge. Le frasi si
     * leggono dal sorgente del nucleo (HEAD), mai da un elenco a mano. Forme lette: `'CODICE','motivo','Frase'`,
     * `'CODICE','Frase',{ reason: 'motivo' }` e le tabelle `CODICE: 'Frase'`. Una frase composta con un modello `${…}` non si vede da qui.
     */
    it('TSR4-12 ogni frase inglese che il nucleo di OGGI manda e il telefono conosce trova la sua voce, in inglese e in italiano', () => {
        const radice = git(cartellaTesti, 'rev-parse', '--show-toplevel')
        const percorsi = git(radice, 'ls-tree', '-r', '--name-only', 'HEAD', 'harness-ui/src').split('\n').filter((p) => p.endsWith('.mjs') && !p.includes('.test.'))
        const sorgente = execFileSync('git', ['-C', radice, 'cat-file', '--batch'], { input: percorsi.map((p) => `HEAD:${p}\n`).join(''), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
        const S = String.raw`(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")`
        const forme = [
            [String.raw`['"]([A-Z][A-Z0-9_]+)['"],\s*['"]([a-z0-9-]+)['"],\s*${S}`, (m) => [m[1], m[2], m[3] ?? m[4]], 60],
            [String.raw`['"]([A-Z][A-Z0-9_]+)['"],\s*${S},\s*\{[^{}]{0,120}?reason:\s*['"]([a-z0-9-]+)['"]`, (m) => [m[1], m[4], m[2] ?? m[3]], 3],
            [String.raw`^\s*([A-Z][A-Z0-9_]+):\s*${S}`, (m) => [m[1], 'message', m[2] ?? m[3]], 40],
        ]
        const tabelle = [...readFileSync(join(cartellaTesti, '..', 'fraseErroreR4.ts'), 'utf8').matchAll(/from '\.\/testi\/([\w-]+\.json)'/gu)].map((m) => leggiTesti(m[1]))
        assert.ok(tabelle.length >= 2 && tabelle.reduce((n, t) => n + Object.keys(t.en).length, 0) >= 600, 'non trovo più le tabelle di fraseErroreR4.ts')
        const staccate = []
        for (const [forma, campi, minimo] of forme) {
            const frasi = new Map()
            for (const m of sorgente.matchAll(new RegExp(forma, 'gmu'))) {
                const [codice, motivo, grezza] = campi(m)
                if (!grezza.includes(' ')) continue
                const chiave = `${codice}.${motivo.replace(/-/gu, '_')}`
                if (tabelle.some((t) => Object.hasOwn(t.en, chiave))) frasi.set(chiave, [...(frasi.get(chiave) ?? []), grezza.replace(/\\(['"\\])/gu, '$1')])
            }
            // La prova non deve passare a vuoto: se il nucleo cambia forma, qui si vede.
            assert.ok(frasi.size >= minimo, `solo ${frasi.size} frasi lette dal nucleo con la forma ${forma.slice(0, 40)}`)
            for (const [chiave, dette] of frasi) {
                const tabella = tabelle.find((t) => Object.hasOwn(t.en, chiave))
                if (!dette.includes(tabella.en[chiave]) || !tabella.it[chiave]) staccate.push(chiave)
            }
        }
        assert.deepEqual(staccate, [])
    })

    /*
     * ⛔ PROVENIENZA voce per voce: una voce viene dal commit di `origine`, oppure da quello di `origineVoci` che la nomina, oppure è del
     * telefono e `vociDelTelefono` dice il perché. Niente voci ritoccate a mano sotto un'impronta che non è la loro.
     */
    it('TSR4-13 ogni voce dei dizionari è quella del commit che dichiara, oppure è dichiarata del telefono col motivo', async (t) => {
        const radice = git(cartellaTesti, 'rev-parse', '--show-toplevel')
        const assenti = new Set()
        const presente = (commit) => {
            try {
                execFileSync('git', ['-C', radice, 'cat-file', '-e', `${commit}^{commit}`], { stdio: 'ignore' })
                return true
            } catch {
                assenti.add(commit.slice(0, 9))
                return false
            }
        }
        const fuori = []
        let controllati = 0
        for (const nome of readdirSync(cartellaTesti).filter((n) => n.endsWith('-r4.json'))) {
            const json = leggiTesti(nome)
            if (!json.it || !json.en || !json.origine?.percorso?.includes('/i18n/testi/')) continue
            const fonti = [json.origine, ...(json.origineVoci ?? [])]
            if (!fonti.map((f) => presente(f.commit)).every(Boolean)) continue
            controllati += 1
            const delTelefono = json.vociDelTelefono ?? {}
            const attese = []
            for (const f of fonti) {
                const { origine, it: ita, en } = await estraiTestiR4({ r4: radice, commit: f.commit, percorso: f.percorso, prefisso: json.origine.prefisso || null })
                if (origine.sha256 !== f.sha256) fuori.push(`${nome}: impronta di ${f.commit.slice(0, 9)}`)
                attese.push({ it: ita, en })
            }
            for (const chiave of Object.keys(json.en)) {
                const i = (json.origineVoci ?? []).findIndex((f) => f.voci.includes(chiave))
                const uguale = ['it', 'en'].every((l) => json[l][chiave] === attese[i + 1][l][chiave])
                if (Object.hasOwn(delTelefono, chiave)) {
                    if (!delTelefono[chiave] || uguale) fuori.push(`${nome}: ${chiave} dichiarata del telefono senza motivo o senza differenza`)
                } else if (!uguale) fuori.push(`${nome}: ${chiave}`)
            }
            for (const chiave of [...Object.keys(delTelefono), ...(json.origineVoci ?? []).flatMap((f) => f.voci)]) if (!Object.hasOwn(json.en, chiave)) fuori.push(`${nome}: ${chiave} dichiarata ma assente`)
        }
        if (assenti.size) t.diagnostic(`commit non in questo clone: ${[...assenti].join(', ')}`)
        else assert.ok(controllati >= 30, `controllati solo ${controllati} dizionari`)
        assert.deepEqual(fuori, [])
    })

    /* The phone keeps the server's English when a key is missing: so every reason and every `.message` of the PC of TODAY must be here. */
    it('TSR4-16 every reason and every .message of errori.js of HEAD is on the phone, same words and same placeholders in it and en', async () => {
        const radice = git(cartellaTesti, 'rev-parse', '--show-toplevel')
        const json = leggiTesti('errori-r4.json')
        const { default: pc } = await import(`data:text/javascript;base64,${execFileSync('git', ['-C', radice, 'show', `HEAD:${json.origine.percorso}`]).toString('base64')}`)
        // the rule is written here again on purpose: the test must not trust the filter it checks
        const volute = Object.keys(pc.en).filter((k) => k.split('.').length === 2 && /^[A-Z]/u.test(k) && !['title', 'explanation', 'action'].includes(k.split('.')[1]))
        assert.ok(volute.length >= 600, `only ${volute.length} keys read from the PC`)
        const segnaposto = (frase) => [...new Set(frase.match(/\{\w+\}/gu) ?? [])].sort().join()
        const diverse = volute.filter((k) => !json.it[k] || !json.en[k] || json.it[k] !== pc.it[k] || json.en[k] !== pc.en[k] || segnaposto(json.it[k]) !== segnaposto(json.en[k]))
        assert.deepEqual(diverse, [])
        for (const l of ['it', 'en']) assert.deepEqual(Object.keys(json[l]).sort(), [...volute].sort())
    })

    /* Nucleo 0.2.9: i nomi dei flussi stanno in un file piccolo a parte. L'estrattore li unisce e scrive da dove vengono, senza coprire una chiave. */
    it('TSR4-15 le voci di un secondo file si uniscono con la loro provenienza; una chiave in tutti e due è un errore', async (t) => {
        const r4 = git(cartellaTesti, 'rev-parse', '--show-toplevel')
        const flussi = 'attrezzi-flussi.js'
        for (const [nome, chiave, secondo] of [['varie-attrezzi', 'tools.name.workflowRun', flussi], ['app-attivita', 'activity.arg.programma', flussi], ['app-approvazione', 'approval.severalAreas', 'several-areas.js']]) {
            const json = JSON.parse(readFileSync(join(cartellaTesti, `${nome}-r4.json`), 'utf8'))
            const { commit, percorso, prefisso } = json.origine
            try { git(r4, 'cat-file', '-e', `${commit}^{commit}`) } catch { t.skip(`commit ${commit.slice(0, 9)} non in questo clone`); return }
            const anche = `harness-ui/frontend/src/i18n/testi/${secondo}`
            assert.deepEqual(conVociDelTelefono(await estraiTestiR4({ r4, commit, percorso, prefisso, anche }), json), json)
            assert.ok(json.origineVoci[0].voci.includes(chiave) && json.origineVoci[0].percorso === anche)
            await assert.rejects(estraiTestiR4({ r4, commit, percorso, prefisso, anche: percorso }), /chiavi già in/u)
        }
    })

    /* Row 135: the area itself names the second file, so the next regeneration keeps the words of the card with several reasons. */
    it('TSR4-18 the area app-approvazione reads the words of the card with several reasons from its own file', (t) => {
        const { origine, origineVoci, it: ita, en } = leggiTesti('app-approvazione-r4.json')
        const r4 = git(cartellaTesti, 'rev-parse', '--show-toplevel'), script = fileURLToPath(new URL('./testi-server-r4.mjs', import.meta.url))
        try { git(r4, 'cat-file', '-e', `${origine.commit}^{commit}`) } catch { t.skip(`commit ${origine.commit.slice(0, 9)} not in this clone`); return }
        const cartella = mkdtempSync(join(tmpdir(), 'testi-approvazione-'))
        try {
            const uscita = join(cartella, 'fresh.json')
            execFileSync(process.execPath, [script, '--r4', r4, '--commit', origine.commit, '--area', 'app-approvazione', '--uscita', uscita])
            const fresco = JSON.parse(readFileSync(uscita, 'utf8'))
            assert.deepEqual(fresco.origineVoci, origineVoci)
            assert.deepEqual(origineVoci[0].voci, ['approval.severalAreas', 'approval.severalTrust', 'approval.severalGit', 'approval.severalComputerUse'])
            for (const k of origineVoci[0].voci) assert.deepEqual([ita[k], en[k]], [fresco.it[k], fresco.en[k]], k)
        } finally {
            rmSync(cartella, { recursive: true, force: true })
        }
    })

    /* Row 133 (22/12/2026): `server-r4.json` was left behind the PC and nothing went red, because TSR4-13 only looks at its own commit. */
    it('TSR4-16 server-r4.json has the keys and the texts of TODAY\'s PC dictionary (HEAD), in Italian and in English', async () => {
        const oggi = await estraiTestiServerR4({ r4: git(cartellaTesti, 'rev-parse', '--show-toplevel'), commit: 'HEAD' })
        const { it: ita, en } = leggiTesti('server-r4.json')
        const diverse = (qui, la) => [...new Set([...Object.keys(qui), ...Object.keys(la)])].filter((k) => qui[k] !== la[k])
        assert.deepEqual({ it: diverse(ita, oggi.it), en: diverse(en, oggi.en) }, { it: [], en: [] }, 'regenerate it with testi-server-r4.mjs')
    })

    it('TSR4-17 a regeneration keeps the entries the phone says in its own way, and nothing else of the old copy', () => {
        const prima = { origine: { commit: 'old' }, vociDelTelefono: { 'a.pc': 'why', 'a.solo': 'why' }, it: { 'a.pc': 'telefono', 'a.solo': 'solo', 'a.x': 'v' }, en: { 'a.pc': 'phone', 'a.solo': 'only', 'a.x': 'v' } }
        const nuovi = { origine: { commit: 'new' }, it: { 'a.pc': 'PC', 'a.x': 'n' }, en: { 'a.pc': 'PC', 'a.x': 'n' } }
        assert.deepEqual(conVociDelTelefono(nuovi, prima), { origine: { commit: 'new' }, vociDelTelefono: prima.vociDelTelefono,
            it: { 'a.pc': 'telefono', 'a.x': 'n', 'a.solo': 'solo' }, en: { 'a.pc': 'phone', 'a.x': 'n', 'a.solo': 'only' } })
        assert.equal(conVociDelTelefono(nuovi, {}), nuovi)
        assert.ok(copiaDelTelefono('app-approvazione-r4.json').vociDelTelefono, 'the copy at HEAD is read from git')
        assert.deepEqual(copiaDelTelefono('never-made-r4.json'), {})
    })

    /* ⛔ Nucleo 0.2.9: «Chiede sempre» sulla pillola del permesso è una promessa. Con Accesso pieno il telefono diceva di chiedere per i
       file con segreti e dopo un contenuto sospetto, e il nucleo non chiedeva. La scritta vale solo se il cancello vero dà quella carta. */
    it('TSR4-14 ciò che la pillola promette è ciò che il cancello del nucleo fa, ai quattro livelli', { skip: senzaDipendenze && 'manca eventsource-parser: serve `npm ci` in harness-ui' }, async () => {
        const mobile = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
        const nucleo = pathToFileURL(join(mobile, '..', 'harness-ui', 'src', 'kernel', 'talosHarness.mjs')).href
        const uscita = execFileSync(process.execPath, ['--input-type=module', '-e', `await (${sondaDelCancello})(${JSON.stringify(nucleo)})`], { encoding: 'utf8' })
        const righe = JSON.parse(uscita.slice(uscita.lastIndexOf('\n@@') + 3))
        const { build } = await import('esbuild')
        const pacco = await build({ entryPoints: [join(mobile, 'src/lib/harness/r4/permessiR4.ts')], bundle: true, write: false, format: 'esm', platform: 'node', alias: { '@': join(mobile, 'src') }, external: ['./riposoR4'], logLevel: 'silent' }) // the rest of the engine is loaded later, with the screens behind it
        const { riassuntoSenzaChiedereR4, LIVELLO_DELLA_POLITICA_R4, GRUPPI_SENZA_CHIEDERE_R4 } = await import(`data:text/javascript;base64,${Buffer.from(pacco.outputFiles[0].text).toString('base64')}`)
        const testi = JSON.parse(readFileSync(join(mobile, 'src/lib/harness/r4/testi/chat-permessi-r4.json'), 'utf8')).it
        const voci = Object.keys(testi).filter((k) => k.startsWith('foot.permission.always.'))
        assert.equal(righe.length, 28)
        const fuori = []
        let confrontate = 0
        for (const { livelloAccesso, mappa, esiti } of righe) {
            const politica = Object.keys(LIVELLO_DELLA_POLITICA_R4).find((p) => LIVELLO_DELLA_POLITICA_R4[p] === livelloAccesso)
            const r = riassuntoSenzaChiedereR4(politica, mappa, {}, 'it'), dove = `${politica} ${JSON.stringify(mappa)}`
            const passano = GRUPPI_SENZA_CHIEDERE_R4.filter((g) => g.attrezzi.some((a) => esiti[`innocua ${a}`] === 'passa')).map((g) => g.chiave)
            if (passano.join() !== r.gruppi.join()) fuori.push(`${dove}: la pillola dice che passano [${r.gruppi}], il nucleo [${passano}]`)
            const riga = r.suggerimento.split('\n').find((x) => x.startsWith('Chiede sempre: '))
            if (!passano.length) { if (riga) fuori.push(`${dove}: promette «${riga}» dove niente passa`); continue }
            confrontate++
            // una voce vale se esiste un attrezzo che di solito passa e che in quel caso fa nascere la carta
            const chiede = (voce) => ['scrivi', 'file_edit', 'shell', 'prova', 'document_create', 'generate_image'].some((a) => esiti[`innocua ${a}`] === 'passa' && esiti[`${voce} ${a}`] === 'C')
            const vere = {
                criticalDelete: chiede('criticalDelete') && esiti['criticalDelete progetto'] === 'C', outside: chiede('outside'), suspicious: chiede('suspicious'), trifecta: chiede('trifecta'),
                secrets: esiti.segreto === 'C', savedKeys: esiti.segreto === 'passa' && esiti.chiavi === 'C', paidResearch: esiti.segreto === 'passa' && esiti.ricerca === 'C',
            }
            for (const k of voci) {
                const voce = k.slice('foot.permission.always.'.length)
                if (!Object.hasOwn(vere, voce)) { if (riga?.includes(testi[k])) fuori.push(`${dove}: «${voce}» scritta e non provata sul cancello`); continue }
                if (Boolean(riga?.includes(testi[k])) !== vere[voce]) fuori.push(`${dove}: «${voce}» ${vere[voce] ? 'manca, e il nucleo chiede' : 'promessa, e il nucleo non chiede'}`)
            }
        }
        assert.ok(confrontate >= 18, `confrontate solo ${confrontate} righe`)
        assert.deepEqual(fuori, [])
    })
})
