import { describe, expect, it } from 'vitest'
import { creaLettoreDelCodice } from '@/lib/chat/chiamateGrezze'
import { talosTogliLaChiamataScritta } from '@/lib/chat/chiamataScritta'
import { talosDoveSoloChiamate } from '@/lib/chat/codaDiChiamate'
import { talosRecuperaChiamateNude } from '@/lib/chat/localToolCalls'

/**
 * La ricerca della chiamata in fondo alla risposta rileggeva tutto il resto per ogni graffa. Qui la versione di prima fa da metro: la
 * nuova deve dire le stesse cose, parola per parola, e crescere con la lunghezza del testo e non col suo quadrato.
 */
const OFFERTI = new Set(['device_torch', 'library_list', 'tool_details'])
const UNA = '{"name":"device_torch","arguments":{"on":true}}'
const LUNGO = 'La torcia si comanda con uno strumento che accetta un solo argomento, acceso o spento.'
const INIZI = /\{|^[ \t]*(?:tool_details|TOOL_CODE)\b/gim

// La versione di prima (c8e5fbd8d), copiata.
const GRAFFA = '\uFFFE'
const DUE_PUNTI = '\uFFFC'
const DI_PAROLE = /[\p{L}\p{N}]/u
function copri(testo: string): string {
    const nelCodice = creaLettoreDelCodice()
    let coperto = ''
    for (const c of testo) {
        const dentro = nelCodice(c)
        coperto += dentro && c === '{' ? GRAFFA : dentro && c === ':' ? DUE_PUNTI : c
    }
    return coperto
}
const scopri = (testo: string): string => testo.replaceAll(GRAFFA, '{').replaceAll(DUE_PUNTI, ':')
function senzaChiamate(testo: string): string | null {
    const lette = talosRecuperaChiamateNude(testo, OFFERTI, true)
    return lette.calls.length ? lette.text : null
}
const soloChiamate = (testo: string): boolean => {
    const resto = senzaChiamate(testo)
    return resto !== null && !DI_PAROLE.test(resto)
}
function dentroIlSoloRiquadro(testo: string): string | null {
    const segno = testo.slice(0, 3)
    const aCapo = testo.indexOf('\n')
    if ((segno !== '```' && segno !== '~~~') || aCapo < 0 || !testo.endsWith(`\n${segno}`)) return null
    const dentro = testo.slice(aCapo, -3)
    return dentro.includes(segno) ? null : dentro
}
function primaDellaCura(testo: string): string | null {
    const pulito = testo.trim()
    if (!pulito || pulito.includes(GRAFFA) || pulito.includes(DUE_PUNTI)) return null
    const riquadro = dentroIlSoloRiquadro(pulito)
    if (riquadro !== null) return soloChiamate(riquadro) ? '' : null
    const coperto = copri(pulito)
    const resto = senzaChiamate(coperto)
    if (resto === null) return null
    if (!DI_PAROLE.test(resto)) return ''
    for (const inizio of coperto.matchAll(INIZI)) {
        const prosa = coperto.slice(0, inizio.index).trimEnd()
        const attaccata = !/[.!?…)\n]$/.test(coperto.slice(0, inizio.index).replace(/[ \t[]+$/, ''))
        if (attaccata || !soloChiamate(coperto.slice(inizio.index))) continue
        return prosa.endsWith(':') ? null : scopri(prosa)
    }
    return resto.length <= 40 && !resto.includes(':') ? scopri(resto) : null
}

/** I pezzi con cui si compongono i testi: chiamate intere, rotte e annidate, stringhe con graffe, riquadri, righe degli strumenti. */
const PEZZI = [
    UNA, UNA, UNA, UNA.replace('device_torch', 'rm_rf'), UNA.slice(0, -1), UNA.slice(0, 20), JSON.stringify(JSON.parse(UNA), null, 2),
    '{"name":"device_torch","arguments":{"testo":"una } e una { con \\"virgolette\\" e \\\\"}}',
    '{"name":"library_list","arguments":"{\\"a\\":1}","id":"x"}', '{"name":"library_list","arguments":"rotti"}', '{"name":"library_list"}',
    '{"name":"device_torch","arguments":{"name":"library_list","arguments":{"a":[{"b":1},{}]}}}',
    '{"\\u006eame":"library_list"}', '{"name":"library_list","anni":3}', '{"name":"device_torch","arguments":{"on":True}}',
    '{"titolo":"Ricetta","passi":[{"a":1}]}', '{"arguments":', '{"name":"device_torch","arguments":', '"name":"library_list"}',
    '{', '{', '}', '}', '{}', '{-}', '[', ']', '"', '\\', '\\"', ',', ' ', ' ', '  ', '\t', '\n', '\n', '\n', '\n\n', '\r\n', '\u2028', '\u00a0',
    '.', '.', '!', '…', ')', ':', '-', '`', '``', '```', '```\n', '\n```\n', '\n```json\n', '```json', '~~~\n', 'json', 'ciao', 'Va bene.', 'è', '7',
    '\ud835\udc00', '\ud835', '\udc00', '_', LUNGO, 'tool_details: library_list', 'tool_details: library_list, rm_rf',
    '\ntool_details: device_torch\n', '\nTOOL_CODE\n', 'tool: device_torch\n', 'args:\n', '\non: true', '\n_: 1', '\n_: .{', '\nx: {"a":1}',
    '\nTOOL_CODE\ntool: device_torch\nargs:\non: true\n', '\nTOOL_CODE\ntool: device_torch\nargs:\n_: ',
    '\nTOOL_CODE\ntool: rm_rf\nargs:\non: true\n',
]
/** Numeri a caso sempre uguali (mulberry32): una prova rossa si ripete identica. */
function caso(seme: number): () => number {
    let a = seme
    return () => {
        a = (a + 0x6D2B79F5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
    }
}
const QUANTI = 12_000

/** Le differenze, non più di tre: il confronto col risultato e, posizione per posizione, il setaccio che non deve perdere niente. */
function differenze(testi: Iterable<string>): { diverse: string[], tolti: number, inFondo: number } {
    const diverse: string[] = []
    let tolti = 0
    let inFondo = 0
    for (const testo of testi) {
        const prima = primaDellaCura(testo)
        if (prima !== null) tolti += 1
        if (talosTogliLaChiamataScritta(testo, OFFERTI) !== prima) diverse.push(`risultato: ${JSON.stringify(testo)}`)
        const coperto = copri(testo.trim())
        const puoEssere = talosDoveSoloChiamate(coperto, OFFERTI)
        for (const { index } of coperto.matchAll(INIZI)) {
            if (!soloChiamate(coperto.slice(index))) continue
            inFondo += 1
            if (!puoEssere(index)) diverse.push(`setaccio a ${index}: ${JSON.stringify(coperto)}`)
        }
        if (diverse.length >= 3) break
    }
    return { diverse: diverse.slice(0, 3), tolti, inFondo }
}

describe('talosTogliLaChiamataScritta, la stessa risposta in un passaggio solo', () => {
    it('CRESCITA-01 uguale a prima su testi composti a caso', () => {
        const numero = caso(20_261_230)
        function* testi(): Generator<string> {
            for (let i = 0; i < QUANTI; i += 1) {
                let testo = numero() < 0.5 ? `${LUNGO}\n` : ''
                for (let pezzi = 1 + Math.floor(numero() * 9); pezzi > 0; pezzi -= 1) testo += PEZZI[Math.floor(numero() * PEZZI.length)]!
                yield numero() < 0.5 ? `${testo}\n${UNA}` : testo
            }
        }
        const esito = differenze(testi())
        expect(esito.diverse).toEqual([])
        // Il metro ha misurato qualcosa: sia testi tolti, sia posizioni da cui restano solo chiamate.
        expect(esito.tolti).toBeGreaterThan(QUANTI / 10)
        expect(esito.inFondo).toBeGreaterThan(QUANTI / 10)
    }, 60_000)

    it('CRESCITA-02 uguale a prima su una risposta tagliata a ogni lunghezza', () => {
        const intere = [
            `${LUNGO}\n\n${JSON.stringify(JSON.parse(UNA), null, 2)}\n${PEZZI[7]}\n[${UNA}, ${PEZZI[11]}]`,
            `${LUNGO}\n\`\`\`json\n${UNA}\n\`\`\`\n\n${UNA}\n\`\`\`json\n\n\`\`\`\n${UNA}`,
            `${LUNGO}\nTOOL_CODE\ntool: device_torch\nargs:\non: true\ntesto: .{"a": "}"}\n\ntool_details: library_list, device_torch\n${UNA}`,
            `Va bene. ${UNA} Fatto! {"name":"device_torch","arguments":{"testo":"\\\\\\" } {"}} ${UNA}`,
        ]
        function* tagli(): Generator<string> {
            for (const intera of intere) for (let a = 0; a <= intera.length; a += 1) { yield intera.slice(0, a); yield intera.slice(a) }
        }
        expect(differenze(tagli()).diverse).toEqual([])
    }, 60_000)

    it('CRESCITA-03 uguale a prima nei casi che ingannano il setaccio', () => {
        const apre = `${LUNGO}\n${UNA}`
        const casi = [
            `${apre}\n\`\`\`json\n\`\`\``, `${apre}\n\`\`\`json\n-\n\`\`\``, `${apre}\n\`\`\`json`, `${apre}\n\`\`\`\n-\n\`\`\`${UNA}json\n\`\`\``,
            `${apre}\n{\n\`\`\`json\n\`\`\``, `${apre}\n{-\`\`\`}json\n\`\`\``, `${apre}\n{\ntool_details: library_list\n}`,
            `${LUNGO}\nTOOL_CODE\ntool: device_torch\nargs:\ntool_details: library_list\n_: {"name":"device_torch",\n"arguments":{"on":true}}`,
            `${LUNGO}\nTOOL_CODE\ntool: device_torch\nargs:\non: .${UNA}`, `${LUNGO}\rtool_details: library_list`, `${LUNGO}\u2028TOOL_CODE\ntool: device_torch\nargs:\non: true`,
            `${LUNGO}\ntool_details: library_list\u00a0\nTOOL_CODE\ntool: device_torch\nargs:\non: true`,
            `${LUNGO}\nTOOL_CODE\ntool: device_torch\nargs:\non: true\n\n\u00a0tool_details: library_list`,
            `${LUNGO} ${UNA} {} {-} {"":{}}`, `${LUNGO}\n{}\n{}\n${UNA}`, `${LUNGO}\n${UNA}\n{\n-`,
        ]
        expect(differenze(casi).diverse).toEqual([])
    })

    const FORME: Record<string, (quante: number) => string> = {
        'oggetti rotti, poi la chiamata': (quante) => `${'{x}\n'.repeat(quante / 2)}${UNA}`,
        'chiamate seguite da un discorso': (quante) => `${`${UNA}\n`.repeat(quante)}${LUNGO}`,
        'dati in righe, poi la chiamata': (quante) => `${'{"titolo":"Ricetta","passi":[1]}\n'.repeat(quante)}${UNA}`,
        'oggetti uno dentro l\'altro': (quante) => `${'{"arguments":\n'.repeat(quante * 2)}1${'}'.repeat(quante * 2)}\n${UNA}`,
        'chiamate seguite da un riquadro': (quante) => `${`${UNA}\n`.repeat(quante)}\`\`\`json\n[7]\n\`\`\``,
    }
    it.each(Object.entries(FORME))('CRESCITA-04 il tempo cresce con la lunghezza: %s', (_nome, forma) => {
        const tempo = (testo: string): number => {
            let minimo = Infinity
            for (let giro = 0; giro < 5; giro += 1) {
                const da = performance.now()
                talosTogliLaChiamataScritta(testo, OFFERTI)
                minimo = Math.min(minimo, performance.now() - da)
            }
            return minimo
        }
        tempo(forma(400))
        // Otto volte il testo: in proporzione fa 8, col quadrato fa 64. Il più veloce di cinque giri toglie i disturbi della macchina.
        expect(tempo(forma(1_600)) / tempo(forma(200))).toBeLessThan(24)
    }, 60_000)
})
