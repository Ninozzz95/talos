// Riga 86, cura 3, pezzo 3 (owner 17/12): la conversazione in un file locale, SOLO al clic della finestra.
// La pagina pubblica non porta mai la chat: la rotta scrive un Markdown nello store «segnalazioni» e rende il percorso.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync, readdirSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep, basename } from 'node:path'
import { createHttpApp } from '../src/http-app.mjs'
import {
  ROTTA_CONVERSAZIONE_SEGNALAZIONE as ROTTA, AVVISO_DEL_FILE, componiFileConversazione, nomeDelFileConversazione,
  cartellaDelleSegnalazioni, validaCorpoConversazione,
} from '../src/segnalazione-conversazione.mjs'
import { scriviConversazione } from '../src/segnalazione-conversazione.mjs'
import { request } from 'node:http'

const FRASE_PERSONA = 'la chat si blocca quando allego il file del cliente Rossi'
const FRASE_MODELLO = 'provo a rileggere il file allegato'
const TITOLO_SESSIONE = 'Progetto-Segreto-Rossi'
const ESPORTATI = {
  'sess-1': { titolo: TITOLO_SESSIONE, utente: 'antonio', eventi: [
    { type: 'RunStarted', input: { consegna: FRASE_PERSONA, autore: 'persona' } },
    { type: 'TextMessageContent', messageId: 'm1', delta: FRASE_MODELLO.slice(0, 10) },
    { type: 'TextMessageContent', messageId: 'm1', delta: FRASE_MODELLO.slice(10) },
    { type: 'TextMessageEnd', messageId: 'm1' },
    { type: 'RunStarted', input: { consegna: 'avvio automatico', autore: 'sistema' } },
  ] },
}

function cartellaTemporanea(t) {
  const dir = mkdtempSync(join(tmpdir(), 'talos-segn-conv-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
async function avvia(t, opzioni = {}) {
  const server = createServer(createHttpApp({
    senzaGettone: 'prove', staticHandler: async () => null,
    sessionRegistry: { esporta: (id) => ESPORTATI[id] ?? null },
    ...opzioni,
  }))
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(0, '127.0.0.1', ok) })
  t.after(() => new Promise((ok) => server.close(ok)))
  return `http://127.0.0.1:${server.address().port}`
}
const invia = (base, corpo, intestazioni = {}, rotta = ROTTA) => fetch(base + rotta, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: base, 'sec-fetch-site': 'same-origin', ...intestazioni },
  body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
})

test('SEGN-C3-01 il file nasce SOLO alla chiamata, dentro lo store, con l avviso in testa e la chat intera', async (t) => {
  const store = cartellaTemporanea(t)
  const cartella = cartellaDelleSegnalazioni(store)
  assert.equal(cartella, join(store, 'segnalazioni'))
  const base = await avvia(t, { cartellaSegnalazioni: cartella })
  assert.equal(existsSync(cartella), false, 'prima del clic nessun file e nessuna cartella')
  const r = await invia(base, { sessionId: 'sess-1' })
  assert.equal(r.status, 200)
  assert.match(r.headers.get('cache-control') ?? '', /no-store/)
  const { data } = await r.json()
  assert.ok(resolve(data.percorso).startsWith(resolve(cartella) + sep), 'il file sta nella cartella delle segnalazioni dello store')
  assert.ok(!resolve(data.percorso).startsWith(resolve(process.cwd()) + sep), 'mai nel progetto')
  assert.deepEqual(readdirSync(cartella), [basename(data.percorso)], 'un solo file')
  const testo = readFileSync(data.percorso, 'utf8')
  assert.ok(testo.includes(AVVISO_DEL_FILE.it), 'avviso italiano in testa')
  assert.ok(testo.indexOf(AVVISO_DEL_FILE.it) < testo.indexOf(FRASE_PERSONA))
  assert.ok(testo.includes(FRASE_PERSONA) && testo.includes(FRASE_MODELLO), 'la conversazione per intero')
  assert.ok(!testo.includes('avvio automatico'), 'solo i messaggi della persona e del modello')
  assert.equal(data.troncata, false)
  assert.equal(data.messaggi, 2)
  assert.equal(data.byte, Buffer.byteLength(testo, 'utf8'))
})

test('SEGN-C3-02 nome con sola data e ora; lingua inglese; nessun titolo né utente', async (t) => {
  assert.equal(nomeDelFileConversazione(new Date(2026, 11, 17, 9, 5, 7, 42)), 'talos-conversazione-2026-12-17-090507-042.md')
  const cartella = join(cartellaTemporanea(t), 'segnalazioni')
  const base = await avvia(t, { cartellaSegnalazioni: cartella })
  const { data } = await (await invia(base, { sessionId: 'sess-1', lingua: 'en' })).json()
  const nome = basename(data.percorso)
  assert.match(nome, /^talos-conversazione-\d{4}-\d{2}-\d{2}-\d{6}-\d{3}\.md$/)
  assert.ok(!nome.includes(TITOLO_SESSIONE) && !nome.includes('antonio') && !nome.includes('sess-1'))
  const testo = readFileSync(data.percorso, 'utf8')
  assert.ok(testo.includes(AVVISO_DEL_FILE.en), 'avviso inglese')
  assert.ok(!testo.includes(AVVISO_DEL_FILE.it))
  assert.ok(!testo.includes(TITOLO_SESSIONE), 'il titolo della sessione non entra nel file')
})

test('SEGN-C3-03 guardie: gettone, Origin, corpo ammesso, sessione ignota, senza store, solo POST, niente query', async (t) => {
  const cartella = join(cartellaTemporanea(t), 'segnalazioni')
  const TOKEN = 'gettone-di-prova-conversazione-0123456789'
  const conGettone = await avvia(t, { senzaGettone: null, token: TOKEN, cartellaSegnalazioni: cartella })
  assert.equal((await invia(conGettone, { sessionId: 'sess-1' })).status, 401, 'senza biscotto: 401')
  const base = await avvia(t, { cartellaSegnalazioni: cartella })
  assert.equal((await invia(base, { sessionId: 'sess-1' }, { origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' })).status, 403, 'altro sito: 403')
  assert.equal((await invia(base, { sessionId: 'sess-1', percorso: 'C:/Windows' })).status, 400, 'chiavi in più: 400')
  assert.equal((await invia(base, { sessionId: 'sess-1', lingua: 'fr' })).status, 400)
  assert.equal((await invia(base, { sessionId: 'sess-nessuna' })).status, 404, 'sessione ignota: 404')
  assert.equal((await invia(base, { sessionId: 'sess-1' }, {}, `${ROTTA}?cartella=x`)).status, 400, 'niente query')
  assert.equal((await fetch(base + ROTTA)).status, 405, 'GET non ammesso')
  assert.equal(existsSync(cartella), false, 'nessun rifiuto ha scritto qualcosa')
  const senzaStore = await avvia(t)
  assert.equal((await invia(senzaStore, { sessionId: 'sess-1' })).status, 404, 'senza store la rotta non scrive')
  assert.throws(() => validaCorpoConversazione({ sessionId: 'x'.repeat(201) }), { code: 'QUERY_INVALID' })
})

test('SEGN-C3-04 il tetto: si tengono i messaggi più recenti e il taglio si dichiara in testa', () => {
  const messaggi = Array.from({ length: 40 }, (_, i) => ({ ruolo: i % 2 ? 'assistant' : 'user', testo: `messaggio numero ${i} `.repeat(20) }))
  const intero = componiFileConversazione(messaggi)
  assert.equal(intero.troncata, false)
  const tetto = 4000
  const r = componiFileConversazione(messaggi, { tetto })
  assert.equal(r.troncata, true)
  assert.ok(Buffer.byteLength(r.testo, 'utf8') <= tetto, 'entro il tetto')
  assert.ok(r.testo.startsWith(`# `) && r.testo.includes(AVVISO_DEL_FILE.it))
  assert.ok(r.testo.includes(`${r.tenuti}`) && r.testo.includes('40'), 'la testa dice quanti messaggi su quanti')
  assert.ok(r.testo.includes('messaggio numero 39'), 'tiene l ultimo')
  assert.ok(!r.testo.includes('messaggio numero 0 '), 'scarta i primi')
  const solo = componiFileConversazione([{ ruolo: 'user', testo: 'è'.repeat(5000) }], { tetto: 1000, lingua: 'en' })
  assert.equal(solo.troncata, true)
  assert.ok(Buffer.byteLength(solo.testo, 'utf8') <= 1000 && solo.testo.includes(AVVISO_DEL_FILE.en))
})

test('SEGN-C3-05 nessun effetto sul corpo pubblico: la prepara non porta mai la chat, anche dopo il file', async (t) => {
  const cartella = join(cartellaTemporanea(t), 'segnalazioni')
  const base = await avvia(t, { cartellaSegnalazioni: cartella })
  assert.equal((await invia(base, { sessionId: 'sess-1' })).status, 200)
  const r = await invia(base, { tipo: 'bug', titolo: 'La chat si blocca', descrizione: 'si blocca', sessionId: 'sess-1', estratto: true }, {}, '/api/v1/segnalazione/prepara')
  const testo = await r.text()
  for (const f of [FRASE_PERSONA, FRASE_MODELLO, encodeURIComponent(FRASE_PERSONA), 'talos-conversazione-']) {
    assert.ok(!testo.includes(f), `il corpo pubblico non porta ${f.slice(0, 12)}…`)
  }
})

test('SEGN-C029-01 due file nello stesso millisecondo: il secondo prende -2, il terzo -3, mai sovrascritto', (t) => {
  const cartella = join(cartellaTemporanea(t), 'segnalazioni')
  const adesso = new Date(2026, 11, 17, 9, 5, 7, 42)
  const a = scriviConversazione({ cartella, esportato: ESPORTATI['sess-1'], adesso })
  const prima = readFileSync(a.percorso, 'utf8')
  const b = scriviConversazione({ cartella, esportato: ESPORTATI['sess-1'], lingua: 'en', adesso })
  const c = scriviConversazione({ cartella, esportato: ESPORTATI['sess-1'], adesso })
  assert.equal(basename(a.percorso), 'talos-conversazione-2026-12-17-090507-042.md')
  assert.equal(basename(b.percorso), 'talos-conversazione-2026-12-17-090507-042-2.md')
  assert.equal(basename(c.percorso), 'talos-conversazione-2026-12-17-090507-042-3.md')
  assert.equal(readFileSync(a.percorso, 'utf8'), prima, 'il primo file non cambia')
  assert.ok(readFileSync(b.percorso, 'utf8').includes(AVVISO_DEL_FILE.en))
  assert.equal(readdirSync(cartella).length, 3)
})

test('SEGN-C029-02 senza intestazione Origin (anche col biscotto giusto) la rotta rifiuta con 403 e non scrive; sessione ignota 404', async (t) => {
  const cartella = join(cartellaTemporanea(t), 'segnalazioni')
  const base = await avvia(t, { cartellaSegnalazioni: cartella })
  const corpo = JSON.stringify({ sessionId: 'sess-1' })
  const stato = await new Promise((ok, ko) => {
    const r = request(base + ROTTA, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(corpo) } }, (res) => { res.resume(); ok(res.statusCode) })
    r.once('error', ko); r.end(corpo)
  })
  assert.equal(stato, 403, 'senza Origin: 403')
  assert.equal(existsSync(cartella), false, 'nessun file')
  assert.equal((await invia(base, { sessionId: 'sess-nessuna' })).status, 404, 'sessione che non esiste: 404')
  assert.equal((await invia(base, { sessionId: 'sess-1' })).status, 200, 'dalla finestra: 200')
})
