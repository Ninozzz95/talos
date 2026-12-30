// 0.2.10, repairs 3 and 5. The «Delete permanently» card: a card taller than the window can still be used, never without its question in
// view. And the chat tells the truth when the creation is deleted but some of its files are still there.
import test from 'node:test'
import assert from 'node:assert/strict'
import { clic, documento, orologio } from './aiuto-dom-blocchi.mjs'
import { creaEvoluzioneUi } from '../../src/components/evoluzione.js'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'

const azione = { tipo: 'creazione.elimina', idCreazione: 'crz_diario01', versione: 6, impronta: 'sha256:' + 'e'.repeat(64),
  nome: 'Diario palestra', soloSuQuestoPC: true, cancellazioneCritica: true }

/** `vedi({ classe: share })` says how much of each part is in the window; what is not named is not in it. */
function scena(t, lingua = 'it') {
  const d = documento()
  d.querySelector = s => d.body.querySelector(s)
  d.querySelectorAll = s => d.body.querySelectorAll(s)
  const clock = orologio()
  const osservatori = new Set()
  class Visibilita {
    constructor(fn) { this.fn = fn; this.nodi = [] }
    observe(nodo) { this.nodi.push(nodo); osservatori.add(this) }
    disconnect() { osservatori.delete(this) }
  }
  const prima = linguaCorrenteDiT()
  impostaLingua(lingua)
  t.after(() => impostaLingua(prima))
  for (const [k, v] of Object.entries({ document: d, IntersectionObserver: Visibilita, setTimeout: clock.timer.setTimeout, clearTimeout: clock.timer.clearTimeout })) {
    const vecchio = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (vecchio === undefined) delete globalThis[k]; else globalThis[k] = vecchio })
  }
  const quotaDi = (nodo, viste) => Object.entries(viste).find(([classe]) => nodo.classList.contains(classe))?.[1] ?? 0
  const vedi = viste => {
    for (const o of [...osservatori]) o.fn(o.nodi.map(target => ({ target, isIntersecting: quotaDi(target, viste) > 0, intersectionRatio: quotaDi(target, viste) })))
  }
  const posts = []
  const ui = creaEvoluzioneUi({ apiGet: async () => ({ creazioni: [] }), apiPost: async (...a) => { posts.push(a) },
    nellaChat: c => { d.body.append(c); return c } })
  return { d, ui, vedi, avanza: clock.avanza, osservatori, posts }
}
const TITOLO = 'evo-carta__titolo', RIGHE = 'evo-carta__righe', BOTTONI = 'evo-carta__bottoni', TUTTA = 'evo-carta__consenso'
const TUTTO_CIO_CHE_CONTA = { [TITOLO]: 1, [RIGHE]: 1, [BOTTONI]: 1 }
const apri = s => {
  s.ui.carta('req-1', azione, 'mia')
  return s.d.querySelector('.evo-carta__attiva')
}

test('EVC3-5 a card taller than the window: the question and the buttons in view for a second are enough', async t => {
  const s = scena(t)
  const sì = apri(s)
  s.vedi({ ...TUTTO_CIO_CHE_CONTA, [TUTTA]: 0.6 })
  s.avanza(999)
  assert.equal(sì.disabled, true)
  s.avanza(1)
  assert.equal(sì.disabled, false)
  assert.equal(s.osservatori.size, 0, 'nothing keeps watching')
  clic(sì)
  assert.deepEqual(s.posts, [['/api/v1/sessions/mia/approve', { requestId: 'req-1', approvato: true }]])
})

for (const [nome, manca] of [['its title', TITOLO], ['what it deletes', RIGHE], ['the buttons', BOTTONI]])
  test('EVC3-5 never without ' + nome + ' in view', async t => {
    const s = scena(t)
    const sì = apri(s)
    for (const quota of [0, 0.94]) {
      s.vedi({ ...TUTTO_CIO_CHE_CONTA, [TUTTA]: 0.94, [manca]: quota })
      s.avanza(60_000)
      assert.equal(sì.disabled, true, nome + ' at ' + quota)
    }
  })

test('EVC3-5 the question that leaves the window starts the second again', async t => {
  const s = scena(t)
  const sì = apri(s)
  s.vedi(TUTTO_CIO_CHE_CONTA)
  s.avanza(900)
  s.vedi({ ...TUTTO_CIO_CHE_CONTA, [TITOLO]: 0 })
  s.avanza(5000)
  assert.equal(sì.disabled, true)
  s.vedi(TUTTO_CIO_CHE_CONTA)
  s.avanza(999)
  assert.equal(sì.disabled, true)
  s.avanza(1)
  assert.equal(sì.disabled, false)
})

for (const [lingua, frase] of [['en', 'Deleted permanently. Some of its files are still to be cleaned up: TALOS does it at the next start.'],
  ['it', 'Eliminata per sempre. Alcuni suoi file restano da ripulire: TALOS lo fa al prossimo avvio.']])
  test('EVC3-3 deleted with files still to clean up: the chat says so, and asks for nothing (' + lingua + ')', async t => {
    const s = scena(t, lingua)
    const evento = altro => ({ type: 'CUSTOM', name: 'talos.creazione.eliminata', value: { idCreazione: azione.idCreazione, versione: 6, ...altro } })
    s.ui.evento(evento())
    assert.equal(s.d.querySelector('.evo-errore'), null, 'a clean deletion adds nothing')
    s.ui.evento(evento({ daRipulire: true }), true)
    assert.equal(s.d.querySelector('.evo-errore'), null, 'a replay adds nothing')
    s.ui.evento(evento({ daRipulire: true }))
    assert.equal(s.d.querySelector('.evo-errore').textContent, frase)
  })
