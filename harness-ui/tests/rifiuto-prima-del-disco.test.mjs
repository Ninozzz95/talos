/*
 * Giudice v2988 (01/12/2026), cura finale della 0.2.6: un rifiuto che il permesso darebbe comunque (modalità piano, attrezzo
 * spento, livello lettura, ricerca, scrittura nell'area con un percorso fuori) viene PRIMA di ogni contatto col disco, in `scrivi`
 * e in `file_edit`. Prima della cura la guardia T25 («already exists (N bytes)»), quella dei binari («is an existing binary
 * file») e la lettura di `file_edit` («NOT FOUND», «AMBIGUOUS … lines») rispondevano su un file FUORI dal progetto prima del
 * rifiuto: un oracolo di esistenza, peso e contenuto. La prova: la risposta per un file che esiste è IDENTICA a quella per un
 * file che non esiste (tolto il nome), e non dice né «exists» né «binary» né un numero di byte.
 * Tutto in una TEMP finta (mkdtemp): mai la TEMP vera.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const TESTO_FUORI = 'CONTENUTO FUORI DAL PROGETTO\nriga due\nriga due\n'
const PNG_FUORI = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])

function radiceFinta(t) {
    const radice = mkdtempSync(join(tmpdir(), 'talos-rifiuto-prima-'))
    t.after(() => rimuoviCartellaDiProva(radice))
    const progetto = join(radice, 'progetto')
    mkdirSync(progetto)
    writeFileSync(join(radice, 'fuori.txt'), TESTO_FUORI)
    writeFileSync(join(radice, 'fuori.png'), PNG_FUORI)
    writeFileSync(join(progetto, 'dentro.txt'), 'dentro\n')
    return { radice, progetto }
}

function fornitore(chiamata) {
    let n = 0
    return async () => {
        n++
        const message = n === 1
            ? { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: chiamata[0], arguments: JSON.stringify(chiamata[1]) } }] }
            : { role: 'assistant', content: 'fatto' }
        return new Response(JSON.stringify({ choices: [{ message, finish_reason: n === 1 ? 'tool_calls' : 'stop' }] }), { headers: { 'Content-Type': 'application/json' } })
    }
}

async function unaChiamata(progetto, chiamata, opzioni) {
    const esiti = []
    let domande = 0
    await talosLavora({ cartella: progetto, task: { consegna: 'lavora' }, modello: 'f', chiave: 'k', strumentiEstesi: ['file_edit'], giriMassimi: 3,
        fetchDiRete: fornitore(chiamata), onGiro: (e) => { if (e.tipo === 'tool-esito') esiti.push(String(e.content)) },
        chiediApprovazioneFn: async () => { domande++; return true }, ...opzioni })
    return { esito: esiti[0] ?? '', domande }
}

const CONFIGURAZIONI = [
    ['scrittura nell area, percorso fuori', { livelloAccesso: 'scrittura-area' }],
    ['sola lettura', { livelloAccesso: 'lettura' }],
    ['ricerca profonda', { livelloAccesso: 'ricerca' }],
    ['modalita piano anche con accesso pieno', { livelloAccesso: 'accesso-pieno', modalitaOperativa: 'piano' }],
    ['attrezzo spento per la sessione', { livelloAccesso: 'accesso-pieno', permessiPerAttrezzo: { scrivi: 'nega', file_edit: 'nega' } }],
]

const ATTREZZI = [
    ['scrivi', (p) => ({ percorso: p, contenuto: 'nuovo' })],
    ['file_edit', (p) => ({ percorso: p, old_string: 'riga due', new_string: 'cambiata' })],
]

const ORACOLO = /exist|binary|bytes|NOT FOUND|AMBIGUOUS|already|\blines?\b|byte order|UTF-8|appears/iu

for (const [nomeConf, opzioni] of CONFIGURAZIONI) {
    for (const [attrezzo, argomenti] of ATTREZZI) {
        for (const [bersaglio, assente] of [['fuori.txt', 'mai-esistito.txt'], ['fuori.png', 'mai-esistito.png']]) {
            test(`PRIMA-DEL-DISCO ${attrezzo} ${bersaglio}, ${nomeConf}: rifiuto senza dire se il file esiste`, async (t) => {
                const { radice, progetto } = radiceFinta(t)
                const esiste = await unaChiamata(progetto, [attrezzo, argomenti(join(radice, bersaglio))], opzioni)
                const manca = await unaChiamata(progetto, [attrezzo, argomenti(join(radice, assente))], opzioni)
                assert.match(esiste.esito, /^REFUSED\./u, esiste.esito)
                assert.doesNotMatch(esiste.esito, ORACOLO, esiste.esito)
                assert.equal(esiste.esito.split(bersaglio).join('X'), manca.esito.split(assente).join('X'), 'stessa risposta per un file che esiste e uno che non esiste')
                assert.equal(esiste.domande, 0, 'nessuna domanda alla persona per un rifiuto certo')
                assert.equal(readFileSync(join(radice, 'fuori.txt'), 'utf8'), TESTO_FUORI)
                assert.deepEqual(readFileSync(join(radice, 'fuori.png')), PNG_FUORI)
            })
        }
    }
}

test('PRIMA-DEL-DISCO al contrario: dentro il progetto con scrittura nell area la guardia T25 parla ancora', async (t) => {
    const { progetto } = radiceFinta(t)
    const { esito } = await unaChiamata(progetto, ['scrivi', { percorso: 'dentro.txt', contenuto: 'nuovo' }], { livelloAccesso: 'scrittura-area' })
    assert.match(esito, /^REFUSED\. "dentro\.txt" already exists \(7 bytes\)/u, esito)
})

test('PRIMA-DEL-DISCO al contrario: con accesso pieno e attrezzo su sempre il file fuori si sostituisce dopo la lettura', async (t) => {
    const { radice, progetto } = radiceFinta(t)
    const esiti = []
    let n = 0
    const passi = [['leggi', { percorso: join(radice, 'fuori.txt') }], ['scrivi', { percorso: join(radice, 'fuori.txt'), contenuto: 'nuovo' }]]
    await talosLavora({ cartella: progetto, task: { consegna: 'lavora' }, modello: 'f', chiave: 'k', giriMassimi: 4,
        livelloAccesso: 'accesso-pieno', permessiPerAttrezzo: { scrivi: 'sempre', leggi: 'sempre' }, chiediApprovazioneFn: async () => true,
        onGiro: (e) => { if (e.tipo === 'tool-esito') esiti.push(String(e.content)) },
        fetchDiRete: async () => {
            const c = passi[n++]
            const message = c ? { role: 'assistant', content: null, tool_calls: [{ id: `c${n}`, type: 'function', function: { name: c[0], arguments: JSON.stringify(c[1]) } }] } : { role: 'assistant', content: 'fatto' }
            return new Response(JSON.stringify({ choices: [{ message, finish_reason: c ? 'tool_calls' : 'stop' }] }), { headers: { 'Content-Type': 'application/json' } })
        } })
    assert.equal(readFileSync(join(radice, 'fuori.txt'), 'utf8'), 'nuovo', esiti.join(' | '))
})

/* Revisione CLI 0.7.2, M4 (vivo): in sola lettura il permesso per attrezzo di `scrivi` su «chiedi» o «sempre» vince sul livello come nel
   cancello — `rifiutoPrimaDelDisco` non deve rifiutare prima del disco. «chiedi»: UNA carta e col sì si scrive; «sempre»: si scrive. */
/* ⛔ 0.2.6 (giudice v3116 punto 4): «sempre» in sola lettura non apre più la scrittura (una mappa così arriva anche da un predefinito
   salvato o da un client vecchio): è il no del livello, uguale prima del disco e nel cancello. «chiedi» resta com'era. */
test('PRIMA-DEL-DISCO sola lettura con scrivi:\'sempre\' (0.2.6): il no del livello prima del disco, 0 carte, niente scritto', async (t) => {
    const { progetto } = radiceFinta(t)
    const carte = []
    const esiti = []
    await talosLavora({ cartella: progetto, task: { consegna: 'lavora' }, modello: 'f', chiave: 'k', giriMassimi: 3,
        livelloAccesso: 'lettura', permessiPerAttrezzo: { scrivi: 'sempre' },
        chiediApprovazioneFn: async (azione) => { carte.push(azione); return true },
        onGiro: (e) => { if (e.tipo === 'tool-esito') esiti.push(String(e.content)) },
        fetchDiRete: fornitore(['scrivi', { percorso: 'nuovo.txt', contenuto: 'ciao\n' }]) })
    assert.match(esiti[0] ?? '', /^REFUSED\. the session is read-only/u, esiti[0])
    assert.equal(carte.length, 0, esiti.join(' | '))
    assert.equal(existsSync(join(progetto, 'nuovo.txt')), false)
})
for (const [scelta, carteAttese] of [['chiedi', 1]]) {
    test(`PRIMA-DEL-DISCO sola lettura con scrivi:'${scelta}': nessun rifiuto anticipato, ${carteAttese} carte e il file nuovo si scrive`, async (t) => {
        const { progetto } = radiceFinta(t)
        const carte = []
        const esiti = []
        await talosLavora({ cartella: progetto, task: { consegna: 'lavora' }, modello: 'f', chiave: 'k', giriMassimi: 3,
            livelloAccesso: 'lettura', permessiPerAttrezzo: { scrivi: scelta },
            chiediApprovazioneFn: async (azione) => { carte.push(azione); return true },
            onGiro: (e) => { if (e.tipo === 'tool-esito') esiti.push(String(e.content)) },
            fetchDiRete: fornitore(['scrivi', { percorso: 'nuovo.txt', contenuto: 'ciao\n' }]) })
        assert.doesNotMatch(esiti[0] ?? '', /^REFUSED/u, esiti[0])
        assert.equal(carte.length, carteAttese, esiti.join(' | '))
        assert.equal(readFileSync(join(progetto, 'nuovo.txt'), 'utf8'), 'ciao\n', esiti.join(' | '))
    })
}
