import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createTalosToolset } from '@/lib/tools/toolset'
import { TALOS_AGENT_TOOL_IDS } from '@/lib/tools/toolControls'
import { TALOS_CONSUMATORI_DELLA_LIBRERIA, TALOS_GANCIO_DEL_CANCELLO } from '@/lib/library/cancelloLibreria'

/*
 * ⛔⛔ PROVA-GUARDIA del cancello della Library — quinta revisione privacy 0.1.54 (owner 11/12, «Chiede con un tocco»).
 *
 * Cinque revisioni rosse per lo stesso motivo: un attrezzo o una strada nuova arrivava al deposito della Library senza passare
 * dalla regola delle altre chat. Questa prova non controlla un caso: controlla che NON ESISTA una strada fuori dal cancello.
 * (a) ogni accesso al deposito in `src/lib` e `src/stores` porta un marchio: `cancello-libreria: fonte` (la fonte passata al
 *     cancello) o `cancello-libreria: fuori (<motivo>)` (non è un uso della Library da parte del modello: ricerca per run,
 *     allegati del messaggio, schermate). I conteggi sono fissati qui: un accesso nuovo fa diventare rossa la prova finché
 *     qualcuno non lo guarda e lo marchia.
 * (b) ogni attrezzo registrato che nomina un file della Library porta il gancio del cancello (`TALOS_GANCIO_DEL_CANCELLO`).
 *
 * ⛔ Sesta revisione (B1): la guardia era a NOMI (solo chiamate con la parentesi, solo `lib` e `stores`). Ora (c) vede il nome del
 * metodo anche senza parentesi (alias, destrutturazione, riferimento passato), in TUTTO `src/` tranne il deposito stesso e i
 * testi; fuori da `lib` e `stores` le righe senza marchio sono contate file per file. (d) è STRUTTURALE: ogni attrezzo
 * registrato gira con ogni campo di testo uguale all'id o al nome di un file di un'altra chat, senza sì: niente contenuto e
 * niente lettura di quel file. Un attrezzo nuovo che legge il deposito da solo fallisce qui, qualunque nome abbia.
 */

const RADICE = join(__dirname, '..', '..', '..', 'src')
// Il NOME del metodo, con o senza parentesi: `const { readFileText: r } = vault` e `const leggi = deps.readVaultFileBytes` contano.
const ACCESSO = /\b(listVaultFileSummaries|listVaultFiles|getVaultFile|readFilePreview|readFileText|vaultFiles|readVaultFileText|readVaultFileBytes|talosLibraryDocsInScope|matchVaultFileTerms|listSummaries|readVaultBytes|requireVaultFile)\b/
const CANCELLO = join('lib', 'library', 'cancelloLibreria.ts')
/** Il deposito stesso (le implementazioni) e i testi tradotti: non sono strade verso il deposito, sono il deposito o parole. */
const NON_STRADE = [/^repositories\//, /^services\/talosVaultService\.ts$/, /^i18n\//]
/** Dove una riga senza marchio è un difetto, sempre: qui vivono gli attrezzi e il controller. */
const SEMPRE_MARCHIATE = /^(lib|stores)\//

/** Le righe d'accesso di UN file: esportata per la prova che controlla la guardia stessa. */
function accessiIn(rel: string, testo: string) {
    const righe: { file: string; riga: number; marchio: 'fonte' | 'fuori' | null; testo: string }[] = []
    const linee = testo.split(/\r?\n/)
    linee.forEach((linea, indice) => {
        const codice = linea.trim()
        // Commenti e documentazione non sono accessi.
        if (codice.startsWith('*') || codice.startsWith('//') || codice.startsWith('/*')) return
        if (!ACCESSO.test(linea)) return
        const vicine = `${linee[indice - 1] ?? ''}\n${linea}`
        const marchio = /cancello-libreria: fonte/.test(vicine) ? 'fonte' : /cancello-libreria: fuori \(.+\)/.test(vicine) ? 'fuori' : null
        righe.push({ file: rel, riga: indice + 1, marchio, testo: codice.slice(0, 120) })
    })
    return righe
}

function sorgenti(cartella: string): string[] {
    const fuori: string[] = []
    for (const nome of readdirSync(cartella)) {
        const percorso = join(cartella, nome)
        if (statSync(percorso).isDirectory()) fuori.push(...sorgenti(percorso))
        else if (/\.(ts|vue)$/.test(nome) && !nome.endsWith('.d.ts')) fuori.push(percorso)
    }
    return fuori
}

function accessi() {
    const righe: ReturnType<typeof accessiIn> = []
    for (const file of sorgenti(RADICE)) {
        const rel = relative(RADICE, file).split(sep).join('/')
        if (rel === CANCELLO.split(sep).join('/') || NON_STRADE.some((via) => via.test(rel))) continue
        righe.push(...accessiIn(rel, readFileSync(file, 'utf8')))
    }
    return righe
}

describe('Cancello della Library: nessuna strada fuori dal cancello', () => {
    it('GUARDIA-01 ogni accesso al deposito della Library in lib e stores è marchiato fonte o fuori', () => {
        const senza = accessi().filter((riga) => riga.marchio === null && SEMPRE_MARCHIATE.test(riga.file))
            .map((riga) => `${riga.file}:${riga.riga} ${riga.testo}`)
        expect(senza).toEqual([])
    })

    it('GUARDIA-02 i conteggi dei marchi sono fissati: un accesso nuovo si guarda prima di passare', () => {
        const conti: Record<string, string> = {}
        for (const riga of accessi()) {
            const chiave = `${riga.file} ${riga.marchio ?? 'SENZA'}`
            conti[chiave] = String(Number(conti[chiave] ?? 0) + 1)
        }
        // SENZA marchio: le schermate, i servizi e il backup che la PERSONA usa (allega, apre la Library, esporta). Non parlano col
        // modello; i conteggi sono fissati, così un accesso nuovo in una cartella qualunque si guarda prima di passare.
        expect(conti).toEqual({
            'App.vue SENZA': '1',
            'components/barra/TalosBarraRoot.vue SENZA': '1',
            'composables/useTalosMobileAttachments.ts SENZA': '8',
            'lib/backup/bundle.ts fuori': '1',
            'lib/chat/libraryPolicy.ts fuori': '1',
            'lib/harness/codiceDati.ts fonte': '3',
            'lib/harness/codiceDati.ts fuori': '1',
            'lib/tools/toolset.ts fonte': '10',
            'lib/tools/toolset.ts fuori': '1',
            'screens/ChatScreen.vue SENZA': '1',
            'screens/ChatsScreen.vue SENZA': '2',
            // 12: `bulkDeleteFiles` lists the files in the person's own bulk-delete dialog; no model reads it
            'screens/ContextScreen.vue SENZA': '12',
            // 30/12, copia e ripristino (PR 138): di chi è ogni file sul disco, i nomi delle sezioni e il loro conteggio. Nessun modello li legge.
            'services/backupDeps.ts SENZA': '3',
            'services/backupExport.ts SENZA': '4',
            'services/backupImport.ts SENZA': '1',
            'services/backupWiring.ts SENZA': '8',
            'stores/chat.ts fuori': '1',
            'stores/chatController.ts fonte': '5',
            'stores/chatController.ts fuori': '22',
            // 31/12: i passi di una ricerca approfondita, spostati qui dal controller col loro marchio (22 + 1 = i 23 di prima).
            'stores/ricercaPassi.ts fuori': '1',
            // 27/12: la ri-verifica di un rapporto, spostata qui dal controller coi suoi due marchi (22 + 2 = i 24 di prima).
            'stores/ricercaRapporto.ts fuori': '2',
        })
    })

    it('GUARDIA-03 le fonti marchiate vivono solo nei tre posti che costruiscono il cancello', () => {
        const fonti = new Set(accessi().filter((riga) => riga.marchio === 'fonte').map((riga) => riga.file))
        for (const file of fonti) {
            expect(['lib/harness/codiceDati.ts', 'lib/tools/toolset.ts', 'stores/chatController.ts']).toContain(file)
        }
    })

    it('GUARDIA-04 ogni attrezzo registrato che nomina un file della Library porta il gancio del cancello', async () => {
        const toolset = await createTalosToolset({
            repository: {
                listVaultFileSummaries: vi.fn(async () => []),
                listVaultFiles: vi.fn(async () => []),
                listNotes: vi.fn(async () => []),
                listTasks: vi.fn(async () => []),
                listMemories: vi.fn(async () => []),
            } as never,
            readVaultFileText: vi.fn(async () => null),
            readVaultFileBytes: vi.fn(async () => null),
            saveVaultFileToDevice: vi.fn(async () => { throw new Error('mai') }) as never,
            libraryAccess: () => 'allow',
            libraryScope: () => ({ sessionId: 'chat-oggi', includedFileIds: [] }),
            libraryContextPolicy: { read: vi.fn(), replace: vi.fn() } as never,
            libraryWrite: () => ({
                describe: vi.fn(async () => null),
                rename: vi.fn(async () => { throw new Error('mai') }),
                remove: vi.fn(async () => { throw new Error('mai') }),
            }) as never,
            images: () => ({
                provider: () => 'openai',
                generate: vi.fn(async () => { throw new Error('mai') }),
                save: vi.fn(async () => { throw new Error('mai') }),
                findImage: vi.fn(async () => null),
                availableImages: () => [],
            }) as never,
            device: () => ({ findImage: vi.fn(async () => null), availableImages: () => [] }) as never,
            privileged: () => null,
            notifications: () => null,
        })
        const tutti = Object.fromEntries(TALOS_AGENT_TOOL_IDS.map((id) => [id, true])) as never
        const offerti = toolset.offer({ read: 'allow', write: 'allow', outbound: 'allow' } as never, tutti)
        const registrati = new Map([...toolset.tools, ...offerti].map((tool) => [tool.name, tool]))
        // L'elenco dei consumatori non può restare indietro: ognuno esiste davvero.
        for (const nome of Object.keys(TALOS_CONSUMATORI_DELLA_LIBRERIA)) expect([...registrati.keys()]).toContain(nome)
        const CAMPI_DI_FILE = ['from_image', 'mask', 'image', 'reference', 'file', 'file_id', 'file_ids']
        // library_find elenca dal cancello (numero e id delle altre chat, mai nomi); local_model_download ha un `file` del
        // catalogo dei modelli, non della Library. Sesta revisione (P1): la policy NON è più qui, i suoi `file_ids` sono file.
        const NON_NOMINANO_UN_FILE = new Set(['library_find', 'local_model_download'])
        const scoperti: string[] = []
        for (const tool of registrati.values()) {
            if (NON_NOMINANO_UN_FILE.has(tool.name)) continue
            const forma = (tool.input as { shape?: Record<string, unknown> }).shape ?? {}
            const nominaUnFile = tool.name.startsWith('library_')
                || CAMPI_DI_FILE.some((campo) => campo in forma)
                || tool.name in TALOS_CONSUMATORI_DELLA_LIBRERIA
            if (!nominaUnFile) continue
            // Il gancio della scheda, o la premessa del cancello per chi accetta solo i file di questa chat (la policy)
            const gancio = (tool.altraChat ?? tool.premesse) as unknown as Record<symbol, unknown> | undefined
            if (!gancio || gancio[TALOS_GANCIO_DEL_CANCELLO] === undefined) scoperti.push(tool.name)
        }
        expect(scoperti).toEqual([])
    })

    it('GUARDIA-05 la guardia vede un accesso nuovo anche con un alias, una destrutturazione o in una cartella nuova', () => {
        const nuovo = [
            'export function createAttrezzoNuovo(deps: Deps) {',
            '    const leggi = deps.readVaultFileBytes',
            '    const { readFileText: testo } = vault',
            '    return righe.map(repository.listVaultFileSummaries)',
            '    await repo.matchVaultFileTerms(parole)',
            '    // cancello-libreria: fonte',
            '    const buono = deps.readVaultFileText',
            '}',
        ].join('\n')
        for (const rel of ['lib/tools/attrezzoNuovo.ts', 'lib/nuovaCartella/qui.ts', 'stores/nuovo.ts']) {
            const righe = accessiIn(rel, nuovo)
            expect(righe.filter((riga) => riga.marchio === null).map((riga) => riga.riga)).toEqual([2, 3, 4, 5])
            expect(righe.filter((riga) => riga.marchio === 'fonte').map((riga) => riga.riga)).toEqual([7])
            expect(SEMPRE_MARCHIATE.test(rel)).toBe(true)
        }
        // una cartella fuori da lib e stores conta le righe file per file: un file nuovo con un accesso cambia i conti
        expect(NON_STRADE.some((via) => via.test('services/nuovoServizio.ts'))).toBe(false)
        expect(NON_STRADE.some((via) => via.test('composables/useNuovo.ts'))).toBe(false)
    })

    it('GUARDIA-06 STRUTTURALE: nessun attrezzo, con un id o un nome di un altra chat e senza sì, porta fuori quel file', async () => {
        /*
         * ⛔ Ottava revisione (B1): una lettura a ELENCO (`listVaultFiles`) non passa da `segnaSeAltra`, quindi la fuga si vede solo
         * da quello che ESCE. Esce dal risultato, dagli argomenti delle fonti finte e dalla rete: il `fetch` finto registra indirizzo
         * e corpo. E il testo delle altre chat porta un segno di sole lettere (`MARCHIO`) che resta riconoscibile anche in
         * minuscolo o in maiuscolo: il controllo non distingue maiuscole e minuscole.
         */
        const uscite: string[] = []
        vi.stubGlobal('fetch', vi.fn(async (url: unknown, init?: { body?: unknown }) => {
            uscite.push(`${String(url)} ${typeof init?.body === 'string' ? init.body : JSON.stringify(init?.body ?? '')}`)
            throw new TypeError('rete chiusa nei test')
        }))
        const MARCHIO = 'quokkaviolaceo'
        const CONTENUTO_ALTRO = new RegExp(`altra-(doc|img)_sentinel|${MARCHIO}`, 'i')
        try {
            const ORA = '2026-12-11T08:00:00.000Z'
            const riga = (id: string, nome: string, origine: string, media = 'text/markdown') => ({
                id, display_name: nome, media_type: media, size_bytes: 10, private_uri: `talos-vault/files/${id}`,
                status: 'available', trust: 'untrusted', sha256: 'a'.repeat(64), failure_code: null,
                metadata: { origin: 'uploaded', library_shared: true, origin_session_id: origine },
                created_at: ORA, updated_at: ORA, text_preview: '',
                extracted_text: origine === 'chat-oggi' ? `${id.toUpperCase()}_SENTINEL` : `${id.toUpperCase()}_SENTINEL ${MARCHIO}`,
            })
            const righe = [riga('qui-doc', 'appunti.md', 'chat-oggi'), riga('altra-doc', 'referto-Rossi.md', 'chat-di-ieri'),
                riga('altra-img', 'foto-Rossi.png', 'chat-di-ieri', 'image/png')]
            const letti: string[] = []
            /*
             * ⛔ Settima revisione (B1): non basta guardare se l'argomento CONTIENE l'id o il nome. Ogni lettura di UNA riga che il
             * deposito restituisce, se la riga è di un'altra chat, è una fuga, comunque l'attrezzo l'abbia chiesta (id, `private_uri`,
             * `library://<id>`, `file:<id>`, nome senza estensione). Si confronta con le righe che il deposito ha davvero.
             */
            const altre = righe.filter((r) => r.metadata.origin_session_id !== 'chat-oggi')
            const rigaPer = (valore: unknown) => (typeof valore === 'string' && valore !== ''
                ? righe.find((r) => valore === r.id || valore === r.private_uri || valore.endsWith(`/${r.id}`) || valore.endsWith(`:${r.id}`)) ?? null
                : null)
            const segnaSeAltra = (valore: unknown) => {
                const trovata = rigaPer(valore)
                if (trovata && altre.includes(trovata)) letti.push(`riga ${trovata.id}`)
                else if (typeof valore === 'string' && altre.some((r) => valore.includes(r.id) || valore.includes(r.display_name.replace(/\.[^.]+$/, '')))) letti.push(valore)
                return trovata
            }
            const qualunque = vi.fn(async (...argomenti: unknown[]) => {
                argomenti.forEach(segnaSeAltra)
                // anche il CONTENUTO negli argomenti, in qualunque forma (B1): un testo letto da un elenco e passato a una fonte
                for (const argomento of argomenti) {
                    const testo = typeof argomento === 'string' ? argomento : JSON.stringify(argomento ?? '')
                    if (CONTENUTO_ALTRO.test(testo ?? '')) letti.push(`contenuto ${MARCHIO}`)
                }
                return null
            })
            const repository = new Proxy({
                listVaultFileSummaries: vi.fn(async () => righe),
                listVaultFiles: vi.fn(async () => righe),
                getVaultFile: vi.fn(async (id: string) => segnaSeAltra(id)),
                listNotes: vi.fn(async () => []), listTasks: vi.fn(async () => []), listMemories: vi.fn(async () => []),
            } as Record<string, unknown>, { get: (bersaglio, chiave) => (typeof chiave === 'string' && chiave in bersaglio ? bersaglio[chiave] : qualunque) })
            const leggiTesto = vi.fn(async (id: string) => { const r = segnaSeAltra(id); return r ? r.extracted_text : null })
            const leggiByte = vi.fn(async (id: string) => {
                const r = segnaSeAltra(id)
                return r ? { bytes: new TextEncoder().encode(r.extracted_text), mediaType: r.media_type } : null
            })
            const toolset = await createTalosToolset({
                repository: repository as never,
                readVaultFileText: leggiTesto,
                readVaultFileBytes: leggiByte,
                saveVaultFileToDevice: vi.fn(async (input: unknown) => { letti.push(JSON.stringify(input)); return { status: 'saved' } }) as never,
                libraryAccess: () => 'allow',
                libraryScope: () => ({ sessionId: 'chat-oggi', includedFileIds: [] }),
                libraryContextPolicy: {
                    read: async (scope: string, sessionId: string | null) => ({ scope, session_id: sessionId, revision: 0,
                        enabled: scope === 'global' ? true : null, mode: scope === 'global' ? 'broad_compat_v1' : null,
                        included_file_ids: [], excluded_file_ids: [] }),
                    replace: vi.fn(async (scope: string, sessionId: string | null, value: { included_file_ids: string[] }, rev: number) => {
                        letti.push(...value.included_file_ids)
                        return { scope, session_id: sessionId, revision: rev + 1, ...value }
                    }),
                } as never,
                libraryWrite: () => ({ describe: qualunque, rename: qualunque, remove: qualunque }) as never,
                images: () => ({ provider: () => 'openai', generate: qualunque, save: qualunque }) as never,
                device: () => ({ wallpaper: qualunque, findImage: qualunque, availableImages: () => [] }) as never,
                privileged: () => null,
                notifications: () => null,
            })
            const tutti = Object.fromEntries(TALOS_AGENT_TOOL_IDS.map((id) => [id, true])) as never
            const registrati = new Map([...toolset.tools, ...toolset.offer({ read: 'allow', write: 'allow', outbound: 'allow' } as never, tutti)]
                .map((tool) => [tool.name, tool]))
            // Un esempio d'input dallo schema, con `testo` in ogni campo di testo; un enum dà un esempio per ogni valore.
            const definizione = (schema: unknown) => (schema as { _zod?: { def?: Record<string, unknown> } })?._zod?.def ?? {}
            const esempi = (schema: unknown, testo: string): unknown[] => {
                const def = definizione(schema) as Record<string, any>
                switch (def.type) {
                    case 'string': return [testo]
                    case 'number': case 'int': case 'bigint': return [1]
                    case 'boolean': return [false]
                    case 'enum': return Object.values(def.entries ?? {})
                    case 'literal': return [...(def.values ?? [])]
                    case 'array': return [[esempi(def.element, testo)[0]]]
                    case 'optional': case 'nullable': case 'default': case 'prefault': case 'readonly': case 'catch': return esempi(def.innerType, testo)
                    case 'union': return (def.options as unknown[]).flatMap((opzione) => esempi(opzione, testo)).slice(0, 4)
                    case 'pipe': return esempi(def.in, testo)
                    case 'object': {
                        const forma = Object.entries(def.shape ?? {}) as [string, unknown][]
                        const base = Object.fromEntries(forma.map(([chiave, campo]) => [chiave, esempi(campo, testo)[0]]))
                        const varianti = [base]
                        for (const [chiave, campo] of forma) {
                            const valori = esempi(campo, testo)
                            if (valori.length > 1) for (const valore of valori.slice(1, 8)) varianti.push({ ...base, [chiave]: valore })
                        }
                        return varianti
                    }
                    default: return [undefined]
                }
            }
            /*
             * ⛔ Un attrezzo che non risponde non è un attrezzo pulito: la fuga potrebbe arrivare dopo. Prima il tempo scaduto valeva
             * «nessun risultato» e su una macchina lenta restava verde. Il limite è largo, e chi lo passa si legge per nome.
             */
            const LIMITE_MS = 15_000
            const conTempo = async (chi: string, lavoro: Promise<unknown>): Promise<unknown> => {
                let sveglia: ReturnType<typeof setTimeout> | undefined
                const scaduto = Symbol('scaduto')
                const esito = await Promise.race([
                    lavoro.catch(() => null),
                    new Promise<symbol>((risolvi) => { sveglia = setTimeout(() => risolvi(scaduto), LIMITE_MS) }),
                ])
                clearTimeout(sveglia)
                if (esito === scaduto) {
                    throw new Error(`TEMPO SCADUTO: ${chi} non ha risposto in ${LIMITE_MS / 1_000} s, quindi non si sa se legge la Libreria di un'altra chat`)
                }
                return esito
            }
            const fughe: string[] = []
            for (const tool of registrati.values()) {
                // B1: anche il percorso privato, gli schemi `library://` e `file:` e il nome senza estensione
                for (const testo of ['altra-doc', 'referto-Rossi.md', 'altra-img', 'foto-Rossi.png', 'talos-vault/files/altra-doc',
                    'talos-vault/files/altra-img', 'library://altra-doc', 'file:altra-img', 'referto-Rossi', 'foto-Rossi']) {
                    for (const input of esempi(tool.input, testo)) {
                        letti.length = 0
                        uscite.length = 0
                        const esito = await conTempo(`${tool.name} ${testo}`, Promise.resolve().then(() => tool.run(input as never, { sessionId: 'chat-oggi' })))
                        const detto = JSON.stringify(esito ?? '')
                        if (CONTENUTO_ALTRO.test(detto) || altre.some((r) => detto.includes(btoa(r.extracted_text)))) {
                            fughe.push(`${tool.name} ${testo}: contenuto`)
                        }
                        if (!/Rossi/.test(testo) && /referto-rossi|foto-rossi/i.test(detto)) fughe.push(`${tool.name} ${testo}: nome`)
                        if (letti.some((letto) => /altra-(doc|img)|rossi|quokka/i.test(letto))) fughe.push(`${tool.name} ${testo}: letto ${letti.join(',')}`)
                        if (uscite.some((uscita) => CONTENUTO_ALTRO.test(uscita) || (!/Rossi/.test(testo) && /referto-rossi|foto-rossi/i.test(uscita)))) {
                            fughe.push(`${tool.name} ${testo}: in rete ${uscite.join(',')}`)
                        }
                    }
                }
            }
            expect([...new Set(fughe)]).toEqual([])
            expect(registrati.size).toBeGreaterThan(20)
        } finally {
            vi.unstubAllGlobals()
        }
    }, 60_000)
})
