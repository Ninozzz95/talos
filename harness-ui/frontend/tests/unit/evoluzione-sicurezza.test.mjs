import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { clic, documento, orologio } from './aiuto-dom-blocchi.mjs'
import { creaEvoluzioneUi } from '../../src/components/evoluzione.js'
import { segnaEsitoApprovazione } from '../../src/components/conversazione.js'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { rimuoviCartellaDiProva } from '../../../tests/aiuto/rimuovi-cartella-di-prova.mjs'

const frontend = fileURLToPath(new URL('../../', import.meta.url))
test('WOW-GATE-01', () => {
  const config = readFileSync(join(frontend, 'playwright.config.mjs'), 'utf8')
  assert.match(config.match(/testIgnore:\s*\[[^\]]+\]/u)?.[0] ?? '', /['"](?:\*\*\/)?evoluzione-wow\.spec\.mjs['"]/u)
})

test('WOW-GATE-02', (t) => {
  const borrowed = mkdtempSync(join(tmpdir(), 'borrowed-'))
  t.after(() => rimuoviCartellaDiProva(borrowed))
  writeFileSync(join(borrowed, 'keep'), 'mine')
  const env = { ...process.env, TALOS_WOW_RADICE: borrowed, TALOS_WOW_REGISTRO: join(borrowed, 'keep') }
  delete env.TEST_WORKER_INDEX
  const root = execFileSync(process.execPath, ['--max-old-space-size=8192', '--input-type=module', '-e',
    "import './playwright.evoluzione-wow.config.mjs'; process.stdout.write(process.env.TALOS_WOW_RADICE)"],
  { cwd: frontend, env, encoding: 'utf8', windowsHide: true })
  assert.equal(readFileSync(join(borrowed, 'keep'), 'utf8'), 'mine')
  assert.notEqual(root, borrowed)
  assert.equal(existsSync(root), false)
  assert.doesNotMatch(readFileSync(join(frontend, '../tests/aiuto/server-evoluzione-wow.mjs'), 'utf8'), /rmSync\(radice/u)
})

const azione = { tipo: 'creazione.attiva', idCreazione: 'crz_abcdef12', versione: 1, impronta: 'sha256:' + 'e'.repeat(64), soloSuQuestoPC: true }
const doc = { versione: 1, impronta: azione.impronta, documento: { createSurface: { components: [{ id: 'root', component: 'Pagina', titolo: 'Rilasci', figli: [] }] } },
  manifesto: { posti: [{ tipo: 'voce', luogo: 'talos:barra' }], capacita: { legge: [{ id: 'n', capacita: 'notes.list' }], fa: [{ id: 'manda', capacita: 'chat.send' }], rete: ['esempio.it'] } } }
const turno = () => new Promise((resolve) => setImmediate(resolve))

function scena(t) {
  const d = documento()
  const clock = orologio()
  const posts = []
  const carica = Promise.withResolvers()
  const osservatori = new Set()
  class Visibilita {
    constructor(fn) { this.fn = fn }
    observe(target) { this.target = target; osservatori.add(this) }
    disconnect() { osservatori.delete(this) }
  }
  const ha = { document: d, IntersectionObserver: Visibilita, setTimeout: clock.timer.setTimeout, clearTimeout: clock.timer.clearTimeout }
  for (const [k, v] of Object.entries(ha)) {
    const prima = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (prima === undefined) delete globalThis[k]; else globalThis[k] = prima })
  }
  const ui = creaEvoluzioneUi({ apiGet: () => carica.promise, apiPost: async (...a) => { posts.push(a) }, nellaChat: (c) => { d.body.append(c); return c } })
  const mostra = (...valori) => { for (const o of osservatori) o.fn((valori.length ? valori : [true]).map((si) => ({ target: o.target, isIntersecting: si, intersectionRatio: Number(si) }))) }
  return { d, ui, carica, posts, mostra, avanza: clock.avanza }
}

test('WOW-CONSENT-01', async (t) => {
  const s = scena(t)
  const c = s.ui.carta('r', azione, 's')
  const si = c.querySelector('.evo-carta__attiva')
  s.avanza(4000)
  assert.equal(si.disabled, true)
  clic(si)
  assert.equal(s.posts.length, 0)
  s.carica.resolve(doc)
  await turno()
  assert.match(c.textContent, /notes.list/u)
  assert.match(c.textContent, /esempio.it/u)
  s.avanza(2000)
  assert.equal(si.disabled, true)
  s.mostra()
  s.avanza(900)
  s.mostra(false)
  s.avanza(1000)
  assert.equal(si.disabled, true)
  s.mostra()
  s.avanza(999)
  assert.equal(si.disabled, true)
  s.avanza(1)
  assert.equal(si.disabled, false)
  clic(si); clic(si)
  assert.equal(s.posts.length, 1)
})

test('WOW-CONSENT-03', async (t) => {
  const s = scena(t)
  const c = s.ui.carta('r', azione, 's')
  const righe = c.querySelector('.evo-carta__righe')
  const si = c.querySelector('.evo-carta__attiva')
  const scroll = []
  righe.scrollIntoView = (opzioni) => scroll.push([righe.textContent.includes('Elenca le note') && c.querySelector('details').textContent.includes('notes.list'), opzioni])
  s.carica.resolve(doc)
  await turno()
  assert.deepEqual(scroll, [[true, { behavior: 'instant', block: 'center', inline: 'nearest' }]])
  s.mostra()
  s.avanza(900)
  s.mostra(true, false) // due soglie nello stesso frame, conta anche l'ultima
  s.avanza(1500)
  assert.equal(si.disabled, true)
  s.mostra()
  s.avanza(1000)
  assert.equal(si.disabled, false)
  assert.equal(scroll.length, 1)
})

test('WOW-CONSENT-01-failure', async (t) => {
  const s = scena(t)
  const c = s.ui.carta('r', azione, 's')
  s.carica.reject(new Error('offline'))
  await turno()
  s.mostra(); s.avanza(5000)
  assert.equal(c.querySelector('.evo-carta__attiva').disabled, true)
  assert.ok(c.querySelector('.evo-errore'))
  clic(c.querySelector('.evo-carta__no'))
  assert.equal(s.posts[0][1].approvato, false)
})

test('WOW-CONSENT-02', async (t) => {
  const s = scena(t)
  const ridotta = s.ui.carta(undefined, { tipo: azione.tipo, nome: 'Rilasci', daAttivareSulPC: true }, 's')
  assert.equal(ridotta.querySelectorAll('button').length, 0)
  assert.equal(ridotta.dataset.requestId, undefined)
  assert.equal(s.ui.carta('r0', azione, 's', true).querySelectorAll('button').length, 0)
  const c = s.ui.carta('r1', azione, 's')
  const si = c.querySelector('.evo-carta__attiva')
  segnaEsitoApprovazione(c, { approvato: true, altrove: true })
  s.carica.resolve(doc)
  await turno()
  s.mostra(); s.avanza(2000)
  assert.equal(c.querySelectorAll('button').length, 0)
  clic(si)
  assert.equal(s.posts.length, 0)
})

test('EV1-POLICY-01 disable card', async (t) => {
  const s = scena(t)
  const c = s.ui.carta('r', { ...azione, tipo: 'creazione.spegni' }, 's')
  s.carica.resolve(doc)
  await turno()
  assert.match(c.textContent, /Disattivare «Rilasci»/u)
  assert.equal(c.querySelector('.evo-carta__attiva').textContent, 'Disattiva')
})

test('WOW-PREVIEW-01 reconcile', (t) => {
  const { ui, d } = scena(t)
  const base = { messageId: 'm', activityType: 'talos.creazione.costruzione' }
  const albero = (...figli) => [{ id: 'root', component: 'Pagina', titolo: 'R', figli }, ...figli.map((id) => ({ component: 'Testo', id, testo: id }))]
  const start = () => ui.evento({ ...base, type: 'ActivitySnapshot', content: { componenti: albero('a', 'b'), finita: false } })
  const delta = (...ids) => ui.evento({ ...base, type: 'ActivityDelta', patch: [{ op: 'replace', path: '/componenti', value: albero(...ids) }] })
  const testi = () => d.body.querySelectorAll('.evo-testo').map((x) => x.textContent)
  start()
  const corpo = d.body.querySelector('.evo-corpo')
  Object.defineProperty(corpo, 'firstChild', { get: () => corpo.children[0] })
  delta('b', 'a')
  assert.deepEqual(testi(), ['b', 'a'])
  delta('b')
  assert.deepEqual(testi(), ['b'])
  delta('a', 'b')
  assert.deepEqual(d.body.querySelectorAll('.evo-nuovo').map((x) => x.dataset.componente), ['a'])
  start()
  assert.equal(d.body.querySelectorAll('.evo-cornice').length, 1)
  delta()
  assert.deepEqual(testi(), [])
})

test('WOW-PREVIEW-01 frozen', async (t) => {
  const s = scena(t)
  const c = s.ui.carta('r', azione, 's')
  const components = [{ ...doc.documento.createSurface.components[0], figli: ['p'] }, { id: 'p', component: 'Pulsante', testo: 'Vai' }]
  s.carica.resolve({ ...doc, documento: { createSurface: { components } } })
  await turno()
  assert.equal(c.querySelector('.evo-pagina__titolo')?.textContent, 'Rilasci')
  const p = c.querySelector('.evo-pulsante')
  assert.equal(p.getAttribute('aria-disabled'), 'true')
  clic(p)
  assert.equal(s.posts.length, 0)
  assert.equal(c.querySelector('.evo-carta__attiva').disabled, true)
  s.mostra(); s.avanza(1000)
  assert.equal(c.querySelector('.evo-carta__attiva').disabled, false)
})

test('WOW-PREVIEW-01 incomplete', async (t) => {
  const s = scena(t)
  const c = s.ui.carta('r', azione, 's')
  s.carica.resolve({ ...doc, documento: { createSurface: { components: [] } } })
  await turno()
  s.mostra(); s.avanza(1000)
  assert.equal(c.querySelector('.evo-carta__attiva').disabled, true)
})

test('WOW-GATE-02 shutdown', () => {
  const config = readFileSync(join(frontend, 'playwright.evoluzione-wow.config.mjs'), 'utf8')
  assert.match(config, /globalSetup: .*server-evoluzione-wow\.mjs/u)
  assert.doesNotMatch(config, /webServer:/u)
  const server = readFileSync(join(frontend, '../tests/aiuto/server-evoluzione-wow.mjs'), 'utf8')
  assert.match(server, /await uscita/u)
  assert.doesNotMatch(server, /process\.exit\(/u)
})

test('WOW-CONSENT-01 malformed', async (t) => {
  const s = scena(t)
  const c = s.ui.carta('r', azione, 's')
  s.carica.resolve({ ...doc, manifesto: { ...doc.manifesto, capacita: { ...doc.manifesto.capacita, rete: [null] } } })
  await turno()
  s.mostra(); s.avanza(1500)
  assert.equal(c.querySelector('.evo-carta__attiva').disabled, true)
  assert.ok(c.querySelector('.evo-errore'))
})

test('WOW-BIND-01 notification', (t) => {
  const s = scena(t)
  const e = { type: 'CUSTOM', name: 'talos.creazione.approvazioneFallita', value: { codice: 'POLITICA_CREAZIONI' } }
  s.ui.evento(e, true)
  assert.equal(s.d.body.textContent, '')
  s.ui.evento(e)
  assert.match(s.d.body.textContent, /consenso/iu)
})

test('WOW-ORIGIN-01 disclosure', async (t) => {
  const s = scena(t)
  const c = s.ui.carta('r', azione, 's')
  const components = [{ ...doc.documento.createSurface.components[0], figli: ['p'] },
    { id: 'p', component: 'Pulsante', testo: 'Vai', azione: { event: { name: 'chat.send', context: { talos_istruzione: 'manda', argomenti: { testo: 'Richiesta esatta' } } } } }]
  s.carica.resolve({ ...doc, documento: { createSurface: { components } } })
  await turno()
  assert.match(c.querySelectorAll('dd')[3].textContent, /scrive in questa chat.*Richiesta esatta/u)
})

test('WOW-CONSENT-01 mismatch', async (t) => {
  const s = scena(t)
  const c = s.ui.carta('r', azione, 's')
  s.carica.resolve({ ...doc, impronta: 'sha256:' + '8'.repeat(64) })
  await turno()
  s.mostra(); s.avanza(1500)
  assert.equal(c.querySelector('.evo-carta__attiva').disabled, true)
  assert.ok(c.querySelector('.evo-errore'))
  assert.equal(c.querySelector('.evo-versione'), null)
})

test('WOW-GATE-02 inherited', (t) => {
  const borrowed = mkdtempSync(join(tmpdir(), 'borrowed-'))
  t.after(() => rimuoviCartellaDiProva(borrowed))
  const output = execFileSync(process.execPath, ['--max-old-space-size=8192', '--input-type=module', '-e',
    "import config from './playwright.evoluzione-wow.config.mjs'; process.stdout.write(config.outputDir)"],
  { cwd: frontend, env: { ...process.env, TEST_WORKER_INDEX: '0', TALOS_WOW_RADICE: borrowed }, encoding: 'utf8', windowsHide: true })
  assert.notEqual(output, join(borrowed, 'risultati'))
})

function banco(t) {
  const { d } = scena(t)
  d.querySelector = (q) => d.body.querySelector(q)
  d.querySelectorAll = (q) => d.body.querySelectorAll(q)
  const barra = d.createElement('div')
  barra.className = 'talos-sidebar'
  const home = d.createElement('section')
  home.id = 'schermoHome'
  d.body.append(barra, home)
  const posts = []
  const versioni = new Map()
  const elenco = () => ({ creazioni: [...versioni].map(([id, v]) => ({ id, attiva: v.versione, stato: 'ACCESA', versioni: [v], ripristino: v.ripristino })) })
  const api = {
    apiGet: async (url) => url.endsWith('/creazioni') ? elenco() : versioni.get(url.split('/')[4]),
    apiPost: async (...a) => { posts.push(a) },
  }
  const regione = d.createElement('div')
  regione.id = 'regioneToast'
  d.body.append(regione)
  const toast = (titolo, messaggio, opzioni) => {
    const n = d.createElement('div')
    n.className = 'talos-toast'
    n.textContent = titolo
    const barra = d.createElement('div')
    barra.className = 'talos-toolbar'
    n.append(barra)
    if (opzioni.azione) {
      const b = d.createElement('button')
      b.textContent = opzioni.azione.etichetta
      b.addEventListener('click', opzioni.azione.esegui)
      barra.append(b)
    }
    regione.append(n)
    return n
  }
  const ui = creaEvoluzioneUi({ apiGet: (url) => api.apiGet(url), apiPost: (...a) => api.apiPost(...a), nellaChat: (n) => d.body.append(n),
    toast, chiudiToast: () => regione.replaceChildren(), apriMenuAzioni: (menu) => { api.menu = menu },
    sessione: () => api.sessione === undefined ? 'mia' : api.sessione, apriChat: (id) => api.apriChat(id) })
  return { d, home, barra, api, ui, versioni, elenco, posts }
}

test('WOW-R3-LANGUAGE', async (t) => {
  const prima = linguaCorrenteDiT()
  t.after(() => impostaLingua(prima))
  impostaLingua('en')
  const { d, ui, versioni, api } = banco(t)
  versioni.set(azione.idCreazione, doc)
  await ui.avvia(true)
  ui.carta('r', azione, 'mia')
  await turno()
  assert.equal(d.querySelector('.evo-carta__titolo').textContent, 'Activate “Rilasci” on this PC?')
  assert.equal(d.querySelector('.evo-barra__testa').textContent, 'Your creations')
  assert.match(d.querySelectorAll('dd')[2].textContent, /Lists notes/u)
  assert.match(d.querySelectorAll('dd')[3].textContent, /this chat/u)
  assert.equal(d.querySelector('.evo-carta__attiva').textContent, 'Activate')
  impostaLingua('it')
  ui.ritraduci()
  assert.equal(d.querySelector('.evo-barra__testa').textContent, 'Le tue creazioni')
  assert.equal(d.querySelector('.evo-carta__attiva').textContent, 'Attiva')
  impostaLingua('en')
  api.apiGet = async () => { throw new Error('dettagli privati') }
  ui.carta('e', azione, 'mia')
  await turno()
  assert.match(d.querySelector('.evo-errore').textContent, /permissions/u)
  assert.doesNotMatch(d.body.textContent, /dettagli privati/u)
})

test('WOW-R3-TOAST', async (t) => {
  const { d, ui, versioni, api } = banco(t)
  versioni.set(azione.idCreazione, doc)
  ui.evento({ type: 'CUSTOM', name: 'talos.creazione.attivata', value: azione })
  await turno()
  const avviso = () => d.querySelector('#regioneToast .talos-toast.evo-avviso')
  assert.ok(avviso())
  assert.equal(avviso().querySelector('button').textContent, 'Disattiva')
  assert.equal(avviso().querySelectorAll('button').length, 1)
  api.apiPost = async () => { throw new Error('offline') }
  clic(avviso().querySelector('button'))
  await turno()
  assert.match(avviso().textContent, /Riprova/u)
  await ui.avvia(false)
  assert.equal(avviso(), null)
})

test('WOW-R3-RESTORE', async (t) => {
  const { d, ui, versioni, api, posts } = banco(t)
  const id = azione.idCreazione
  versioni.set(id, { ...doc, versione: 3, ripristino: { versione: 1, sessionId: 'mia' } })
  await ui.avvia(true)
  const menu = d.querySelector('.evo-barra__menu')
  assert.ok(menu)
  clic(menu)
  assert.deepEqual(api.menu.voci.map((v) => v.etichetta), ['Torna alla versione precedente', 'Disattiva'])
  api.menu.voci[0].azione()
  api.menu.voci[0].azione()
  await turno()
  assert.deepEqual(posts, [[`/api/v1/creazioni/${id}/request_rollback`, { impronta: doc.impronta, versione: 1, sessionId: 'mia' }]])
  assert.equal(d.querySelector('.evo-barra__voce').dataset.creazione, id)
  await ui.avvia(false)
  api.menu.voci[0].azione()
  assert.equal(posts.length, 1)
})

test('WOW-R3-OFF confirmed status', async (t) => {
  const { d, ui, versioni, api } = banco(t)
  versioni.set(azione.idCreazione, doc)
  await ui.avvia(true)
  api.apiPost = async () => { versioni.clear(); return { stato: 'SPENTA' } }
  clic(d.querySelector('.evo-barra__annulla'))
  await turno()
  assert.equal(d.querySelector('#regioneToast .evo-avviso')?.textContent, '«Rilasci» è disattivata.')
  assert.equal(d.querySelector('.evo-barra'), null)
  await ui.avvia(false)
  assert.equal(d.querySelector('.evo-avviso'), null)
})

test('WOW-R3-ORIGIN open chat and pending replay', async (t) => {
  const { d, ui, versioni, api, posts } = banco(t)
  versioni.set(azione.idCreazione, { ...doc, versione: 2, ripristino: { versione: 1, sessionId: 'mia' } })
  ui.evento({ type: 'CUSTOM', name: 'talos.creazione.attivata', value: { ...azione, versione: 2 } })
  await turno()
  api.sessione = null
  api.apriChat = (id) => { api.sessione = id; return true } // chat già caricata, cambia soltanto la vista
  clic(d.querySelector('.evo-avviso button'))
  await turno()
  assert.equal(posts.length, 1)
  assert.equal(posts[0][1].sessionId, 'mia')
  api.sessione = 'altra'
  api.apriChat = (id) => { api.sessione = id; return false }
  clic(d.querySelector('.evo-barra__menu'))
  api.menu.voci[0].azione()
  assert.equal(posts.length, 1)
  const fine = { type: 'CUSTOM', name: 'talos.fine-rigiocata' }
  ui.evento(fine, true)
  ui.evento(fine, true)
  await turno()
  assert.equal(posts.length, 2)
  assert.equal(posts[1][1].sessionId, 'mia')
})

test('WOW-RENDER-01', async (t) => {
  const { home, barra, d, ui, versioni, posts } = banco(t)
  const id = azione.idCreazione
  const components = [
    { id: 'root', component: 'Pagina', titolo: 'Prove', figli: ['c'] },
    { id: 'c', component: 'Colonna', figli: ['s', 'lista', 'p'] },
    { id: 's', component: 'Sezione', titolo: 'Rilasci', figli: ['t'] },
    { id: 't', component: 'Testo', testo: { '@path': '/stato/nome' } },
    { id: 'lista', component: 'Elenco', voci: { componentId: 'v', path: '/dati/righe' } },
    { id: 'v', component: 'Testo', testo: { '@path': 'nome' } },
    { id: 'p', component: 'Pulsante', testo: 'Chiedi', azione: { event: { name: 'talos_chat_send', context: { testo: 'Riassumi' } } } },
  ]
  versioni.set(id, { ...doc, manifesto: { ...doc.manifesto, posti: [{ tipo: 'home', luogo: 'talos:home' }] },
    documento: { createSurface: { components, dataModel: { stato: { nome: 'Oggi' }, dati: { righe: [{ nome: 'uno' }, { nome: 'due' }] } } } } })
  await ui.avvia(true)
  assert.equal(barra.querySelector('.evo-barra__voce'), null)
  clic(home.querySelector('.evo-barra__apri'))
  const vista = d.querySelector('.evo-vista')
  assert.match(vista.textContent, /RilasciOggiunodue/u)
  assert.doesNotMatch(vista.textContent, /object Object/u)
  clic(vista.querySelector('.evo-pulsante'))
  const [uso, ...azioni] = posts
  assert.equal(uso[0], '/api/v1/creazioni/' + id + '/gestione/uso')
  assert.deepEqual(uso[1], { versione: 1, impronta: doc.impronta, esito: 'completa', aperturaId: uso[1].aperturaId })
  assert.match(uso[1].aperturaId, /^[0-9a-f-]{36}$/u)
  assert.deepEqual(azioni, [['/api/v1/creazioni/' + id + '/azioni', { azione: 'manda', impronta: doc.impronta, testo: 'Riassumi' }]])
  ui.carta('r', azione, 's')
  await turno()
  assert.match(d.querySelectorAll('dd')[1].textContent, /Home/u)
  assert.match(d.querySelectorAll('dd')[3].textContent, /Riassumi/u)
})

test('WOW-UNDO-01', async (t) => {
  const { d, api, ui, versioni, elenco } = banco(t)
  versioni.set('crz_primo01', doc)
  versioni.set('crz_altro02', doc)
  await ui.avvia(true)
  const voci = () => d.querySelectorAll('.evo-barra__voce')
  clic(voci()[1].querySelector('.evo-barra__apri'))
  const vistaB = d.querySelector('.evo-vista')
  const pendente = Promise.withResolvers()
  const get = api.apiGet
  const vecchio = elenco()
  api.apiGet = (url) => url.endsWith('/creazioni') ? pendente.promise : get(url)
  const ricarica = ui.avvia(true)
  api.apiGet = get
  api.apiPost = async () => { versioni.delete('crz_primo01') }
  clic(voci()[0].querySelector('.evo-barra__annulla'))
  await turno()
  assert.equal(vistaB.isConnected, true)
  versioni.set('crz_primo01', doc) // il documento storico si può ancora leggere
  pendente.resolve(vecchio)
  await ricarica
  assert.deepEqual(voci().map((n) => n.dataset.creazione), ['crz_altro02'])
  api.apiPost = async () => { throw new Error('offline') }
  clic(voci()[0].querySelector('.evo-barra__annulla'))
  await turno()
  assert.match(d.querySelector('.evo-errore')?.textContent ?? '', /riprova/iu)
  assert.equal(vistaB.isConnected, true)
  api.apiGet = async () => { throw new Error('offline') }
  await ui.avvia(true)
  assert.equal(voci().length, 0)
  assert.equal(vistaB.isConnected, false)
})

test('WOW-UNDO-01 version', async (t) => {
  const { d, ui, api, versioni } = banco(t)
  const id = azione.idCreazione
  versioni.set(id, doc)
  await ui.avvia(true)
  clic(d.querySelector('.evo-barra__apri'))
  const ritardo = Promise.withResolvers()
  api.apiPost = () => ritardo.promise
  clic(d.querySelector('.evo-barra__annulla'))
  versioni.set(id, { ...doc, versione: 2, impronta: 'seconda' })
  ui.evento({ type: 'CUSTOM', name: 'talos.creazione.attivata', value: { idCreazione: id, versione: 2 } })
  await turno()
  ritardo.resolve()
  await turno()
  assert.equal(d.querySelectorAll('.evo-barra__voce').length, 1)
  assert.equal(d.querySelector('.evo-vista'), null)
  assert.ok(d.querySelector('.evo-avviso'))
})

test('WOW-STREAM-01 release', (t) => {
  const { d, ui } = scena(t)
  const base = { messageId: 'p', activityType: 'talos.creazione.costruzione' }
  const albero = (titolo) => [{ id: 'root', component: 'Pagina', titolo, figli: [] }]
  ui.evento({ ...base, type: 'ActivitySnapshot', content: { componenti: albero('Prima'), finita: false } })
  const delta = (titolo) => ui.evento({ ...base, type: 'ActivityDelta', patch: [
    { op: 'replace', path: '/componenti', value: albero(titolo) }, { op: 'replace', path: '/finita', value: true }] })
  delta('Ultima')
  delta('Tardiva')
  assert.equal(d.body.querySelector('.evo-pagina__titolo').textContent, 'Ultima')
})

test('WOW-OFF-01', async (t) => {
  const { d, ui, api, versioni } = banco(t)
  versioni.set(azione.idCreazione, doc)
  const get = api.apiGet
  const richieste = []
  api.apiGet = (url) => { richieste.push(url); return get(url) }
  for (const flag of [undefined, false, 'true']) await ui.avvia(flag)
  assert.deepEqual(richieste, [])
  assert.equal(d.querySelector('.evo-barra'), null)
  await ui.avvia(true)
  assert.equal(richieste.length, 2)
  assert.ok(d.querySelector('.evo-barra'))
  await ui.avvia(false)
  assert.equal(d.querySelector('.evo-barra'), null)
  assert.equal(richieste.length, 2)
})

test('WOW-RENDER-01 blocks', async (t) => {
  const { home, d, ui, versioni } = banco(t)
  const note = d.createElement('section')
  note.id = 'schermoNote'
  d.body.append(note)
  const components = [
    { id: 'root', component: 'Pagina', titolo: 'Stato', figli: ['a', 's', 'p'] },
    { id: 'a', component: 'Avviso', idDelBlocco: 'avviso', titolo: 'Importante', tono: 'info', testo: 'Aggiornamento' },
    { id: 's', component: 'Se', se: { '@path': '/stato/ok' }, allora: 'si', altrimenti: 'no' },
    { id: 'si', component: 'Testo', testo: 'Completato' }, { id: 'no', component: 'Testo', testo: 'In corso' },
    { id: 'p', component: 'Pulsante', testo: 'Cambia', azione: { functionCall: { '@call': 'talos_imposta', args: { percorso: '/stato/ok', valore: true } } } },
  ]
  versioni.set(azione.idCreazione, { ...doc, manifesto: { ...doc.manifesto, posti: [{ tipo: 'home' }, { tipo: 'voce', luogo: 'talos:voce/note' }] },
    documento: { createSurface: { components, dataModel: { stato: { ok: false } } } } })
  await ui.avvia(true)
  clic(home.querySelector('.evo-barra__apri'))
  const vista = d.querySelector('.evo-vista')
  assert.match(vista.textContent, /Aggiornamento.*In corso/u)
  assert.equal(vista.querySelector('.gu').hasAttribute('aria-busy'), false)
  clic(vista.querySelector('.evo-pulsante'))
  assert.match(vista.textContent, /Completato/u)
  assert.ok(note.querySelector('.evo-barra__apri'))
})
