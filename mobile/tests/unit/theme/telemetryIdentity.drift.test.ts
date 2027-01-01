import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseTalosMobileDesignTokens } from '@talos-mobile/design-tokens'
import bundled from '@/theme/telemetry.identity.json'

/**
 * ⭐ TEMA-HASH (owner 25/09/2026, «hash nel manifesto»; dossier `.claude/ricerche/2026-09-25-release-mobile-v0138-10x4.md`,
 * domanda 5).
 *
 * Prima questo test importava il tema dal desktop (`control-plane/resources/js/motion-v6/themeIdentity.ts`, fuori da
 * `mobile/`) e, dove il desktop mancava, saltava per intero — anche il controllo sul contratto mobile, che il desktop non
 * lo usa. Il pacchetto mobile si rilascia da solo e non legge file delle altre lane (regola dell'owner del 25/09).
 *
 * Ora la copia porta il suo hash in `upstream/desktop-theme-identity-manifest.json`, come i file portati dal desktop
 * (R3-13): cambiarla per sbaglio fa rosso; cambiarla apposta vuol dire riconciliarla col desktop e aggiornare il
 * manifesto. Il contratto mobile si controlla sempre.
 */

const MOBILE = resolve(__dirname, '..', '..', '..')

describe('TEMA-HASH: il tema «telemetry» del mobile', () => {
    it('TEMA-01: la copia coincide con quella riconciliata col desktop (hash nel manifesto)', () => {
        const manifesto = JSON.parse(readFileSync(join(MOBILE, 'upstream', 'desktop-theme-identity-manifest.json'), 'utf8'))
        expect(Object.keys(manifesto).sort()).toEqual(['desktop_reconciled_revision', 'desktop_source', 'mobile_path', 'reconciliation', 'schema_version', 'sha256'])
        expect(manifesto.schema_version).toBe(1)
        expect(manifesto.mobile_path).toBe('mobile/src/theme/telemetry.identity.json')
        const hash = createHash('sha256').update(readFileSync(join(MOBILE, 'src', 'theme', 'telemetry.identity.json'))).digest('hex')
        expect(hash, 'tema cambiato: riconcilialo col desktop e aggiorna il manifesto').toBe(manifesto.sha256)
    })

    it('TEMA-02: rispetta il contratto mobile, sempre (anche senza il desktop accanto)', () => {
        const parsed = parseTalosMobileDesignTokens(bundled)
        expect(parsed.id).toBe('telemetry')
        expect(parsed.assets.poster.path).toBe('/talos/backgrounds/telemetry-poster.webp')
        expect(parsed.schema_version).toBe(1)
    })
})

/*
 * ⭐ LANE-01 (owner 25/09/2026, «il pacchetto funziona da solo, non chiama file delle altre lane»): nessun sorgente,
 * script o test del mobile nomina in una stringa un percorso delle altre lane. I commenti che le citano restano: qui si
 * guardano solo le stringhe tra apici, cioè ciò che il codice può importare, leggere o eseguire.
 */
/*
 * ⛔ L'UNICA ECCEZIONE (owner 14/10/2026, «Eccezione stretta»): `scripts/kernel-r4/`. Copia server e kernel di r4 da un commit
 * fissato, come ha deciso l'owner l'11/10 («strada a, STESSO server e kernel del desktop r4»): nomina `harness-ui/src` e
 * `context-engine` perché li prende, non perché il pacchetto li chiami a runtime. LANE-01b tiene stretta l'eccezione.
 */
const ECCEZIONE_KERNEL_R4 = join('scripts', 'kernel-r4')

/*
 * ⛔ SECONDA ECCEZIONE, stretta e nominata (giudice v2710, strada A, 25/11/2026; riga 402 «una sola linea» e nucleo
 * centralizzato, owner 21/10/2026): il SOLO file `harness-ui/src/forme-di-segreto.mjs`, con cui le righe dell'attività del
 * Codice coprono i segreti come il PC (0.1.50 P5, fc9741cbb e 45f2d522a). Niente copia: il file è nel nucleo condiviso
 * (`harness-ui/scripts/cancello/nucleo-condiviso.json`, cartella `harness-ui/src`) e `scripts/guardia-nucleo-pc.mjs` lo
 * confronta per impronte col PC uscito prima di ogni uscita. Ogni altro percorso di harness-ui resta rosso (LANE-01c).
 */
const ALTRE_LANE = /['"](?:\.\.\/)*(?:control-plane|harness-ui\/src|context-engine|kadmos|AVM-harness-desktop)\//
/*
 * ⛔ TERZA ECCEZIONE, stretta e nominata (giudice v3238, telefono 0.1.52, sul modello di v2710; SCADE con la linea 0.1.53, quando
 * il telefono passa al nucleo 0.2.6): il SOLO file `harness-ui/src/modelli-ritirati.mjs`, la tabella dei modelli ritirati che il
 * telefono legge come il PC dalla 0.2.6 (`src/lib/chat/ritiri.ts` e `openAiCompatibleAdapter.ts`, nel pezzo a richiesta). Niente
 * copia: i suoi byte sono fissati da GN-09 (`scripts/guardia-nucleo-pc.test.mjs`) e dalla riga 0152 di `nucleo-eccezioni.json`,
 * che scade con lei. Ogni altro file di harness-ui/src, e lo stesso nome da un'altra cartella, resta rosso.
 */
/*
 * ⛔ QUARTA ECCEZIONE, stretta e nominata (telefono 0.1.54, owner 10/12/2026 «il modello del telefono riceve ciò che riceve il
 * PC»; sul modello di v2710): il SOLO file `harness-ui/src/memorie-nel-prompt.mjs`, il blocco delle memorie del PC, letto a
 * richiesta da `src/lib/chat/memoryContext.ts`. Niente copia: sta nel nucleo condiviso come forme-di-segreto e la guardia lo
 * confronta per impronte. Ogni altro file di harness-ui/src resta rosso (LANE-01d).
 */
/*
 * ⛔ QUINTA ECCEZIONE, stretta e nominata (telefono 0.1.54, stesso ordine dell'owner): i SOLI due file di testo del kernel che
 * fanno il prompt della Chat come sul PC, `harness-ui/src/kernel/istruzioni-di-lavoro.mjs` e
 * `harness-ui/src/kernel/strumenti-da-soli.mjs`, letti a richiesta da `src/lib/chat/istruzioniDelPc.ts`. Nessuno dei due importa
 * niente (il nucleo intero tira dentro node:crypto); r4 copia l'intera cartella harness-ui/src, quindi sul telefono ci sono già.
 * Ogni altro file del kernel resta rosso (LANE-01e).
 * ⛔ SESTA ECCEZIONE (riga 160, «Foto delle pagine web», 10/12/2026): le due parti PURE delle foto del web del PC,
 * `harness-ui/src/kernel/immagini-della-pagina.mjs` (quali immagini di una pagina) e `harness-ui/src/kernel/immagine-da-guardare.mjs`
 * (il tipo vero dai byte, i tetti dei pixel e del lato), lette a richiesta da `src/lib/search/fotoDellaPagina.ts` e
 * `src/services/webSearchRuntime.ts`. Nessuna delle due importa niente; regole in un posto solo, come vuole l'owner. LANE-01f.
 *   Con loro (giudice 10/12/2026, stessa riga 160) la terza parte pura: `harness-ui/src/kernel/chiavi-negli-indirizzi.mjs` (un
 *   indirizzo con il valore di una chiave della persona non si scarica), letta a richiesta da `chiaviNegliIndirizzi.ts` (foto,
 *   testo di `naviga`, `web_search`, ricerca approfondita, schede delle fonti); non importa niente.
 */
/*
 * ⛔ SETTIMA ECCEZIONE, stretta e nominata (riga 18 del registro, nata per il telefono 0.1.53 il 09/12/2026, portata nella 0.1.55; piano del giudice
 * `STATO-RIGHE-0153-2026-12-08.md`, riga 18: «modulo protezioni del PC preso dal nucleo e non copiato»): il SOLO file
 * `harness-ui/src/computer-use/protezioni.mjs`, con cui il pilota dello schermo si ferma prima di password, pagamenti,
 * cancellazioni e invii come il computer use del PC. Stesse condizioni della seconda: modulo puro senza import, nel nucleo
 * condiviso e confrontato per impronte col PC uscito. Ogni altro file di `computer-use/` resta rosso (LANE-01g).
 * Una sola riga di import è ammessa dal 22/12/2026 (giudice): la regola «formattare un disco» sta in un modulo accanto, per il
 * tetto di taglia. LANE-01g accetta quella riga esatta, una volta, e pretende che `formatta-disco.mjs` non importi niente.
 */
const FILE_CONDIVISO = /(['"])(?:\.\.\/)+harness-ui\/src\/(?:forme-di-segreto|modelli-ritirati|memorie-nel-prompt|kernel\/istruzioni-di-lavoro|kernel\/strumenti-da-soli|kernel\/immagini-della-pagina|kernel\/immagine-da-guardare|kernel\/chiavi-negli-indirizzi|computer-use\/protezioni)\.mjs\1/g
/*
 * ⛔ ECCEZIONI NOMINATE UNA PER UNA (giudice, 20/12/2026, nucleo 0.2.9 sul telefono: «sì all'eccezione nominata, riga per riga (file più
 * motivo), mai un carattere jolly né una cartella intera»). A differenza di quelle sopra, ognuna vale solo da UN file del telefono, per UN
 * percorso del PC scritto così com'è, e per quante righe dice `righe`: se la riga sparisce o ne nasce un'altra, LANE-01h è rossa.
 * I percorsi sono composti con `UI` perché la scansione legge anche questo file (come già in LANE-01c..g).
 */
const UI = ['harness-ui', 'src'].join('/')
const ECCEZIONI_NOMINATE: readonly { file: string; percorso: string; righe: number; motivo: string }[] = [
    {
        file: 'src/lib/chat/finestraOllama.ts', percorso: `../../../../${UI}/finestra-motori-esterni.mjs`, righe: 1,
        motivo: 'la finestra vera di un modello di Ollama si legge col modulo del PC, nessuna seconda copia (giudice, 20/12/2026): modulo puro senza import, caricato solo con Ollama',
    },
    {
        file: 'src/composables/useTalosMobileDictation.ts', percorso: `../../../${UI}/dettatura/numeri-dettati-it.mjs`, righe: 2,
        motivo: 'i numeri detti a voce si leggono con le stesse regole del PC: modulo puro del nucleo condiviso, nato per telefono e PC; una riga è il solo tipo, una lo carica alla prima dettatura',
    },
    {
        file: 'tests/unit/composables/useTalosMobileDictation.test.ts', percorso: `../../../../${UI}/dettatura/numeri-dettati-it.mjs`, righe: 1,
        motivo: 'la prova fa fallire il caricamento di quello stesso modulo e controlla che la dettatura resti intera',
    },
    {
        file: 'tests/unit/harness/m8-uscitaSalvataR4.test.ts', percorso: `../../../../${UI}/kernel/uscita-su-file.mjs`, righe: 1,
        motivo: 'legge dal nucleo la forma dell’avviso di uscita salvata e la confronta con quella che il telefono riconosce',
    },
    {
        file: 'tests/unit/persistence/m8-backupUscite.test.ts', percorso: `../${UI}/session-store.mjs`, righe: 1,
        motivo: 'controlla che la cartella delle uscite fuori dal backup sia quella che il nucleo usa davvero',
    },
    {
        file: 'scripts/guardia-nucleo-pc.test.mjs', percorso: `${UI}/provider-registry.mjs`, righe: 1,
        motivo: 'GN-09 mette i byte vecchi di quel file in un deposito git finto e controlla che la guardia del nucleo si fermi',
    },
    {
        file: 'tests/unit/harness/percorsoSegretoR4.test.ts', percorso: `../../../../${UI}/path-policy.mjs`, righe: 1,
        motivo: 'tiene l’elenco dei file segreti del telefono uguale a quello del nucleo',
    },
    {
        file: 'tests/unit/harness/fraseDellaCartaR4.test.ts', percorso: `../../../../${UI}/kernel/frasi-della-carta.mjs`, righe: 1,
        motivo: 'controlla che la carta del permesso dica sul telefono le stesse frasi del PC, tipo per tipo',
    },
    {
        file: 'tests/unit/harness/fraseDellaCartaR4.test.ts', percorso: `../../../../${UI}/kernel/azione-della-carta.mjs`, righe: 1,
        motivo: 'prende dal nucleo l’elenco delle carte: una nuova senza frase sul telefono fa rossa la prova',
    },
]
/** `file` è il percorso dentro `mobile/`: senza, nessuna eccezione nominata vale. */
export const nominaAltreLane = (riga: string, file = ''): boolean => {
    const qui = file.replaceAll('\\', '/')
    let testo = riga.replace(FILE_CONDIVISO, "''")
    for (const e of ECCEZIONI_NOMINATE) {
        if (e.file !== qui) continue
        testo = testo.replaceAll(`'${e.percorso}'`, "''")
    }
    return ALTRE_LANE.test(testo)
}
const eCommento = (riga: string): boolean => /^\s*(?:\/\/|\*|\/\*)/u.test(riga)
/** Un modulo che si porta dietro altri moduli: `import` statico o dinamico, `require`, o un ri-esporto `export … from`. */
const moduloConDipendenze = (testo: string): boolean =>
    /(?<![\p{L}\p{N}_$.])import(?:\s*[{*'"`(]|\s+[\p{L}_$][\p{L}\p{N}_$]*\s*(?:,|from(?![\p{L}\p{N}_$])))/u.test(testo)
    || /(?<![\p{L}\p{N}_$.])export\s*(?:\*|\{[^}]*\})\s*from(?![\p{L}\p{N}_$])/u.test(testo)
    || /(?<![\p{L}\p{N}_$.])require\s*\(/u.test(testo)

describe('LANE-01: il mobile non legge file delle altre lane', () => {
    it('LANE-01: nessuna stringa in src/, scripts/, tests/ punta a control-plane, harness-ui, context-engine o alla CLI', () => {
        const trovati: string[] = []
        const visita = (cartella: string) => {
            for (const voce of readdirSync(cartella)) {
                if (voce === 'node_modules' || voce === 'dist') continue
                const percorso = join(cartella, voce)
                if (percorso === join(MOBILE, ECCEZIONE_KERNEL_R4)) continue
                if (statSync(percorso).isDirectory()) visita(percorso)
                else if (/\.(ts|mts|mjs|cjs|js|vue)$/.test(voce)) {
                    const file = percorso.slice(MOBILE.length + 1)
                    readFileSync(percorso, 'utf8').split('\n').forEach((riga, indice) => {
                        if (eCommento(riga)) return
                        if (nominaAltreLane(riga, file)) trovati.push(`${file}:${indice + 1}`)
                    })
                }
            }
        }
        for (const radice of ['src', 'scripts', 'tests']) visita(join(MOBILE, radice))
        expect(trovati).toEqual([])
    })

    it('LANE-01b: l’eccezione di scripts/kernel-r4 resta stretta: l’app non la importa, e r4 si legge solo da git a un commit', () => {
        const visitaSrc = (cartella: string): string[] => readdirSync(cartella).flatMap((voce) => {
            const percorso = join(cartella, voce)
            if (statSync(percorso).isDirectory()) return visitaSrc(percorso)
            return /\.(ts|mts|mjs|js|vue)$/.test(voce) && readFileSync(percorso, 'utf8').includes('kernel-r4/') ? [percorso.slice(MOBILE.length + 1)] : []
        })
        expect(visitaSrc(join(MOBILE, 'src'))).toEqual([])
        const cartella = join(MOBILE, ECCEZIONE_KERNEL_R4)
        // owner 15/10/2026 («Allargala ai 2 file»): i testi del server di r4 (K3-C3a2) entrano con lo stesso vincolo, da git a un commit
        expect(readdirSync(cartella).sort()).toEqual([
            'copia-r4.mjs', 'copia-r4.test.mjs', 'prepara-pacchetto-r4.mjs', 'prepara-pacchetto-r4.test.mjs',
            'testi-server-r4.mjs', 'testi-server-r4.test.mjs',
        ])
        const testi = readFileSync(join(cartella, 'testi-server-r4.mjs'), 'utf8')
        expect(testi).toContain("'rev-parse', '--verify'")
        expect(testi).toContain("'show', `${completo}:${percorso}`")
        expect(testi).not.toMatch(/readFileSync|AVM-harness-desktop/)
        const copia = readFileSync(join(cartella, 'copia-r4.mjs'), 'utf8')
        expect(copia).toContain("'ls-tree'")
        expect(copia).toContain("'cat-file', '--batch'")
        expect(copia).not.toMatch(/readFileSync\(\s*join\(\s*radiceR4/)
        // il pacchetto lavora sulla COPIA, mai su un checkout delle altre lane
        expect(readFileSync(join(cartella, 'prepara-pacchetto-r4.mjs'), 'utf8')).not.toMatch(/AVM-harness-desktop|radiceR4/)
    })

    it('LANE-01c: l’eccezione di forme-di-segreto.mjs vale per quel solo file, e il file è nel nucleo confrontato dalla guardia', () => {
        // i percorsi si compongono qui, così questo file non nomina in una stringa le altre lane (LANE-01 lo legge)
        const su = '../../../../../'
        const ui = ['harness-ui', 'src'].join('/')
        const ce = ['context-engine', 'src'].join('/')
        expect(nominaAltreLane(`import { oscuraPerStruttura } from '${su}${ui}/forme-di-segreto.mjs'`)).toBe(false)
        // ogni altro file di harness-ui, anche accanto a quello ammesso o con un nome che lo contiene, resta rosso
        for (const riga of [
            `import { x } from '${su}${ui}/session-store.mjs'`,
            `import { a } from '${su}${ui}/forme-di-segreto.mjs'; import { b } from '${su}${ui}/path-policy.mjs'`,
            `import { y } from '${su}${ui}/forme-di-segreto.mjs.bak'`,
            `import { z } from '${su}${ui}/altre/forme-di-segreto.mjs'`,
            `import { w } from '${su}${ce}/forme-di-segreto.mjs'`,
        ]) expect(nominaAltreLane(riga), riga).toBe(true)
        const nucleo = JSON.parse(readFileSync(join(MOBILE, '..', 'harness-ui', 'scripts', 'cancello', 'nucleo-condiviso.json'), 'utf8'))
        expect(nucleo.cartelle).toContain('harness-ui/src')
        expect(readFileSync(join(MOBILE, 'scripts', 'guardia-nucleo-pc.mjs'), 'utf8')).toContain('impronte-nucleo.mjs')
    })
    it('LANE-01d: l’eccezione di memorie-nel-prompt.mjs vale per quel solo file, e minacce-nel-testo.mjs no', () => {
        const su = '../../../../'
        const ui = ['harness-ui', 'src'].join('/')
        expect(nominaAltreLane(`const m = await import('${su}${ui}/memorie-nel-prompt.mjs')`)).toBe(false)
        for (const riga of [
            `import { minacceNelTesto } from '${su}${ui}/minacce-nel-testo.mjs'`,
            `import { x } from '${su}${ui}/kernel/memorie-nel-prompt.mjs'`,
            `import { y } from '${su}${ui}/memorie-nel-prompt.mjs.bak'`,
        ]) expect(nominaAltreLane(riga), riga).toBe(true)
    })

    it('LANE-01e: i due testi del PC nel prompt della Chat (kernel/istruzioni-di-lavoro, kernel/strumenti-da-soli) e nient altro del kernel', () => {
        const su = '../../../../'
        const ui = ['harness-ui', 'src'].join('/')
        for (const nome of ['istruzioni-di-lavoro', 'strumenti-da-soli']) {
            expect(nominaAltreLane(`import('${su}${ui}/kernel/${nome}.mjs')`), nome).toBe(false)
        }
        for (const riga of [
            `import { x } from '${su}${ui}/kernel/talosHarness.mjs'`,
            `import { x } from '${su}${ui}/kernel/confine-dati.mjs'`,
            `import { x } from '${su}${ui}/istruzioni-di-lavoro.mjs'`,
            `import { x } from '${su}${ui}/kernel/strumenti-da-soli.mjs.bak'`,
        ]) expect(nominaAltreLane(riga), riga).toBe(true)
    })

    it('LANE-01f: le tre parti pure delle foto del web (kernel/immagini-della-pagina, kernel/immagine-da-guardare, kernel/chiavi-negli-indirizzi) e nient altro', () => {
        const su = '../../../../'
        const ui = ['harness-ui', 'src'].join('/')
        for (const nome of ['immagini-della-pagina', 'immagine-da-guardare', 'chiavi-negli-indirizzi']) {
            expect(nominaAltreLane(`import('${su}${ui}/kernel/${nome}.mjs')`), nome).toBe(false)
            expect(readFileSync(join(MOBILE, '..', ui, 'kernel', `${nome}.mjs`), 'utf8'), nome).not.toMatch(/^\s*import\s/mu)
        }
        for (const riga of [
            `import { x } from '${su}${ui}/kernel/immagini-della-pagina.mjs.bak'`,
            `import { x } from '${su}${ui}/immagine-da-guardare.mjs'`,
            `import { x } from '${su}${ui}/guarda-immagine-ospite.mjs'`,
            `import { x } from '${su}${ui}/chiavi-negli-indirizzi.mjs'`,
        ]) expect(nominaAltreLane(riga), riga).toBe(true)
    })

    it('LANE-01g: l’eccezione di computer-use/protezioni.mjs vale per quel solo file, ed è un modulo puro', () => {
        const su = '../../../../'
        const cu = ['harness-ui', 'src', 'computer-use'].join('/')
        expect(nominaAltreLane(`} from '${su}${cu}/protezioni.mjs'`)).toBe(false)
        for (const riga of [
            `import { c } from '${su}${cu}/ciclo.mjs'`,
            `import { a } from '${su}${cu}/protezioni.mjs'; import { b } from '${su}${cu}/attrezzo.mjs'`,
            `import { y } from '${su}${cu}/protezioni.mjs.bak'`,
            `import { z } from '${su}${cu}/altre/protezioni.mjs'`,
            `import { w } from '${su}${['harness-ui', 'src'].join('/')}/protezioni.mjs'`,
        ]) expect(nominaAltreLane(riga), riga).toBe(true)
        // modulo PURO: un solo import, quella riga esatta verso un modulo che a sua volta non importa niente, così il telefono non
        // si porta dietro altro del PC
        const leggi = (nome: string) => readFileSync(join(MOBILE, '..', 'harness-ui', 'src', 'computer-use', nome), 'utf8')
        const RIGA_AMMESSA = "import { chiedeDiFormattareUnDisco } from './formatta-disco.mjs'; // riga 290: formattare un disco cancella tutto (modulo PURO accanto)"
        const righe = leggi('protezioni.mjs').split(/\r?\n/u)
        expect(righe.filter((riga) => riga === RIGA_AMMESSA)).toHaveLength(1)
        expect(moduloConDipendenze(righe.filter((riga) => riga !== RIGA_AMMESSA).join('\n'))).toBe(false)
        expect(moduloConDipendenze(leggi('formatta-disco.mjs'))).toBe(false)
        // cura del revisore (punto 9): anche senza spazi e anche il ri-esporto, che si porta dietro il modulo come un import
        for (const riga of [
            "import { a } from './ciclo.mjs'", "import{a}from'./ciclo.mjs'", "import*as c from'./ciclo.mjs'", "import'./ciclo.mjs'",
            "import a from './ciclo.mjs'", "export { a } from './ciclo.mjs'", "export{a}from'./ciclo.mjs'", "export * from './ciclo.mjs'",
            "export*from'./ciclo.mjs'", "const x = 1; import('./ciclo.mjs')", "require('./ciclo.mjs')",
        ]) expect(moduloConDipendenze(riga), riga).toBe(true)
        // le parole che contengono «import» o «export» non contano
        expect(moduloConDipendenze('const importo = 1; export const esporto = importo; export { importo }')).toBe(false)
    })

    it('LANE-01h: ogni eccezione nominata vale per un solo file del telefono, un solo percorso del PC e le righe contate', () => {
        expect(ECCEZIONI_NOMINATE).toHaveLength(9)
        expect(new Set(ECCEZIONI_NOMINATE.map((e) => `${e.file} ${e.percorso}`)).size).toBe(ECCEZIONI_NOMINATE.length)
        for (const e of ECCEZIONI_NOMINATE) {
            const riga = `const x = '${e.percorso}'`
            expect(nominaAltreLane(riga, e.file), e.file).toBe(false)
            expect(nominaAltreLane(riga, e.file.replaceAll('/', '\\')), `${e.file} su Windows`).toBe(false)
            // un altro percorso dallo stesso file
            const nome = e.percorso.slice(e.percorso.lastIndexOf('/') + 1)
            for (const altro of [
                e.percorso.replace(nome, 'altro.mjs'), e.percorso.replace(nome, `sotto/${nome}`), `${e.percorso}.bak`, `../${e.percorso}`,
                e.percorso.replace(nome, ''), e.percorso.replace(nome, '*.mjs'),
            ]) expect(nominaAltreLane(`const x = '${altro}'`, e.file), `${e.file} ${altro}`).toBe(true)
            // due percorsi sulla stessa riga, uno solo ammesso
            expect(nominaAltreLane(`${riga}; import('${e.percorso.replace(nome, 'altro.mjs')}')`, e.file), e.file).toBe(true)
            // lo stesso percorso da un altro file, dal vicino col nome simile, o senza dire da dove
            for (const altro of ['src/App.vue', `${e.file}.bak`, `altro/${e.file}`, '', ...ECCEZIONI_NOMINATE.filter((a) => a.file !== e.file && a.percorso !== e.percorso).map((a) => a.file)]) {
                expect(nominaAltreLane(riga, altro), `${altro} ${e.percorso}`).toBe(true)
            }
            // niente jolly né cartelle, un motivo scritto, e le righe vere sono quelle contate: un'eccezione scaduta si toglie
            expect(e.percorso, e.file).toMatch(/^[\w./-]+\/[\w-]+\.mjs$/u)
            expect(e.motivo.length, e.file).toBeGreaterThan(40)
            const righe = readFileSync(join(MOBILE, e.file), 'utf8').split('\n').filter((r) => !eCommento(r) && r.includes(`'${e.percorso}'`))
            expect(righe, e.file).toHaveLength(e.righe)
        }
        // il solo modulo del PC che finisce nell'app tra questi: puro, così il telefono non si porta dietro altro
        expect(moduloConDipendenze(readFileSync(join(MOBILE, '..', UI, 'dettatura', 'numeri-dettati-it.mjs'), 'utf8'))).toBe(false)
    })
})
