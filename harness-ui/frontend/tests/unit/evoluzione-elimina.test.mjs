// «Delete permanently» on the page: where it can be started, what its card says, and which key does what.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { clic, documento, orologio } from './aiuto-dom-blocchi.mjs'
import { creaEvoluzioneUi } from '../../src/components/evoluzione.js'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { seminaGestione } from '../../../tests/aiuto/evoluzione-gestione-fixture.mjs'

const turno = () => new Promise(resolve => setImmediate(resolve))
const azione = { tipo: 'creazione.elimina', idCreazione: 'crz_diario01', versione: 6, impronta: 'sha256:' + 'e'.repeat(64),
  nome: 'Diario palestra', soloSuQuestoPC: true, cancellazioneCritica: true }

function pagina(t, lingua = 'it') {
  const d = documento()
  d.querySelector = s => d.body.querySelector(s)
  d.querySelectorAll = s => d.body.querySelectorAll(s)
  const clock = orologio()
  const osservatori = new Set()
  class Visibilita {
    constructor(fn) { this.fn = fn }
    observe(target) { this.target = target; osservatori.add(this) }
    disconnect() { osservatori.delete(this) }
  }
  const prima = linguaCorrenteDiT()
  impostaLingua(lingua)
  t.after(() => impostaLingua(prima))
  const ha = { document: d, IntersectionObserver: Visibilita, setTimeout: clock.timer.setTimeout, clearTimeout: clock.timer.clearTimeout }
  for (const [k, v] of Object.entries(ha)) {
    const vecchio = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (vecchio === undefined) delete globalThis[k]; else globalThis[k] = vecchio })
  }
  const mostra = (quota = 1) => { for (const o of osservatori) o.fn([{ target: o.target, isIntersecting: quota > 0, intersectionRatio: quota }]) }
  // What Enter does in a browser: it presses the focused button, unless that button is off.
  const invio = () => { const n = d.activeElement; if (n?.tagName?.toLowerCase() === 'button' && !n.disabled) clic(n) }
  return { d, mostra, invio, avanza: clock.avanza, osservatori }
}

function scena(t, { lingua, guasto = false } = {}) {
  const p = pagina(t, lingua)
  const posts = [], letture = []
  const s = { ...p, posts, letture, guasto }
  s.ui = creaEvoluzioneUi({ apiGet: async url => { letture.push(url); return { creazioni: [] } },
    apiPost: async (...a) => { posts.push(a); if (s.guasto) throw new Error('prova') },
    nellaChat: c => { p.d.body.append(c); return c } })
  return s
}

/** The Creations screen over the real server commands, with six seeded creations. */
async function schermata(t, opzioni = {}) {
  const { d } = pagina(t)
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
  for (const id of ['notificationsBtn', 'telefoniRemoto', 'sessionsCollapseBtn']) nodo(id, '', brand)
  nodo('gruppoStrumenti', '', barra)
  nodo('sessioni', 'talos-sidebar__sessions', barra)
  const { api } = await seminaGestione(t, opzioni)
  const chiama = api()
  const b = { d, views: [], invii: [], viste: [], menu: null }
  const esegui = async (url, corpo) => {
    if (corpo) b.invii.push([url, corpo])
    if (b.guasto && corpo) throw new Error('prova')
    const r = await chiama(url.slice('/api/v1/creazioni/'.length), corpo, {
      ...(opzioni.remoto && { daFinestraPC: false }),
      richiediRipresaCreazione: (richiesta, carta) => { b.carta = { richiesta, carta }; return { ok: true, risposta: new Promise(() => {}) } },
      pendenteCreazione: () => null,
    })
    if (r.errore) throw new Error(r.errore.code)
    return b.altraRisposta && corpo ? { ...r.dati, versione: 99 } : r.dati
  }
  b.ui = creaEvoluzioneUi({ apiGet: esegui, apiPost: esegui, views: b.views, toast: () => d.createElement('div'),
    setView: vista => { b.viste.push(vista); for (const n of b.views) n.hidden = vista !== n.dataset.view },
    storage: { getItem() {}, setItem() {} },
    apriMenuAzioni: o => { b.menu = o; return { chiudi() { b.menu = null } } },
    nellaChat: n => { d.body.append(n); return n },
    sessione: () => b.chat, apriChat: id => { b.chat = id; return true } })
  await b.ui.avvia(true)
  clic(d.querySelector('.evo-gestione-nav'))
  await turno()
  b.voce = async i => {
    clic(d.querySelectorAll('.evo-apri')[i])
    await turno()
    clic(d.querySelector('.evo-lato .evo-altro'))
    return b.menu.voci.find(v => v.etichetta === 'Elimina per sempre')
  }
  return b
}

test('DELETE-MENU-01 on the PC an archived creation asks for the card, in its own chat', async t => {
  const b = await schermata(t)
  assert.equal(await b.voce(4), undefined, 'only from the archive')
  const voce = await b.voce(5)
  assert.equal(voce.indisponibile, undefined)
  assert.equal(voce.pericoloso, true)
  b.viste.length = 0
  voce.azione()
  await turno(); await turno()
  assert.equal(b.chat, 'mia')
  assert.deepEqual(b.invii.map(([url]) => url), ['/api/v1/creazioni/crz_diario01/gestione/elimina-per-sempre'])
  assert.deepEqual(Object.keys(b.invii[0][1]).sort(), ['impronta', 'revisione', 'versione'])
  assert.equal(b.carta.carta.tipo, 'creazione.elimina')
  assert.equal(b.carta.richiesta.sessionId, 'mia')
  assert.deepEqual(b.viste, [], 'the page stays on the chat, where the card is')
  assert.equal(b.d.querySelector('.evo-riprova'), null)
})

test('DELETE-MENU-02 a failed or mismatched start goes back to Creations and says so', async t => {
  for (const modo of ['guasto', 'altraRisposta']) {
    const b = await schermata(t)
    const voce = await b.voce(5)
    b[modo] = true
    b.viste.length = 0
    voce.azione()
    await turno(); await turno()
    assert.deepEqual(b.viste, ['creazione'], modo)
    assert.ok(b.d.querySelector('.evo-riprova'), modo)
  }
})

test('DELETE-PHONE-02 away from the PC the entry is off and says why', async t => {
  const b = await schermata(t, { remoto: true })
  const voce = await b.voce(5)
  assert.equal(voce.azione, undefined)
  assert.equal(voce.indisponibile, 'Si elimina solo dalla finestra di TALOS sul PC.')
  assert.deepEqual(b.invii, [])
})

const TESTI = {
  it: ['Eliminare per sempre «Diario palestra»?', 'Tutte le sue versioni. Non si può annullare.', 'Annulla', 'Elimina per sempre'],
  en: ['Delete “Diario palestra” permanently?', 'All of its versions. This cannot be undone.', 'Cancel', 'Delete permanently'],
}
for (const [lingua, [titolo, effetto, annulla, elimina]] of Object.entries(TESTI)) test('DELETE-CARD-01 the words of the card, ' + lingua, t => {
  const s = scena(t, { lingua })
  const c = s.ui.carta('r1', azione, 'mia')
  assert.equal(c.dataset.requestId, 'r1')
  assert.equal(c.querySelector('.evo-carta__titolo').textContent, titolo)
  assert.equal(c.querySelector('dd').textContent, effetto)
  assert.equal(c.querySelector('.evo-carta__no').textContent, annulla)
  assert.equal(c.querySelector('.evo-carta__attiva').textContent, elimina)
  assert.match(c.querySelector('.evo-carta__dettagli code').textContent, /crz_diario01 · v6 · sha256:/u)
  assert.equal(c.getAttribute('role'), 'alertdialog')
  const perId = id => c.querySelector('#' + c.getAttribute(id)).textContent
  assert.equal(perId('aria-labelledby'), titolo)
  assert.match(perId('aria-describedby'), new RegExp(effetto.replaceAll('.', '\\.') + '$', 'u'))
  assert.deepEqual(s.letture, [], 'nothing to preview: the versions are going away')
})

test('DELETE-FOCUS-01 the card opens on Cancel and an immediate Enter deletes nothing', async t => {
  const s = scena(t)
  const c = s.ui.carta('r1', azione, 'mia')
  assert.equal(s.d.activeElement, c.querySelector('.evo-carta__no'))
  s.mostra()
  s.invio()
  await turno()
  assert.deepEqual(s.posts, [['/api/v1/sessions/mia/approve', { requestId: 'r1', approvato: false }]])
  assert.equal(c.querySelector('.evo-carta__bottoni'), null)
  assert.equal(c._rispostaDataQui(), true)
})

test('DELETE-DELAY-01 the delete button works only after a second in full view', async t => {
  const s = scena(t)
  const c = s.ui.carta('r1', azione, 'mia')
  const si = c.querySelector('.evo-carta__attiva')
  s.avanza(5000)
  assert.equal(si.disabled, true, 'never seen')
  s.mostra(0.5); s.avanza(5000)
  assert.equal(si.disabled, true, 'half seen')
  s.mostra(); s.avanza(999)
  clic(si)
  s.mostra(0); s.avanza(5000)
  assert.equal(si.disabled, true, 'left before the second was over')
  s.mostra(); s.avanza(500)
  s.d.hidden = true
  s.d.dispatchEvent(new Event('visibilitychange'))
  s.avanza(5000)
  assert.equal(si.disabled, true, 'window hidden')
  assert.deepEqual(s.posts, [])
  s.d.hidden = false
  s.d.dispatchEvent(new Event('visibilitychange'))
  s.avanza(1000)
  assert.equal(si.disabled, false)
  assert.equal(s.osservatori.size, 0)
  clic(si); clic(si)
  await turno()
  assert.deepEqual(s.posts, [['/api/v1/sessions/mia/approve', { requestId: 'r1', approvato: true }]])
})

test('DELETE-RETRY-01 an answer that did not leave can be given again', async t => {
  const s = scena(t, { guasto: true })
  const c = s.ui.carta('r1', azione, 'mia')
  clic(c.querySelector('.evo-carta__no'))
  await turno()
  assert.equal(c.querySelector('.evo-errore').textContent, 'Risposta non inviata. Riprova.')
  assert.equal(c.querySelector('.evo-carta__attiva').disabled, true, 'a failed no never opens the yes')
  assert.equal(c._rispostaDataQui(), false)
  s.guasto = false
  clic(c.querySelector('.evo-carta__no'))
  await turno()
  assert.equal(s.posts.length, 2)
  assert.equal(c.querySelector('.evo-errore'), null)
  assert.equal(c.querySelector('.evo-carta__bottoni'), null)
})

test('DELETE-INERT-01 in the history and away from the PC there is nothing to press', t => {
  const s = scena(t)
  for (const c of [s.ui.carta('r1', azione, 'mia', true), s.ui.carta('r2', { ...azione, soloSuQuestoPC: undefined }, 'mia'),
    s.ui.carta('r3', { tipo: 'creazione.attiva', daAttivareSulPC: true, nome: azione.nome }, 'mia')]) {
    assert.equal(c.querySelector('button'), null)
    assert.equal(c.dataset.requestId, undefined)
    assert.match(c.textContent, /Diario palestra/u)
  }
  assert.equal(s.d.activeElement?.tagName?.toLowerCase() === 'button', false)
})

test('DELETE-MENU-03 with the Creations screen on, the card is the delete card', async t => {
  const b = await schermata(t)
  const c = b.ui.carta('r1', azione, 'mia')
  assert.equal(c.querySelector('.evo-carta__titolo').textContent, TESTI.it[0])
  assert.equal(b.d.querySelector('.evo-revisione'), null)
})

test('DELETE-EVENT-01 a deleted creation leaves the screen by itself', async t => {
  const s = scena(t)
  s.ui.evento({ type: 'CUSTOM', name: 'talos.creazione.eliminata', value: { idCreazione: azione.idCreazione, versione: 6 } }, true)
  await turno()
  assert.deepEqual(s.letture, [], 'the history says nothing new')
  s.ui.evento({ type: 'CUSTOM', name: 'talos.creazione.eliminata', value: { idCreazione: azione.idCreazione, versione: 6 } })
  await turno()
  assert.deepEqual(s.letture, ['/api/v1/creazioni'])
})

test('DELETE-ROUTE-01 the chat never gives this request to the generic card', () => {
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8')
  const via = app.match(/if \((.+?)\) return evoluzioneUi\(\)\?\.carta\(/u)[1]
  const inerte = app.match(/if \((\[[^\]]*'creazione\.attiva'[^\]]*\]\.includes\(evento\.azione\?\.tipo\))/u)[1]
  for (const [tipo, atteso] of [['creazione.elimina', true], ['creazione.attiva', true], ['creazione.spegni', true], ['shell', false]]) {
    assert.equal(runInNewContext(via, { azione: { tipo } }), atteso, tipo)
    assert.equal(runInNewContext(inerte, { evento: { azione: { tipo } } }), atteso, tipo)
  }
})
