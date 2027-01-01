import { describe, expect, it } from 'vitest'
import { talosTogliLaChiamataScritta } from '@/lib/chat/chiamataScritta'

/**
 * PAR-087, motore del telefono con strumenti nativi: la chiamata scritta a parole si toglie dallo schermo. ⛔ Un esempio dentro un
 * discorso, il codice e i dati chiesti dalla persona restano: `null` vuol dire «non toccare niente».
 */
const OFFERTI = new Set(['device_torch', 'library_list', 'tool_details'])
const UNA = '{"name":"device_torch","arguments":{"on":true}}'
const LUNGO = 'La torcia si comanda con uno strumento che accetta un solo argomento, acceso o spento.'

const TOLTE: Record<string, [string, string]> = {
    'il JSON nudo': [UNA, ''],
    'il JSON nudo su più righe': [JSON.stringify(JSON.parse(UNA), null, 2), ''],
    'due di fila': [`${UNA}\n${UNA.replace('device_torch', 'library_list')}`, ''],
    'un elenco di chiamate': [`[${UNA}, ${UNA}]`, ''],
    'tutto dentro un solo riquadro di codice': [`\`\`\`json\n${UNA}\n\`\`\``, ''],
    'dopo un discorso, in fondo': [`${LUNGO}\n\n${UNA}`, LUNGO],
    'in fondo alla stessa riga': [`${LUNGO} ${UNA}`, LUNGO],
    'dopo un esempio nel codice, che resta': [`${LUNGO}\n\`\`\`json\n${UNA}\n\`\`\`\n\n${UNA}`, `${LUNGO}\n\`\`\`json\n${UNA}\n\`\`\``],
    'con un residuo corto': [`Va bene. ${UNA} Fatto!`, 'Va bene.  Fatto!'],
    'la riga tool_details': ['tool_details: library_list, device_torch', ''],
    'il blocco TOOL_CODE': ['TOOL_CODE\ntool: device_torch\nargs:\non: true', ''],
}
const LASCIATE: Record<string, string> = {
    'un esempio annunciato': `Si scrive così:\n${UNA}`,
    'un esempio in mezzo a un discorso': `${LUNGO}\n${UNA}\nAcceso vale true, spento vale false, e nessun altro valore passa.`,
    'un esempio nel codice': `${LUNGO}\n\`\`\`json\n${UNA}\n\`\`\``,
    'due riquadri di codice': `\`\`\`json\n${UNA}\n\`\`\`\n\`\`\`json\n${UNA}\n\`\`\``,
    'un esempio fra apici': `${LUNGO} Per esempio \`${UNA}\``,
    'uno strumento non offerto': UNA.replace('device_torch', 'rm_rf'),
    'dati chiesti dalla persona, con altre chiavi': '{"name":"library_list","anni":3}',
    'un documento JSON': '{"titolo":"Ricetta","passi":["taglia","cuoci"]}',
    'del codice': 'function a() { return { name: 1 } }',
    'niente': '',
    'una risposta normale': LUNGO,
}

describe('talosTogliLaChiamataScritta', () => {
    it.each(Object.entries(TOLTE))('SCRITTA-01 si toglie: %s', (_nome, [testo, resta]) => {
        expect(talosTogliLaChiamataScritta(testo, OFFERTI)).toBe(resta)
    })

    it.each(Object.entries(LASCIATE))('SCRITTA-02 resta com\'è: %s', (_nome, testo) => {
        expect(talosTogliLaChiamataScritta(testo, OFFERTI)).toBeNull()
    })

    it('SCRITTA-03 un testo lungo di sole graffe si decide subito', () => {
        const da = performance.now()
        talosTogliLaChiamataScritta(`${'{\n'.repeat(4_000)}${UNA}`, OFFERTI)
        talosTogliLaChiamataScritta(`${`${UNA}\n`.repeat(400)}${LUNGO}`, OFFERTI)
        expect(performance.now() - da).toBeLessThan(1_500)
    })
})
