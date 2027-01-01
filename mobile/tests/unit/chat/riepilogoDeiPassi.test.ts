import { describe, expect, it } from 'vitest'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import type { TalosAttrezzoDelGiro, TalosVoceDelBlocco } from '@/lib/chat/sequenzaDelTurno'
import {
    talosDettaglioDelPasso,
    talosDiffDiUnaSostituzione,
    talosDurataDelPasso,
    talosFiltriDelRiepilogo,
    talosFraseDellaPillola,
    talosPassiDelRiepilogo,
    talosPianiApprovati,
    talosPassoNelFiltro,
    talosPrimeRighe,
    talosTitoloDelPasso,
    talosUltimeRighe,
} from '@/lib/chat/riepilogoDeiPassi'

/*
 * ⭐ «Riepilogo dei passi» (owner 08/12/2026 13:06, riga 300): bozzetto `Downloads/TALOS/bozzetti/TELEFONO-RIEPILOGO-PASSI-0812.html`,
 * decisione `giudice/DECISIONE-OWNER-2026-12-08-1306-RIEPILOGO-PASSI-TELEFONO.md`. The words are the bozzetto's, in Italian.
 */
const it_ = TALOS_IT_MESSAGES as unknown as Record<string, Record<string, string>>
const t = (chiave: string, valori: Record<string, unknown> = {}) => {
    const [gruppo, voce] = chiave.split('.') as [string, string]
    const testo = it_[gruppo]?.[voce] ?? chiave
    return testo.replace(/\{(\w+)\}/g, (tutto, nome: string) => (nome in valori ? String(valori[nome]) : tutto))
}
const nessunaParola = () => undefined

const attrezzo = (a: TalosAttrezzoDelGiro, inCorso = false): TalosVoceDelBlocco => ({ tipo: 'attrezzo', riga: { attrezzo: a, inCorso } })
const pensiero = (testo: string): TalosVoceDelBlocco => ({ tipo: 'ragionamento', testo })

/** The chat of screen 2: what the chat keeps of a call is its name, its detail (query or site) and how it went. */
const CHAT: TalosVoceDelBlocco[] = [
    attrezzo({ name: 'web_search', detail: 'Allwinner V831 FEL mode SPI NOR dump' }),
    pensiero('Trovato un progetto di reverse engineering per la tua chiavetta\nPoi controllo le release.'),
    attrezzo({ name: 'web_read', detail: 'github.com' }),
    attrezzo({ name: 'web_read', detail: 'medium.com', esito: 'errore' }),
    attrezzo({ name: 'web_read', detail: 'github.com' }),
    attrezzo({ name: 'web_search', detail: 'android auto dongle firmware v851s aa-proxy' }),
]

describe('riepilogo dei passi: i passi del turno', () => {
    it('RP-01 chat: ogni passo nell’ordine, coi titoli del bozzetto, il pensiero fra due chiamate e il non riuscito', () => {
        const passi = talosPassiDelRiepilogo(CHAT)
        expect(passi.map((passo) => talosTitoloDelPasso(passo, t))).toEqual([
            'Cercato sul web',
            'Trovato un progetto di reverse engineering per la tua chiavetta',
            'Letto github.com',
            'Non riuscito: medium.com',
            'Letto github.com',
            'Cercato sul web',
        ])
        expect(passi.map((passo) => passo.specie)).toEqual(['web', 'pensiero', 'web', 'web', 'web', 'web'])
        expect(passi.map((passo) => passo.nonRiuscito)).toEqual([false, false, false, true, false, false])
        expect(talosDettaglioDelPasso(passi[0]!)).toBe('Allwinner V831 FEL mode SPI NOR dump')
        // the chat keeps only the site of a page: no address to open
        expect(passi[2]!.link).toEqual({ url: null, sito: 'github.com', resto: null })
        // a search is a query, not a site: no page row for it
        expect(passi[0]!.link).toBeUndefined()
    })

    it('RP-02 i filtri: «Tutti» sempre, gli altri solo se mostrano qualcosa, nell’ordine Web, File, Comandi, Non riusciti', () => {
        const passi = talosPassiDelRiepilogo(CHAT)
        expect(talosFiltriDelRiepilogo(passi)).toEqual([
            { filtro: 'tutti', quanti: 6 }, { filtro: 'web', quanti: 5 }, { filtro: 'non-riusciti', quanti: 1 },
        ])
        expect(passi.filter((passo) => talosPassoNelFiltro(passo, 'non-riusciti')).map((passo) => passo.dettaglio)).toEqual(['medium.com'])
        expect(passi.filter((passo) => talosPassoNelFiltro(passo, 'tutti'))).toHaveLength(6)
        expect(talosFiltriDelRiepilogo([])).toEqual([{ filtro: 'tutti', quanti: 0 }])
    })

    it('RP-03 la pillola: l’ultimo passo in grassetto e il resto del lavoro («Cercato sul web e letto 2 pagine»); dal vivo il passo in corso', () => {
        const fatta = talosFraseDellaPillola(talosPassiDelRiepilogo(CHAT), t, nessunaParola)
        expect(fatta.forte).toBe('Cercato sul web')
        // the failed read is not «read»
        expect(fatta.resto).toBe(' e letto 2 pagine')
        const viva = talosFraseDellaPillola(talosPassiDelRiepilogo([
            attrezzo({ name: 'web_search', detail: 'aa-proxy' }),
            attrezzo({ name: 'web_read', detail: 'github.com' }, true),
        ]), t, nessunaParola)
        expect(viva).toMatchObject({ forte: 'Leggendo github.com…', resto: '' })
        expect(viva.passo?.inCorso).toBe(true)
        const tre = talosFraseDellaPillola(talosPassiDelRiepilogo([
            attrezzo({ name: 'web_read', detail: 'a.it' }),
            attrezzo({ name: 'shell', detail: 'ls', argomenti: '{"comando":"ls"}' }),
            attrezzo({ name: 'shell', detail: 'pwd', argomenti: '{"comando":"pwd"}' }),
            attrezzo({ name: 'scrivi', detail: 'a.md', argomenti: '{"percorso":"a.md","contenuto":"x"}' }),
        ]), t, nessunaParola)
        expect(tre.forte).toBe('Creato un file')
        expect(tre.resto).toBe(', letto una pagina ed eseguito 2 comandi')
        expect(talosFraseDellaPillola([], t, nessunaParola)).toEqual({ forte: '', resto: '', passo: null, falliti: 0 })
        // la pagina non riuscita (medium.com): fuori dalle parole, ma il triangolo la conta (terza prova sul Pad)
        expect(fatta.falliti).toBe(1)
    })
})

describe('riepilogo dei passi: la «e» della pillola (giudice v3336)', () => {
    const comandi = (n: number) => Array.from({ length: n }, (_, indice) => attrezzo({ name: 'shell', detail: `c${indice}`, argomenti: `{"comando":"c${indice}"}` }))
    const ricerca = attrezzo({ name: 'web_search', detail: 'aa-proxy' })
    const scritto = attrezzo({ name: 'scrivi', detail: 'a.md', argomenti: '{"percorso":"a.md","contenuto":"x"}' })

    it('RP-14 davanti a vocale la pillola dice «ed»: «Cercato sul web ed eseguito un comando», «ed eseguiti»; davanti a consonante resta «e»', () => {
        expect(talosFraseDellaPillola(talosPassiDelRiepilogo([...comandi(1), ricerca]), t, nessunaParola))
            .toMatchObject({ forte: 'Cercato sul web', resto: ' ed eseguito un comando' })
        expect(talosFraseDellaPillola(talosPassiDelRiepilogo([...comandi(3), ricerca]), t, nessunaParola).resto).toBe(' ed eseguito 3 comandi')
        expect(talosFraseDellaPillola(talosPassiDelRiepilogo([attrezzo({ name: 'web_read', detail: 'a.it' }), ...comandi(2), scritto]), t, nessunaParola).resto)
            .toBe(', letto una pagina ed eseguito 2 comandi')
        // consonant: «e» stays
        expect(talosFraseDellaPillola(talosPassiDelRiepilogo([attrezzo({ name: 'web_read', detail: 'a.it' }), ricerca]), t, nessunaParola).resto).toBe(' e letto una pagina')
        expect(talosFraseDellaPillola(talosPassiDelRiepilogo([scritto, ...comandi(1)]), t, nessunaParola).resto).toBe(' e cambiato un file')
    })

    it('RP-15 in inglese «and» resta «and» anche davanti a vocale', () => {
        const en_ = TALOS_EN_MESSAGES as unknown as Record<string, Record<string, string>>
        const tEn = (chiave: string, valori: Record<string, unknown> = {}) => {
            const [gruppo, voce] = chiave.split('.') as [string, string]
            return (en_[gruppo]?.[voce] ?? chiave).replace(/\{(\w+)\}/g, (tutto, nome: string) => (nome in valori ? String(valori[nome]) : tutto))
        }
        expect(talosFraseDellaPillola(talosPassiDelRiepilogo([...comandi(1), ricerca]), tEn, nessunaParola))
            .toMatchObject({ forte: 'Searched the web', resto: ' and ran a command' })
    })

    it('RP-16 terza prova sul Pad: ogni tipo del foglio ha le sue parole, il comando fallito è contato, il triangolo conta i falliti', () => {
        const passi = talosPassiDelRiepilogo([
            attrezzo({ name: 'elenca', detail: null }),
            attrezzo({ name: 'shell', detail: 'x', argomenti: '{"comando":"comandoinesistente456"}', esito: 'errore' }),
            ...comandi(1),
            scritto,
            attrezzo({ name: 'leggi', detail: 'a.md' }),
            attrezzo({ name: 'cerca', detail: 'todo' }),
            attrezzo({ name: 'leggi', detail: 'a.md' }),
        ])
        expect(talosFraseDellaPillola(passi, t, nessunaParola)).toMatchObject({ forte: 'Letto 2 file', resto: ', cercato nei file, elencato una cartella, cambiato un file ed eseguito 2 comandi', falliti: 1 })
        // l’ultimo passo da solo nel suo tipo: resta il suo titolo
        expect(talosFraseDellaPillola(passi.slice(0, 5), t, nessunaParola)).toMatchObject({ forte: 'Letto un file', resto: ', elencato una cartella, cambiato un file ed eseguito 2 comandi', falliti: 1 })
        // l’ultimo fallito dice già «Non riuscito»: il triangolo solo per gli altri
        const pagina = talosPassiDelRiepilogo([attrezzo({ name: 'web_read', detail: 'a.it', esito: 'errore' })])
        expect(talosFraseDellaPillola(pagina, t, nessunaParola).falliti).toBe(0)
        // un comando fallito come ultimo: il titolo non lo dice, il triangolo sì
        expect(talosFraseDellaPillola(passi.slice(0, 2), t, nessunaParola)).toMatchObject({ forte: 'Eseguito un comando', resto: ' ed elencato una cartella', falliti: 1 })
    })
})

describe('riepilogo dei passi: il Codice', () => {
    const contenuto = ['# Piano: firmware open source', '', '## Contesto', '- Obiettivo: sostituire il firmware', '- SoC Allwinner V831, flash 16 MB', '- UART: serve un adattatore', 'fine'].join('\n')

    it('RP-04 un file creato: +righe dal contenuto scritto, le righe numerate per l’anteprima', () => {
        const [passo] = talosPassiDelRiepilogo([attrezzo({
            name: 'scrivi', detail: 'docs/piano-firmware.md',
            argomenti: JSON.stringify({ percorso: 'docs/piano-firmware.md', contenuto: `${contenuto}\n` }),
            risultato: { contenuto: 'written: docs/piano-firmware.md' },
        })])
        expect(talosTitoloDelPasso(passo!, t)).toBe('Creato un file')
        expect(passo!.file).toMatchObject({ percorso: 'docs/piano-firmware.md', creato: true, aggiunte: 7, tolte: 0 })
        expect(passo!.file!.diff.slice(0, 3)).toEqual([
            { segno: '+', numero: 1, testo: '# Piano: firmware open source' },
            { segno: '+', numero: 2, testo: '' },
            { segno: '+', numero: 3, testo: '## Contesto' },
        ])
        expect(talosDettaglioDelPasso(passo!)).toBe('docs/piano-firmware.md')
    })

    it('RP-05 un file riscritto o accodato è «Modificato», senza −N inventati; una modifica conta +1 −1 dalle righe che cambiano', () => {
        const [riscritto, accodato, modificato] = talosPassiDelRiepilogo([
            attrezzo({ name: 'scrivi', detail: 'a.md', argomenti: '{"percorso":"a.md","contenuto":"uno\\ndue"}', risultato: { contenuto: 'written: a.md (replaced an existing file of 12 bytes)' } }),
            attrezzo({ name: 'scrivi', detail: 'a.md', argomenti: '{"percorso":"a.md","contenuto":"tre","mode":"append"}' }),
            attrezzo({
                name: 'file_edit', detail: 'docs/piano-firmware.md',
                argomenti: JSON.stringify({ percorso: 'docs/piano-firmware.md', old_string: '## Contesto\n- UART: serve un adattatore\nfine', new_string: '## Contesto\n- UART: serve un adattatore USB\nfine' }),
                risultato: { contenuto: 'edited: docs/piano-firmware.md (1 occurrence replaced; the file is now 300 bytes). The rest of the file is untouched.' },
            }),
        ])
        expect(talosTitoloDelPasso(riscritto!, t)).toBe('Modificato un file')
        expect(riscritto!.file).toMatchObject({ creato: false, aggiunte: 2, tolte: null })
        expect(accodato!.file).toMatchObject({ creato: false, aggiunte: 1, tolte: null })
        expect(accodato!.file!.diff).toEqual([{ segno: '+', numero: null, testo: 'tre' }])
        expect(talosTitoloDelPasso(modificato!, t)).toBe('Modificato un file')
        expect(modificato!.file).toMatchObject({ aggiunte: 1, tolte: 1 })
        expect(modificato!.file!.diff).toEqual([
            { segno: '-', numero: null, testo: '- UART: serve un adattatore' },
            { segno: '+', numero: null, testo: '- UART: serve un adattatore USB' },
        ])
    })

    it('RP-06 replace_all conta ogni occorrenza; una modifica rifiutata non dice righe cambiate', () => {
        const [tutte, rifiutata] = talosPassiDelRiepilogo([
            attrezzo({ name: 'file_edit', detail: 'a.js', argomenti: '{"percorso":"a.js","old_string":"var","new_string":"let","replace_all":true}', risultato: { contenuto: 'edited: a.js (3 occurrences replaced; the file is now 90 bytes).' } }),
            attrezzo({ name: 'file_edit', detail: 'b.js', esito: 'errore', argomenti: '{"percorso":"b.js","old_string":"x","new_string":"y"}', risultato: { contenuto: 'NOT FOUND. old_string is not in b.js' } }),
        ])
        expect(tutte!.file).toMatchObject({ aggiunte: 3, tolte: 3 })
        expect(rifiutata!.nonRiuscito).toBe(true)
        expect(rifiutata!.file).toMatchObject({ aggiunte: 0, tolte: 0, diff: [] })
        expect(talosTitoloDelPasso(rifiutata!, t)).toBe('Non riuscito: b.js')
        expect(talosDettaglioDelPasso(rifiutata!)).toBe('NOT FOUND. old_string is not in b.js')
    })

    it('RP-07 un comando: l’esito dall’intestazione del kernel, la descrizione sotto il titolo, l’uscita pulita', () => {
        const [riuscito, fallito, vivo] = talosPassiDelRiepilogo([
            attrezzo({
                name: 'shell', detail: 'mkdir lavoro',
                argomenti: JSON.stringify({ comando: 'mkdir lavoro && cp -r /media/UDISK backup/\nwhich sunxi-fel xfel', descrizione: 'crea cartella, copia i file, controlla gli strumenti' }),
                risultato: { contenuto: 'exit 0\nbackup/UDISK  14 file  3,2 MB\n/usr/bin/sunxi-fel\nxfel: non trovato' },
            }),
            attrezzo({ name: 'shell', detail: 'npm test', esito: 'errore', argomenti: '{"comando":"npm test"}', risultato: { contenuto: 'exit 1\nfail 2' } }),
            attrezzo({ name: 'shell', detail: 'npm ci', argomenti: '{"comando":"npm ci"}' }, true),
        ])
        expect(talosTitoloDelPasso(riuscito!, t)).toBe('Eseguito un comando')
        expect(riuscito!.comando).toEqual({
            testo: 'mkdir lavoro && cp -r /media/UDISK backup/\nwhich sunxi-fel xfel',
            descrizione: 'crea cartella, copia i file, controlla gli strumenti',
            uscita: 0,
            output: 'backup/UDISK  14 file  3,2 MB\n/usr/bin/sunxi-fel\nxfel: non trovato',
        })
        expect(talosDettaglioDelPasso(riuscito!)).toBe('crea cartella, copia i file, controlla gli strumenti')
        // a failed command keeps its title: the red exit status says it
        expect(talosTitoloDelPasso(fallito!, t)).toBe('Eseguito un comando')
        expect(fallito!).toMatchObject({ nonRiuscito: true, comando: { uscita: 1 } })
        expect(talosDettaglioDelPasso(fallito!)).toBe('npm test')
        expect(talosTitoloDelPasso(vivo!, t)).toBe('Eseguendo un comando…')
        expect(vivo!.comando).toEqual({ testo: 'npm ci', descrizione: null, output: null })
    })

    it('RP-08 i segreti negli argomenti e nell’uscita non arrivano al riepilogo', () => {
        const chiave = 'sk-ant-api03-' + 'A'.repeat(90)
        const [passo] = talosPassiDelRiepilogo([attrezzo({
            name: 'shell', detail: 'curl',
            argomenti: JSON.stringify({ comando: `curl -H "x-api-key: ${chiave}" https://api.example.com` }),
            risultato: { contenuto: `exit 0\nchiave usata ${chiave}` },
        })])
        expect(passo!.comando!.testo).not.toContain(chiave)
        expect(passo!.comando!.output).not.toContain(chiave)
    })

    it('RP-09 un piano approvato è un passo, in fondo al turno', () => {
        const passi = talosPassiDelRiepilogo([attrezzo({ name: 'present_plan', detail: null })], [{ testo: '1. crea la cartella' }])
        expect(passi.map((passo) => talosTitoloDelPasso(passo, t))).toEqual(['Proposto un piano', 'Piano approvato'])
        expect(passi[1]).toMatchObject({ specie: 'piano', testo: '1. crea la cartella', chiave: 'piano-0' })
        expect(talosDettaglioDelPasso(passi[1]!)).toBeNull()
    })

    it('RP-10 un pagina del Codice ha l’indirizzo vero: il sito nel titolo, il resto sotto, il link da aprire', () => {
        const [passo] = talosPassiDelRiepilogo([attrezzo({ name: 'web_read', detail: 'github.com', argomenti: '{"url":"https://www.github.com/ludwig/aa-smartbox-re/"}' })])
        expect(talosTitoloDelPasso(passo!, t)).toBe('Letto github.com')
        expect(passo!.link).toEqual({ url: 'https://www.github.com/ludwig/aa-smartbox-re/', sito: 'github.com', resto: 'ludwig/aa-smartbox-re' })
        expect(talosDettaglioDelPasso(passo!)).toBe('ludwig/aa-smartbox-re')
    })
})

describe('riepilogo dei passi: le righe', () => {
    it('RP-11 l’uscita di un comando: le ULTIME 40 righe (decisione 08/12), le altre contate', () => {
        const cento = Array.from({ length: 100 }, (_, indice) => `riga ${indice + 1}`).join('\n')
        const coda = talosUltimeRighe(cento)
        expect(coda.nascoste).toBe(60)
        expect(coda.testo.split('\n')).toHaveLength(40)
        expect(coda.testo.startsWith('riga 61\n')).toBe(true)
        expect(coda.testo.endsWith('riga 100')).toBe(true)
        expect(talosUltimeRighe('a\nb\n')).toEqual({ testo: 'a\nb', nascoste: 0 })
        const testa = talosPrimeRighe(cento)
        expect(testa).toMatchObject({ nascoste: 60 })
        expect(testa.testo.endsWith('riga 40')).toBe(true)
    })

    it('RP-12 il diff di una sostituzione toglie le righe uguali in testa e in coda', () => {
        expect(talosDiffDiUnaSostituzione('a\nb\nc', 'a\nB\nc')).toEqual([
            { segno: '-', numero: null, testo: 'b' }, { segno: '+', numero: null, testo: 'B' },
        ])
        expect(talosDiffDiUnaSostituzione('a\nb', 'a\nb\nc')).toEqual([{ segno: '+', numero: null, testo: 'c' }])
        expect(talosDiffDiUnaSostituzione('x', '')).toEqual([{ segno: '-', numero: null, testo: 'x' }])
    })

    it('RP-13 l’orologio del passo in corso', () => {
        expect(talosDurataDelPasso(4.6)).toBe('4 s')
        expect(talosDurataDelPasso(60)).toBe('1 min')
        expect(talosDurataDelPasso(65)).toBe('1 min 5 s')
        expect(talosDurataDelPasso(-3)).toBe('0 s')
    })

    it('RP-15 la riga chiusa dice perché: la ricerca rifiutata col suo stato, la pagina col motivo breve, in italiano e in inglese', () => {
        const inglese = (chiave: string, valori: Record<string, unknown> = {}) =>
            ((TALOS_EN_MESSAGES as unknown as Record<string, Record<string, string>>).riepilogo![chiave.split('.')[1]!] ?? chiave)
                .replace(/\{(\w+)\}/g, (_tutto, nome: string) => String(valori[nome]))
        const riga = (traduci: typeof t, a: Partial<TalosAttrezzoDelGiro>) => talosFraseDellaPillola(
            talosPassiDelRiepilogo([attrezzo({ name: 'web_search', detail: 'altezza della torre', esito: 'errore', ...a })]), traduci, () => 'Web',
        )
        expect(riga(t, { codice: 'TALOS_SEARCH_BLOCKED:202' })).toMatchObject({ forte: 'Ricerca rifiutata dal motore (202)', resto: '', falliti: 0 })
        expect(riga(inglese, { codice: 'TALOS_SEARCH_BLOCKED:202' }).forte).toBe('Search refused by the engine (202)')
        expect(riga(t, { codice: 'TALOS_SEARCH_KEY_REJECTED' }).forte).toBe('Chiave di ricerca rifiutata dal motore')
        const pagina = { name: 'naviga', detail: 'example.org', codice: 'TALOS_WEB_TIMEOUT' }
        expect(riga(t, pagina).forte).toBe('Non riuscito: example.org (nessuna risposta in tempo)')
        expect(riga(inglese, pagina).forte).toBe('Failed: example.org (no answer in time)')
    })

    it('RP-16 cinque rifiuti nello stesso turno: il motivo resta in testa, col conto dei non riusciti', () => {
        const rifiuto = attrezzo({ name: 'web_search', detail: 'altezza della torre', esito: 'errore', codice: 'TALOS_SEARCH_BLOCKED:202' })
        expect(talosFraseDellaPillola(talosPassiDelRiepilogo([rifiuto, rifiuto, rifiuto, rifiuto, rifiuto]), t, nessunaParola))
            .toMatchObject({ forte: 'Ricerca rifiutata dal motore (202)', falliti: 5 })
    })

    it('RP-17 AL CONTRARIO: un codice che non è dei nostri non porta parole sue sulla riga', () => {
        for (const codice of [undefined, 'TALOS_COSA_NUOVA', 'constructor', 'TALOS_SEARCH_BLOCKED: engine prose']) {
            const [passo] = talosPassiDelRiepilogo([attrezzo({ name: 'web_search', detail: 'altezza della torre', esito: 'errore', ...(codice ? { codice } : {}) })])
            expect(talosTitoloDelPasso(passo!, t, 'Web')).toBe('Non riuscito: Web')
        }
    })

    it('RP-14 dalle carte sotto la risposta solo i piani approvati, in ordine', () => {
        const piano = (status: string | null, text: string | null) => ({ metadata: { piano: { proposta: { text }, esito: status ? { status } : null } } })
        expect(talosPianiApprovati([
            piano('approved', '1. crea la cartella'), piano(null, 'proposto'), piano('changes-requested', 'da rifare'),
            { metadata: { approvazione: {} } }, {}, piano('approved', null),
        ])).toEqual([{ testo: '1. crea la cartella' }, { testo: null }])
    })
})
