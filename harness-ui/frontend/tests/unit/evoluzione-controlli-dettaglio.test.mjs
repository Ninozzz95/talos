// «See the checks» in the drawer of a creation: the same sheet as the card when the checks were recorded, today's words when not.
import test from 'node:test'
import assert from 'node:assert/strict'
import { clic, documento } from './aiuto-dom-blocchi.mjs'
import { creaEvoluzioneUi } from '../../src/components/evoluzione.js'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { seminaGestione } from '../../../tests/aiuto/evoluzione-gestione-fixture.mjs'

const turno = () => new Promise(resolve => setImmediate(resolve))
const VERDI = { esito: 'verde', superati: 2, esiti: [{ id: 'schema', esito: 'ok' }, { id: 'stili', esito: 'ok' }] }

async function dettaglio(t, controlli, { tel = false } = {}) {
  const d = documento(), crea = d.createElement
  d.createElement = tag => {
    const n = crea(tag)
    if (tag === 'dialog') {
      n.showModal = () => { n.open = true }
      n.close = () => { n.open = false }
    }
    return n
  }
  d.querySelector = s => d.body.querySelector(s)
  d.querySelectorAll = s => d.body.querySelectorAll(s)
  const prima = linguaCorrenteDiT(), media = globalThis.matchMedia
  impostaLingua('it')
  globalThis.document = d
  if (tel) globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
  t.after(() => { delete globalThis.document; globalThis.matchMedia = media; impostaLingua(prima) })
  const nodo = (id, classe = '', padre = d.body) => {
    const n = d.createElement('div')
    n.id = id
    n.className = classe
    padre.append(n)
    return n
  }
  nodo('centro')
  const barra = nodo('barra', 'talos-sidebar')
  const brand = nodo('brand', 'talos-brand', barra)
  nodo('azioni', 'talos-sidebar__actions', barra).append(d.createElement('input'))
  for (const id of ['notificationsBtn', 'telefoniRemoto', 'sessionsCollapseBtn']) nodo(id, '', brand).setAttribute('aria-label', id)
  const gruppo = nodo('gruppoStrumenti', '', barra)
  const officina = nodo('officina', '', gruppo)
  officina.dataset.vaia = 'officina'
  nodo('nomeOfficina', 'talos-nav-item__label', officina)
  nodo('dottore', '', gruppo).dataset.vaia = 'doctor'
  nodo('sessioni', 'talos-sidebar__sessions', barra)
  const chiama = (await seminaGestione(t, {})).api()
  const views = [], invii = [], memoria = new Map()
  const esegui = async (url, corpo) => {
    if (corpo) invii.push(url)
    const r = await chiama(url.slice('/api/v1/creazioni/'.length), corpo, {})
    if (r.errore) throw new Error(r.errore.code)
    const c = r.dati.creazione ?? r.dati
    if ('controlli' in c) c.controlli = structuredClone(controlli)
    return r.dati
  }
  const ui = creaEvoluzioneUi({ apiGet: esegui, apiPost: esegui, views, toast: () => d.createElement('div'),
    setView: vista => { for (const n of views) n.hidden = vista !== n.dataset.view },
    storage: { getItem: k => memoria.get(k), setItem: (k, v) => memoria.set(k, v) },
    apriMenuAzioni: () => ({ chiudi() {} }), nellaChat: n => n, sessione: () => null, apriChat: () => true, nuovaCreazione() {} })
  await ui.avvia(true)
  clic(d.querySelector('.evo-gestione-nav'))
  await turno()
  if (tel) { clic(d.querySelector('.evo-riga .evo-apri')); await turno() }
  const q = s => d.body.querySelector(s)
  const tasto = q('.evo-lato').querySelectorAll('button').find(n => n.textContent === 'Vedi i controlli')
  assert.ok(tasto, 'the drawer has the button')
  return { q, d, tasto, invii, parole: () => q('.evo-lato').querySelectorAll('[role=status]').map(n => n.textContent).join('|') }
}

test('CHECKS-01 recorded checks open the same sheet as the card, one at a time, and it closes', async t => {
  const { q, d, tasto, invii } = await dettaglio(t, VERDI)
  clic(tasto)
  clic(tasto)
  assert.equal(d.body.querySelectorAll('dialog').length, 1)
  const foglio = q('dialog')
  assert.ok(foglio.open)
  assert.equal(foglio.getAttribute('aria-label'), 'Vedi i controlli')
  assert.equal(foglio.querySelector('.evo-pill.ok')?.textContent, '2 superati')
  assert.equal(foglio.querySelectorAll('.evo-prove dt').length, 2)
  assert.ok(foglio.querySelector('h3').textContent.includes(q('.evo-lato-testa h3').textContent))
  assert.ok(foglio.querySelector('.evo-permessi'), 'what it reads and does is there too')
  foglio.dispatchEvent(new Event('cancel', { cancelable: true }))
  assert.equal(q('dialog'), null)
  assert.equal(foglio.open, false)
  assert.ok(q('.evo-lato'), 'the drawer stays')
  clic(tasto)
  assert.ok(q('dialog')?.open, 'it opens again')
  assert.deepEqual(invii, [])
})

test('CHECKS-02 a check that did not pass is never shown as green', async t => {
  const { q, tasto } = await dettaglio(t, { esito: 'verde', superati: 1, esiti: [{ id: 'schema', esito: 'ok' }, { id: 'stili', esito: 'assente' }] })
  clic(tasto)
  assert.equal(q('dialog .evo-pill.ok'), null)
  assert.equal(q('dialog .evo-pill.warn')?.textContent, '1 superati')
})

test('CHECKS-03 without recorded checks no empty sheet: the drawer says it in words', async t => {
  for (const [controlli, atteso] of [[null, /Controlli non disponibili/u], [{ esito: 'verde', esiti: [], superati: 0 }, /Controlli superati/u],
    [{ esito: 'verde' }, /Controlli superati/u]]) {
    await t.test(JSON.stringify(controlli), async t => {
      const { q, tasto, parole } = await dettaglio(t, controlli)
      clic(tasto)
      assert.equal(q('dialog'), null)
      assert.match(parole(), atteso)
    })
  }
})

test('CHECKS-04 on the phone the sheet uses the compact form of the card', async t => {
  const { q, tasto } = await dettaglio(t, VERDI, { tel: true })
  clic(tasto)
  assert.equal(q('dialog summary .evo-pill.ok')?.textContent, '2 superati')
})
