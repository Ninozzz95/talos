/*
 * Riga 9 dell'owner (19/12/2026, «Tasto Crea utente»): l'apertura del terminale accetta solo la distro vera e un nome Linux, passa
 * argomenti come array e senza shell, e «Ricontrolla» svuota i fatti tenuti per la distro, così la carta di root non resta.
 * ⛔ Nessun terminale vero e nessun WSL vero: `spawnFn`, `statoFn` e `apriTerminaleFn` sono finti.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import { apriTerminaleCreaUtente, rispostaPostWsl, validaCreaUtente, scriptCreaUtente } from '../src/crea-utente-wsl.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { createPreferenzeWslStore } from '../src/preferenze-wsl-store.mjs'
import { fattiWslCache, dimenticaFattiWsl, distroSenzaUtenteNormale } from '../src/kernel/utente-wsl.mjs'

const STATO_ROOT = { disponibile: true, distro: 'Ubuntu', predefinitoRoot: true, utenteNormale: null }

function storeFinto({ aperture = [], dimenticate = [], stato = () => STATO_ROOT } = {}) {
  return createPreferenzeWslStore({
    statoFn: async () => stato(),
    apriTerminaleFn: async (r) => { aperture.push(r); return { aperto: true, via: 'wt' } },
    dimenticaFn: (d) => { dimenticate.push(d); return true },
    utenteWindowsFn: () => 'Giovanni',
  })
}

test('R9-S1: la rotta di apertura rifiuta una distro inventata e nomi con ; o $(', async () => {
  const aperture = []
  const store = storeFinto({ aperture })
  for (const corpo of [
    { distro: 'Inventata', nome: 'giovanni' },
    { distro: 'Ubuntu; calc', nome: 'giovanni' },
    { distro: 'Ubuntu', nome: 'a;calc' },
    { distro: 'Ubuntu', nome: '$(calc)' },
    { distro: 'Ubuntu', nome: 'Mario' },
    { distro: 'Ubuntu', nome: 'root' },
    { distro: 'Ubuntu', nome: 'a'.repeat(33) },
    { distro: 'Ubuntu', nome: 'giovanni', password: 'x' },
    { distro: 'Ubuntu' },
  ]) {
    await assert.rejects(rispostaPostWsl(store, '/api/v1/wsl/create-user', corpo), (e) => e.code === 'QUERY_INVALID', JSON.stringify(corpo))
  }
  assert.equal(aperture.length, 0, 'niente si apre con un corpo sbagliato')
  const esito = await rispostaPostWsl(store, '/api/v1/wsl/create-user', { distro: 'Ubuntu', nome: 'giovanni' })
  assert.deepEqual(esito, { aperto: true, via: 'wt', distro: 'Ubuntu', nome: 'giovanni' })
  assert.deepEqual(aperture, [{ distro: 'Ubuntu', nome: 'giovanni' }])
})

test('R9-S2: senza WSL nessuna distro è vera, e senza apertura configurata la risposta lo dice', async () => {
  const store = storeFinto({ stato: () => ({ disponibile: false }) })
  await assert.rejects(store.creaUtente({ distro: 'Ubuntu', nome: 'giovanni' }), (e) => e.code === 'QUERY_INVALID')
  const senza = createPreferenzeWslStore({ statoFn: async () => STATO_ROOT })
  await assert.rejects(senza.creaUtente({ distro: 'Ubuntu', nome: 'giovanni' }), (e) => e.code === 'WSL_STORE_UNAVAILABLE')
  assert.throws(() => validaCreaUtente({ distro: 'Ubuntu', nome: 'giovanni' }, []), (e) => e.code === 'QUERY_INVALID')
})

function spawnFinto(chiamate, { manca = new Set() } = {}) {
  return (programma, argomenti, opzioni) => {
    chiamate.push({ programma, argomenti, opzioni })
    const figlio = new EventEmitter()
    figlio.unref = () => {}
    queueMicrotask(() => (manca.has(programma) ? figlio.emit('error', Object.assign(new Error('ENOENT'), { code: 'ENOENT' })) : figlio.emit('spawn')))
    return figlio
  }
}

const ENV = { SystemRoot: 'C:\\Windows', LOCALAPPDATA: 'C:\\Users\\p\\AppData\\Local' }
const WSL = 'C:\\Windows\\System32\\wsl.exe'
const WT = 'C:\\Users\\p\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe'
const CONHOST = 'C:\\Windows\\System32\\conhost.exe'
const ARGOMENTI = ['-d', 'Ubuntu', '-u', 'root', '--exec', 'sh', '-c', 'adduser giovanni && usermod -aG sudo giovanni']

test('R9-S3: Windows Terminal per percorso assoluto, argomenti come array e senza shell; senza wt.exe, conhost.exe apre wsl.exe in una console vera', async () => {
  const chiamate = []
  assert.deepEqual(await apriTerminaleCreaUtente({ distro: 'Ubuntu', nome: 'giovanni' }, { spawnFn: spawnFinto(chiamate), env: ENV }), { aperto: true, via: 'wt' })
  assert.equal(chiamate.length, 1)
  assert.equal(chiamate[0].programma, WT)
  assert.deepEqual(chiamate[0].argomenti, ['new-tab', WSL, ...ARGOMENTI])
  assert.equal(chiamate[0].opzioni.shell, false)
  assert.equal(chiamate.some((c) => c.argomenti.some((a) => /password/iu.test(a))), false, 'la password non passa mai di qui')

  const ripiego = []
  assert.deepEqual(await apriTerminaleCreaUtente({ distro: 'Ubuntu', nome: 'giovanni' }, { spawnFn: spawnFinto(ripiego, { manca: new Set([WT]) }), env: ENV }), { aperto: true, via: 'console' })
  assert.deepEqual(ripiego.map((c) => c.programma), [WT, CONHOST])
  assert.deepEqual(ripiego[1].argomenti, [WSL, ...ARGOMENTI], 'conhost passa la riga a wsl.exe: nessun cmd.exe in mezzo')
  assert.equal(ripiego[1].opzioni.shell, false)

  const niente = []
  await assert.rejects(apriTerminaleCreaUtente({ distro: 'Ubuntu', nome: 'giovanni' }, { spawnFn: spawnFinto(niente, { manca: new Set([WT, CONHOST]) }), env: ENV }), (e) => e.code === 'WSL_STORE_UNAVAILABLE')
  const mai = []
  await assert.rejects(apriTerminaleCreaUtente({ distro: 'Ubuntu', nome: 'x$(calc)' }, { spawnFn: spawnFinto(mai), env: ENV }), (e) => e.code === 'QUERY_INVALID')
  await assert.rejects(apriTerminaleCreaUtente({ distro: 'Ubuntu & calc', nome: 'giovanni' }, { spawnFn: spawnFinto(mai), env: ENV }), (e) => e.code === 'QUERY_INVALID')
  assert.equal(mai.length, 0)
})

test('R9-S6: mai un nome nudo cercato nella cartella di lavoro; senza le variabili, C:\\Windows e niente wt.exe', async () => {
  const senza = []
  assert.deepEqual(await apriTerminaleCreaUtente({ distro: 'Ubuntu', nome: 'giovanni' }, { spawnFn: spawnFinto(senza), env: {} }), { aperto: true, via: 'console' })
  assert.deepEqual(senza.map((c) => c.programma), [CONHOST])
  assert.equal(senza[0].argomenti[0], WSL)
  const strane = []
  await apriTerminaleCreaUtente({ distro: 'Ubuntu', nome: 'giovanni' }, { spawnFn: spawnFinto(strane), env: { SystemRoot: 'Windows', LOCALAPPDATA: '%TEMP%\\x' } })
  assert.deepEqual(strane.map((c) => c.programma), [CONHOST], 'percorsi relativi o con % non valgono: ripiego')
  for (const c of [...senza, ...strane]) assert.match(c.programma, /^[A-Z]:\\/u, c.programma)
  for (const c of [...senza, ...strane]) assert.doesNotMatch(c.programma, /cmd\.exe$/iu, 'nessun cmd.exe: niente metacaratteri interpretati')
})

test('R9-S7: lo script di adduser non ha ; (separatore di wt e di sh) né metacaratteri di cmd fuori da &&', () => {
  for (const nome of ['giovanni', '_svc', 'a-b_c9', 'z'.repeat(32)]) {
    const script = scriptCreaUtente(nome)
    assert.doesNotMatch(script, /[;%^<>|"'`$\r\n]/u, script)
    assert.doesNotMatch(script.replace(/ && /gu, ' '), /&/u, script)
  }
})

test('R9-S8: al massimo un apertura ogni 10 s sul server; la seconda riceve WSL_CREATE_USER_TOO_SOON', async () => {
  const aperture = []
  let adesso = 1_000_000
  const store = createPreferenzeWslStore({ statoFn: async () => STATO_ROOT, apriTerminaleFn: async (r) => { aperture.push(r); return { aperto: true, via: 'wt' } }, adessoFn: () => adesso })
  await store.creaUtente({ distro: 'Ubuntu', nome: 'giovanni' })
  adesso += 9_999
  await assert.rejects(store.creaUtente({ distro: 'Ubuntu', nome: 'giovanni' }), (e) => e.code === 'WSL_CREATE_USER_TOO_SOON')
  assert.equal(aperture.length, 1)
  adesso += 1
  await store.creaUtente({ distro: 'Ubuntu', nome: 'giovanni' })
  assert.equal(aperture.length, 2)
})

async function bancoWsl(t, store) {
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, preferenzeWslStore: store })
  const server = createServer((req, res) => { if (req.headers['x-prova-dal-dispositivo']) req[ORIGINE_REMOTA] = { dispositivoId: 'pad' }; return app(req, res) })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r) }))
  const base = `http://127.0.0.1:${server.address().port}`
  const finestra = { origin: base, 'sec-fetch-site': 'same-origin' }
  return async (percorso, corpo, intestazioni = finestra) => (await fetch(`${base}${percorso}`, { method: 'POST', headers: { 'content-type': 'application/json', ...intestazioni }, body: JSON.stringify(corpo) })).status
}

test('R9-S9: Crea utente e Ricontrolla solo dalla finestra del PC (403 dal telefono, da un altro sito, senza Origin); la seconda apertura 429', async (t) => {
  const aperture = []
  const dimenticate = []
  const chiedi = await bancoWsl(t, storeFinto({ aperture, dimenticate }))
  const corpo = { distro: 'Ubuntu', nome: 'giovanni' }
  for (const [nome, intestazioni] of [['telefono', { 'x-prova-dal-dispositivo': '1' }], ['altro sito', { origin: 'https://cattivo.example', 'sec-fetch-site': 'cross-site' }], ['senza Origin', {}]]) {
    assert.equal(await chiedi('/api/v1/wsl/create-user', corpo, intestazioni), 403, nome)
    assert.equal(await chiedi('/api/v1/wsl/recheck', { distro: 'Ubuntu' }, intestazioni), 403, nome)
  }
  assert.equal(aperture.length, 0, 'nessuna apertura da fuori la finestra')
  assert.equal(dimenticate.length, 0)
  assert.equal(await chiedi('/api/v1/wsl/create-user', corpo), 200)
  assert.equal(await chiedi('/api/v1/wsl/create-user', corpo), 429)
  assert.equal(aperture.length, 1)
  assert.equal(await chiedi('/api/v1/wsl/recheck', { distro: 'Ubuntu' }), 200)
})

test('R9-S4: Ricontrolla svuota la memoria della distro, così la carta di root sparisce', async () => {
  fattiWslCache.set('Ubuntu', { quando: Date.now(), fatti: { utente: 'root', uid: 0, utenteNormale: null, montaggi: {} } })
  fattiWslCache.set('Debian', { quando: Date.now(), fatti: null })
  assert.equal(distroSenzaUtenteNormale(fattiWslCache.get('Ubuntu').fatti), true, 'prima: la carta di root c è')
  let fattiVeri = { ...STATO_ROOT }
  const store = createPreferenzeWslStore({
    statoFn: async () => ({ ...fattiVeri, utenteNormale: fattiWslCache.has('Ubuntu') ? null : 'giovanni' }),
    dimenticaFn: dimenticaFattiWsl,
    utenteWindowsFn: () => 'Giovanni',
  })
  await assert.rejects(rispostaPostWsl(store, '/api/v1/wsl/recheck', { distro: 'Inventata' }), (e) => e.code === 'QUERY_INVALID')
  await assert.rejects(rispostaPostWsl(store, '/api/v1/wsl/recheck', { distro: 'Ubuntu', altro: 1 }), (e) => e.code === 'QUERY_INVALID')
  assert.equal(fattiWslCache.has('Ubuntu'), true)
  const dopo = await rispostaPostWsl(store, '/api/v1/wsl/recheck', { distro: 'Ubuntu' })
  assert.equal(fattiWslCache.has('Ubuntu'), false, 'la memoria della distro è vuota')
  assert.equal(fattiWslCache.has('Debian'), true, 'le altre distro restano')
  assert.equal(dopo.wsl.utenteNormale, 'giovanni')
  assert.equal(dopo.utenteWindows, 'Giovanni')
  fattiWslCache.clear()
})

test('R9-S5: la preferenza di sempre passa ancora dalla stessa rotta, col solo campo atteso', async () => {
  const store = storeFinto()
  await assert.rejects(rispostaPostWsl(store, '/api/v1/wsl', { usaUtenteNormale: true, altro: 1 }), (e) => e.code === 'QUERY_INVALID')
  const stato = await rispostaPostWsl(store, '/api/v1/wsl', { usaUtenteNormale: false })
  assert.deepEqual(stato.preferenze, { usaUtenteNormale: false })
})
