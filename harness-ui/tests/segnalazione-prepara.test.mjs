/*
 * Riga 86, cura 1, pezzo 2: la rotta POST /api/v1/segnalazione/prepara. La sonda della verifica (R1: una chiave configurata di forma
 *   qualunque scritta nella descrizione, nel titolo o nell estratto usciva in chiaro) portata sul server; R8 TALOS_OFFLINE; le guardie
 *   delle scritture; nessun valore nella risposta né nei registri. Nessuna rete: il server ascolta su 127.0.0.1, porta 0.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHttpApp } from '../src/http-app.mjs'

const CHIAVE = 'Pizza-Margherita-2026' // una password usata come chiave di un fornitore: nessuna forma da chiave
const RICERCA = 'Gelato-Pistacchio-Bronte-77'
const ROTTA = '/api/v1/segnalazione/prepara'
const VALORI = [CHIAVE, RICERCA]

async function avvia(t, opzioni = {}) {
  const server = createServer(createHttpApp({
    senzaGettone: 'prove', staticHandler: async () => null,
    providerStore: { segretiInMemoria: () => [CHIAVE] },
    searchSourceStore: { perKernel: () => ({ ricercaWeb: { provider: 'brave', apiKey: RICERCA } }) },
    /* cura 2, pezzo B: l estratto lo ricostruisce la rotta dalla sessione */
    sessionRegistry: { esporta: (id) => (id === 'sess-chiave' ? { eventi: [
      { type: 'RunStarted', input: { consegna: `usa ${CHIAVE} per entrare`, autore: 'persona' } },
      { type: 'TextMessageContent', messageId: 'm1', delta: `ok, ${RICERCA}` },
    ] } : null) },
    ...opzioni,
  }))
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(0, '127.0.0.1', ok) })
  t.after(() => new Promise((ok) => server.close(ok)))
  return `http://127.0.0.1:${server.address().port}`
}
const invia = (base, corpo, intestazioni = {}) => fetch(base + ROTTA, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: base, 'sec-fetch-site': 'same-origin', ...intestazioni },
  body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
})
const senzaValori = (testo, dove) => {
  for (const v of VALORI) {
    assert.ok(!testo.includes(v), `${dove}: il valore ${v.slice(0, 5)}… non deve comparire`)
    assert.ok(!testo.includes(encodeURIComponent(v)), `${dove}: il valore codificato non deve comparire`)
  }
}
/* tutto ciò che il processo scrive nei registri mentre la rotta lavora */
function ascoltaRegistri(t) {
  const scritto = []
  const vecchi = {}
  for (const k of ['log', 'info', 'warn', 'error', 'debug']) {
    vecchi[k] = console[k]
    console[k] = (...a) => { scritto.push(a.map(String).join(' ')); }
  }
  const stdout = process.stdout.write.bind(process.stdout)
  const stderr = process.stderr.write.bind(process.stderr)
  process.stdout.write = (x, ...r) => { scritto.push(String(x)); return stdout(x, ...r) }
  process.stderr.write = (x, ...r) => { scritto.push(String(x)); return stderr(x, ...r) }
  const ferma = () => { Object.assign(console, vecchi); process.stdout.write = stdout; process.stderr.write = stderr }
  t.after(ferma)
  return { scritto, ferma }
}

test('SEGN-P2-01 una chiave configurata di forma qualunque nella descrizione, nel titolo e nell estratto: mai nella risposta né nei registri', async (t) => {
  const base = await avvia(t)
  const registri = ascoltaRegistri(t)
  const corpi = [
    { tipo: 'bug', titolo: 'Errore del fornitore', descrizione: `la mia chiave è ${CHIAVE} e la ricerca ${RICERCA}`, diagnostica: 'Version: 0.2.8' },
    { tipo: 'bug', titolo: `chiave ${CHIAVE}`, descrizione: 'il titolo porta la chiave' },
    { tipo: 'wrong_answer', titolo: 'Estratto', descrizione: 'vedi i messaggi',
      estratto: true, sessionId: 'sess-chiave' },
  ]
  for (const corpo of corpi) {
    const r = await invia(base, corpo)
    const testo = await r.text()
    assert.equal(r.status, 200, testo.slice(0, 200))
    senzaValori(testo, corpo.titolo)
    const { data } = JSON.parse(testo)
    assert.ok(['pronta', 'bloccata'].includes(data.stato), data.stato)
    if (data.stato === 'pronta') {
      assert.match(data.url, /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/new\?template=desktop\.yml&/u)
      assert.equal(data.file.testo.startsWith(`# ${data.titolo}`), true, 'titolo pronto in testa al testo')
      assert.equal(typeof data.anteprima, 'string')
    }
  }
  registri.ferma()
  senzaValori(registri.scritto.join('\n'), 'registri')
  assert.ok(!registri.scritto.join('\n').includes('usa '), 'il testo ricevuto non va nei registri')
})

test('SEGN-P2-02 cura 3: la chiave nel solo titolo blocca, col nome del campo; la risposta non la porta', async (t) => {
  const base = await avvia(t)
  const risposta = await (await invia(base, { tipo: 'idea', titolo: `prova ${CHIAVE}` })).json()
  assert.equal(risposta.data.stato, 'bloccata')
  assert.equal(risposta.data.campo, 'titolo')
  assert.equal(risposta.data.url, null)
  assert.ok(!JSON.stringify(risposta).includes(CHIAVE))
})

test('SEGN-P2-03 TALOS_OFFLINE: stato fuori linea, nessun indirizzo, il testo del file resta; senza, l indirizzo c è', async (t) => {
  const base = await avvia(t)
  const prima = process.env.TALOS_OFFLINE
  t.after(() => { if (prima === undefined) delete process.env.TALOS_OFFLINE; else process.env.TALOS_OFFLINE = prima })
  process.env.TALOS_OFFLINE = '1'
  const fuori = (await (await invia(base, { tipo: 'bug', titolo: 'Fuori linea', descrizione: 'niente rete' })).json()).data
  assert.equal(fuori.stato, 'fuori-linea')
  assert.equal(fuori.url, null)
  assert.match(fuori.file.nome, /^talos-report-.*\.md$/u)
  assert.ok(fuori.file.testo.includes('niente rete'))
  process.env.TALOS_OFFLINE = '0'
  const dentro = (await (await invia(base, { tipo: 'bug', titolo: 'In linea', descrizione: 'rete' })).json()).data
  assert.equal(dentro.stato, 'pronta')
  assert.ok(dentro.url.startsWith('https://github.com/'))
})

test('SEGN-P2-04 le guardie delle scritture: gettone, Origin, tetto del corpo, corpo ammesso, solo POST', async (t) => {
  const TOKEN = 'gettone-di-prova-segnalazione-0123456789'
  const conGettone = await avvia(t, { senzaGettone: null, token: TOKEN })
  assert.equal((await invia(conGettone, { tipo: 'bug', titolo: 'x' })).status, 401, 'senza biscotto: 401')
  const base = await avvia(t)
  assert.equal((await invia(base, { tipo: 'bug', titolo: 'x' }, { origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' })).status, 403, 'altro sito: 403')
  const grande = await invia(base, { tipo: 'bug', titolo: 'x', descrizione: 'a'.repeat(300 * 1024) }).catch(() => null)
  assert.ok(!grande || grande.status >= 400, 'oltre il tetto: rifiutata')
  const errato = await invia(base, { tipo: 'bug', titolo: 'x', labels: 'evil' })
  assert.equal(errato.status, 400)
  const rotto = await invia(base, `{"tipo":"bug","titolo":"${CHIAVE}`)
  const testoRotto = await rotto.text()
  assert.equal(rotto.status >= 400, true)
  senzaValori(testoRotto, 'errore del JSON rotto')
  assert.notEqual((await fetch(base + ROTTA)).status, 200, 'GET no')
})
