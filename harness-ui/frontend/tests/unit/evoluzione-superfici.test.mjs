import test from 'node:test'
import assert from 'node:assert/strict'
import { documento, clic } from './aiuto-dom-blocchi.mjs'
import { disegnaComponenti } from '../../src/components/evoluzione.js'
import { creaOspiteSuperfici, risolviPosti } from '../../src/components/evoluzione-superfici.js'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'

const richiesta = { sessionId: 'stanza', messageId: 'turno' }
const id = 'crz_abc765'
const doc = (riquadro, surfaceId) => ({ createSurface: { surfaceId, components: [
  { id: 'root', component: 'Pagina', titolo: 'Pagina interna', figli: ['comando'] },
  { id: 'comando', component: 'Pulsante', testo: 'Invia', azione: { event: { name: 'chat.send' } } },
], dataModel: { riquadro } } })

function crea() {
  const superfici = {
    riepilogo: doc({ tipo: 'spese', titolo: 'Aprile', periodo: '1–10', aggiornato: 'Ieri',
      voci: [['Testo <b>', 40], ['Due', 12.5]] }, id + '.riepilogo.2.home.1'),
    libro: doc({ tipo: 'lettura', titolo: 'Indice', periodo: 'Oggi', fonte: 'Lettera.pdf',
      voci: [['Nome', '<img>'], ['Luogo', 'Al mare']] }, id + '.libro.2.chat.1'),
  }
  return { id, versione: 2, nome: 'Test', statoVisibile: 'ACCESA', sogliaBuona: 3, apertureRiuscite: 3, richiesta,
    documento: doc(undefined), superfici, postiEffettivi: [
      { tipo: 'voce', gruppo: 'workspace', apre: { superficie: 'principale' } },
      { tipo: 'home', superficie: 'riepilogo' }, { tipo: 'chat', superficie: 'libro' }, { tipo: 'pagina' },
    ] }
}

function banco(t, opzioni = {}) {
  const d = documento()
  const osservatori = new Set()
  class Osservatore {
    constructor(fn) { this.fn = fn }
    observe() { osservatori.add(this) }
    disconnect() { osservatori.delete(this) }
  }
  const lingua = linguaCorrenteDiT()
  impostaLingua('it')
  t.after(() => impostaLingua(lingua))
  for (const [k,v] of Object.entries({ document: d, MutationObserver: Osservatore })) {
    const prima = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (prima === undefined) delete globalThis[k]; else globalThis[k] = prima })
  }
  const azioni = []
  const ospite = creaOspiteSuperfici({ disegnaComponenti, apriPagina: (c,p) => azioni.push(p.documento),
    apriDettagli: c => azioni.push(c.id), ...opzioni })
  const campo = d.createElement('main')
  d.body.append(campo)
  t.after(() => ospite.smontaSuperficie())
  return { ...ospite, campo, azioni, osservatori }
}

test('PLACEMENT-01 · pagina, Home e chat coesistono con tre identità distinte e restano nella sede richiesta', t => {
  const { campo, montaSuperficie, smontaSuperficie, azioni, osservatori } = banco(t)
  const c = crea()
  const [voce, home, chat, pagina] = risolviPosti(c)
  assert.equal(voce.documento, c.documento)
  const a = montaSuperficie(c, home, campo)
  const b = montaSuperficie(c, chat, campo, richiesta)
  const p = montaSuperficie(c, pagina, campo)
  assert.equal(a.dataset.surfaceId, id + '.riepilogo.2.home.1')
  assert.equal(b.dataset.surfaceId, id + '.libro.2.chat.1')
  assert.equal(p.dataset.surfaceId, id + '.principale.2.pagina.1')
  assert.equal(campo.querySelectorAll('.evo-riquadro-striscia .evo-segno').length, 3)
  assert.equal(a.querySelector('strong').textContent, '52,5 €')
  assert.equal(a.querySelectorAll('circle').length, 2)
  assert.equal(a.querySelector('.evo-riquadro-legenda').querySelectorAll('b').length, 2)
  assert.match(a.textContent, /12,50 €/)
  assert.match(b.textContent, /<img>/)
  assert.equal(b.querySelector('img'), null)
  assert.ok(p.querySelector('.evo-pagina'))
  clic(a.querySelector('[data-azione=pagina]'))
  clic(b.querySelector('[data-azione=dettagli]'))
  assert.deepEqual(azioni, [c.documento, id])
  const vecchi = [...osservatori]
  campo.replaceChildren()
  for (const o of vecchi) o.fn()
  assert.equal(campo.querySelectorAll('.evo-riquadro').length, 3)
  smontaSuperficie(a)
  clic(a.querySelector('[data-azione=pagina]'))
  assert.equal(azioni.length, 2)
  smontaSuperficie()
  for (const o of vecchi) o.fn()
  assert.equal(campo.children.length, 0)
  assert.equal(osservatori.size, 0)
  assert.ok(montaSuperficie(c, home, campo).isConnected)
})

test('PLACEMENT-01 · i quattro stati con dati reali, nessuna lettura se spenta o bloccata', t => {
  const { campo, montaSuperficie, azioni } = banco(t, { telefono: () => true })
  for (const [statoVisibile, apertureRiuscite, stato, etichetta] of [
    ['ACCESA', 3, 'attiva', 'Attiva'], ['ACCESA', 2, 'prova', 'In prova · 2 di 3'],
    ['SPENTA', 2, 'spenta', 'Spenta'], ['GUASTA', 2, 'bloccata', 'Bloccata'],
  ]) {
    const c = { ...crea(), statoVisibile, apertureRiuscite }
    if (statoVisibile === 'GUASTA') c.recupero = { motivo: 'errori-del-disegnatore', da: 2, a: null }
    if (statoVisibile !== 'ACCESA') Object.defineProperty(c,'superfici',{get(){ assert.fail('dati inaccessibili') }})
    for (const posto of risolviPosti(c).slice(1,3)) {
      const n = montaSuperficie(c, posto, campo, richiesta)
      assert.equal(n.dataset.stato, stato)
      assert.equal(n.querySelector('.evo-riquadro-pill').textContent, etichetta)
      assert.equal(n.getAttribute('aria-label'), 'Test · ' + etichetta)
      assert.equal(!!n.querySelector('.evo-riquadro-avviso'), stato === 'prova')
      if (statoVisibile !== 'ACCESA') {
        assert.doesNotMatch(n.textContent,/Aprile|Lettera.pdf/)
        assert.match(n.textContent, stato === 'spenta' ? /sul PC/ : /versione 2 resta/)
        clic(n.querySelector('.evo-riquadro-ferma button'))
      }
    }
  }
  assert.deepEqual(azioni, [id,id,id,id])
  assert.equal(campo.querySelectorAll('article').length, 2)
})

test('PLACEMENT-02 · identità, posti, riferimenti e chat di origine sono vincolanti', t => {
  const { campo, montaSuperficie, azioni } = banco(t)
  const c = crea()
  const [,home,chat] = risolviPosti(c)
  assert.equal(montaSuperficie(c, chat, campo), null)
  assert.equal(montaSuperficie(c, chat, campo, { ...richiesta, messageId: 'estraneo' }), null)
  assert.equal(montaSuperficie(c, chat, campo, { ...richiesta, sessionId: 'altra' }), null)
  assert.equal(montaSuperficie(c, { tipo: 'home', superficie: 'principale' }, campo), null)
  assert.equal(montaSuperficie(c, { tipo: 'sconosciuto' }, campo), null)
  assert.equal(montaSuperficie(c, home, campo, { istanza: -1 }), null)
  assert.equal(campo.children.length, 0)
  for (const errore of ['estraneo','mancante','falso','senzaRadice']) {
    const v = crea()
    const s = v.superfici.riepilogo.createSurface
    if (errore === 'estraneo') s.surfaceId = 'crz_estraneo.riepilogo.2.home.1'
    if (errore === 'mancante') delete v.superfici.riepilogo
    if (errore === 'falso') {
      v.postiEffettivi[1].superficie = 'constructor'
      v.superfici.constructor = doc(undefined, id + '.constructor.2.home.1')
    }
    if (errore === 'senzaRadice') s.components = []
    const posto = risolviPosti(v)[1]
    assert.equal(posto.documento, null)
    const n = montaSuperficie(v, posto, campo)
    assert.ok(n.querySelector('.evo-riquadro-striscia .evo-segno'))
    assert.ok(n.querySelector('[role=status]'))
    assert.doesNotMatch(n.textContent, /Aprile|Pagina interna/)
  }
  assert.deepEqual(azioni, [])
})

test('PLACEMENT-02 · nel riquadro generico ogni istanza ha un modello indipendente e la chat è di sola lettura', t => {
  const opzioni = []
  const { campo, montaSuperficie } = banco(t, { disegnaComponenti(componenti, o) {
    opzioni.push(o)
    return disegnaComponenti(componenti,o)
  } })
  const c = crea()
  c.postiEffettivi = [{ tipo: 'chat' }]
  c.documento.createSurface.dataModel = { stato:{ n: 1 } }
  const [posto] = risolviPosti(c)
  for (const istanza of [1,2]) {
    const n = montaSuperficie(c, posto, campo, { ...richiesta, istanza })
    assert.equal(n.dataset.surfaceId, id + '.principale.2.chat.' + istanza)
    assert.equal(n.querySelector('.evo-pulsante').getAttribute('aria-disabled'), 'true')
  }
  opzioni[0].dataModel.stato.n++
  assert.equal(opzioni[1].dataModel.stato.n, 1)
  assert.equal(c.documento.createSurface.dataModel.stato.n, 1)
  assert.equal(opzioni[0].suClic, undefined)
  assert.equal(opzioni[0].cambia, undefined)
})
