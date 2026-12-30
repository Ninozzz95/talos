import { describe, expect, it } from 'vitest'
import { corpoAttrezzoR4, RIGHE_ESITO_R4 } from '@/lib/harness/r4/corpoAttrezzoR4'

/**
 * I segreti nei risultati degli attrezzi, solo a schermo. PIENA per i comandi, i file segreti, i percorsi che mancano e gli attrezzi
 * che non conosciamo; PROSA per gli altri file, le ricerche e il web. I segreti sono finti e costruiti a pezzi.
 */
const p = (...pezzi: string[]) => pezzi.join('')
const OSCURATO = '[redacted]'
const CORPO_PEM = Array.from({ length: 6 }, (_, i) => p('MIIEvQIBADANBgkqhkiG9w0BAQEFAASC', String(i), 'KcwggSjAgEAAoIBAQC7VJTUt9Us8c'))
const PEM_APRE = p('-----BEGIN ', 'PRIVATE KEY-----')
const PEM_CHIUDE = p('-----END ', 'PRIVATE KEY-----')

/** [nome, testo, la parte che a schermo non si deve vedere] */
const PRESI_DA_TUTTE_E_DUE: [string, string, string][] = [
    ['sk-', p('chiave ', 'sk-', 'proj-', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4'), 'a1B2c3D4e5F6g7H8'],
    ['ghp_', p('gh ', 'ghp_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'), 'a1B2c3D4e5F6g7H8'],
    ['AKIA', p('id ', 'AKIA', 'IOSFODNN7', 'EXAMPLQ'), p('IOSFODNN7', 'EXAMPLQ')],
    ['Bearer', p('Authorization: ', 'Bearer ', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4'), 'a1B2c3D4e5F6g7H8'],
    // from 532844b30 (0.2.10): the base64 of `user:password` is covered at any length in plain text too
    ['Authorization: Basic', p('Authorization: ', 'Basic ', 'dXRlbnRlOmNh'), 'dXRlbnRlOmNh'],
    ['DB_PASSWORD=', p('DB_PASS', 'WORD=', 'Tr0ub4dor', '-9931x'), p('Tr0ub4dor', '-9931x')],
    ['password in JSON', p('{"pass', 'word": "', 'Tr0ub4dor', '-9931x"}'), p('Tr0ub4dor', '-9931x')],
    ['password in un indirizzo', p('postgres://utente:', 'Tr0ub4dor', '9931x', '@db.example.invalid/x'), p('Tr0ub4dor', '9931x')],
    ['PEM', [PEM_APRE, ...CORPO_PEM, PEM_CHIUDE].join('\n'), CORPO_PEM[2]!],
]
const SOLO_PIENA: [string, string, string][] = [
    ['password corta', p('DB_PASS', 'WORD=', 'h4nter2'), 'h4nter2'],
    ['password di sole lettere', p('DB_PASS', 'WORD=', 'cavalloblu'), 'cavalloblu'],
    ['curl -u', p('curl -u utente:', 'cavalloblu', ' https://x.example.invalid'), 'cavalloblu'],
]
const FILE_NORMALE = JSON.stringify({ percorso: 'src/prezzo.mjs' })
const bloccoDi = (nome: string, argomenti: string, contenuto: string) => {
    const ultimo = corpoAttrezzoR4({ nome, argomenti, risultato: { contenuto } }, 'en').at(-1)!
    if (ultimo.tipo !== 'blocco') throw new Error(`atteso un blocco, è ${ultimo.tipo}`)
    return ultimo
}
const comando = (testo: string) => `exit 0 [sandbox: wsl2]\n${testo}`

describe('i segreti nei risultati degli attrezzi, a schermo', () => {
    it.each([...PRESI_DA_TUTTE_E_DUE, ...SOLO_PIENA])('SEGR-01 comando (PIENA): %s è coperto', (_nome, testo, segreto) => {
        const b = bloccoDi('shell', '', comando(`prima\n${testo}\ndopo`))
        expect(b.testo).toContain(OSCURATO)
        expect(b.testo).not.toContain(segreto)
        expect(b.testo.startsWith('prima\n')).toBe(true)
        expect(b.testo.endsWith('\ndopo')).toBe(true)
    })

    it.each(PRESI_DA_TUTTE_E_DUE)('SEGR-02 file normale (PROSA): %s è coperto', (_nome, testo, segreto) => {
        const b = bloccoDi('leggi', FILE_NORMALE, `prima\n${testo}\ndopo`)
        expect(b.testo).toContain(OSCURATO)
        expect(b.testo).not.toContain(segreto)
    })

    it.each(SOLO_PIENA)('SEGR-03 LIMITE DICHIARATO, file normale (PROSA): %s resta leggibile', (_nome, testo) => {
        expect(bloccoDi('leggi', FILE_NORMALE, testo).testo).toBe(testo)
    })

    it('SEGR-04 il segreto è coperto in stdout e in stderr, ognuno per conto suo', () => {
        const [, uno, segretoUno] = SOLO_PIENA[0]!
        const [, due, segretoDue] = SOLO_PIENA[1]!
        const pezzi = corpoAttrezzoR4({ nome: 'shell', argomenti: '', risultato: { contenuto: comando('x'), stdout: `fuori ${uno}`, stderr: `errore ${due}` } }, 'en')
        const flussi = pezzi.filter((x) => x.tipo === 'flusso')
        expect(flussi).toHaveLength(2)
        expect(flussi[0]!.testo).toMatch(/^fuori .*\[redacted\]$/u)
        expect(flussi[1]!.testo).toMatch(/^errore .*\[redacted\]$/u)
        expect(JSON.stringify(pezzi)).not.toContain(segretoUno)
        expect(JSON.stringify(pezzi)).not.toContain(segretoDue)
    })

    it('SEGR-05 ogni riga della tabella: chi prende la PIENA e chi la PROSA', () => {
        const [, testo, segreto] = SOLO_PIENA[1]!
        const arg = (o: unknown) => JSON.stringify(o)
        const piena: [string, string][] = [
            ['shell', arg({ comando: 'env' })], ['prova', '{}'], ['process_output', arg({ outputId: 'a' })], ['workflow_output', arg({ id: 'a' })],
            ['leggi', arg({ percorso: '.env' })], ['leggi', arg({ percorso: 'C:\\Users\\x\\.aws\\credentials' })], ['leggi', arg({ percorso: '/home/x/.ssh/id_rsa' })],
            ['leggi', arg({ percorso: 'note/Secret-plan.txt' })], ['leggi', arg({ percorso: 'passwords.csv' })], ['leggi', arg({ percorso: 'credentials.yaml' })],
            ['leggi', ''], ['leggi', '{}'], ['leggi', '{"percorso": "src/a'], ['leggi', arg({ percorso: 12 })], ['leggi', arg({ percorso: '  ' })], ['leggi', 'null'], ['leggi', '[]'],
            ['scrivi', arg({ percorso: 'prod.env' })], ['file_edit', arg({ percorso: 'server.key' })], ['elenca', arg({ percorso: '.ssh' })], ['elenca', '{}'],
            ['cerca', arg({ testo: 'x', dentro: '.aws' })], ['cerca', arg({ testo: 'x', dentro: 7 })], ['cerca', '{"testo":'], ['cerca', arg({ nome: '.env' })],
            ['file_changes_undo', arg({ include: ['a.txt', '.env'] })], ['file_changes_undo', '{}'], ['library_read', arg({ id: 'f1' })], ['view_image', '{}'],
            ['remote_device_send_file', arg({ path: '.env' })], ['library_export', arg({ reference: 'prod.env' })],
            ['mcp__github__search', arg({ percorso: 'src/a.ts' })], ['', '{}'], ['toString', '{}'], ['constructor', '{}'], ['tool_call', arg({ name: 'x' })],
        ]
        for (const [nome, argomenti] of piena) expect(bloccoDi(nome, argomenti, testo).testo, `${nome} ${argomenti}`).not.toContain(segreto)
        const prosa: [string, string][] = [
            ['leggi', FILE_NORMALE], ['leggi', arg({ percorso: '.env.example' })], ['leggi', arg({ percorso: 'id_rsa.pub' })], ['scrivi', arg({ percorso: 'src/tokens.ts' })],
            ['file_edit', arg({ percorso: 'a/b.vue' })], ['elenca', arg({ percorso: 'src' })], ['cerca', arg({ testo: 'x' })], ['cerca', arg({ testo: 'x', dentro: 'src' })],
            ['web_search', arg({ query: 'x' })], ['naviga', arg({ url: 'https://x.example.invalid' })], ['view_image', arg({ url: 'https://x.example.invalid/a.png' })],
            ['view_image', arg({ path: 'a.png' })], ['notes_read', arg({ id: '1' })], ['file_changes_undo', arg({ include: ['a.txt'] })],
        ]
        for (const [nome, argomenti] of prosa) expect(bloccoDi(nome, argomenti, testo).testo, `${nome} ${argomenti}`).toBe(testo)
    })

    it('SEGR-06 il codice normale con token e secret resta leggibile nella PROSA', () => {
        const codice = [
            'const token = await leggiToken(secret)',
            'if (!token) throw new Error("missing token")',
            'MAX_TOKENS: 4096, // tokens per request',
            'const { password } = form.value',
            'export type Secret = { token: string; password?: string }',
            'headers.Authorization = `Bearer ${token}`',
            '<input type="password" name="password" autocomplete="current-password">',
        ].join('\n')
        expect(bloccoDi('leggi', FILE_NORMALE, codice).testo).toBe(codice)
        /* Limite dichiarato: la maschera del nucleo legge `nome: valore` anche dove è un tipo dentro una firma, o una costante. */
        for (const [riga, vista] of [
            ['function secret(token: string): boolean { return token.length > 0 }', `function secret(token: ${OSCURATO} boolean { return token.length > 0 }`],
            ["const SECRET_KEY='talos.archivio.chiave'", `const SECRET_KEY=${OSCURATO}`],
        ] as const) expect(bloccoDi('leggi', FILE_NORMALE, riga).testo).toBe(vista)
    })

    it('SEGR-07 un PEM che comincia alla riga 200 non si vede a metà, e il conto resta quello del testo vero', () => {
        const righe = Array.from({ length: 199 }, (_, i) => `riga ${i + 1}`)
        const pem = [...righe, PEM_APRE, ...CORPO_PEM, PEM_CHIUDE, 'fine']
        for (const [nome, argomenti] of [['shell', ''], ['leggi', FILE_NORMALE]] as const) {
            const contenuto = pem.join('\n')
            const b = bloccoDi(nome, argomenti, nome === 'shell' ? comando(contenuto) : contenuto)
            expect(b.testo).toBe([...righe, OSCURATO].join('\n'))
            expect(b.tagliato).toContain(String(pem.length - RIGHE_ESITO_R4))
            expect(b.tagliato).toContain(String(pem.length))
        }
    })

    it.each([
        ['righe pure', (r: string) => r],
        ['coi numeri di riga', (r: string, i: number) => `${String(i + 1).padStart(6)}\t${r}`],
        ['coi numeri di riga del nucleo', (r: string, i: number) => `${String(i + 1).padStart(6)}│ ${r}`],
        ['come li scrive grep', (r: string, i: number) => `chiavi/server.txt:${i + 1}:${r}`],
        ['rientrato', (r: string) => `    ${r}`],
    ] as const)('SEGR-08 un PEM che comincia prima del taglio e finisce molto dopo il margine è coperto: %s', (_nome, veste) => {
        const lungo = Array.from({ length: 1200 }, (_, i) => CORPO_PEM[i % 6]!)
        const testo = ['prima', PEM_APRE, ...lungo, PEM_CHIUDE, 'dopo'].map((r, i) => veste(r, i)).join('\n')
        for (const [nome, argomenti] of [['shell', ''], ['leggi', FILE_NORMALE]] as const) {
            const b = bloccoDi(nome, argomenti, nome === 'shell' ? comando(testo) : testo)
            expect(b.testo).toContain('prima')
            expect(b.testo).toContain(OSCURATO)
            expect(b.testo).not.toContain('MIIEvQ')
            expect(b.testo.split('\n').length).toBeLessThanOrEqual(3)
        }
    })

    it('SEGR-09 un PEM senza la riga END: corpo numerato o con gli a capo scritti coperto, il testo dopo resta', () => {
        const numerato = [PEM_APRE, ...CORPO_PEM].map((r, i) => `${i + 1}: ${r}`).join('\n') + '\n8: const prezzo = 12'
        const b = bloccoDi('leggi', FILE_NORMALE, numerato)
        expect(b.testo).not.toContain('MIIEvQ')
        expect(b.testo).toContain('8: const prezzo = 12')
        const scritti = p('{"private', '_key": "', PEM_APRE, '\\n', CORPO_PEM.join('\\n'), '\\n"}')
        expect(bloccoDi('leggi', FILE_NORMALE, scritti).testo).not.toContain('MIIEvQ')
    })

    it('SEGR-15 un PEM chiuso, lungo e scritto a pezzi di stringa in un sorgente, è coperto fino alla sua riga END', () => {
        const pezzi = Array.from({ length: 150 }, (_, i) => `  "${CORPO_PEM[i % 5]!.repeat(3).slice(0, 180)}" +`)
        const testo = [`const chiave = "${PEM_APRE}" +`, ...pezzi, `  "${PEM_CHIUDE}"`, 'const prezzo = 12'].join('\n')
        const b = bloccoDi('leggi', FILE_NORMALE, testo)
        expect(b.testo).toBe(`const chiave = "${OSCURATO}"\nconst prezzo = 12`)
    })

    it('SEGR-10 il solo titolo PEM dentro un codice non mangia le righe dopo', () => {
        const codice = `const APRE = '${PEM_APRE}'\nconst prezzo = 12\nreturn APRE`
        expect(bloccoDi('leggi', FILE_NORMALE, codice).testo).toContain('\nconst prezzo = 12\nreturn APRE')
        /* un corpo che il telefono non riconosce resta al nucleo, che qui copre le righe dopo */
        expect(bloccoDi('leggi', FILE_NORMALE, `${PEM_APRE}\nciao\nmamma`).testo).toBe(OSCURATO)
    })

    it('SEGR-11 una riga sola molto lunga: si ferma, lo dice, e un segreto a cavallo del punto resta coperto', () => {
        const [, testo, segreto] = PRESI_DA_TUTTE_E_DUE[0]!
        for (let prima = 119_960; prima <= 120_010; prima += 5) {
            const riga = `${'parole '.repeat(20_000).slice(0, prima - 1)} ${testo} ${'altre parole '.repeat(70_000)}`
            const b = bloccoDi('leggi', FILE_NORMALE, riga)
            expect(b.testo.length).toBeLessThan(121_000)
            expect(b.testo).not.toContain(segreto.slice(0, 4))
            expect(b.testo.endsWith('…')).toBe(true)
            expect(b.tagliato).toContain(riga.length.toLocaleString('en'))
        }
    })

    it('SEGR-12 un segreto nelle righe nascoste non cambia quelle che si vedono; 200 righe giuste non si tagliano', () => {
        const righe = Array.from({ length: 200 }, (_, i) => `riga ${i + 1}`)
        expect(bloccoDi('leggi', FILE_NORMALE, righe.join('\n'))).toEqual({ tipo: 'blocco', testo: righe.join('\n') })
        const b = bloccoDi('leggi', FILE_NORMALE, [...righe, SOLO_PIENA[0]![1], PRESI_DA_TUTTE_E_DUE[1]![1]].join('\n'))
        expect(b.testo).toBe(righe.join('\n'))
    })

    it('SEGR-13 solo a schermo: la chiamata che arriva resta com’era', () => {
        const [, testo] = SOLO_PIENA[1]!
        const chiamata = { nome: 'shell', argomenti: JSON.stringify({ comando: 'env' }), risultato: { contenuto: comando(testo), stdout: testo, stderr: testo } }
        const copia = structuredClone(chiamata)
        Object.freeze(chiamata.risultato)
        corpoAttrezzoR4(Object.freeze(chiamata), 'en')
        expect(chiamata).toEqual(copia)
    })

    it('SEGR-14 la frase del NO e la riga d’esito si leggono dal testo vero', () => {
        const [, testo, segreto] = SOLO_PIENA[1]!
        const pezzi = corpoAttrezzoR4({ nome: 'shell', argomenti: '', risultato: { contenuto: `exit 1 [sandbox: none (cmd.exe nativo)]\n${testo}` } }, 'en')
        expect(pezzi[0]).toEqual({ tipo: 'esito', riga: 'Failed · code 1 · on Windows, without isolation' })
        expect(JSON.stringify(pezzi)).not.toContain(segreto)
        const no = corpoAttrezzoR4({ nome: 'scrivi', argomenti: '', risultato: { contenuto: `REFUSED. Empty html: nothing was created. ${testo}` } }, 'en')
        expect(no[0]).toEqual({ tipo: 'no', frase: 'The HTML was empty: nothing was created.' })
    })
})
